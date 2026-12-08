"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { STARTING_FEN } from "@/lib/chess-engine";
import { buildLeaderboard } from "@/lib/elo";
import {
  buildMatchRecord,
  freshClocks,
  isFatalProviderError,
  other,
  spend,
  type Clocks,
  type SideTotals,
} from "@/lib/match";
import { appendMatch, loadMatches, type Pick } from "@/lib/storage";
import type {
  AppliedMoveDetail,
  CapturedPieces,
  GameStatus,
  IllegalMoveResponse,
  MoveResponse,
  PieceColor,
} from "@/lib/types";

export interface PlayedMove {
  ply: number;
  color: PieceColor;
  san: string;
  thought: string;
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
  result: MatchResult | null;
  error: string | null;
}

const initial: MatchState = {
  phase: "idle",
  white: null,
  black: null,
  fen: STARTING_FEN,
  pgn: "",
  turn: "w",
  clocks: freshClocks(),
  turnStartedAt: 0,
  lastMove: null,
  moves: [],
  captured: { white: [], black: [] },
  retry: null,
  result: null,
  error: null,
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function useMatch(apiKey: string) {
  const [state, setState] = useState<MatchState>(initial);
  // Bumped on every new match; a turn that finds a different token stops quietly.
  const token = useRef(0);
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

      while (token.current === myToken) {
        const left = budget - (performance.now() - begunAt);
        if (left <= 0) break;

        const controller = new AbortController();
        const flag = setTimeout(() => controller.abort(), left);
        let res: Response | null = null;
        try {
          res = await fetch("/api/move", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: controller.signal,
            body: JSON.stringify({
              fen: start.fen,
              pgn: start.pgn,
              provider: "openrouter",
              model: pick.id,
              apiKey,
              timeoutMs: Math.min(300_000, Math.max(1000, Math.floor(left))),
              ...(rejectedMove ? { rejectedMove } : {}),
            }),
          });
        } catch {
          res = null; // aborted (flag fell) or network blip
        } finally {
          clearTimeout(flag);
        }
        if (token.current !== myToken) return;
        if (!res) {
          if (budget - (performance.now() - begunAt) <= 0) break;
          setState((s) => ({ ...s, retry: { side, rejectedMove: null } }));
          await sleep(800);
          continue;
        }

        const body = await res.json().catch(() => ({}));
        if (token.current !== myToken) return;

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
          const moves = [...s.moves, { ply: s.moves.length + 1, color: side, san: data.move.san, thought: data.thought }];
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
          rejectedMove = illegal.rejectedMove ?? "?";
          setState((s) => ({ ...s, retry: { side, rejectedMove } }));
          continue;
        }

        const message = (body as { error?: string }).error ?? `HTTP ${res.status}`;
        if (res.status !== 502 || isFatalProviderError(message)) {
          setState((s) => ({ ...s, phase: "idle", error: message, retry: null }));
          token.current += 1;
          return;
        }
        // Rate limit or provider hiccup: the clock keeps running while we ask again.
        setState((s) => ({ ...s, retry: { side, rejectedMove: null } }));
        await sleep(1000);
      }

      if (token.current !== myToken) return;
      // Flag fell.
      totals.current[side].thinkMs += budget;
      const s = stateRef.current;
      const over: MatchState = { ...s, clocks: { ...s.clocks, [side]: 0 }, retry: null };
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

  const start = useCallback((white: Pick, black: Pick) => {
    token.current += 1;
    inFlight.current = null;
    totals.current = { w: { moves: 0, thinkMs: 0 }, b: { moves: 0, thinkMs: 0 } };
    cost.current = 0;
    setState({ ...initial, phase: "playing", white, black, turnStartedAt: performance.now() });
  }, []);

  const stop = useCallback(() => {
    token.current += 1;
    setState((s) => ({ ...s, phase: "idle", retry: null }));
  }, []);

  return { state, start, stop };
}
