"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { Reserve } from "@/components/board/TableScene";
import { Leaderboard, NewMatch } from "@/components/Hud";
import { MovesDrawer, PlayerSide, ResultDock, ReviewDock, TopBar, useCandidates, useConversation } from "@/components/Stage";
import { useMatch } from "@/components/useMatch";
import { buildLeaderboard } from "@/lib/elo";
import {
  loadMatches,
  loadOpenRouterKey,
  loadPicks,
  saveOpenRouterKey,
  savePicks,
  type Pick,
} from "@/lib/storage";

const TableScene = dynamic(() => import("@/components/board/TableScene"), { ssr: false });

type Overlay = "new" | "leaderboard" | null;

const NARROW = 860;
const EDGE = 40;
const DRAWER = 380;
const NONE: Reserve = { top: 0, right: 0, bottom: 0, left: 0 };

function useViewport() {
  const [size, setSize] = useState({ w: 1440, h: 900 });
  useEffect(() => {
    const on = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    on();
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return size;
}

/**
 * How wide each player column is and how much of the screen the UI covers, so the
 * board centres in what's left. Mirrors globals.css.
 */
function layoutFor(w: number, h: number, matchShown: boolean, drawerOpen: boolean): { reserve: Reserve; sideWidth: number } {
  if (w < NARROW) {
    if (drawerOpen) return { reserve: { ...NONE, bottom: Math.round(h * 0.7) }, sideWidth: 0 };
    return { reserve: matchShown ? { top: 150, right: 0, bottom: 190, left: 0 } : NONE, sideWidth: 0 };
  }
  const sideWidth = Math.round(Math.max(240, Math.min(330, (w - 680) / 2 - EDGE)));
  if (drawerOpen) return { reserve: { ...NONE, right: DRAWER + 32 }, sideWidth };
  if (!matchShown) return { reserve: NONE, sideWidth };
  // Leave a clear gap between the bubbles and the board's frame.
  const side = sideWidth + EDGE + 40;
  return { reserve: { top: 0, right: side, bottom: 0, left: side }, sideWidth };
}

export default function HomePage() {
  const [apiKey, setApiKey] = useState("");
  const [picks, setPicks] = useState<{ white?: Pick; black?: Pick }>({});
  const [overlay, setOverlay] = useState<Overlay>("new");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [review, setReview] = useState<number | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [sceneReady, setSceneReady] = useState(false);
  const { state, start, stop } = useMatch(apiKey);
  const candidates = useCandidates(state);
  const talk = useConversation(state);
  const matchShown = state.phase !== "idle" || state.moves.length > 0;
  const { w, h } = useViewport();
  const { reserve, sideWidth } = layoutFor(w, h, matchShown, drawerOpen);

  useEffect(() => {
    setApiKey(loadOpenRouterKey());
    setPicks(loadPicks());
    setHydrated(true);
  }, []);

  // A fatal provider error (bad key, no credits) drops back to New match with the message.
  useEffect(() => {
    if (state.error) setOverlay("new");
  }, [state.error]);

  const leaderboard = useMemo(
    () => (overlay === "leaderboard" ? buildLeaderboard(loadMatches()) : []),
    [overlay]
  );

  const begin = (white: Pick, black: Pick, key: string, openingId?: string) => {
    saveOpenRouterKey(key);
    savePicks(white, black);
    setApiKey(key);
    setPicks({ white, black });
    setOverlay(null);
    setDrawerOpen(false);
    setReview(null);
    start(white, black, key, openingId);
  };

  const newMatch = () => {
    if (state.phase === "playing") stop();
    setDrawerOpen(false);
    setReview(null);
    setOverlay("new");
  };

  // Tapping a move closes the drawer and shows the board and the bubbles at that point.
  const showMove = useCallback(
    (ply: number) => {
      setReview(Math.max(1, Math.min(state.moves.length, ply)));
      setDrawerOpen(false);
    },
    [state.moves.length]
  );
  const exitReview = useCallback(() => setReview(null), []);

  // The board shows the reviewed position, or the live one.
  const shown = review !== null ? state.moves[review - 1] : null;
  const dock = review !== null ? "review" : state.phase === "over" ? "result" : null;

  return (
    <main style={{ ["--dock" as string]: dock ? "76px" : "0px" }}>
      <div className={`scene-wrap ${sceneReady ? "in" : ""}`}>
        <TableScene
          fen={shown ? shown.fen : state.fen}
          lastMove={shown ? shown.move : state.lastMove}
          candidates={shown ? [] : candidates.squares}
          captured={shown ? shown.captured : state.captured}
          reserve={reserve}
          onReady={() => setSceneReady(true)}
        />
      </div>
      {!sceneReady && <div className="scene-loading">Setting up the board</div>}

      <TopBar
        state={state}
        drawerOpen={drawerOpen}
        onMoves={() => setDrawerOpen((o) => !o)}
        onLeaderboard={() => setOverlay("leaderboard")}
        onNewMatch={newMatch}
      />

      {matchShown && !drawerOpen && (
        <>
          <PlayerSide side="w" state={state} voice={talk.w} floor={talk.floor === "w"} review={review} candidates={candidates.sans} width={sideWidth} />
          <PlayerSide side="b" state={state} voice={talk.b} floor={talk.floor === "b"} review={review} candidates={candidates.sans} width={sideWidth} />
        </>
      )}

      {drawerOpen && <MovesDrawer state={state} review={review} onPick={showMove} onClose={() => setDrawerOpen(false)} />}

      {dock === "review" && review !== null && !drawerOpen && (
        <ReviewDock state={state} review={review} onStep={showMove} onExit={exitReview} />
      )}
      {dock === "result" && !drawerOpen && (
        <ResultDock
          state={state}
          // Every pairing plays both colours: the rematch replays the same opening with sides swapped.
          onRematch={() => state.white && state.black && begin(state.black, state.white, apiKey, state.opening?.id)}
          onNewMatch={newMatch}
        />
      )}

      {hydrated && overlay === "new" && (
        <NewMatch
          initialWhite={picks.white ?? null}
          initialBlack={picks.black ?? null}
          initialKey={apiKey}
          error={state.error}
          onStart={begin}
          onClose={() => setOverlay(null)}
        />
      )}
      {overlay === "leaderboard" && <Leaderboard entries={leaderboard} onClose={() => setOverlay(null)} />}
    </main>
  );
}
