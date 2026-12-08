import { Chess, type Move } from "chess.js";
import type {
  AppliedMoveDetail,
  CapturedPieces,
  GameStatus,
  PieceColor,
} from "./types";

export const STARTING_FEN =
  "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

export const MAX_FULL_MOVES = 150;

const STARTING_COUNTS: Record<string, number> = {
  p: 8,
  n: 2,
  b: 2,
  r: 2,
  q: 1,
  k: 1,
};

const PIECE_ORDER = ["q", "r", "b", "n", "p"];

/**
 * Loads a Chess instance from PGN (when present and matching the current FEN)
 * or falls back directly to the FEN.
 */
export function loadChessPosition(fen: string, pgn?: string): Chess {
  if (pgn && pgn.trim().length > 0) {
    try {
      const fromPgn = new Chess();
      fromPgn.loadPgn(pgn);
      if (fromPgn.fen() === fen) {
        return fromPgn;
      }
    } catch {
      // Fall back to FEN if PGN couldn't be parsed
    }
  }
  return new Chess(fen);
}

/**
 * Returns the exact list of legal moves in SAN for a given FEN.
 */
export function getLegalMoveSans(fen: string): string[] {
  const chess = new Chess(fen);
  return chess.moves();
}

/**
 * Computes all board squares traversed by a move (inclusive of origin and destination)
 * so the 3D tabletop can illuminate the exact move path (e.g., c1 -> d2 -> e3).
 */
export function computePathSquares(
  from: string,
  to: string,
  piece: string
): string[] {
  const fromFile = from.charCodeAt(0) - 97;
  const fromRank = Number(from[1]);
  const toFile = to.charCodeAt(0) - 97;
  const toRank = Number(to[1]);

  const df = toFile - fromFile;
  const dr = toRank - fromRank;

  // Knights jump directly; only origin & destination glow
  if (piece === "n") {
    return [from, to];
  }

  const steps = Math.max(Math.abs(df), Math.abs(dr));
  if (steps <= 1) {
    return [from, to];
  }

  const stepF = Math.sign(df);
  const stepR = Math.sign(dr);
  const squares: string[] = [];

  for (let i = 0; i <= steps; i++) {
    const fileChar = String.fromCharCode(97 + fromFile + stepF * i);
    const rankNum = fromRank + stepR * i;
    squares.push(`${fileChar}${rankNum}`);
  }

  return squares;
}

/**
 * Computes captured pieces for both sides by diffing starting material
 * against pieces currently remaining on the board.
 */
export function computeCapturedPieces(fen: string): CapturedPieces {
  const chess = new Chess(fen);
  const board = chess.board();

  const remainingWhite: Record<string, number> = { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 };
  const remainingBlack: Record<string, number> = { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 };

  for (const row of board) {
    for (const cell of row) {
      if (!cell) continue;
      if (cell.color === "w") {
        remainingWhite[cell.type] = (remainingWhite[cell.type] ?? 0) + 1;
      } else {
        remainingBlack[cell.type] = (remainingBlack[cell.type] ?? 0) + 1;
      }
    }
  }

  const white: string[] = [];
  const black: string[] = [];

  for (const type of PIECE_ORDER) {
    const missingW = Math.max(0, STARTING_COUNTS[type] - (remainingWhite[type] ?? 0));
    const missingB = Math.max(0, STARTING_COUNTS[type] - (remainingBlack[type] ?? 0));
    for (let i = 0; i < missingW; i++) white.push(type);
    for (let i = 0; i < missingB; i++) black.push(type);
  }

  return { white, black };
}

