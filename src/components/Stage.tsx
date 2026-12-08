"use client";

import { Chess } from "chess.js";
import { useEffect, useMemo, useRef, useState } from "react";
import { formatUsd } from "@/lib/catalog";
import { CLOCK_MS, formatClock, withOpening } from "@/lib/match";
import { converse, said, type Said, type Track, type Voice } from "@/lib/speech";
import { mentionedMoves, moveSegments, partialJsonString, toBubbles } from "@/lib/thinking";
import type { GameStatus, PieceColor } from "@/lib/types";
import { LabLogo, useEscape, useNow } from "./Hud";
import type { MatchState, PlayedMove } from "./useMatch";

/*
 * The match screen (Paper P3 / P3b): the board in the middle, each model at the top
 * of its own side with what it's saying in speech bubbles underneath, a top bar, a
 * moves drawer, and a dock at the bottom for the result or a move being reviewed.
 */

const sideName = (side: PieceColor) => (side === "w" ? "White" : "Black");

export const moveLabel = (ply: number, color: PieceColor, san: string) =>
  `${Math.ceil(ply / 2)}${color === "w" ? "." : "…"} ${san}`;

/** "4s", "1:12". */
const took = (ms: number) => (ms < 60_000 ? `${Math.max(1, Math.round(ms / 1000))}s` : formatClock(ms));

/** What the side to move has said so far this turn: the `analysis` of its answer. */
function liveAnalysis(state: MatchState): string {
  if (state.phase !== "playing" || !state.live) return "";
  return partialJsonString(state.live.content, "analysis");
}

/** The moves the side to move is talking about (SAN) and the squares they land on. */
export function useCandidates(state: MatchState) {
  const text = liveAnalysis(state);
  const legal = useMemo(() => {
    try {
      return new Chess(state.fen).moves({ verbose: true });
    } catch {
      return [];
    }
  }, [state.fen]);
  return useMemo(() => {
    if (!text) return { sans: [] as string[], squares: [] as string[] };
    const sans = mentionedMoves(text, legal.map((m) => m.san), 3);
    const squares: string[] = [];
    for (const san of sans) {
      const to = legal.find((m) => m.san === san)?.to;
      if (to) squares.push(to);
    }
    return { sans, squares };
  }, [text, legal]);
}

const lastMoveBy = (moves: PlayedMove[], side: PieceColor) => {
  for (let i = moves.length - 1; i >= 0; i--) if (moves[i].color === side) return moves[i];
  return null;
};

/**
 * What each side is saying right now, paced for reading (see lib/speech): the side
 * on turn from its live answer, the other from its last move. `floor` is the side
 * to show when there's only room for one (narrow screens).
 */
export function useConversation(state: MatchState): { w: Voice; b: Voice; floor: PieceColor | null } {
  const tracks = useRef<{ w: Track | null; b: Track | null }>({ w: null, b: null });
  const pending = useRef(false);
  const now = useNow(state.phase === "playing" || pending.current);
  const plies = state.book.length + state.moves.length;
  const sayFor = (side: PieceColor): Said | null => {
    if (state.phase === "playing" && state.turn === side) {
      const text = state.live?.side === side ? partialJsonString(state.live.content, "analysis") : "";
      return said(plies + 1, text, true);
    }
    const m = lastMoveBy(state.moves, side);
    return m ? said(m.ply, m.analysis || m.thought, false) : null;
  };
  const r = converse(tracks.current, { w: sayFor("w"), b: sayFor("b") }, now);
  tracks.current = r.tracks;
  pending.current = r.pending;
  const talking = (["w", "b"] as const).filter((side) => !r.voices[side].dim && r.voices[side].bubbles.length > 0);
  const floor =
    talking.length === 1 ? talking[0] : state.phase === "playing" ? state.turn : (talking[0] ?? null);
  return { ...r.voices, floor };
}

/* ---------- top bar ---------- */

