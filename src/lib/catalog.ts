import type { MatchRecord } from "./types";

/** One OpenRouter model as the New match picker needs it. */
export interface CatalogModel {
  id: string;
  /** "Claude Fable 5.2", without the "Anthropic: " prefix. */
  label: string;
  /** Unix seconds; newest first. */
  created: number;
  /** USD per token. */
  promptPrice: number;
  completionPrice: number;
  /**
   * OpenRouter lists `reasoning` for it. We turn thinking on for these and the model
   * decides how much to use per move (some skip it on easy moves), so it streams when
   * there is some.
   */
  reasoning: boolean;
}

/**
 * A typical game: ~40 moves a side. Each turn sends the skill file, board, history
 * and legal moves (~1,800 tokens on average over a game) and gets back a short
 * analysis plus the move, or a long think for reasoning models.
 */
export const GAME_SHAPE = {
  movesPerSide: 40,
  inputTokensPerMove: 1800,
  outputTokensPerMove: 350,
  /** Thinking per move varies a lot (Claude Haiku 0 to 1k on a middlegame move, DeepSeek V4 Flash 6.6k). */
  reasoningTokensPerMove: 3000,
};

export function estimateGameCostUsd(m: Pick<CatalogModel, "promptPrice" | "completionPrice" | "reasoning">): number {
  const out = GAME_SHAPE.outputTokensPerMove + (m.reasoning ? GAME_SHAPE.reasoningTokensPerMove : 0);
  return GAME_SHAPE.movesPerSide * (GAME_SHAPE.inputTokensPerMove * m.promptPrice + out * m.completionPrice);
}

/** "$0.60", "$0.06", "<$0.01", and `zero` ("Free" for a price, "$0.00" for money spent). */
export function formatUsd(usd: number, zero = "Free"): string {
  if (usd <= 0) return zero;
  if (usd < 0.01) return "<$0.01";
  if (usd < 10) return `$${usd.toFixed(2)}`;
  return `$${Math.round(usd)}`;
}

/** Average seconds per move a model has taken in this browser's finished games, or null. */
export function averageMoveSeconds(modelId: string, matches: MatchRecord[]): number | null {
  const samples: number[] = [];
  for (const m of matches) {
    if (m.whiteModelId === modelId && m.whiteAvgLatencyMs > 0) samples.push(m.whiteAvgLatencyMs);
    if (m.blackModelId === modelId && m.blackAvgLatencyMs > 0) samples.push(m.blackAvgLatencyMs);
  }
  if (samples.length === 0) return null;
  return samples.reduce((a, b) => a + b, 0) / samples.length / 1000;
}