function normalizeSan(raw: string): string {
  return raw
    .trim()
    .replace(/^["'`]+|["'`]+$/g, "")
    .replace(/^\d+\.+\s*/, "")
    .replace(/[+#?!]+$/g, "")
    .replace(/0-0-0/g, "O-O-O")
    .replace(/0-0/g, "O-O");
}

/**
 * Strictly resolves a raw move string (SAN or UCI) against ONLY the legal moves
 * available in the given position. Returns null if not a legal move.
 */
export function resolveLegalMove(rawMove: string, chess: Chess): Move | null {
  const trimmed = rawMove.trim().replace(/^["'`]+|["'`]+$/g, "");
  if (!trimmed) return null;

  const verboseMoves = chess.moves({ verbose: true });

  // 1. Exact SAN match
  const exact = verboseMoves.find((m) => m.san === trimmed);
  if (exact) return exact;

  // 2. Normalized SAN match (handles missing +, #, or 0-0 vs O-O)
  const norm = normalizeSan(trimmed);
  const normMatch = verboseMoves.find((m) => normalizeSan(m.san) === norm);
  if (normMatch) return normMatch;

  // 3. Case-insensitive SAN match (e.g. "nf3" -> "Nf3")
  const lower = norm.toLowerCase();
  const ciMatch = verboseMoves.find(
    (m) => normalizeSan(m.san).toLowerCase() === lower
  );
  if (ciMatch) return ciMatch;

  // 4. UCI match (e.g. "c1e3" or "e7e8q")
  const uciClean = trimmed.toLowerCase().replace(/[^a-h1-8qrbn]/g, "");
  if (uciClean.length === 4 || uciClean.length === 5) {
    const uciMatch = verboseMoves.find((m) => {
      const candidateUci = `${m.from}${m.to}${m.promotion ?? ""}`;
      return candidateUci === uciClean;
    });
    if (uciMatch) return uciMatch;
  }

  return null;
}

export function evaluateGameStatus(chess: Chess): {
  status: GameStatus;
  winner: PieceColor | "draw" | null;
} {
  if (chess.isCheckmate()) {
    const winner: PieceColor = chess.turn() === "w" ? "b" : "w";
    return { status: "checkmate", winner };
  }
  if (chess.isStalemate()) {
    return { status: "stalemate", winner: "draw" };
  }
  if (chess.isThreefoldRepetition()) {
    return { status: "draw_repetition", winner: "draw" };
  }
  if (chess.isInsufficientMaterial()) {
    return { status: "draw_insufficient", winner: "draw" };
  }
  if (chess.isDraw()) {
    return { status: "draw_fifty_move", winner: "draw" };
  }
  if (chess.moveNumber() > MAX_FULL_MOVES) {
    return { status: "draw_move_limit", winner: "draw" };
  }
  return { status: "active", winner: null };
}

/**
 * Applies a strictly legal move to the position and returns full next-state metadata
 * ready for the 3D tabletop UI.
 */
export function applyLegalMove(
  fen: string,
  pgn: string | undefined,
  rawMove: string
): {
  move: AppliedMoveDetail;
  nextFen: string;
  nextPgn: string;
  turn: PieceColor;
  status: GameStatus;
  winner: PieceColor | "draw" | null;
  inCheck: boolean;
  capturedPieces: CapturedPieces;
  legalMoveCount: number;
} {
  const chess = loadChessPosition(fen, pgn);
  const resolved = resolveLegalMove(rawMove, chess);

  if (!resolved) {
    throw new Error(`Move "${rawMove}" is not in the legal move list.`);
  }

  const executed = chess.move(resolved.san);
  const { status, winner } = evaluateGameStatus(chess);
  const nextFen = chess.fen();

  return {
    move: {
      san: executed.san,
      uci: `${executed.from}${executed.to}${executed.promotion ?? ""}`,
      from: executed.from,
      to: executed.to,
      piece: executed.piece,
      captured: executed.captured,
      promotion: executed.promotion,
      flags: executed.flags,
      pathSquares: computePathSquares(executed.from, executed.to, executed.piece),
    },
    nextFen,
    nextPgn: chess.pgn(),
    turn: chess.turn(),
    status,
    winner,
    inCheck: chess.inCheck(),
    capturedPieces: computeCapturedPieces(nextFen),
    legalMoveCount: chess.moves().length,
  };
}
