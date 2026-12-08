import { describe, expect, it } from "vitest";
import { estimateGameCostUsd, formatUsd } from "@/lib/catalog";
import { labOf } from "@/lib/labs";
import { mentionedMoves, partialJsonString, tailParagraphs } from "@/lib/thinking";

describe("partialJsonString", () => {
  it("reads a value that is still being written", () => {
    expect(partialJsonString('{"analysis": "Be3 backs up d4, but', "analysis")).toBe("Be3 backs up d4, but");
  });
  it("stops at the closing quote and decodes escapes", () => {
    expect(partialJsonString('{"analysis":"say \\"hi\\"\\nnow","move":"e4"}', "analysis")).toBe('say "hi"\nnow');
  });
  it("is empty before the key arrives and survives a cut-off escape", () => {
    expect(partialJsonString('{"anal', "analysis")).toBe("");
    expect(partialJsonString('{"analysis":"a\\', "analysis")).toBe("a");
  });
});

describe("mentionedMoves", () => {
  const legal = ["Nxc3", "f5", "Ndf6", "Nef6", "Qe7", "e5", "O-O", "Bxh2+"];

  it("finds legal moves in the order they were last mentioned", () => {
    expect(mentionedMoves("Nxc3 releases tension. f5 holds e4. Back to Nxc3?", legal)).toEqual(["f5", "Nxc3"]);
  });
  it("ignores a bare square used as a place", () => {
    expect(mentionedMoves("my knight on e5 is strong, so Qe7", legal)).toEqual(["Qe7"]);
  });
  it("ignores moves that aren't legal and strips check marks", () => {
    expect(mentionedMoves("Nf9?? no. Bxh2+! wins", legal)).toEqual(["Bxh2+"]);
  });
  it("does not guess between two knights", () => {
    expect(mentionedMoves("Nf6 develops", legal)).toEqual([]);
    expect(mentionedMoves("Qe7 then O-O", legal)).toEqual(["Qe7", "O-O"]);
  });
  it("resolves a short knight move when only one knight can go there", () => {
    expect(mentionedMoves("Nc3 is a capture here", ["Nxc3", "e5"])).toEqual(["Nxc3"]);
    expect(mentionedMoves("Nxc3 is a capture here", ["Nbxc3", "e5"])).toEqual(["Nbxc3"]);
  });
  it("keeps only the newest few", () => {
    expect(mentionedMoves("Nxc3 f5 Qe7 e5 O-O", legal, 3)).toEqual(["Qe7", "e5", "O-O"]);
  });
});

describe("tailParagraphs", () => {
  it("keeps the newest text within the budget", () => {
    const out = tailParagraphs("First idea.\n\nSecond idea.\n\nThird idea is the one.", 30);
    expect(out[out.length - 1]).toBe("Third idea is the one.");
    expect(out.join(" ").length).toBeLessThanOrEqual(40);
  });
});

describe("catalog helpers", () => {
  it("prices a reasoning model's game higher than the same model without reasoning", () => {
    const base = { promptPrice: 3e-6, completionPrice: 15e-6 };
    expect(estimateGameCostUsd({ ...base, reasoning: true })).toBeGreaterThan(estimateGameCostUsd({ ...base, reasoning: false }));
  });
  it("formats money for people", () => {
    expect(formatUsd(0)).toBe("Free");
    expect(formatUsd(0.004)).toBe("<$0.01");
    expect(formatUsd(0.6)).toBe("$0.60");
  });
  it("names labs and finds their logos", () => {
    expect(labOf("anthropic/claude-fable-5.2")).toEqual({ key: "anthropic", name: "Anthropic", logo: "/logos/claude.svg" });
    expect(labOf("meta-llama/llama-4").key).toBe("meta");
    expect(labOf("sakana/foo")).toEqual({ key: "sakana", name: "Sakana", logo: null });
  });
});