export function TopBar({
  state,
  drawerOpen,
  onMoves,
  onLeaderboard,
  onNewMatch,
}: {
  state: MatchState;
  drawerOpen: boolean;
  onMoves: () => void;
  onLeaderboard: () => void;
  onNewMatch: () => void;
}) {
  const started = state.phase !== "idle" || state.moves.length > 0;
  const fullMoves = Math.max(1, Math.ceil((state.book.length + state.moves.length) / 2));
  const spent = formatUsd(state.costUsd, "$0.00");
  const plies = state.book.length + state.moves.length;
  const opening = state.opening ? `${state.opening.name} · ` : "";
  const meta = !started
    ? "5 min each side"
    : state.phase === "playing"
      ? `${opening}Move ${Math.floor(plies / 2) + 1} · 5 min each · ${spent} so far`
      : state.phase === "over"
        ? `${opening}Final · ${fullMoves} moves · ${spent}`
        : `${opening}Stopped · ${spent} spent`;
  return (
    <header className="topbar">
      <div className="wordmark">
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden>
          <path d="M9 21h6M8 18h8l-1-6 2-3-3-1-1-4h-2l-1 4-3 1 2 3z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
        </svg>
        <span className="name">ChessBench</span>
        <span className="meta">{meta}</span>
      </div>
      <div className="topbar-actions">
        {started && (
          <button className={`pill ${drawerOpen ? "on" : ""}`} onClick={onMoves} aria-expanded={drawerOpen}>
            Moves<span className="count">{state.moves.length}</span>
          </button>
        )}
        <button className="pill" onClick={onLeaderboard}>
          Leaderboard
        </button>
        <button className="pill" onClick={onNewMatch}>
          New match
        </button>
      </div>
    </header>
  );
}

/* ---------- a player and what it's saying ---------- */

function Bubble({ text, candidates }: { text: string; candidates: string[] }) {
  return (
    <div className="bubble">
      {moveSegments(text, candidates).map((s, i) =>
        s.kind === "text" ? (
          <span key={i}>{s.text}</span>
        ) : (
          <span key={i} className={`mv ${s.kind === "candidate" ? "candidate" : ""}`}>
            {s.text}
          </span>
        )
      )}
    </div>
  );
}

export function PlayerSide({
  side,
  state,
  voice,
  floor,
  review,
  candidates,
  width,
}: {
  side: PieceColor;
  state: MatchState;
  /** What it's saying now, paced (from useConversation). */
  voice: Voice;
  /** The one side shown when there's only room for one. */
  floor: boolean;
  /** The move being looked back at (1-based, into state.moves), or null for live. */
  review: number | null;
  candidates: string[];
  width: number;
}) {
  const playing = state.phase === "playing";
  const now = useNow(playing);
  const pick = side === "w" ? state.white : state.black;
  if (!pick) return null;

  const onTurn = playing && state.turn === side;
  const thinkingMs = onTurn ? Math.max(0, now - state.turnStartedAt) : 0;
  const left = Math.max(0, state.clocks[side] - thinkingMs);
  const fresh = state.phase === "idle" && state.moves.length === 0;
  const low = !fresh && left < 30_000;
  const retry = onTurn && state.retry?.side === side ? state.retry : null;
  const live = onTurn && review === null;

  let status = "";
  if (onTurn) status = retry ? "asking again" : "to move";
  else if (state.phase === "over") status = state.result?.winner === side ? "won" : state.result?.winner === "draw" ? "draw" : "lost";
  else if (playing) status = "waiting";

  // What it says: the move being reviewed in full, or what it's saying now, paced.
  let bubbles: string[] = [];
  let played: PlayedMove | null = null;
  let dim = false;
  let typing = false;
  let silent = false;
  if (review !== null) {
    const m = state.moves[review - 1];
    if (m && m.color === side) {
      bubbles = toBubbles(m.analysis || m.thought);
      played = m;
    }
  } else {
    ({ bubbles, dim, typing, silent } = voice);
    if (retry) typing = silent = false;
    if (!onTurn) played = lastMoveBy(state.moves, side);
  }

  const classes = [
    "side",
    side === "w" ? "left" : "right",
    live ? "to-move" : "",
    dim ? "dim" : "",
    review !== null && played ? "review" : "",
    review === null && floor ? "floor" : "",
  ];
  return (
    <section className={classes.filter(Boolean).join(" ")} style={{ width }} aria-label={`${sideName(side)}: ${pick.label}`}>
      <div className="player">
        <LabLogo modelId={pick.id} size={24} tile={40} />
        <div className="who">
          <span className="model-name">{pick.label}</span>
          <span className={`status ${live ? "live" : ""}`}>
            {live && <span className="dot" />}
            {sideName(side)}
            {status && ` · ${status}`}
          </span>
        </div>
        <span className={`clock ${onTurn ? "running" : ""} ${low ? "low" : ""}`}>{formatClock(fresh ? CLOCK_MS : left)}</span>
      </div>

      <div className="bubbles" aria-live={live ? "polite" : undefined}>
        {bubbles.map((b, i) => (
          <Bubble key={`${played?.ply ?? "live"}-${i}`} text={b} candidates={live ? candidates : []} />
        ))}
        {retry && (
          <div className="bubble notice">
            {retry.rejectedMove ? (
              <>
                <span className="mv">{retry.rejectedMove}</span> isn&apos;t a legal move. Asking again.
              </>
            ) : (
              "No answer from the model. Asking again."
            )}
          </div>
        )}
        {silent && (
          <div className="bubble typing thinking">
            <i />
            <i />
            <i />
            <span className="tnum">thinking {formatClock(thinkingMs)}</span>
          </div>
        )}
        {typing && (
          <div className="bubble typing" aria-label="Still talking">
            <i />
            <i />
            <i />
          </div>
        )}
        {played && (
          <div className="played">
            Played <span className="san">{moveLabel(played.ply, played.color, played.san)}</span> after {took(played.thinkMs)}
          </div>
        )}
      </div>
    </section>
  );
}

