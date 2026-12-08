import { NextResponse } from "next/server";
import { DEFAULT_MODEL_PRESETS } from "@/lib/providers";

export async function GET() {
  return NextResponse.json({
    models: DEFAULT_MODEL_PRESETS,
  });
}
