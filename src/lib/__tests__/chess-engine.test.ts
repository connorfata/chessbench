import { describe, expect, it } from "vitest";
import {
  STARTING_FEN,
  applyLegalMove,
  computeCapturedPieces,
  computePathSquares,
  getLegalMoveSans,
  loadChessPosition,
  resolveLegalMove,
} from "../chess-engine";

describe("chess-engine", () => {
  it("lists 20 legal moves from the starting position", () => {
    const moves = getLegalMoveSans(STARTING_FEN);
    expect(moves).toHaveLength(20);
    expect(moves).toContain("e4");
    expect(moves).toContain("Nf3");
  });

  it("computes diagonal path squares for sliding bishop moves (c1 -> e3)", () => {
    expect(computePathSquares("c1", "e3", "b")).toEqual(["c1", "d2", "e3"]);
    expect(computePathSquares("a1", "a5", "r")).toEqual(["a1", "a2", "a3", "a4", "a5"]);
    // Knights jump directly
    expect(computePathSquares("g1", "f3", "n")).toEqual(["g1", "f3"]);
  });

  it("resolves SAN, case-insensitive SAN, and UCI strictly against legal moves", () => {
    const chess = loadChessPosition(STARTING_FEN);
    expect(resolveLegalMove("Nf3", chess)?.san).toBe("Nf3");
    expect(resolveLegalMove("nf3", chess)?.san).toBe("Nf3");
    expect(resolveLegalMove("g1f3", chess)?.san).toBe("Nf3");
    // Illegal move must return null
    expect(resolveLegalMove("Ke4", chess)).toBeNull();
    expect(resolveLegalMove("e5", chess)).toBeNull();
  });

  it("tracks captured pieces accurately after a capture", () => {
    // 1. e4 d5 2. exd5
    let state = applyLegalMove(STARTING_FEN, "", "e4");
    state = applyLegalMove(state.nextFen, state.nextPgn, "d5");
    state = applyLegalMove(state.nextFen, state.nextPgn, "exd5");

    expect(state.move.captured).toBe("p");
    expect(state.capturedPieces.black).toEqual(["p"]);
    expect(state.capturedPieces.white).toEqual([]);
  });

  it("detects checkmate cleanly (Fool's Mate)", () => {
    let state = applyLegalMove(STARTING_FEN, "", "f3");
    state = applyLegalMove(state.nextFen, state.nextPgn, "e5");
    state = applyLegalMove(state.nextFen, state.nextPgn, "g4");
    state = applyLegalMove(state.nextFen, state.nextPgn, "Qh4#");

    expect(state.status).toBe("checkmate");
    expect(state.winner).toBe("b");
    expect(state.inCheck).toBe(true);
    expect(state.move.pathSquares).toEqual(["d8", "e7", "f6", "g5", "h4"]);
  });
});
