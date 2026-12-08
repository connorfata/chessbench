import { NextResponse } from "next/server";
import { toCatalog, type CatalogModel, type RawModel } from "@/lib/catalog";
import { DEFAULT_MODEL_PRESETS } from "@/lib/providers";

// Fetched fresh on every request: a model OpenRouter adds is pickable the moment
// it's listed, so it can be put on the board straight away.
export const dynamic = "force-dynamic";

async function list(url: string, key?: string): Promise<RawModel[] | null> {
  try {
    const res = await fetch(url, {
      cache: "no-store",
      headers: key ? { Authorization: `Bearer ${key}` } : {},
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { data?: RawModel[] };
    return data.data ?? [];
  } catch {
    return null;
  }
}

/**
 * Every OpenRouter model that can play (see toCatalog), newest first. With a key
 * (the browser's, sent as x-openrouter-key, or .env.local's) the list is the
 * account's own: models its privacy settings block are left out and counted, since
 * they would fail on the first move.
 */
export async function GET(request: Request) {
  const key = request.headers.get("x-openrouter-key")?.trim() || process.env.OPENROUTER_API_KEY;
  const [everything, mine] = await Promise.all([
    list("https://openrouter.ai/api/v1/models"),
    key ? list("https://openrouter.ai/api/v1/models/user", key) : Promise.resolve(null),
  ]);

  const all: CatalogModel[] = toCatalog(everything ?? []);
  const catalog = mine ? toCatalog(mine) : all;
  const usable = new Set(catalog.map((m) => m.id));
  const hiddenBySettings = mine ? all.filter((m) => !usable.has(m.id)).length : 0;

  return NextResponse.json(
    {
      models: DEFAULT_MODEL_PRESETS,
      catalog,
      hiddenBySettings,
      hasLocalOpenRouterKey: Boolean(process.env.OPENROUTER_API_KEY),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
