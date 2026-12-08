import { NextResponse } from "next/server";
import {
  applyLegalMove,
  evaluateGameStatus,
  loadChessPosition,
  resolveLegalMove,
} from "@/lib/chess-engine";
import { estimateCostUsd, requestModelMove } from "@/lib/providers";
import { buildTurnPrompt, getDefaultSkillMarkdown } from "@/lib/skills";
import {
  MoveRequestSchema,
  type IllegalMoveResponse,
  type MoveResponse,
} from "@/lib/types";

export const runtime = "nodejs";

/**
 * One model turn, one attempt. If the model answers with something that isn't a
 * legal move, this returns 422 with the rejected move and the client asks again
 * (passing `rejectedMove`) while that side's clock keeps running. Retrying here
 * instead would hide the re-ask from the UI and from the clock.
 */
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

  const turnPrompt = buildTurnPrompt({
    fen: chess.fen(),
    pgn: chess.pgn(),
    ascii: chess.ascii(),
    turn: chess.turn(),
    legalMoves,
  });

  const userPrompt = input.rejectedMove
    ? [
        turnPrompt,
        "",
        `Note: your last answer "${input.rejectedMove}" is not in the Legal Moves list. Choose an EXACT string from: ${JSON.stringify(legalMoves)}.`,
      ].join("\n")
    : turnPrompt;

  let result;
  try {
    result = await requestModelMove({
      provider: input.provider,
      model: input.model,
      apiKey: input.apiKey,
      baseUrl: input.baseUrl,
      systemPrompt,
      userPrompt,
      legalMoves,
      temperature: input.temperature,
      timeoutMs: input.timeoutMs,
    });
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error).message || "Provider request failed." },
      { status: 502 }
    );
  }

  const telemetry = {
    provider: input.provider,
    model: input.model,
    latencyMs: Date.now() - startedAt,
    inputTokens: result.inputTokens,
    outputTokens: result.outputTokens,
    estimatedCostUsd: estimateCostUsd(
      input.provider,
      input.model,
      result.inputTokens,
      result.outputTokens
    ),
  };

  const resolved = resolveLegalMove(result.rawMove, chess);
  if (!resolved) {
    const body: IllegalMoveResponse = {
      error: `"${result.rawMove}" is not a legal move.`,
      rejectedMove: result.rawMove.slice(0, 40),
      telemetry,
    };
    return NextResponse.json(body, { status: 422 });
  }

  const applied = applyLegalMove(input.fen, input.pgn, resolved.san);

  const response: MoveResponse = {
    move: applied.move,
    thought: result.thought,
    nextFen: applied.nextFen,
    nextPgn: applied.nextPgn,
    turn: applied.turn,
    status: applied.status,
    winner: applied.winner,
    inCheck: applied.inCheck,
    capturedPieces: applied.capturedPieces,
    legalMoveCount: applied.legalMoveCount,
    telemetry,
  };

  return NextResponse.json(response);
}
