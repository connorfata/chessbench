import { partialJsonString } from "./thinking";
import type { ModelPreset, ProviderId } from "./types";

export interface ProviderCallParams {
  provider: ProviderId;
  model: string;
  apiKey?: string;
  baseUrl?: string;
  systemPrompt: string;
  userPrompt: string;
  legalMoves: string[];
  /** Unset means the provider's default. */
  temperature?: number;
  timeoutMs: number;
  /**
   * Let models that can reason think before answering, as much as they judge worth it.
   * Their own clock (the request timeout) is the only limit: there is no token cap.
   */
  reason?: boolean;
  /** When set, OpenAI-compatible providers stream: reasoning tokens and raw answer text arrive here as they are written. */
  onDelta?: (delta: { reasoning?: string; content?: string }) => void;
}

export interface ProviderCallResult {
  rawMove: string;
  thought: string;
  /** The model thinking out loud before it picks (the `analysis` field). */
  analysis: string;
  inputTokens: number;
  outputTokens: number;
  /** What the provider says the call cost, when it says (OpenRouter does). */
  costUsd?: number;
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

export function parseMoveJson(
  text: string,
  legalMoves?: string[]
): { move: string; thought: string; analysis: string } {
  const cleaned = text.trim();

  // Try direct JSON parse
  try {
    const parsed = JSON.parse(cleaned) as { move?: unknown; thought?: unknown; analysis?: unknown };
    if (typeof parsed.move === "string") {
      return {
        move: parsed.move.trim(),
        thought: typeof parsed.thought === "string" ? parsed.thought.trim() : "",
        analysis: typeof parsed.analysis === "string" ? parsed.analysis.trim() : "",
      };
    }
  } catch {
    // Fall through to regex extraction
  }

  // Extract JSON object inside markdown code fences or prose
  const jsonBlockMatch = cleaned.match(/\{[\s\S]*?"move"\s*:\s*"[^"]+"[\s\S]*?\}/);
  if (jsonBlockMatch) {
    try {
      const parsed = JSON.parse(jsonBlockMatch[0]) as { move?: unknown; thought?: unknown; analysis?: unknown };
      if (typeof parsed.move === "string") {
        return {
          move: parsed.move.trim(),
          thought: typeof parsed.thought === "string" ? parsed.thought.trim() : "",
          analysis: typeof parsed.analysis === "string" ? parsed.analysis.trim() : "",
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
      analysis: partialJsonString(cleaned, "analysis").trim(),
    };
  }

  // If a plain-text model answered in prose, check for an exact SAN move token at the end
  if (legalMoves && legalMoves.length > 0 && cleaned.length > 0) {
    const byLength = [...legalMoves].sort((a, b) => b.length - a.length);
    for (const san of byLength) {
      const escaped = san.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (new RegExp(`(^|[\\s\`"*:(])${escaped}([\\s\`"*.,;!?:)]|$)`).test(cleaned)) {
        return { move: san, thought: cleaned.slice(0, 180), analysis: "" };
      }
    }
  }

  // If the model returned a bare move token
  const firstToken = cleaned.split(/\s+/)[0] ?? "";
  return { move: firstToken, thought: "", analysis: "" };
}

function buildMoveJsonSchema(legalMoves: string[]) {
  return {
    type: "object",
    additionalProperties: false,
    // analysis comes first so it streams before the move is fixed.
    required: ["analysis", "move", "thought"],
    properties: {
      analysis: {
        type: "string",
        description: "Think out loud in 2-4 short sentences: what the position needs and the candidate moves you are weighing, by SAN.",
      },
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

/**
 * How the answer is constrained: a strict schema whose `move` enum is the legal
 * moves, plain JSON mode, or nothing (the prompt still asks for JSON). Models that
 * reject one get the next, so every model on OpenRouter can play.
 */
export type AnswerFormat = "strict" | "json" | "plain";

/** The format to retry with after a refusal of `format`, or null to give up. */
export function nextAnswerFormat(format: AnswerFormat, status: number, errText: string): AnswerFormat | null {
  // OpenRouter answers 404 "No endpoints found that support …" for unsupported parameters.
  const unsupported = status === 400 || status === 422 || (status === 404 && /support|parameter/i.test(errText));
  if (!unsupported) return null;
  return format === "strict" ? "json" : format === "json" ? "plain" : null;
}

function responseFormat(format: AnswerFormat, legalMoves: string[]) {
  if (format === "strict") {
    return {
      response_format: {
        type: "json_schema",
        json_schema: { name: "chess_move", strict: true, schema: buildMoveJsonSchema(legalMoves) },
      },
    };
  }
  return format === "json" ? { response_format: { type: "json_object" } } : {};
}

async function callOpenAICompatible(
  endpoint: string,
  headers: Record<string, string>,
  params: ProviderCallParams,
  format: AnswerFormat,
  isOpenRouter = false,
  opts: { maxTokens?: number; enableReasoning?: boolean; shrunk402?: boolean } = {}
): Promise<ProviderCallResult> {
  const stream = Boolean(params.onDelta);
  const maxTokens = opts.maxTokens ?? 4096;
  const enableReasoning = opts.enableReasoning ?? Boolean(isOpenRouter && params.reason);

  const body: Record<string, unknown> = {
    ...(stream ? { stream: true } : {}),
    // OpenRouter reports what each call cost; OpenAI only counts tokens.
    ...(isOpenRouter ? { usage: { include: true } } : stream ? { stream_options: { include_usage: true } } : {}),
    model: params.model,
    temperature: params.temperature,
    max_tokens: maxTokens,
    ...(enableReasoning ? { reasoning: { enabled: true } } : {}),
    messages: [
      { role: "system", content: params.systemPrompt },
      { role: "user", content: params.userPrompt },
    ],
    ...responseFormat(format, params.legalMoves),
  };

  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(params.timeoutMs),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    // If OpenRouter says our balance can afford fewer max_tokens, shrink and retry once.
    if (res.status === 402 && !opts.shrunk402) {
      const m = errText.match(/can only afford\s+(\d+)/i);
      const affordable = m ? Number(m[1]) : 0;
      if (affordable >= 256) {
        return callOpenAICompatible(endpoint, headers, params, format, isOpenRouter, {
          ...opts,
          maxTokens: Math.max(256, Math.min(maxTokens, affordable - 64)),
          shrunk402: true,
        });
      }
    }
    const next = nextAnswerFormat(format, res.status, errText);
    if (next) {
      return callOpenAICompatible(endpoint, headers, params, next, isOpenRouter, opts);
    }
    // Some models reject `reasoning: { enabled: true }` even in plain mode; retry once without it.
    if (enableReasoning && (res.status === 400 || res.status === 404 || res.status === 422)) {
      return callOpenAICompatible(endpoint, headers, params, "strict", isOpenRouter, {
        ...opts,
        enableReasoning: false,
      });
    }
    throw new Error(`Provider HTTP ${res.status}: ${errText.slice(0, 300)}`);
  }

  type Usage = { prompt_tokens?: number; completion_tokens?: number; cost?: number };
  let content = "";
  let reasoningAccum = "";
  let usage: Usage | undefined;

  if (stream && res.body) {
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let nl: number;
      while ((nl = buffer.indexOf("\n")) !== -1) {
        const line = buffer.slice(0, nl).trim();
        buffer = buffer.slice(nl + 1);
        // SSE: "data: {...}"; ": OPENROUTER PROCESSING" keep-alives start with ":".
        if (!line.startsWith("data:")) continue;
        const payload = line.slice(5).trim();
        if (payload === "[DONE]") continue;
        let chunk: {
          choices?: Array<{
            delta?: {
              content?: string | null;
              reasoning?: string | null;
              reasoning_content?: string | null;
            };
          }>;
          usage?: Usage;
          error?: { message?: string; code?: number };
        };
        try {
          chunk = JSON.parse(payload);
        } catch {
          continue;
        }
        if (chunk.error) throw new Error(`Provider HTTP ${chunk.error.code ?? 500}: ${chunk.error.message ?? "stream error"}`);
        const delta = chunk.choices?.[0]?.delta;
        const rText = delta?.reasoning ?? delta?.reasoning_content ?? null;
        if (rText) {
          reasoningAccum += rText;
          params.onDelta?.({ reasoning: rText });
        }
        if (delta?.content) {
          content += delta.content;
          params.onDelta?.({ content: delta.content });
        }
        if (chunk.usage) usage = chunk.usage;
      }
    }
  } else {
    const data = (await res.json()) as {
      choices?: Array<{
        message?: {
          content?: string;
          reasoning?: string;
          reasoning_content?: string;
        };
      }>;
      usage?: Usage;
    };
    content = data.choices?.[0]?.message?.content ?? "";
    reasoningAccum =
      data.choices?.[0]?.message?.reasoning ??
      data.choices?.[0]?.message?.reasoning_content ??
      "";
    usage = data.usage;
  }

  // If a reasoning model burned all max_tokens inside reasoning and returned empty content,
  // retry once without reasoning so it immediately outputs a move instead of 422-looping.
  if (!content.trim() && enableReasoning) {
    return callOpenAICompatible(endpoint, headers, params, format, isOpenRouter, {
      ...opts,
      enableReasoning: false,
    });
  }

  const { move, thought, analysis } = parseMoveJson(content, params.legalMoves);

  return {
    rawMove: move,
    thought,
    analysis: analysis || (reasoningAccum ? reasoningAccum.slice(-400).trim() : ""),
    inputTokens: usage?.prompt_tokens ?? 0,
    outputTokens: usage?.completion_tokens ?? 0,
    ...(typeof usage?.cost === "number" ? { costUsd: usage.cost } : {}),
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
      max_tokens: 1024,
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
    content?: Array<{ type: string; input?: { move?: string; thought?: string; analysis?: string }; text?: string }>;
    usage?: { input_tokens?: number; output_tokens?: number };
  };

  const toolUse = data.content?.find((b) => b.type === "tool_use");
  if (toolUse?.input && typeof toolUse.input.move === "string") {
    return {
      rawMove: toolUse.input.move.trim(),
      thought: typeof toolUse.input.thought === "string" ? toolUse.input.thought.trim() : "",
      analysis: typeof toolUse.input.analysis === "string" ? toolUse.input.analysis.trim() : "",
      inputTokens: data.usage?.input_tokens ?? 0,
      outputTokens: data.usage?.output_tokens ?? 0,
    };
  }

  const textBlock = data.content?.find((b) => b.type === "text")?.text ?? "";
  const { move, thought, analysis } = parseMoveJson(textBlock);

  return {
    rawMove: move,
    thought,
    analysis,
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
          required: ["analysis", "move", "thought"],
          propertyOrdering: ["analysis", "move", "thought"],
          properties: {
            analysis: { type: "STRING" },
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
  const { move, thought, analysis } = parseMoveJson(text);

  return {
    rawMove: move,
    thought,
    analysis,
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

  const { move, thought, analysis } = parseMoveJson(data.message?.content ?? "");
  return {
    rawMove: move,
    thought,
    analysis,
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
        "strict",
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
        "strict"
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
