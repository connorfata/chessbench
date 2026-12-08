import { NextResponse } from "next/server";
import { DEFAULT_MODEL_PRESETS } from "@/lib/providers";
import type { OpenRouterModel } from "@/lib/types";

export const revalidate = 3600;

/**
 * Presets plus OpenRouter's live catalogue (public, no key needed), newest first,
 * so the New match pickers always offer current models.
 */
export async function GET() {
  let openrouter: OpenRouterModel[] = [];
  try {
    const res = await fetch("https://openrouter.ai/api/v1/models", {
      next: { revalidate: 3600 },
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        data?: Array<{
          id: string;
          name?: string;
          created?: number;
          architecture?: { output_modalities?: string[] };
        }>;
      };
      openrouter = (data.data ?? [])
        // Chess needs a text answer: drop image/audio generators and free-tier duplicates.
        .filter((m) => typeof m.id === "string" && !m.id.includes(":"))
        .filter((m) => {
          const out = m.architecture?.output_modalities;
          return !out || (out.includes("text") && !out.includes("image") && !out.includes("audio"));
        })
        .map((m) => ({ id: m.id, name: m.name ?? m.id, created: m.created ?? 0 }))
        .sort((a, b) => b.created - a.created);
    }
  } catch {
    // Offline or OpenRouter down: the presets still work.
  }

  return NextResponse.json({ models: DEFAULT_MODEL_PRESETS, openrouter });
}
