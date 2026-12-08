import type { ModelPreset, ProviderId } from "./types";

export interface ProviderCallParams {
  provider: ProviderId;
  model: string;
  apiKey?: string;
  baseUrl?: string;
  systemPrompt: string;
  userPrompt: string;
  legalMoves: string[];
  temperature: number;
  timeoutMs: number;
}

export interface ProviderCallResult {
  rawMove: string;
  thought: string;
  inputTokens: number;
  outputTokens: number;
}

export const DEFAULT_MODEL_PRESETS: ModelPreset[] = [
  {
    id: "openrouter/google/gemini-2.5-pro",
    label: "Gemini 2.5 Pro",
    shortName: "GEMINI",
    provider: "openrouter",
    modelId: "google/gemini-2.5-pro",
    costPer1MInputUsd: 1.25,
    costPer1MOutputUsd: 10.0,
  },
  {
    id: "openrouter/anthropic/claude-sonnet-4",
    label: "Claude Sonnet 4",
    shortName: "CLAUDE",
    provider: "openrouter",
    modelId: "anthropic/claude-sonnet-4",
    costPer1MInputUsd: 3.0,
    costPer1MOutputUsd: 15.0,
  },
  {
    id: "openrouter/openai/gpt-4.1",
    label: "GPT-4.1",
    shortName: "GPT-4.1",
    provider: "openrouter",
    modelId: "openai/gpt-4.1",
    costPer1MInputUsd: 2.0,
    costPer1MOutputUsd: 8.0,
  },
  {
    id: "openrouter/deepseek/deepseek-r1",
    label: "DeepSeek R1",
    shortName: "DEEPSEEK",
    provider: "openrouter",
    modelId: "deepseek/deepseek-r1",
    costPer1MInputUsd: 0.55,
    costPer1MOutputUsd: 2.19,
  },
  {
    id: "openai/gpt-4.1",
    label: "GPT-4.1 (Direct OpenAI)",
    shortName: "GPT-4.1",
    provider: "openai",
    modelId: "gpt-4.1",
    costPer1MInputUsd: 2.0,
    costPer1MOutputUsd: 8.0,
  },
  {
    id: "anthropic/claude-sonnet-4-20250514",
    label: "Claude Sonnet 4 (Direct Anthropic)",
    shortName: "CLAUDE",
    provider: "anthropic",
    modelId: "claude-sonnet-4-20250514",
    costPer1MInputUsd: 3.0,
    costPer1MOutputUsd: 15.0,
  },
  {
    id: "gemini/gemini-2.5-pro",
    label: "Gemini 2.5 Pro (Direct Google)",
    shortName: "GEMINI",
    provider: "gemini",
    modelId: "gemini-2.5-pro",
    costPer1MInputUsd: 1.25,
    costPer1MOutputUsd: 10.0,
  },
  {
    id: "ollama/llama3.3",
    label: "Llama 3.3 (Local Ollama)",
    shortName: "LLAMA",
    provider: "ollama",
    modelId: "llama3.3",
    costPer1MInputUsd: 0,
    costPer1MOutputUsd: 0,
  },
];

export function estimateCostUsd(
  provider: ProviderId,
  model: string,
  inputTokens: number,
  outputTokens: number
): number {
  if (provider === "ollama") return 0;
  const preset = DEFAULT_MODEL_PRESETS.find(
    (p) => p.modelId === model || p.id === `${provider}/${model}`
  );
  if (!preset) return 0;
  const inCost = (inputTokens / 1_000_000) * preset.costPer1MInputUsd;
  const outCost = (outputTokens / 1_000_000) * preset.costPer1MOutputUsd;
  return Number((inCost + outCost).toFixed(6));
}

