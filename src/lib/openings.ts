import { applyLegalMove, computeCapturedPieces, STARTING_FEN } from "./chess-engine";
import type { AppliedMoveDetail, CapturedPieces } from "./types";

/*
 * The opening book. Every game starts a few moves into a real, balanced opening, so
 * two models don't replay the same game every time, and a rematch replays the same
 * opening with colours swapped so neither side keeps the easier half. Engine
 * tournaments (TCEC, CCRL) do the same.
 *
 * Every line has an even number of plies, so White's model always makes the first
 * move it is asked for.
 */

export interface Opening {
  /** Stable id, saved with the match. */
  id: string;
  name: string;
  /** SAN from the starting position. */
  moves: string[];
}

const line = (id: string, name: string, moves: string) => ({ id, name, moves: moves.split(" ") });

export const OPENINGS: Opening[] = [
  // 1. e4 e5
  line("ruy-lopez", "Ruy Lopez", "e4 e5 Nf3 Nc6 Bb5 a6"),
  line("ruy-lopez-berlin", "Ruy Lopez, Berlin Defence", "e4 e5 Nf3 Nc6 Bb5 Nf6"),
  line("italian", "Italian Game", "e4 e5 Nf3 Nc6 Bc4 Bc5"),
  line("two-knights", "Two Knights Defence", "e4 e5 Nf3 Nc6 Bc4 Nf6"),
  line("evans-gambit", "Evans Gambit", "e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4"),
  line("scotch", "Scotch Game", "e4 e5 Nf3 Nc6 d4 exd4"),
  line("four-knights", "Four Knights Game", "e4 e5 Nf3 Nc6 Nc3 Nf6"),
  line("petrov", "Petrov Defence", "e4 e5 Nf3 Nf6"),
  line("philidor", "Philidor Defence", "e4 e5 Nf3 d6"),
  line("vienna", "Vienna Game", "e4 e5 Nc3 Nf6"),
  line("kings-gambit", "King's Gambit Accepted", "e4 e5 f4 exf4"),
  // 1. e4, other replies
  line("sicilian-open", "Sicilian Defence, Open", "e4 c5 Nf3 d6 d4 cxd4"),
  line("sicilian-taimanov", "Sicilian Defence, Taimanov", "e4 c5 Nf3 e6 d4 cxd4"),
  line("sicilian-sveshnikov", "Sicilian Defence, Sveshnikov", "e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6"),
  line("sicilian-rossolimo", "Sicilian Defence, Rossolimo", "e4 c5 Nf3 Nc6 Bb5 g6"),
  line("sicilian-alapin", "Sicilian Defence, Alapin", "e4 c5 c3 Nf6"),
  line("sicilian-closed", "Sicilian Defence, Closed", "e4 c5 Nc3 Nc6"),
  line("french-classical", "French Defence, Classical", "e4 e6 d4 d5 Nc3 Nf6"),
  line("french-winawer", "French Defence, Winawer", "e4 e6 d4 d5 Nc3 Bb4"),
  line("french-advance", "French Defence, Advance", "e4 e6 d4 d5 e5 c5"),
  line("french-tarrasch", "French Defence, Tarrasch", "e4 e6 d4 d5 Nd2 c5"),
  line("caro-kann-classical", "Caro-Kann Defence, Classical", "e4 c6 d4 d5 Nc3 dxe4"),
  line("caro-kann-advance", "Caro-Kann Defence, Advance", "e4 c6 d4 d5 e5 Bf5"),
  line("caro-kann-two-knights", "Caro-Kann Defence, Two Knights", "e4 c6 Nc3 d5 Nf3 Bg4"),
  line("pirc", "Pirc Defence", "e4 d6 d4 Nf6 Nc3 g6"),
  line("modern", "Modern Defence", "e4 g6 d4 Bg7"),
  line("alekhine", "Alekhine Defence", "e4 Nf6 e5 Nd5"),
  line("scandinavian", "Scandinavian Defence", "e4 d5 exd5 Qxd5 Nc3 Qa5"),
  // 1. d4 d5
  line("qgd", "Queen's Gambit Declined", "d4 d5 c4 e6 Nc3 Nf6"),
  line("qgd-tarrasch", "Queen's Gambit Declined, Tarrasch", "d4 d5 c4 e6 Nc3 c5"),
  line("qga", "Queen's Gambit Accepted", "d4 d5 c4 dxc4 Nf3 Nf6"),
  line("slav", "Slav Defence", "d4 d5 c4 c6 Nf3 Nf6"),
  line("semi-slav", "Semi-Slav Defence", "d4 d5 c4 c6 Nf3 Nf6 Nc3 e6"),
  line("london", "London System", "d4 d5 Bf4 Nf6 e3 c5"),
  // 1. d4 Nf6
  line("nimzo-indian", "Nimzo-Indian Defence", "d4 Nf6 c4 e6 Nc3 Bb4"),
  line("queens-indian", "Queen's Indian Defence", "d4 Nf6 c4 e6 Nf3 b6"),
  line("bogo-indian", "Bogo-Indian Defence", "d4 Nf6 c4 e6 Nf3 Bb4+"),
  line("catalan", "Catalan Opening", "d4 Nf6 c4 e6 g3 d5 Bg2 Be7"),
  line("kings-indian", "King's Indian Defence", "d4 Nf6 c4 g6 Nc3 Bg7 e4 d6"),
  line("grunfeld", "Grünfeld Defence", "d4 Nf6 c4 g6 Nc3 d5"),
  line("benoni", "Modern Benoni", "d4 Nf6 c4 c5 d5 e6"),
  line("benko", "Benko Gambit", "d4 Nf6 c4 c5 d5 b5"),
  line("trompowsky", "Trompowsky Attack", "d4 Nf6 Bg5 e6"),
  line("dutch", "Dutch Defence, Leningrad", "d4 f5 g3 Nf6 Bg2 g6"),
  // Flank openings
  line("english-symmetrical", "English Opening, Symmetrical", "c4 c5 Nc3 Nc6 g3 g6"),
  line("english-reversed-sicilian", "English Opening, Reversed Sicilian", "c4 e5 Nc3 Nf6"),
  line("reti", "Réti Opening", "Nf3 d5 c4 e6"),
  line("kings-indian-attack", "King's Indian Attack", "Nf3 d5 g3 Nf6 Bg2 c6"),
  line("bird", "Bird's Opening", "f4 d5 Nf3 Nf6"),
  line("larsen", "Larsen's Opening", "b3 e5 Bb2 Nc6"),
];

