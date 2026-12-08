import type { GameStatus, MatchRecord, PieceColor } from "./types";

/** Five minutes each side: the score is chess strength per unit of thinking time. */
export const CLOCK_MS = 5 * 60 * 1000;

export type Clocks = Record<PieceColor, number>;

export const freshClocks = (): Clocks => ({ w: CLOCK_MS, b: CLOCK_MS });

export function spend(clocks: Clocks, side: PieceColor, elapsedMs: number): Clocks {
  return { ...clocks, [side]: Math.max(0, clocks[side] - Math.max(0, elapsedMs)) };
}

export const other = (side: PieceColor): PieceColor => (side === "w" ? "b" : "w");

/** "4:07", "0:09". Rounds up so a clock never shows 0:00 while time is left. */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function resultFor(winner: PieceColor | "draw"): MatchRecord["result"] {
  return winner === "w" ? "1-0" : winner === "b" ? "0-1" : "1/2-1/2";
}

export interface SideTotals {
  moves: number;
  thinkMs: number;
}

export function buildMatchRecord(params: {
  id: string;
  white: { id: string; label: string };
  black: { id: string; label: string };
  skillName: string;
  winner: PieceColor | "draw";
  status: GameStatus;
  plies: number;
  pgn: string;
  totals: Record<PieceColor, SideTotals>;
  costUsd: number;
  now?: Date;
}): MatchRecord {
  const avg = (t: SideTotals) => (t.moves > 0 ? Math.round(t.thinkMs / t.moves) : 0);
  return {
    id: params.id,
    createdAt: (params.now ?? new Date()).toISOString(),
    whiteModelId: params.white.id,
    blackModelId: params.black.id,
    whiteLabel: params.white.label,
    blackLabel: params.black.label,
    skillName: params.skillName,
    result: resultFor(params.winner),
    status: params.status,
    plies: params.plies,
    pgn: params.pgn,
    whiteAvgLatencyMs: avg(params.totals.w),
    blackAvgLatencyMs: avg(params.totals.b),
    totalCostUsd: Number(params.costUsd.toFixed(6)),
  };
}

/** OpenRouter names look like "Anthropic: Claude Opus 4.5"; the board shows the part after the colon. */
export function shortLabel(name: string): string {
  const afterColon = name.includes(":") ? name.split(":").slice(1).join(":") : name;
  return afterColon.trim();
}

/** A 401/402/403 from the provider won't fix itself by asking again: stop the match. */
export function isFatalProviderError(message: string): boolean {
  return /HTTP 40[123]\b/.test(message) || /API key is required/i.test(message);
}
