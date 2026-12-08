import type { LeaderboardEntry, MatchRecord } from "./types";

export const INITIAL_ELO = 1500;

export function getKFactor(gamesPlayed: number): number {
  return gamesPlayed < 20 ? 32 : 16;
}

export function calculateExpectedScore(ratingA: number, ratingB: number): number {
  return 1 / (1 + Math.pow(10, (ratingB - ratingA) / 400));
}

export function calculateEloUpdate(
  ratingA: number,
  ratingB: number,
  scoreA: 1 | 0.5 | 0,
  gamesA: number,
  gamesB: number
): { nextRatingA: number; nextRatingB: number } {
  const expectedA = calculateExpectedScore(ratingA, ratingB);
  const expectedB = 1 - expectedA;
  const scoreB = 1 - scoreA;

  const nextRatingA = Math.round(ratingA + getKFactor(gamesA) * (scoreA - expectedA));
  const nextRatingB = Math.round(ratingB + getKFactor(gamesB) * (scoreB - expectedB));

  return { nextRatingA, nextRatingB };
}

interface InternalStats {
  modelId: string;
  label: string;
  elo: number;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  acplSum: number;
  acplCount: number;
  latencySum: number;
}

/**
 * Aggregates completed head-to-head matches into an Elo-sorted leaderboard.
 */
export function buildLeaderboard(matches: MatchRecord[]): LeaderboardEntry[] {
  const ordered = [...matches].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );

  const table = new Map<string, InternalStats>();

  const ensure = (modelId: string, label: string): InternalStats => {
    const existing = table.get(modelId);
    if (existing) return existing;
    const created: InternalStats = {
      modelId,
      label,
      elo: INITIAL_ELO,
      games: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      acplSum: 0,
      acplCount: 0,
      latencySum: 0,
    };
    table.set(modelId, created);
    return created;
  };

  for (const match of ordered) {
    const white = ensure(match.whiteModelId, match.whiteLabel);
    const black = ensure(match.blackModelId, match.blackLabel);

    const whiteScore: 1 | 0.5 | 0 =
      match.result === "1-0" ? 1 : match.result === "1/2-1/2" ? 0.5 : 0;

    const { nextRatingA, nextRatingB } = calculateEloUpdate(
      white.elo,
      black.elo,
      whiteScore,
      white.games,
      black.games
    );

    white.elo = nextRatingA;
    black.elo = nextRatingB;
    white.games += 1;
    black.games += 1;

    if (whiteScore === 1) {
      white.wins += 1;
      black.losses += 1;
    } else if (whiteScore === 0) {
      white.losses += 1;
      black.wins += 1;
    } else {
      white.draws += 1;
      black.draws += 1;
    }

    white.latencySum += match.whiteAvgLatencyMs;
    black.latencySum += match.blackAvgLatencyMs;

    if (typeof match.whiteAcpl === "number") {
      white.acplSum += match.whiteAcpl;
      white.acplCount += 1;
    }
    if (typeof match.blackAcpl === "number") {
      black.acplSum += match.blackAcpl;
      black.acplCount += 1;
    }
  }

  return Array.from(table.values())
    .map((s) => ({
      modelId: s.modelId,
      label: s.label,
      elo: s.elo,
      games: s.games,
      wins: s.wins,
      draws: s.draws,
      losses: s.losses,
      avgAcpl: s.acplCount > 0 ? Math.round(s.acplSum / s.acplCount) : null,
      avgLatencyMs: s.games > 0 ? Math.round(s.latencySum / s.games) : 0,
    }))
    .sort((a, b) => b.elo - a.elo || b.wins - a.wins);
}
