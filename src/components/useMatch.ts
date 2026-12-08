"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { STARTING_FEN } from "@/lib/chess-engine";
import { buildLeaderboard } from "@/lib/elo";
import {
  buildMatchRecord,
  describeProviderError,
  freshClocks,
  isFatalProviderError,
  other,
  spend,
  type Clocks,
  type SideTotals,
} from "@/lib/match";
import { openingById, pickOpening, playOpening, type Opening } from "@/lib/openings";
import { appendMatch, loadMatches, type Pick } from "@/lib/storage";
import type {
  AppliedMoveDetail,
  CapturedPieces,
  GameStatus,
  IllegalMoveResponse,
  MoveResponse,
  MoveStreamEvent,
  PieceColor,
} from "@/lib/types";

export interface PlayedMove {
  /** The ply in the whole game, book moves included: 7 is White's 4th move. */
  ply: number;
  color: PieceColor;
  san: string;
  /** One-line takeaway. */
  thought: string;
  /** What it weighed before picking. */
  analysis: string;
  thinkMs: number;
  costUsd: number;
  /** The position after this move, so the board can jump back to it. */
  fen: string;
  move: AppliedMoveDetail;
  captured: CapturedPieces;
}

/** What the side to move has written so far this turn. */
export interface LiveThinking {
  side: PieceColor;
  /** Reasoning tokens (reasoning models only). */
  reasoning: string;
  /** Raw answer text so far: JSON whose `analysis` comes first. */
  content: string;
}

export interface Retry {
  side: PieceColor;
  /** What the model said that wasn't legal, or null when the provider errored. */
  rejectedMove: string | null;
}

export interface MatchResult {
  winner: PieceColor | "draw";
  status: GameStatus;
  plies: number;
  elo: Record<PieceColor, { before: number; after: number }>;
}

export interface MatchState {
  phase: "idle" | "playing" | "over";
  white: Pick | null;
  black: Pick | null;
  /** The book opening the game started from. */
  opening: Opening | null;
  /** The book moves (SAN), played before either model was asked. */
  book: string[];
  fen: string;
  pgn: string;
  turn: PieceColor;
  clocks: Clocks;
  /** performance.now() when the side to move started thinking, for the live clock. */
  turnStartedAt: number;
  lastMove: AppliedMoveDetail | null;
  moves: PlayedMove[];
  captured: CapturedPieces;
  retry: Retry | null;
  live: LiveThinking | null;
  /** Spent on this match so far, as the provider reported it. */
  costUsd: number;
  result: MatchResult | null;
  error: string | null;
}

const initial: MatchState = {
  phase: "idle",
  white: null,
  black: null,
  opening: null,
  book: [],
  fen: STARTING_FEN,
  pgn: "",
  turn: "w",
  clocks: freshClocks(),
  turnStartedAt: 0,
  lastMove: null,
  moves: [],
  captured: { white: [], black: [] },
  retry: null,
  live: null,
  costUsd: 0,
  result: null,
  error: null,
};

/**
 * Posts one streamed turn and calls `onText` as reasoning and answer text arrive.
 * Resolves to the final status and body, or null when the request was aborted or
 * the connection dropped before a result.
 */
async function askStreamed(
  body: Record<string, unknown>,
  signal: AbortSignal,
  onText: (kind: "reasoning" | "content", text: string) => void
): Promise<{ status: number; body: unknown } | null> {
  let res: Response;
  try {
    res = await fetch("/api/move", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal,
      body: JSON.stringify({ ...body, stream: true }),
    });
  } catch {
    return null;
  }
  // Validation errors come back as plain JSON before any streaming starts.
  if (!res.ok || !res.body) {
    return { status: res.status, body: await res.json().catch(() => ({})) };
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let nl: number;
      while ((nl = buffer.indexOf("\n")) !== -1) {
        const line = buffer.slice(0, nl).trim();
        buffer = buffer.slice(nl + 1);
        if (!line) continue;
        let event: MoveStreamEvent;
        try {
          event = JSON.parse(line) as MoveStreamEvent;
        } catch {
          continue;
        }
        if (event.type === "result") return { status: event.status, body: event.body };
        onText(event.type, event.text);
      }
    }
  } catch {
    return null;
  }
  return null;
}