export function parseMoveJson(text: string): { move: string; thought: string } {
  const cleaned = text.trim();

  // Try direct JSON parse
  try {
    const parsed = JSON.parse(cleaned) as { move?: unknown; thought?: unknown };
    if (typeof parsed.move === "string") {
      return {
        move: parsed.move.trim(),
        thought: typeof parsed.thought === "string" ? parsed.thought.trim() : "",
      };
    }
  } catch {
    // Fall through to regex extraction
  }

  // Extract JSON object inside markdown code fences or prose
  const jsonBlockMatch = cleaned.match(/\{[\s\S]*?"move"\s*:\s*"[^"]+"[\s\S]*?\}/);
  if (jsonBlockMatch) {
    try {
      const parsed = JSON.parse(jsonBlockMatch[0]) as { move?: unknown; thought?: unknown };
      if (typeof parsed.move === "string") {
        return {
          move: parsed.move.trim(),
          thought: typeof parsed.thought === "string" ? parsed.thought.trim() : "",
        };
      }
    } catch {
      // Fall through
    }
  }

  // Last-resort regex for "move": "..."
  const moveMatch = cleaned.match(/"move"\s*:\s*"([^"]+)"/);
  const thoughtMatch = cleaned.match(/"thought"\s*:\s*"([^"]+)"/);
  if (moveMatch) {
    return {
      move: moveMatch[1].trim(),
      thought: thoughtMatch ? thoughtMatch[1].trim() : "",
    };
  }

  // If the model returned a bare move token
  const firstToken = cleaned.split(/\s+/)[0] ?? "";
  return { move: firstToken, thought: "" };
}

function buildMoveJsonSchema(legalMoves: string[]) {
  return {
    type: "object",
    additionalProperties: false,
    required: ["move", "thought"],
    properties: {
      move: {
        type: "string",
        enum: legalMoves,
        description: "Exact legal move in SAN chosen from the provided legalMoves list.",
      },
      thought: {
        type: "string",
        description: "1-2 concise sentences explaining the tactical or strategic idea.",
      },
    },
  };
}

async function callOpenAICompatible(
  endpoint: string,
  headers: Record<string, string>,
  params: ProviderCallParams,
  useStrictSchema: boolean
): Promise<ProviderCallResult> {
  const body: Record<string, unknown> = {
    model: params.model,
    temperature: params.temperature,
    messages: [
      { role: "system", content: params.systemPrompt },
      { role: "user", content: params.userPrompt },
    ],
    response_format: useStrictSchema
      ? {
          type: "json_schema",
          json_schema: {
            name: "chess_move",
            strict: true,
            schema: buildMoveJsonSchema(params.legalMoves),
          },
        }
      : { type: "json_object" },
  };

  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(params.timeoutMs),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    // Some OpenRouter models don't support strict json_schema; fall back to json_object once
    if (useStrictSchema && (res.status === 400 || res.status === 422)) {
      return callOpenAICompatible(endpoint, headers, params, false);
    }
    throw new Error(`Provider HTTP ${res.status}: ${errText.slice(0, 300)}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };

  const content = data.choices?.[0]?.message?.content ?? "";
  const { move, thought } = parseMoveJson(content);

  return {
    rawMove: move,
    thought,
    inputTokens: data.usage?.prompt_tokens ?? 0,
    outputTokens: data.usage?.completion_tokens ?? 0,
  };
}

async function callAnthropic(params: ProviderCallParams): Promise<ProviderCallResult> {
  if (!params.apiKey) {
    throw new Error("Anthropic API key is required.");
  }

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": params.apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: params.model,
      max_tokens: 512,
      temperature: params.temperature,
      system: params.systemPrompt,
      messages: [{ role: "user", content: params.userPrompt }],
      tools: [
        {
          name: "choose_chess_move",
          description: "Submit the chosen legal chess move and concise reasoning.",
          input_schema: buildMoveJsonSchema(params.legalMoves),
        },
      ],
      tool_choice: { type: "tool", name: "choose_chess_move" },
    }),
    signal: AbortSignal.timeout(params.timeoutMs),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Anthropic HTTP ${res.status}: ${errText.slice(0, 300)}`);
  }

  const data = (await res.json()) as {
    content?: Array<{ type: string; input?: { move?: string; thought?: string }; text?: string }>;
    usage?: { input_tokens?: number; output_tokens?: number };
  };

  const toolUse = data.content?.find((b) => b.type === "tool_use");
  if (toolUse?.input && typeof toolUse.input.move === "string") {
    return {
      rawMove: toolUse.input.move.trim(),
      thought: typeof toolUse.input.thought === "string" ? toolUse.input.thought.trim() : "",
      inputTokens: data.usage?.input_tokens ?? 0,
      outputTokens: data.usage?.output_tokens ?? 0,
    };
  }

  const textBlock = data.content?.find((b) => b.type === "text")?.text ?? "";
  const { move, thought } = parseMoveJson(textBlock);

  return {
    rawMove: move,
    thought,
    inputTokens: data.usage?.input_tokens ?? 0,
    outputTokens: data.usage?.output_tokens ?? 0,
  };
}

