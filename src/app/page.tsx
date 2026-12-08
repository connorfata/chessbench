"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import type { Reserve } from "@/components/board/TableScene";
import { Leaderboard, MatchPanel, Moves, NewMatch, Wordmark, useCandidates } from "@/components/Hud";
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

type Overlay = "new" | "leaderboard" | "moves" | null;

/** Space the match panel takes, so the board centres in what's left. Mirrors globals.css. */
function useReserve(panelShown: boolean): Reserve {
  const [size, setSize] = useState({ w: 1440, h: 900 });
  useEffect(() => {
    const on = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    on();
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  if (!panelShown) return { right: 0, bottom: 0 };
  if (size.w >= 860) return { right: 376 + 24 * 2, bottom: 0 };
  return { right: 0, bottom: Math.round(Math.min(size.h * 0.56, 560)) };
}

export default function HomePage() {
  const [apiKey, setApiKey] = useState("");
  const [picks, setPicks] = useState<{ white?: Pick; black?: Pick }>({});
  const [overlay, setOverlay] = useState<Overlay>("new");
  const [hydrated, setHydrated] = useState(false);
  const [sceneReady, setSceneReady] = useState(false);
  const { state, start, stop } = useMatch(apiKey);
  const candidates = useCandidates(state);
  const panelShown = state.phase !== "idle" || state.moves.length > 0;
  const reserve = useReserve(panelShown);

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

  const begin = (white: Pick, black: Pick, key: string) => {
    saveOpenRouterKey(key);
    savePicks(white, black);
    setApiKey(key);
    setPicks({ white, black });
    setOverlay(null);
    start(white, black, key);
  };

  const newMatch = () => {
    if (state.phase === "playing") stop();
    setOverlay("new");
  };

  return (
    <main>
      <div className={`scene-wrap ${sceneReady ? "in" : ""}`}>
        <TableScene
          fen={state.fen}
          lastMove={state.lastMove}
          candidates={candidates.squares}
          captured={state.captured}
          reserve={reserve}
          onReady={() => setSceneReady(true)}
        />
      </div>
      {!sceneReady && <div className="scene-loading">Setting up the board</div>}

      <Wordmark />

      {panelShown && (
        <MatchPanel
          state={state}
          candidates={candidates.sans}
          onMoves={() => setOverlay("moves")}
          onLeaderboard={() => setOverlay("leaderboard")}
          // Every pairing plays both colours: the rematch swaps sides.
          onRematch={() => state.white && state.black && begin(state.black, state.white, apiKey)}
          onNewMatch={newMatch}
        />
      )}

      {!panelShown && overlay === null && (
        <div className="idle-bar">
          <button className="pill" onClick={() => setOverlay("leaderboard")}>
            Leaderboard
          </button>
          <button className="pill primary-pill" onClick={() => setOverlay("new")}>
            New match
          </button>
        </div>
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
      {overlay === "moves" && <Moves state={state} onClose={() => setOverlay(null)} onNewMatch={newMatch} />}
    </main>
  );
}
