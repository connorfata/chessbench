import fs from "fs/promises";
import path from "path";
import type { PieceColor, SkillPreset } from "./types";

const SKILLS_DIR = path.join(process.cwd(), "skills");
const DEFAULT_SKILL_FILENAME = "default-chess-skill.md";

let cachedDefaultSkill: string | null = null;

export async function getDefaultSkillMarkdown(): Promise<string> {
  if (cachedDefaultSkill) return cachedDefaultSkill;
  const fullPath = path.join(SKILLS_DIR, DEFAULT_SKILL_FILENAME);
  const content = await fs.readFile(fullPath, "utf8");
  cachedDefaultSkill = content;
  return content;
}

export async function listSkillPresets(): Promise<SkillPreset[]> {
  try {
    const entries = await fs.readdir(SKILLS_DIR);
    const mdFiles = entries.filter((f) => f.endsWith(".md")).sort();
    const presets: SkillPreset[] = [];

    for (const filename of mdFiles) {
      const content = await fs.readFile(path.join(SKILLS_DIR, filename), "utf8");
      const id = filename.replace(/\.md$/, "");
      const titleMatch = content.match(/^#\s+(.+)$/m);
      const name = titleMatch ? titleMatch[1].trim() : id;
      presets.push({ id, name, filename, content });
    }

    return presets;
  } catch {
    return [];
  }
}

export function buildTurnPrompt(params: {
  fen: string;
  pgn: string;
  ascii: string;
  turn: PieceColor;
  legalMoves: string[];
}): string {
  const colorLabel = params.turn === "w" ? "White" : "Black";
  const history = params.pgn.trim().length > 0 ? params.pgn.trim() : "(Opening position — no moves played yet)";

  return [
    `You are playing as **${colorLabel}**. It is your turn to move.`,
    "",
    `FEN: ${params.fen}`,
    `PGN History: ${history}`,
    "",
    "Board:",
    params.ascii,
    "",
    `Legal Moves (${params.legalMoves.length}):`,
    JSON.stringify(params.legalMoves),
    "",
    `Select the strongest move strictly from the Legal Moves list above and return JSON: {"move": "<SAN>", "thought": "<1-2 concise sentences>"}.`,
  ].join("\n");
}
