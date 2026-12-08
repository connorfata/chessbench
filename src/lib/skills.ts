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

/** 272000 → "4:32". */
function clockText(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

export function buildTurnPrompt(params: {
  fen: string;
  pgn: string;
  ascii: string;
  turn: PieceColor;
  legalMoves: string[];
  /** Remaining time in ms for the side to move and its opponent. */
  clocks?: { self: number; opponent: number };
}): string {
  const colorLabel = params.turn === "w" ? "White" : "Black";
  const history = params.pgn.trim().length > 0 ? params.pgn.trim() : "(Opening position — no moves played yet)";

  return [
    `You are playing as **${colorLabel}**. It is your turn to move.`,
    "",
    ...(params.clocks
      ? [
          `Your clock: ${clockText(params.clocks.self)} left. Opponent's clock: ${clockText(params.clocks.opponent)} left.`,
          "Your clock is running now, while you think and write this answer.",
          "",
        ]
      : []),
    `FEN: ${params.fen}`,
    `PGN History: ${history}`,
    "",
    "Board:",
    params.ascii,
    "",
    `Legal Moves (${params.legalMoves.length}):`,
    JSON.stringify(params.legalMoves),
    "",
    `Win the game: checkmate your opponent, or make them run out of time. You lose if you are checkmated or your clock reaches 0:00.`,
    `Choose a move strictly from the Legal Moves list above and return JSON: {"analysis": "<2-3 short spoken sentences, first person, under 15 words each, weighing your candidate moves in SAN>", "move": "<SAN>", "thought": "<one sentence: the idea behind your move>"}.`,
  ].join("\n");
}
