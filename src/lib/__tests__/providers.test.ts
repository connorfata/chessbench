import { describe, expect, it } from "vitest";
import { estimateCostUsd, nextAnswerFormat, parseMoveJson } from "../providers";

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

describe("nextAnswerFormat", () => {
  it("steps down strict schema → JSON mode → no format when a model refuses", () => {
    expect(nextAnswerFormat("strict", 400, "")).toBe("json");
    expect(nextAnswerFormat("json", 422, "")).toBe("plain");
    expect(nextAnswerFormat("plain", 400, "")).toBeNull();
  });
  it("treats OpenRouter's 'no endpoints support' 404 as unsupported", () => {
    expect(nextAnswerFormat("strict", 404, "No endpoints found that support the requested parameters")).toBe("json");
    expect(nextAnswerFormat("strict", 404, "Model not found")).toBeNull();
  });
  it("doesn't retry auth, credit or server errors", () => {
    for (const status of [401, 402, 403, 429, 500]) expect(nextAnswerFormat("strict", status, "")).toBeNull();
  });
});
