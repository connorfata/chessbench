import { describe, expect, it } from "vitest";
import { estimateCostUsd, parseMoveJson } from "../providers";

describe("providers", () => {
  it("parses direct JSON move payloads", () => {
    const res = parseMoveJson('{"move":"Be3","thought":"Reinforce d4."}');
    expect(res).toEqual({ move: "Be3", thought: "Reinforce d4.", analysis: "" });
  });

  it("extracts JSON wrapped in markdown code fences", () => {
    const res = parseMoveJson(
      'Here is my move:\n```json\n{"move": "Nf3", "thought": "Develop knight."}\n```'
    );
    expect(res).toEqual({ move: "Nf3", thought: "Develop knight.", analysis: "" });
  });

  it("estimates zero cost for local Ollama models", () => {
    expect(estimateCostUsd("ollama", "llama3.3", 5000, 1000)).toBe(0);
  });
});
