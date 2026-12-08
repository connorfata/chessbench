import { NextResponse } from "next/server";
import {
  applyLegalMove,
  evaluateGameStatus,
  loadChessPosition,
  resolveLegalMove,
} from "@/lib/chess-engine";
import { estimateCostUsd, requestModelMove } from "@/lib/providers";
import { buildTurnPrompt, getDefaultSkillMarkdown } from "@/lib/skills";
import { MoveRequestSchema, type MoveResponse } from "@/lib/types";

export const runtime = "nodejs";

const MAX_SILENT_CORRECTIONS = 2;

export async function POST(request: Request) {
  const startedAt = Date.now();

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 }
    );
  }

  const parsed = MoveRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid move request.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const input = parsed.data;

  // Validate position & ensure game is still active
  let chess;
  try {
    chess = loadChessPosition(input.fen, input.pgn);
  } catch (err) {
    return NextResponse.json(
      { error: `Invalid FEN/PGN: ${(err as Error).message}` },
      { status: 400 }
    );
  }

  const currentStatus = evaluateGameStatus(chess);
  if (currentStatus.status !== "active") {
    return NextResponse.json(
      { error: `Game is already finished (${currentStatus.status}).` },
      { status: 409 }
    );
  }

  const legalMoves = chess.moves();
  if (legalMoves.length === 0) {
    return NextResponse.json(
      { error: "No legal moves available in this position." },
      { status: 409 }
    );
  }

  const systemPrompt =
    input.skillMarkdown && input.skillMarkdown.trim().length > 0
      ? input.skillMarkdown.trim()
      : await getDefaultSkillMarkdown();

  const baseTurnPrompt = buildTurnPrompt({
    fen: chess.fen(),
    pgn: chess.pgn(),
    ascii: chess.ascii(),
    turn: chess.turn(),
    legalMoves,
  });

  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  let chosenSan: string | null = null;
  let chosenThought = "";
  let promptForAttempt = baseTurnPrompt;

  try {
    for (let attempt = 0; attempt <= MAX_SILENT_CORRECTIONS; attempt++) {
      const result = await requestModelMove({
        provider: input.provider,
        model: input.model,
        apiKey: input.apiKey,
        baseUrl: input.baseUrl,
        systemPrompt,
        userPrompt: promptForAttempt,
        legalMoves,
        temperature: input.temperature,
        timeoutMs: input.timeoutMs,
      });

      totalInputTokens += result.inputTokens;
      totalOutputTokens += result.outputTokens;

      const resolved = resolveLegalMove(result.rawMove, chess);
      if (resolved) {
        chosenSan = resolved.san;
        chosenThought = result.thought;
        break;
      }

      // Silent correction: keep the game legal-only without cluttering or forfeiting
      promptForAttempt = [
        baseTurnPrompt,
        "",
        `Note: "${result.rawMove}" is not in the Legal Moves list. Choose an EXACT string from: ${JSON.stringify(legalMoves)}.`,
      ].join("\n");
    }
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error).message || "Provider request failed." },
      { status: 502 }
    );
  }

  if (!chosenSan) {
    return NextResponse.json(
      {
        error:
          "Model failed to select a move from the provided legal moves list after silent correction.",
      },
      { status: 422 }
    );
  }

  const applied = applyLegalMove(input.fen, input.pgn, chosenSan);
  const latencyMs = Date.now() - startedAt;

  const response: MoveResponse = {
    move: applied.move,
    thought: chosenThought,
    nextFen: applied.nextFen,
    nextPgn: applied.nextPgn,
    turn: applied.turn,
    status: applied.status,
    winner: applied.winner,
    inCheck: applied.inCheck,
    capturedPieces: applied.capturedPieces,
    legalMoveCount: applied.legalMoveCount,
    telemetry: {
      provider: input.provider,
      model: input.model,
      latencyMs,
      inputTokens: totalInputTokens,
      outputTokens: totalOutputTokens,
      estimatedCostUsd: estimateCostUsd(
        input.provider,
        input.model,
        totalInputTokens,
        totalOutputTokens
      ),
    },
  };

  return NextResponse.json(response);
}