async function callGemini(params: ProviderCallParams): Promise<ProviderCallResult> {
  if (!params.apiKey) {
    throw new Error("Google Gemini API key is required.");
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    params.model
  )}:generateContent?key=${encodeURIComponent(params.apiKey)}`;

  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: params.systemPrompt }] },
      contents: [{ role: "user", parts: [{ text: params.userPrompt }] }],
      generationConfig: {
        temperature: params.temperature,
        responseMimeType: "application/json",
        responseSchema: {
          type: "OBJECT",
          required: ["move", "thought"],
          properties: {
            move: { type: "STRING", enum: params.legalMoves },
            thought: { type: "STRING" },
          },
        },
      },
    }),
    signal: AbortSignal.timeout(params.timeoutMs),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Gemini HTTP ${res.status}: ${errText.slice(0, 300)}`);
  }

  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
  };

  const text = data.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
  const { move, thought } = parseMoveJson(text);

  return {
    rawMove: move,
    thought,
    inputTokens: data.usageMetadata?.promptTokenCount ?? 0,
    outputTokens: data.usageMetadata?.candidatesTokenCount ?? 0,
  };
}

async function callOllama(params: ProviderCallParams): Promise<ProviderCallResult> {
  const base = (params.baseUrl || "http://localhost:11434").replace(/\/$/, "");
  const res = await fetch(`${base}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: params.model,
      stream: false,
      options: { temperature: params.temperature },
      format: buildMoveJsonSchema(params.legalMoves),
      messages: [
        { role: "system", content: params.systemPrompt },
        { role: "user", content: params.userPrompt },
      ],
    }),
    signal: AbortSignal.timeout(params.timeoutMs),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Ollama HTTP ${res.status}: ${errText.slice(0, 300)}`);
  }

  const data = (await res.json()) as {
    message?: { content?: string };
    prompt_eval_count?: number;
    eval_count?: number;
  };

  const { move, thought } = parseMoveJson(data.message?.content ?? "");
  return {
    rawMove: move,
    thought,
    inputTokens: data.prompt_eval_count ?? 0,
    outputTokens: data.eval_count ?? 0,
  };
}

/**
 * Dispatches a BYOK move request to the selected provider.
 * API keys are used strictly in-flight and never logged or persisted.
 */
export async function requestModelMove(
  params: ProviderCallParams
): Promise<ProviderCallResult> {
  switch (params.provider) {
    case "openrouter": {
      if (!params.apiKey) throw new Error("OpenRouter API key is required.");
      return callOpenAICompatible(
        "https://openrouter.ai/api/v1/chat/completions",
        {
          Authorization: `Bearer ${params.apiKey}`,
          "HTTP-Referer": "https://github.com/chessbench",
          "X-Title": "ChessBench",
        },
        params,
        true
      );
    }
    case "openai": {
      if (!params.apiKey) throw new Error("OpenAI API key is required.");
      const base = (params.baseUrl || "https://api.openai.com/v1").replace(/\/$/, "");
      return callOpenAICompatible(
        `${base}/chat/completions`,
        { Authorization: `Bearer ${params.apiKey}` },
        params,
        true
      );
    }
    case "anthropic":
      return callAnthropic(params);
    case "gemini":
      return callGemini(params);
    case "ollama":
      return callOllama(params);
  }
}
