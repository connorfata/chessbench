"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import { CornerButtons, GameOver, Leaderboard, Moves, NewMatch, PlayerLabel } from "@/components/Hud";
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

const Scene = dynamic(() => import("@/components/board/Scene"), { ssr: false });

type Overlay = "new" | "leaderboard" | "moves" | null;

export default function HomePage() {
  const [apiKey, setApiKey] = useState("");
  const [picks, setPicks] = useState<{ white?: Pick; black?: Pick }>({});
  const [overlay, setOverlay] = useState<Overlay>("new");
  const [hydrated, setHydrated] = useState(false);
  const { state, start, stop } = useMatch(apiKey);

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

  const lastOf = (color: "w" | "b") => [...state.moves].reverse().find((m) => m.color === color) ?? null;

  const begin = (white: Pick, black: Pick, key: string) => {
    saveOpenRouterKey(key);
    savePicks(white, black);
    setApiKey(key);
    setPicks({ white, black });
    setOverlay(null);
    start(white, black);
  };

  return (
    <main>
      <Scene fen={state.fen} lastMove={state.lastMove} captured={state.captured} />

      <PlayerLabel side="b" place="top" state={state} lastOwnMove={lastOf("b")} />
      <PlayerLabel side="w" place="bottom" state={state} lastOwnMove={lastOf("w")} />
      <CornerButtons onStats={() => setOverlay("leaderboard")} onMenu={() => setOverlay("moves")} />

      {hydrated && overlay === "new" && (
        <NewMatch
          initialWhite={picks.white ?? null}
          initialBlack={picks.black ?? null}
          initialKey={apiKey}
          error={state.error}
          onStart={begin}
          onClose={state.phase === "idle" && state.moves.length === 0 ? undefined : () => setOverlay(null)}
        />
      )}
      {overlay === "leaderboard" && <Leaderboard entries={leaderboard} onClose={() => setOverlay(null)} />}
      {overlay === "moves" && (
        <Moves
          moves={state.moves}
          pgn={state.pgn}
          onClose={() => setOverlay(null)}
          onNewMatch={() => {
            if (state.phase === "playing") stop();
            setOverlay("new");
          }}
        />
      )}
      {state.phase === "over" && overlay === null && (
        <GameOver
          state={state}
          // Every pairing plays both colors: the rematch swaps sides.
          onRematch={() => state.white && state.black && begin(state.black, state.white, apiKey)}
          onLeaderboard={() => setOverlay("leaderboard")}
        />
      )}
    </main>
  );
}
