import { z } from "zod";

export const ProviderIdSchema = z.enum([
  "openrouter",
  "openai",
  "anthropic",
  "gemini",
  "ollama",
]);

export type ProviderId = z.infer<typeof ProviderIdSchema>;

export const PieceColorSchema = z.enum(["w", "b"]);
export type PieceColor = z.infer<typeof PieceColorSchema>;

export const GameStatusSchema = z.enum([
  "active",
  "checkmate",
  "stalemate",
  "draw_repetition",
  "draw_insufficient",
  "draw_fifty_move",
  "draw_move_limit",
  /** A side's 5-minute clock ran out. Decided client-side by the match clock. */
  "time_forfeit",
]);
export type GameStatus = z.infer<typeof GameStatusSchema>;

export const MoveRequestSchema = z.object({
  fen: z.string().min(10, "Valid FEN is required"),
  pgn: z.string().optional().default(""),
  provider: ProviderIdSchema,
  model: z.string().min(1, "Model identifier is required"),
  apiKey: z.string().optional(),
  baseUrl: z.string().url().optional(),
  skillMarkdown: z.string().optional(),
  /** Left unset, each model samples at its own default; forcing it near 0 made every game the same. */
  temperature: z.number().min(0).max(1.5).optional(),
  /** The client passes the mover's remaining clock, so this can be short late in a game. */
  timeoutMs: z.number().min(1000).max(300000).optional().default(60000),
  /** The move the model gave on its previous try, when it wasn't legal. Added to the re-ask prompt. */
  rejectedMove: z.string().max(40).optional(),
  /** Both clocks when the turn started, in ms, so the model can play the clock as well as the board. */
  clocks: z.object({ self: z.number().min(0), opponent: z.number().min(0) }).optional(),
  /** Answer as newline-delimited JSON events (reasoning and answer text as they arrive, then the result). */
  stream: z.boolean().optional().default(false),
});

export type MoveRequest = z.infer<typeof MoveRequestSchema>;

export interface AppliedMoveDetail {
  san: string;
  uci: string;
  from: string;
  to: string;
  piece: string;
  captured?: string;
  promotion?: string;
  flags: string;
  /** Squares along the move path including origin & destination (e.g. ["c1","d2","e3"]) for 3D glow highlights */
  pathSquares: string[];
}

export interface CapturedPieces {
  /** White pieces that have been captured (rest on left/white side of tabletop) */
  white: string[];
  /** Black pieces that have been captured (rest on right/black side of tabletop) */
  black: string[];
}

export interface MoveTelemetry {
  provider: ProviderId;
  model: string;
  latencyMs: number;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
}

export interface MoveResponse {
  move: AppliedMoveDetail;
  thought: string;
  /** The model weighing its candidates before it picked. */
  analysis: string;
  nextFen: string;
  nextPgn: string;
  turn: PieceColor;
  status: GameStatus;
  winner: PieceColor | "draw" | null;
  inCheck: boolean;
  capturedPieces: CapturedPieces;
  legalMoveCount: number;
  telemetry: MoveTelemetry;
}

/** Body of a 422 from /api/move: the model answered, but not with a legal move. The client re-asks while its clock runs. */
export interface IllegalMoveResponse {
  error: string;
  rejectedMove: string;
  telemetry: MoveTelemetry;
}

export interface ModelPreset {
  id: string;
  label: string;
  shortName: string;
  provider: ProviderId;
  modelId: string;
  costPer1MInputUsd: number;
  costPer1MOutputUsd: number;
}

export interface SkillPreset {
  id: string;
  name: string;
  filename: string;
  content: string;
}

export interface MatchRecord {
  id: string;
  createdAt: string;
  whiteModelId: string;
  blackModelId: string;
  whiteLabel: string;
  blackLabel: string;
  skillName: string;
  /** The book opening the game started from (older records have none). */
  openingId?: string;
  openingName?: string;
  result: "1-0" | "0-1" | "1/2-1/2";
  status: GameStatus;
  plies: number;
  pgn: string;
  whiteAvgLatencyMs: number;
  blackAvgLatencyMs: number;
  whiteAcpl?: number;
  blackAcpl?: number;
  totalCostUsd: number;
}

export interface LeaderboardEntry {
  modelId: string;
  label: string;
  elo: number;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  avgAcpl: number | null;
  avgLatencyMs: number;
}

/**
 * One line of a streamed /api/move answer. `reasoning` is the model's own thinking
 * (reasoning models only); `content` is raw answer text, JSON whose `analysis`
 * streams first. `result` carries what the plain endpoint would have returned.
 */
export type MoveStreamEvent =
  | { type: "reasoning"; text: string }
  | { type: "content"; text: string }
  | { type: "result"; status: number; body: MoveResponse | IllegalMoveResponse | { error: string } };
