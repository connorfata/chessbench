import { NextResponse } from "next/server";
import { getDefaultSkillMarkdown, listSkillPresets } from "@/lib/skills";

export const runtime = "nodejs";

export async function GET() {
  try {
    const [defaultSkill, presets] = await Promise.all([
      getDefaultSkillMarkdown(),
      listSkillPresets(),
    ]);

    return NextResponse.json({
      defaultFilename: "default-chess-skill.md",
      defaultSkill,
      presets,
    });
  } catch (err) {
    return NextResponse.json(
      { error: `Failed to load skill files: ${(err as Error).message}` },
      { status: 500 }
    );
  }
}
