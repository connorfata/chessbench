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
  opening?: { id: string; name: string } | null;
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
    ...(params.opening ? { openingId: params.opening.id, openingName: params.opening.name } : {}),
    result: resultFor(params.winner),
    status: params.status,
    plies: params.plies,
    pgn: params.opening ? withOpening(params.pgn, params.opening.name) : params.pgn,
    whiteAvgLatencyMs: avg(params.totals.w),
    blackAvgLatencyMs: avg(params.totals.b),
    totalCostUsd: Number(params.costUsd.toFixed(6)),
  };
}

/** Adds an [Opening] tag so exported games say which book line they started from. */
export function withOpening(pgn: string, name: string): string {
  return `[Opening "${name.replace(/"/g, "'")}"]\n\n${pgn}`;
}

/** OpenRouter names look like "Anthropic: Claude Opus 4.5"; the board shows the part after the colon. */
export function shortLabel(name: string): string {
  const afterColon = name.includes(":") ? name.split(":").slice(1).join(":") : name;
  return afterColon.trim();
}

/**
 * Errors that won't fix themselves by asking again, so the match stops: a bad key
 * (401/403), no credits (402), or no provider able to serve the model (404).
 */
export function isFatalProviderError(message: string): boolean {
  return /HTTP 40[1234]\b/.test(message) || /API key is required/i.test(message);
}

/** What to tell a person when a match stops on a provider error. */
export function describeProviderError(message: string): string {
  if (/data policy|guardrail|ZDR/i.test(message)) {
    return "Your OpenRouter privacy settings block every provider of this model (free models usually keep prompts). Allow it in OpenRouter's privacy settings, or pick another model.";
  }
  if (/HTTP 404\b/.test(message)) return "OpenRouter has no provider serving this model right now. Pick another model.";
  if (/HTTP 401\b|HTTP 403\b|API key is required/i.test(message)) return "OpenRouter didn't accept the key. Check it and try again.";
  if (/HTTP 402\b/.test(message)) return "Your OpenRouter account is out of credits. Add credits and try again.";
  return message;
}