export const openingById = (id: string | undefined) => OPENINGS.find((o) => o.id === id) ?? null;

/** A random opening, avoiding the ones given (say, the last few played) while any are left. */
export function pickOpening(avoid: Iterable<string> = [], random: () => number = Math.random): Opening {
  const skip = new Set(avoid);
  const pool = OPENINGS.filter((o) => !skip.has(o.id));
  const from = pool.length > 0 ? pool : OPENINGS;
  return from[Math.floor(random() * from.length)];
}

export interface BookPosition {
  fen: string;
  pgn: string;
  /** The book moves as played, so the board can show the last one and the move list all of them. */
  moves: AppliedMoveDetail[];
  captured: CapturedPieces;
}

/** Plays the opening from the starting position. Throws if a move isn't legal. */
export function playOpening(opening: Opening): BookPosition {
  let fen = STARTING_FEN;
  let pgn = "";
  const moves: AppliedMoveDetail[] = [];
  for (const san of opening.moves) {
    const next = applyLegalMove(fen, pgn, san);
    if (next.move.san !== san) throw new Error(`${opening.id}: "${san}" played as "${next.move.san}"`);
    fen = next.nextFen;
    pgn = next.nextPgn;
    moves.push(next.move);
  }
  return { fen, pgn, moves, captured: computeCapturedPieces(fen) };
}