/** A new match avoids the openings of this many recent matches. */
const RECENT_OPENINGS = 12;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function useMatch(apiKey: string) {
  const [state, setState] = useState<MatchState>(initial);
  // Bumped on every new match; a turn that finds a different token stops quietly.
  const token = useRef(0);
  const apiKeyRef = useRef(apiKey);
  apiKeyRef.current = apiKey;
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);
  const totals = useRef<Record<PieceColor, SideTotals>>({ w: { moves: 0, thinkMs: 0 }, b: { moves: 0, thinkMs: 0 } });
  const cost = useRef(0);
  const inFlight = useRef<string | null>(null);

  const finish = useCallback(
    (s: MatchState, winner: PieceColor | "draw", status: GameStatus, pgn: string, plies: number) => {
      if (!s.white || !s.black) return;
      const before = buildLeaderboard(loadMatches());
      const record = buildMatchRecord({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        white: s.white,
        black: s.black,
        skillName: "default-chess-skill",
        opening: s.opening,
        winner,
        status,
        plies,
        pgn,
        totals: totals.current,
        costUsd: cost.current,
      });
      const after = buildLeaderboard(appendMatch(record));
      const eloOf = (board: typeof before, id: string) => board.find((e) => e.modelId === id)?.elo ?? 1500;
      return {
        winner,
        status,
        plies,
        elo: {
          w: { before: eloOf(before, s.white.id), after: eloOf(after, s.white.id) },
          b: { before: eloOf(before, s.black.id), after: eloOf(after, s.black.id) },
        },
      } satisfies MatchResult;
    },
    []
  );

  const playTurn = useCallback(
    async (myToken: number) => {
      const start = stateRef.current;
      const side = start.turn;
      const pick = side === "w" ? start.white : start.black;
      if (!pick) return;

      const begunAt = performance.now();
      const budget = start.clocks[side];
      let rejectedMove: string | null = null;
      let consecutive422 = 0;
      let consecutive502 = 0;

      while (token.current === myToken) {
        const left = budget - (performance.now() - begunAt);
        if (left <= 0) break;

        const controller = new AbortController();
        const flag = setTimeout(() => controller.abort(), left);
        // Live text is buffered and pushed to the screen ~10×/s.
        const live: LiveThinking = { side, reasoning: "", content: "" };
        let dirty = false;
        const flush = setInterval(() => {
          if (!dirty || token.current !== myToken) return;
          dirty = false;
          setState((s) => ({ ...s, live: { ...live } }));
        }, 100);
        let answer: { status: number; body: unknown } | null = null;
        try {
          answer = await askStreamed(
            {
              fen: start.fen,
              pgn: start.pgn,
              provider: "openrouter",
              model: pick.id,
              apiKey: apiKeyRef.current,
              timeoutMs: Math.min(300_000, Math.max(1000, Math.floor(left))),
              clocks: { self: Math.floor(left), opponent: Math.floor(start.clocks[other(side)]) },
              ...(rejectedMove ? { rejectedMove } : {}),
            },
            controller.signal,
            (kind, text) => {
              live[kind] += text;
              dirty = true;
            }
          );
        } finally {
          clearTimeout(flag);
          clearInterval(flush);
        }
        if (token.current !== myToken) return;
        if (!answer) {
          if (budget - (performance.now() - begunAt) <= 0) break;
          setState((s) => ({ ...s, retry: { side, rejectedMove: null } }));
          await sleep(800);
          continue;
        }

        const res = { ok: answer.status >= 200 && answer.status < 300, status: answer.status };
        const body = answer.body;

        if (res.ok) {
          const data = body as MoveResponse;
          const thinkMs = performance.now() - begunAt;
          totals.current[side].moves += 1;
          totals.current[side].thinkMs += thinkMs;
          cost.current += data.telemetry.estimatedCostUsd;

          // Only this loop changes game fields while a match runs, so building from
          // the ref is safe, and it keeps finish() (which writes storage) out of a
          // setState updater that StrictMode would run twice.
          const s = stateRef.current;
          const moves = [
            ...s.moves,
            {
              ply: s.book.length + s.moves.length + 1,
              color: side,
              san: data.move.san,
              thought: data.thought,
              analysis: data.analysis ?? "",
              thinkMs,
              costUsd: data.telemetry.estimatedCostUsd,
              fen: data.nextFen,
              move: data.move,
              captured: data.capturedPieces,
            },
          ];
          const next: MatchState = {
            ...s,
            fen: data.nextFen,
            pgn: data.nextPgn,
            turn: data.turn,
            clocks: spend(s.clocks, side, thinkMs),
            turnStartedAt: performance.now(),
            lastMove: data.move,
            moves,
            captured: data.capturedPieces,
            retry: null,
            live: null,
            costUsd: cost.current,
          };
          if (data.status !== "active" && data.winner) {
            const result = finish(next, data.winner, data.status, data.nextPgn, moves.length);
            setState({ ...next, phase: "over", result: result ?? null });
          } else {
            setState(next);
          }
          return;
        }

        if (res.status === 422) {
          const illegal = body as IllegalMoveResponse;
          cost.current += illegal.telemetry?.estimatedCostUsd ?? 0;
          rejectedMove = illegal.rejectedMove || null;
          consecutive422 += 1;
          if (consecutive422 >= 4) {
            setState((s) => ({
              ...s,
              phase: "idle",
              error: `${pick.label} couldn't return a legal move after 4 attempts (${rejectedMove ? `last tried "${rejectedMove}"` : "empty answer"}). Pick another model or try again.`,
              retry: null,
              live: null,
              costUsd: cost.current,
            }));
            token.current += 1;
            return;
          }
          setState((s) => ({ ...s, retry: { side, rejectedMove }, live: null, costUsd: cost.current }));
          await sleep(750);
          continue;
        }

        const message = (body as { error?: string }).error ?? `HTTP ${res.status}`;
        consecutive502 += 1;
        if (res.status !== 502 || isFatalProviderError(message) || consecutive502 >= 3) {
          setState((s) => ({ ...s, phase: "idle", error: describeProviderError(message), retry: null, live: null }));
          token.current += 1;
          return;
        }
        // Rate limit or provider hiccup: brief backoff while the clock runs.
        setState((s) => ({ ...s, retry: { side, rejectedMove: null } }));
        await sleep(1200);
      }

      if (token.current !== myToken) return;
      // Flag fell.
      totals.current[side].thinkMs += budget;
      const s = stateRef.current;
      const over: MatchState = { ...s, clocks: { ...s.clocks, [side]: 0 }, retry: null, live: null };
      const result = finish(over, other(side), "time_forfeit", s.pgn, s.moves.length);
      setState({ ...over, phase: "over", result: result ?? null });
    },
    [apiKey, finish]
  );

  // Drive the game: whenever it's someone's turn in a live match, ask them.
  useEffect(() => {
    if (state.phase !== "playing") return;
    const key = `${token.current}:${state.fen}`;
    if (inFlight.current === key) return; // StrictMode double-run guard
    inFlight.current = key;
    void playTurn(token.current);
  }, [state.phase, state.fen, playTurn]);

  /**
   * Starts a match from a book opening: the one given (a rematch replays it with
   * colours swapped), or a random one not played in the last few matches.
   */
  const start = useCallback((white: Pick, black: Pick, keyOverride?: string, openingId?: string) => {
    if (typeof keyOverride === "string") apiKeyRef.current = keyOverride;
    token.current += 1;
    inFlight.current = null;
    totals.current = { w: { moves: 0, thinkMs: 0 }, b: { moves: 0, thinkMs: 0 } };
    cost.current = 0;
    const recent = loadMatches()
      .slice(-RECENT_OPENINGS)
      .map((m) => m.openingId)
      .filter((id): id is string => !!id);
    const opening = openingById(openingId) ?? pickOpening(recent);
    const book = playOpening(opening);
    setState({
      ...initial,
      phase: "playing",
      white,
      black,
      opening,
      book: opening.moves,
      fen: book.fen,
      pgn: book.pgn,
      lastMove: book.moves[book.moves.length - 1] ?? null,
      captured: book.captured,
      turnStartedAt: performance.now(),
    });
  }, []);

  const stop = useCallback(() => {
    token.current += 1;
    setState((s) => ({ ...s, phase: "idle", retry: null, live: null }));
  }, []);

  return { state, start, stop };
}
