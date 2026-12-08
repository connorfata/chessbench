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
  type MoveRequest,
  type MoveResponse,
  type MoveStreamEvent,
} from "@/lib/types";

export const runtime = "nodejs";

/**
 * One model turn, one attempt. If the model answers with something that isn't a
 * legal move, this returns 422 with the rejected move and the client asks again
 * (passing `rejectedMove`) while that side's clock keeps running. Retrying here
 * instead would hide the re-ask from the UI and from the clock.
 *
 * With `stream: true` the answer is newline-delimited JSON: the model's reasoning and
 * answer text as they are written, then one `result` event with the status and body
 * this endpoint would otherwise have returned.
 */
export async function POST(request: Request) {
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
  if (!input.stream) {
    const { status, body } = await playTurn(input);
    return NextResponse.json(body, { status });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: MoveStreamEvent) => {
        try {
          controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
        } catch {
          // The client went away (its clock ran out); finish quietly.
        }
      };
      const { status, body } = await playTurn(input, (d) => {
        if (d.reasoning) send({ type: "reasoning", text: d.reasoning });
        if (d.content) send({ type: "content", text: d.content });
      });
      send({ type: "result", status, body } as MoveStreamEvent);
      try {
        controller.close();
      } catch {
        // already closed
      }
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
    },
  });
}

type TurnOutcome = { status: number; body: MoveResponse | IllegalMoveResponse | { error: string } };

async function playTurn(
  input: MoveRequest,
  onDelta?: (d: { reasoning?: string; content?: string }) => void
): Promise<TurnOutcome> {
  const startedAt = Date.now();
  let chess;
  try {
    chess = loadChessPosition(input.fen, input.pgn);
  } catch (err) {
    return { status: 400, body: { error: `Invalid FEN/PGN: ${(err as Error).message}` } };
  }

  const currentStatus = evaluateGameStatus(chess);
  if (currentStatus.status !== "active") {
    return { status: 409, body: { error: `Game is already finished (${currentStatus.status}).` } };
  }

  const legalMoves = chess.moves();
  if (legalMoves.length === 0) {
    return { status: 409, body: { error: "No legal moves available in this position." } };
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
    clocks: input.clocks,
  });

  const userPrompt = input.rejectedMove
    ? [
        turnPrompt,
        "",
        `Note: your last answer "${input.rejectedMove}" is not in the Legal Moves list. Choose an EXACT string from: ${JSON.stringify(legalMoves)}.`,
      ].join("\n")
    : turnPrompt;

  const resolvedApiKey =
    input.apiKey?.trim() ||
    (input.provider === "openrouter" ? process.env.OPENROUTER_API_KEY : undefined);

  let result;
  try {
    result = await requestModelMove({
      provider: input.provider,
      model: input.model,
      apiKey: resolvedApiKey,
      baseUrl: input.baseUrl,
      systemPrompt,
      userPrompt,
      legalMoves,
      temperature: input.temperature,
      timeoutMs: input.timeoutMs,
      reason: true,
      onDelta,
    });
  } catch (err) {
    return { status: 502, body: { error: (err as Error).message || "Provider request failed." } };
  }

  const telemetry = {
    provider: input.provider,
    model: input.model,
    latencyMs: Date.now() - startedAt,
    inputTokens: result.inputTokens,
    outputTokens: result.outputTokens,
    // OpenRouter reports the real charge; otherwise price the tokens from the presets.
    estimatedCostUsd:
      result.costUsd ??
      estimateCostUsd(input.provider, input.model, result.inputTokens, result.outputTokens),
  };

  const resolved = resolveLegalMove(result.rawMove, chess);
  if (!resolved) {
    const body: IllegalMoveResponse = {
      error: `"${result.rawMove}" is not a legal move.`,
      rejectedMove: result.rawMove.slice(0, 40),
      telemetry,
    };
    return { status: 422, body };
  }

  const applied = applyLegalMove(input.fen, input.pgn, resolved.san);

  const response: MoveResponse = {
    move: applied.move,
    thought: result.thought,
    analysis: result.analysis,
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

  return { status: 200, body: response };
}
