import { Chess } from "chess.js";
import { describe, expect, it } from "vitest";
import { OPENINGS, openingById, pickOpening, playOpening } from "../openings";

describe("opening book", () => {
  it("has about fifty openings with unique ids and names", () => {
    expect(OPENINGS.length).toBeGreaterThanOrEqual(45);
    expect(new Set(OPENINGS.map((o) => o.id)).size).toBe(OPENINGS.length);
    expect(new Set(OPENINGS.map((o) => o.name)).size).toBe(OPENINGS.length);
  });

  it.each(OPENINGS.map((o) => [o.id, o] as const))("%s is legal, 2-4 moves deep, and leaves White to move", (_id, o) => {
    const book = playOpening(o);
    expect(o.moves.length % 2).toBe(0);
    expect(o.moves.length).toBeGreaterThanOrEqual(4);
    expect(o.moves.length).toBeLessThanOrEqual(8);
    expect(book.moves.map((m) => m.san)).toEqual(o.moves);
    const chess = new Chess(book.fen);
    expect(chess.turn()).toBe("w");
    expect(chess.isGameOver()).toBe(false);
    // The PGN replays to the same position, so repetition and fifty-move rules see the book moves.
    const replay = new Chess();
    replay.loadPgn(book.pgn);
    expect(replay.fen()).toBe(book.fen);
  });

  it("covers the main first moves, not just 1. e4", () => {
    const firsts = new Set(OPENINGS.map((o) => o.moves[0]));
    for (const m of ["e4", "d4", "c4", "Nf3"]) expect(firsts.has(m)).toBe(true);
    expect(OPENINGS.filter((o) => o.moves[0] === "e4").length).toBeLessThan(OPENINGS.length * 0.6);
  });

  it("tracks pieces taken during the book", () => {
    const scotch = playOpening(openingById("scotch")!);
    expect(scotch.captured.white).toEqual(["p"]);
    expect(scotch.captured.black).toEqual([]);
  });

  it("picks at random and avoids recent openings while any are left", () => {
    expect(pickOpening([], () => 0).id).toBe(OPENINGS[0].id);
    expect(pickOpening([], () => 0.9999).id).toBe(OPENINGS[OPENINGS.length - 1].id);
    const allButLast = OPENINGS.slice(0, -1).map((o) => o.id);
    expect(pickOpening(allButLast, () => 0).id).toBe(OPENINGS[OPENINGS.length - 1].id);
    expect(OPENINGS.map((o) => o.id)).toContain(pickOpening(OPENINGS.map((o) => o.id)).id);
  });
});