/* ---------- the dock: result, or the move being reviewed ---------- */

const REASON: Record<GameStatus, string> = {
  active: "",
  checkmate: "Checkmate",
  stalemate: "Stalemate",
  draw_repetition: "Draw by repetition",
  draw_insufficient: "Draw, not enough material",
  draw_fifty_move: "Draw, fifty-move rule",
  draw_move_limit: "Draw, move limit",
  time_forfeit: "Out of time",
};

export function ResultDock({ state, onRematch, onNewMatch }: { state: MatchState; onRematch: () => void; onNewMatch: () => void }) {
  const r = state.result;
  if (!r || !state.white || !state.black) return null;
  const winner = r.winner === "w" ? state.white : r.winner === "b" ? state.black : null;
  const score = r.winner === "w" ? "1–0" : r.winner === "b" ? "0–1" : "½–½";
  return (
    <div className="dock" role="status">
      <div className="result-text">
        <span className="eyebrow">{REASON[r.status].toUpperCase()}</span>
        <span className="result-who">
          {winner && <LabLogo modelId={winner.id} size={16} tile={null} />}
          {winner ? `${winner.label} wins` : "Draw"} <span className="muted tnum">{score}</span>
        </span>
        <span className="elo-deltas">
          {(["w", "b"] as const).map((side) => {
            const p = side === "w" ? state.white! : state.black!;
            const d = r.elo[side].after - r.elo[side].before;
            return (
              <span key={side}>
                {p.label.split(/\s+/)[0]} {r.elo[side].after}{" "}
                <span className={d >= 0 ? "up" : "down"}>{d >= 0 ? `+${d}` : `−${-d}`}</span>
              </span>
            );
          })}
        </span>
      </div>
      <div className="dock-actions">
        <button className="pill" onClick={onRematch} title="Same two models, colours swapped">
          Rematch
        </button>
        <button className="pill" onClick={onNewMatch}>
          New match
        </button>
      </div>
    </div>
  );
}

export function ReviewDock({
  state,
  review,
  onStep,
  onExit,
}: {
  state: MatchState;
  review: number;
  onStep: (ply: number) => void;
  onExit: () => void;
}) {
  const m = state.moves[review - 1];
  useEscape(onExit);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft" && review > 1) onStep(review - 1);
      if (e.key === "ArrowRight" && review < state.moves.length) onStep(review + 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [review, state.moves.length, onStep]);
  if (!m) return null;
  return (
    <div className="dock review">
      <button className="icon-btn" onClick={() => onStep(review - 1)} disabled={review <= 1} aria-label="Previous move">
        <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden>
          <path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <span className="review-label">
        Viewing <span className="san">{moveLabel(m.ply, m.color, m.san)}</span>
      </span>
      <button className="icon-btn" onClick={() => onStep(review + 1)} disabled={review >= state.moves.length} aria-label="Next move">
        <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden>
          <path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <button className="pill" onClick={onExit}>
        {state.phase === "playing" ? "Back to live" : "Back to the end"}
      </button>
    </div>
  );
}

