import { NextResponse } from "next/server";
import type { CatalogModel } from "@/lib/catalog";
import { shortLabel } from "@/lib/match";
import { DEFAULT_MODEL_PRESETS } from "@/lib/providers";

export const revalidate = 3600;

interface RawModel {
  id: string;
  name?: string;
  created?: number;
  pricing?: { prompt?: string; completion?: string };
  supported_parameters?: string[];
  architecture?: { output_modalities?: string[] };
}

/**
 * Presets plus OpenRouter's live catalogue (public, no key needed), newest first,
 * with what the picker shows: price per token and whether the model reasons.
 */
export async function GET() {
  let catalog: CatalogModel[] = [];
  try {
    const res = await fetch("https://openrouter.ai/api/v1/models", {
      next: { revalidate: 3600 },
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) {
      const data = (await res.json()) as { data?: RawModel[] };
      catalog = (data.data ?? [])
        // Chess needs a text answer. Drop image/audio generators, ":free" duplicates,
        // "~" aliases and OpenRouter's own routers (which model plays isn't fixed).
        .filter((m) => typeof m.id === "string" && !m.id.includes(":") && !m.id.startsWith("~") && !m.id.startsWith("openrouter/"))
        .filter((m) => {
          const out = m.architecture?.output_modalities;
          return !out || (out.includes("text") && !out.includes("image") && !out.includes("audio"));
        })
        .map((m) => ({
          id: m.id,
          label: shortLabel(m.name ?? m.id),
          created: m.created ?? 0,
          promptPrice: Math.max(0, Number(m.pricing?.prompt ?? 0) || 0),
          completionPrice: Math.max(0, Number(m.pricing?.completion ?? 0) || 0),
          reasoning: (m.supported_parameters ?? []).includes("reasoning"),
        }))
        .sort((a, b) => b.created - a.created);
    }
  } catch {
    // Offline or OpenRouter down: the presets still work.
  }

  return NextResponse.json({
    models: DEFAULT_MODEL_PRESETS,
    catalog,
    hasLocalOpenRouterKey: Boolean(process.env.OPENROUTER_API_KEY),
  });
}
