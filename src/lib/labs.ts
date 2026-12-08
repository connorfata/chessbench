/** Who made a model, from its OpenRouter id ("anthropic/claude-…"), and the logo to show for it. */
export interface Lab {
  /** OpenRouter id prefix, or "other". */
  key: string;
  name: string;
  /** Path under /public, or null when we have no mark (the UI shows a monogram). */
  logo: string | null;
}

const LABS: Record<string, Omit<Lab, "key">> = {
  anthropic: { name: "Anthropic", logo: "/logos/claude.svg" },
  openai: { name: "OpenAI", logo: "/logos/openai.svg" },
  google: { name: "Google", logo: "/logos/gemini.svg" },
  "x-ai": { name: "xAI", logo: "/logos/grok.svg" },
  deepseek: { name: "DeepSeek", logo: "/logos/deepseek.svg" },
  qwen: { name: "Alibaba", logo: "/logos/qwen.svg" },
  "z-ai": { name: "Z.ai", logo: "/logos/zhipu.svg" },
  mistralai: { name: "Mistral", logo: "/logos/mistral.svg" },
  moonshotai: { name: "Moonshot", logo: "/logos/kimi.svg" },
  meta: { name: "Meta", logo: "/logos/meta.svg" },
  "meta-llama": { name: "Meta", logo: "/logos/meta.svg" },
  minimax: { name: "MiniMax", logo: "/logos/minimax.svg" },
  nvidia: { name: "NVIDIA", logo: "/logos/nvidia.svg" },
  amazon: { name: "Amazon", logo: "/logos/nova.svg" },
  cohere: { name: "Cohere", logo: "/logos/cohere.svg" },
  perplexity: { name: "Perplexity", logo: "/logos/perplexity.svg" },
  tencent: { name: "Tencent", logo: "/logos/tencent.svg" },
  baidu: { name: "Baidu", logo: "/logos/baidu.svg" },
  "bytedance-seed": { name: "ByteDance", logo: "/logos/bytedance.svg" },
  microsoft: { name: "Microsoft", logo: "/logos/microsoft.svg" },
  liquid: { name: "Liquid", logo: "/logos/liquid.svg" },
  inception: { name: "Inception", logo: "/logos/inception.svg" },
  ai21: { name: "AI21", logo: "/logos/ai21.svg" },
};

/** The labs worth a filter chip in the picker, in this order. */
export const FEATURED_LABS = ["anthropic", "openai", "google", "x-ai", "deepseek", "qwen", "mistralai", "moonshotai"];

export function labOf(modelId: string): Lab {
  const prefix = modelId.split("/")[0].replace(/^~/, "");
  const known = LABS[prefix];
  if (known) return { key: prefix === "meta-llama" ? "meta" : prefix, ...known };
  const name = prefix
    .split(/[-_]/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(" ");
  return { key: prefix || "other", name: name || "Other", logo: null };
}
