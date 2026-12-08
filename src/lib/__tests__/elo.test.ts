import { describe, expect, it } from "vitest";
import { INITIAL_ELO, buildLeaderboard, calculateEloUpdate } from "../elo";
import type { MatchRecord } from "../types";

describe("elo", () => {
  it("updates equal ratings symmetrically on a win", () => {
    const { nextRatingA, nextRatingB } = calculateEloUpdate(1500, 1500, 1, 0, 0);
    expect(nextRatingA).toBe(1516);
    expect(nextRatingB).toBe(1484);
  });

  it("aggregates head-to-head matches into a sorted leaderboard", () => {
    const matches: MatchRecord[] = [
      {
        id: "m1",
        createdAt: "2026-12-08T10:00:00Z",
        whiteModelId: "gemini",
        blackModelId: "claude",
        whiteLabel: "Gemini 2.5 Pro",
        blackLabel: "Claude Sonnet 4",
        skillName: "default-chess-skill.md",
        result: "1-0",
        status: "checkmate",
        plies: 42,
        pgn: "1. e4 e5",
        whiteAvgLatencyMs: 1200,
        blackAvgLatencyMs: 1800,
        whiteAcpl: 22,
        blackAcpl: 34,
        totalCostUsd: 0.02,
      },
      {
        id: "m2",
        createdAt: "2026-12-08T11:00:00Z",
        whiteModelId: "claude",
        blackModelId: "gemini",
        whiteLabel: "Claude Sonnet 4",
        blackLabel: "Gemini 2.5 Pro",
        skillName: "default-chess-skill.md",
        result: "1/2-1/2",
        status: "stalemate",
        plies: 88,
        pgn: "1. d4 d5",
        whiteAvgLatencyMs: 1600,
        blackAvgLatencyMs: 1400,
        whiteAcpl: 28,
        blackAcpl: 26,
        totalCostUsd: 0.03,
      },
    ];

    const board = buildLeaderboard(matches);
    expect(board).toHaveLength(2);
    expect(board[0].modelId).toBe("gemini");
    expect(board[0].elo).toBeGreaterThan(INITIAL_ELO);
    expect(board[0].wins).toBe(1);
    expect(board[0].draws).toBe(1);
    expect(board[0].losses).toBe(0);
    expect(board[0].avgAcpl).toBe(24);
  });
});
