import { describe, expect, it } from "vitest";
import { estimateGameCostUsd, formatUsd, isNewModel, toCatalog, type RawModel } from "@/lib/catalog";
import { labOf } from "@/lib/labs";
import { isFinished, mentionedMoves, moveSegments, partialJsonString, toBubbles } from "@/lib/thinking";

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

describe("toBubbles", () => {
  it("makes one bubble per sentence and keeps a sentence in progress last", () => {
    expect(toBubbles("Bishop's back on b3. I could castle, O-O. Or d6 fir")).toEqual([
      "Bishop's back on b3.",
      "I could castle, O-O.",
      "Or d6 fir",
    ]);
  });
  it("doesn't split on move numbers or a black move's dots", () => {
    expect(toBubbles("After 7. Bb3 the bishop eyes f7. Then 7... d6 holds e5.")).toEqual([
      "After 7. Bb3 the bishop eyes f7.",
      "Then 7... d6 holds e5.",
    ]);
  });
  it("is empty for no text, and knows when a bubble is finished", () => {
    expect(toBubbles("  ")).toEqual([]);
    expect(isFinished("Castle now.")).toBe(true);
    expect(isFinished("Or d6 fir")).toBe(false);
  });
});

describe("moveSegments", () => {
  it("sets moves in notation and marks the ones being weighed", () => {
    expect(moveSegments("I could castle, O-O, or play d6 to hold e5.", ["d6", "O-O"])).toEqual([
      { text: "I could castle, ", kind: "text" },
      { text: "O-O", kind: "candidate" },
      { text: ", or play ", kind: "text" },
      { text: "d6", kind: "candidate" },
      { text: " to hold e5.", kind: "text" },
    ]);
  });
  it("leaves bare squares as text unless they're candidates", () => {
    expect(moveSegments("Nf3 hits e5.")).toEqual([
      { text: "Nf3", kind: "move" },
      { text: " hits e5.", kind: "text" },
    ]);
  });
});

describe("mentionedMoves and square lists", () => {
  it("ignores squares listed as places", () => {
    expect(mentionedMoves("Nf3 defends e5 and d4, h4, g5. So d4 it is", ["d4", "h4", "g4"])).toEqual(["d4"]);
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

describe("toCatalog", () => {
  const m = (id: string, extra: Partial<RawModel> = {}): RawModel => ({ id, name: `Lab: ${id}`, created: 1, ...extra });
  const ids = (raw: RawModel[]) => toCatalog(raw).map((x) => x.id);

  it("keeps every model that answers in text, including text + image and free-only launches", () => {
    expect(
      ids([
        m("a/chat"),
        m("g/omni", { architecture: { output_modalities: ["text", "image"] } }),
        m("n/launch:free"),
        m("x/painter", { architecture: { output_modalities: ["image"] } }),
      ])
    ).toEqual(["a/chat", "g/omni", "n/launch:free"]);
  });
  it("drops image/audio/utility models even when they also emit text", () => {
    expect(
      ids([
        m("google/gemini-3-pro", { name: "Google: Gemini 3 Pro" }),
        m("google/nano-banana-3", { name: "Google: Nano Banana 3", architecture: { output_modalities: ["text", "image"] } }),
        m("openai/gpt-5-image", { name: "OpenAI: GPT-5 Image", architecture: { output_modalities: ["text", "image"] } }),
        m("google/lyria-3-pro", { name: "Google: Lyria 3 Pro", architecture: { output_modalities: ["text", "audio"] } }),
      ])
    ).toEqual(["google/gemini-3-pro"]);
  });
  it("drops aliases, routers, batch and variants of a listed base model", () => {
    expect(
      ids([m("q/base"), m("q/base:free"), m("q/base:tee"), m("q/only:batch"), m("~q/latest"), m("openrouter/auto"), m("openrouter/fusion")])
    ).toEqual(["q/base"]);
  });
  it("keeps OpenRouter's unnamed preview models", () => {
    expect(ids([m("openrouter/quasar-alpha")])).toEqual(["openrouter/quasar-alpha"]);
  });
  it("sorts newest first, labels without the lab prefix, flags this week's models", () => {
    const now = Date.UTC(2026, 11, 8) / 1000;
    const cat = toCatalog([m("a/old", { created: now - 30 * 86400 }), m("a/new", { created: now - 3600, name: "Anthropic: Claude Next" })]);
    expect(cat.map((x) => x.id)).toEqual(["a/new", "a/old"]);
    expect(cat[0].label).toBe("Claude Next");
    expect(isNewModel(cat[0], now * 1000)).toBe(true);
    expect(isNewModel(cat[1], now * 1000)).toBe(false);
  });
});