/* ---------- moves drawer ---------- */

export function MovesDrawer({
  state,
  review,
  onPick,
  onClose,
}: {
  state: MatchState;
  review: number | null;
  onPick: (ply: number) => void;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const now = useNow(state.phase === "playing");
  useEscape(onClose);
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [state.moves.length]);

  // One row per full move: book moves first (played before either model was asked), then the models'.
  type Cell = { book: string } | { played: PlayedMove; index: number };
  const rows: { n: number; w?: Cell; b?: Cell }[] = [];
  const put = (ply: number, cell: Cell) => {
    const n = Math.ceil(ply / 2);
    rows[n - 1] ??= { n };
    rows[n - 1][ply % 2 === 1 ? "w" : "b"] = cell;
  };
  state.book.forEach((san, i) => put(i + 1, { book: san }));
  state.moves.forEach((m, i) => put(m.ply, { played: m, index: i + 1 }));
  const thinking = state.phase === "playing" ? state.turn : null;
  if (thinking === "w") rows.push({ n: rows.length + 1 });

  const cell = (c: Cell | undefined, side: PieceColor, n: number) => {
    if (c && "book" in c) {
      return (
        <span className="move-cell book" title="Book move: the opening, played before either model was asked">
          <span className="san">{c.book}</span>
        </span>
      );
    }
    if (c) {
      const m = c.played;
      return (
        <button className={`move-cell ${review === c.index ? "on" : ""}`} onClick={() => onPick(c.index)} aria-label={`Show ${moveLabel(m.ply, m.color, m.san)}`}>
          <span className="san">{m.san}</span>
          <span className="t">{took(m.thinkMs)}</span>
        </button>
      );
    }
    const isLive = thinking === side && n === rows.length;
    return (
      <span className={`move-cell ${isLive ? "live" : ""}`}>
        {isLive && (
          <>
            <span className="now">thinking</span>
            <span className="t">{formatClock(Math.max(0, now - state.turnStartedAt))}</span>
          </>
        )}
      </span>
    );
  };

  return (
    <aside className="drawer" aria-label="Moves">
      <div className="drawer-head">
        <div className="drawer-title">
          <h2>Moves</h2>
          {state.opening && <span className="opening-name">{state.opening.name}</span>}
        </div>
        <div className="row-actions">
          {state.pgn && (
            <button
              className="pill"
              onClick={() => {
                const pgn = state.opening ? withOpening(state.pgn, state.opening.name) : state.pgn;
                void navigator.clipboard.writeText(pgn).then(() => {
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1400);
                });
              }}
            >
              {copied ? "Copied" : "Copy PGN"}
            </button>
          )}
          <button className="icon-btn" onClick={onClose} aria-label="Close moves">
            <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden>
              <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      </div>

      <div className="move-table" ref={list}>
        <div className="move-cols">
          <span className="move-no" />
          {(["w", "b"] as const).map((side) => {
            const p = side === "w" ? state.white : state.black;
            return (
              <span key={side} className="lab-head">
                {p && <LabLogo modelId={p.id} size={15} tile={null} />}
                {p ? p.label.split(/\s+/)[0] : sideName(side)}
              </span>
            );
          })}
        </div>
        {rows.length === 0 && <p className="drawer-hint">No moves yet.</p>}
        {rows.map((r) => (
          <div className="move-row" key={r.n}>
            <span className="move-no">{r.n}</span>
            {cell(r.w, "w", r.n)}
            {cell(r.b, "b", r.n)}
          </div>
        ))}
      </div>
      {rows.length > 0 && <p className="drawer-hint">{state.book.length > 0 ? "Grey moves are the book opening. " : ""}Tap a move to see the board and what the model said at that point.</p>}
    </aside>
  );
}
