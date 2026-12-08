import { Chess } from "chess.js";
import { describe, expect, it } from "vitest";
import { parseBoard, planPieces } from "@/components/board/reconcile";

const play = (fen: string, san: string) => {
  const c = new Chess(fen);
  const m = c.move(san);
  return { fen: c.fen(), from: m.from, to: m.to };
};

describe("planPieces", () => {
  it("sets up a fresh board as 32 new pieces", () => {
    const plan = planPieces(new Map(), parseBoard(new Chess().fen()), null);
    expect(plan.added).toHaveLength(32);
    expect(plan.moves).toHaveLength(0);
  });

  it("slides the moved piece and nothing else", () => {
    const start = new Chess().fen();
    const { fen, from, to } = play(start, "Nf3");
    const plan = planPieces(parseBoard(start), parseBoard(fen), { from, to });
    expect(plan.moves).toEqual([{ from: "g1", to: "f3" }]);
    expect(plan.removed).toEqual([]);
    expect(plan.added).toEqual([]);
    expect(plan.stay).toHaveLength(31);
  });

  it("removes the captured piece from the destination", () => {
    const before = "rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 2";
    const { fen, from, to } = play(before, "exd5");
    const plan = planPieces(parseBoard(before), parseBoard(fen), { from, to });
    expect(plan.moves).toEqual([{ from: "e4", to: "d5" }]);
    expect(plan.removed).toEqual(["d5"]);
  });

  it("moves the king and the rook when castling", () => {
    const before = "r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4";
    const { fen, from, to } = play(before, "O-O");
    const plan = planPieces(parseBoard(before), parseBoard(fen), { from, to });
    expect(plan.moves).toContainEqual({ from: "e1", to: "g1" });
    expect(plan.moves).toContainEqual({ from: "h1", to: "f1" });
    expect(plan.removed).toEqual([]);
  });

  it("takes the en passant pawn off its own square", () => {
    const before = "rnbqkbnr/ppp1p1pp/8/3pPp2/8/8/PPPP1PPP/RNBQKBNR w KQkq f6 0 3";
    const { fen, from, to } = play(before, "exf6");
    const plan = planPieces(parseBoard(before), parseBoard(fen), { from, to });
    expect(plan.moves).toEqual([{ from: "e5", to: "f6" }]);
    expect(plan.removed).toEqual(["f5"]);
  });

  it("swaps a promoting pawn for a queen", () => {
    const before = "8/4P3/8/8/8/8/k7/4K3 w - - 0 1";
    const { fen, from, to } = play(before, "e8=Q");
    const plan = planPieces(parseBoard(before), parseBoard(fen), { from, to });
    expect(plan.removed).toEqual(["e7"]);
    expect(plan.added).toEqual([{ square: "e8", key: "wq" }]);
  });

  it("moves the piece that was played, not the nearest twin", () => {
    const before = "4k3/8/8/8/8/8/8/R3K2R w - - 0 1";
    const { fen, from, to } = play(before, "Rad1");
    const plan = planPieces(parseBoard(before), parseBoard(fen), { from, to });
    expect(plan.moves).toEqual([{ from: "a1", to: "d1" }]);
  });
});
