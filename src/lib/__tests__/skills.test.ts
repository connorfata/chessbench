import { describe, expect, it } from "vitest";
import { buildTurnPrompt } from "@/lib/skills";

const base = { fen: "8/8/8/8/8/8/8/8 w - - 0 1", pgn: "", ascii: "", turn: "w" as const, legalMoves: ["e4"] };

describe("buildTurnPrompt", () => {
  it("tells the model both clocks and how it wins", () => {
    const p = buildTurnPrompt({ ...base, clocks: { self: 272_400, opponent: 9_900 } });
    expect(p).toContain("Your clock: 4:32 left. Opponent's clock: 0:09 left.");
    expect(p).toContain("checkmate your opponent, or make them run out of time");
  });
  it("leaves the clock line out when clocks aren't sent", () => {
    expect(buildTurnPrompt(base)).not.toContain("Your clock:");
  });
});
