/** "wp", "bk", …: colour then piece type. */
export type PieceKey = `${"w" | "b"}${"p" | "n" | "b" | "r" | "q" | "k"}`;

/** Squares to pieces, from the placement field of a FEN. */
export function parseBoard(fen: string): Map<string, PieceKey> {
  const out = new Map<string, PieceKey>();
  const rows = fen.split(" ")[0].split("/");
  rows.forEach((row, i) => {
    let f = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) {
        f += Number(ch);
        continue;
      }
      const color = ch === ch.toUpperCase() ? "w" : "b";
      out.set(String.fromCharCode(97 + f) + (8 - i), `${color}${ch.toLowerCase()}` as PieceKey);
      f++;
    }
  });
  return out;
}

export interface PiecePlan {
  /** Squares whose piece doesn't change. */
  stay: string[];
  /** Pieces that slide to a new square (the move, a castling rook). */
  moves: { from: string; to: string }[];
  /** Squares whose piece leaves the board (captured, or a pawn that promoted). */
  removed: string[];
  /** New pieces (a promotion, or the whole set on a fresh board). */
  added: { square: string; key: PieceKey }[];
}

const dist = (a: string, b: string) =>
  Math.abs(a.charCodeAt(0) - b.charCodeAt(0)) + Math.abs(Number(a[1]) - Number(b[1]));

/**
 * How to get from the pieces on the board to a new position with the fewest
 * changes. `hint` is the move just played, so its piece is the one that travels
 * even when another of the same kind is nearer.
 */
export function planPieces(
  current: Map<string, PieceKey>,
  target: Map<string, PieceKey>,
  hint: { from: string; to: string } | null
): PiecePlan {
  const stay: string[] = [];
  const fromLeft = new Map<string, PieceKey>();
  const toLeft = new Map<string, PieceKey>();
  for (const [sq, k] of current) {
    if (target.get(sq) === k) stay.push(sq);
    else fromLeft.set(sq, k);
  }
  for (const [sq, k] of target) if (current.get(sq) !== k) toLeft.set(sq, k);

  const moves: { from: string; to: string }[] = [];
  const pair = (from: string, to: string) => {
    moves.push({ from, to });
    fromLeft.delete(from);
    toLeft.delete(to);
  };

  if (hint && fromLeft.has(hint.from) && fromLeft.get(hint.from) === toLeft.get(hint.to)) {
    pair(hint.from, hint.to);
  }
  // Anything else that moved (a castling rook): nearest piece of the same kind.
  for (const [to, k] of [...toLeft]) {
    let best: string | null = null;
    for (const [from, fk] of fromLeft) {
      if (fk === k && (best === null || dist(from, to) < dist(best, to))) best = from;
    }
    if (best) pair(best, to);
  }

  return {
    stay,
    moves,
    removed: [...fromLeft.keys()],
    added: [...toLeft].map(([square, key]) => ({ square, key })),
  };
}
