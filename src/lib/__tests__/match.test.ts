import { describe, expect, it } from "vitest";
import { buildLeaderboard } from "../elo";
import {
  CLOCK_MS,
  buildMatchRecord,
  formatClock,
  freshClocks,
  describeProviderError,
  isFatalProviderError,
  shortLabel,
  spend,
} from "../match";

describe("match clock", () => {
  it("starts both sides at five minutes", () => {
    expect(freshClocks()).toEqual({ w: CLOCK_MS, b: CLOCK_MS });
    expect(formatClock(CLOCK_MS)).toBe("5:00");
  });

  it("only charges the side that thought, and never goes below zero", () => {
    const after = spend(freshClocks(), "b", 61_500);
    expect(after.w).toBe(CLOCK_MS);
    expect(after.b).toBe(CLOCK_MS - 61_500);
    expect(spend(after, "b", 10 * CLOCK_MS).b).toBe(0);
  });

  it("rounds up so the display never reads 0:00 with time left", () => {
    expect(formatClock(400)).toBe("0:01");
    expect(formatClock(0)).toBe("0:00");
    expect(formatClock(247_100)).toBe("4:08");
  });
});

describe("time forfeit record", () => {
  it("scores a flag fall like any other loss on the leaderboard", () => {
    const record = buildMatchRecord({
      id: "m1",
      white: { id: "google/gemini", label: "Gemini" },
      black: { id: "anthropic/claude", label: "Claude" },
      skillName: "default-chess-skill",
      winner: "w",
      status: "time_forfeit",
      plies: 91,
      pgn: "1. e4 e5",
      totals: { w: { moves: 46, thinkMs: 230_000 }, b: { moves: 45, thinkMs: 300_000 } },
      costUsd: 0.4213,
    });
    expect(record.result).toBe("1-0");
    expect(record.blackAvgLatencyMs).toBe(Math.round(300_000 / 45));

    const board = buildLeaderboard([record]);
    expect(board[0]).toMatchObject({ modelId: "google/gemini", wins: 1, elo: 1516 });
    expect(board[1]).toMatchObject({ modelId: "anthropic/claude", losses: 1, elo: 1484 });
  });
});

describe("helpers", () => {
  it("drops the provider prefix from OpenRouter names", () => {
    expect(shortLabel("Anthropic: Claude Opus 4.5")).toBe("Claude Opus 4.5");
    expect(shortLabel("Llama 3.3")).toBe("Llama 3.3");
  });

  it("stops on auth errors but keeps retrying on rate limits", () => {
    expect(isFatalProviderError("Provider HTTP 401: invalid key")).toBe(true);
    expect(isFatalProviderError("Provider HTTP 402: insufficient credits")).toBe(true);
    expect(isFatalProviderError("Provider HTTP 429: slow down")).toBe(false);
    expect(isFatalProviderError("Provider HTTP 503: overloaded")).toBe(false);
  });
});

describe("provider errors", () => {
  it("stops the match when no provider can serve the model", () => {
    expect(isFatalProviderError("Provider HTTP 404: 0 endpoints out of 1 requested are available")).toBe(true);
    expect(isFatalProviderError("Provider HTTP 429: rate limited")).toBe(false);
    expect(isFatalProviderError("Provider HTTP 500: upstream")).toBe(false);
  });
  it("explains it in plain words", () => {
    expect(describeProviderError("Provider HTTP 404: ... matching your guardrail restrictions and data policy ...")).toMatch(/privacy settings/);
    expect(describeProviderError("Provider HTTP 404: No endpoints found")).toMatch(/no provider serving this model/);
    expect(describeProviderError("Provider HTTP 402: insufficient")).toMatch(/out of credits/);
    expect(describeProviderError("something else")).toBe("something else");
  });
});
