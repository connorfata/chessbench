import { NextResponse } from "next/server";
import { STARTING_FEN } from "@/lib/chess-engine";

export async function GET() {
  return NextResponse.json({
    status: "ok",
    service: "chessbench-backend",
    startingFen: STARTING_FEN,
  });
}
