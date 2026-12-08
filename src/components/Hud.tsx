"use client";

import { useEffect, useMemo, useState } from "react";
import { CLOCK_MS, formatClock, shortLabel } from "@/lib/match";
import type { Pick } from "@/lib/storage";
import type { GameStatus, LeaderboardEntry, ModelPreset, OpenRouterModel, PieceColor } from "@/lib/types";
import type { MatchState, PlayedMove } from "./useMatch";

/* ---------- player label ---------- */

export function PlayerLabel({
  side,
  place,
  state,
  lastOwnMove,
}: {
  side: PieceColor;
  place: "top" | "bottom";
  state: MatchState;
  lastOwnMove: PlayedMove | null;
}) {
  const pick = side === "w" ? state.white : state.black;
  const toMove = state.phase === "playing" && state.turn === side;
  const now = useNow(toMove);
  const left = toMove ? state.clocks[side] - (now - state.turnStartedAt) : state.clocks[side];
  const retry = toMove && state.retry?.side === side ? state.retry : null;

  return (
    <div className={`player ${place}`}>
      <div className="player-row">
        <span className={`dot ${side}`} />
        <span className="name mono">
          {pick ? pick.label : side === "w" ? "White" : "Black"}
          <span className={`clock mono ${toMove ? "live" : ""} ${left < 30_000 && state.phase !== "idle" ? "low" : ""}`}>
            {formatClock(state.phase === "idle" ? CLOCK_MS : left)}
          </span>
        </span>
        {toMove && !retry && <span className="status">thinking…</span>}
        {retry && (
          <span className="status retry">
            retrying ·{" "}
            {retry.rejectedMove ? (
              <>
                <span className="mono">{retry.rejectedMove}</span> isn&apos;t legal here
              </>
            ) : (
              "no answer"
            )}
          </span>
        )}
      </div>
      {lastOwnMove && (
        <div className="thought">
          <span className="mono">{lastOwnMove.san}</span> {lastOwnMove.thought}
        </div>
      )}
    </div>
  );
}

/** Re-renders ~10×/s while `on`, so the side to move sees its clock run. */
function useNow(on: boolean) {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    if (!on) return;
    const id = setInterval(() => setNow(performance.now()), 100);
    return () => clearInterval(id);
  }, [on]);
  return on ? now : performance.now();
}

/* ---------- corner buttons ---------- */

export function CornerButtons({ onStats, onMenu }: { onStats: () => void; onMenu: () => void }) {
  return (
    <div className="corner">
      <button className="round" onClick={onStats} aria-label="Leaderboard">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#F2EDE4" strokeWidth="1.6" strokeLinecap="round">
          <path d="M4 20V10M10 20V4M16 20v-7" />
        </svg>
      </button>
      <button className="round" onClick={onMenu} aria-label="Moves">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="#F2EDE4">
          <circle cx="5" cy="12" r="1.8" />
          <circle cx="12" cy="12" r="1.8" />
          <circle cx="19" cy="12" r="1.8" />
        </svg>
      </button>
    </div>
  );
}

/* ---------- overlays ---------- */

function Overlay({ children, onClose }: { children: React.ReactNode; onClose?: () => void }) {
  useEffect(() => {
    if (!onClose) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      {children}
    </div>
  );
}

function Head({ title, onClose }: { title: string; onClose?: () => void }) {
  return (
    <div className="panel-head">
      <div className="title">{title}</div>
      {onClose && (
        <button className="close" onClick={onClose} aria-label="Close">
          ×
        </button>
      )}
    </div>
  );
}

const Chevron = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="rgb(242 237 228 / 50%)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M6 9l6 6 6-6" />
  </svg>
);

const VENDORS = ["anthropic", "openai", "google", "x-ai", "deepseek", "qwen", "moonshotai", "mistralai", "meta-llama"];

interface Choice {
  id: string;
  label: string;
}

/** Newest two text models per major vendor up top, everything else below. */
function useChoices(models: ModelPreset[], openrouter: OpenRouterModel[]) {
  return useMemo(() => {
    if (openrouter.length === 0) {
      const fallback = models.filter((m) => m.provider === "openrouter").map((m) => ({ id: m.modelId, label: m.label }));
      return { top: fallback, rest: [] as Choice[] };
    }
    const usable = openrouter.filter((m) => !/(:free|image|audio|tts|embed|vision-preview|guard)/i.test(m.id));
    const top: Choice[] = [];
    for (const v of VENDORS) {
      usable
        .filter((m) => m.id.startsWith(`${v}/`))
        .slice(0, 2)
        .forEach((m) => top.push({ id: m.id, label: shortLabel(m.name) }));
    }
    const topIds = new Set(top.map((c) => c.id));
    const rest = usable
      .filter((m) => !topIds.has(m.id))
      .map((m) => ({ id: m.id, label: shortLabel(m.name) }))
      .sort((a, b) => a.label.localeCompare(b.label));
    return { top, rest };
  }, [models, openrouter]);
}

function ModelSelect({
  side,
  value,
  onChange,
  top,
  rest,
}: {
  side: PieceColor;
  value: Pick | null;
  onChange: (p: Pick) => void;
  top: Choice[];
  rest: Choice[];
}) {
  const all = useMemo(() => [...top, ...rest], [top, rest]);
  return (
    <label className="select">
      <span className={`dot ${side}`} />
      <span className="value">{value?.label ?? "Choose a model"}</span>
      <Chevron />
      <select
        aria-label={side === "w" ? "White" : "Black"}
        value={value?.id ?? ""}
        onChange={(e) => {
          const c = all.find((x) => x.id === e.target.value);
          if (c) onChange({ id: c.id, label: c.label });
        }}
      >
        <option value="" disabled>
          Choose a model
        </option>
        <optgroup label="Latest">
          {top.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </optgroup>
        {rest.length > 0 && (
          <optgroup label="All models">
            {rest.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </optgroup>
        )}
      </select>
    </label>
  );
}

export function NewMatch({
  initialWhite,
  initialBlack,
  initialKey,
  error,
  onStart,
  onClose,
}: {
  initialWhite: Pick | null;
  initialBlack: Pick | null;
  initialKey: string;
  error: string | null;
  onStart: (white: Pick, black: Pick, key: string) => void;
  onClose?: () => void;
}) {
  const [catalogue, setCatalogue] = useState<{ models: ModelPreset[]; openrouter: OpenRouterModel[] }>({ models: [], openrouter: [] });
  const [white, setWhite] = useState<Pick | null>(initialWhite);
  const [black, setBlack] = useState<Pick | null>(initialBlack);
  const [key, setKey] = useState(initialKey);
  const { top, rest } = useChoices(catalogue.models, catalogue.openrouter);

  useEffect(() => {
    fetch("/api/models")
      .then((r) => r.json())
      .then((d) => setCatalogue({ models: d.models ?? [], openrouter: d.openrouter ?? [] }))
      .catch(() => {});
  }, []);

  // First visit: preselect two different strong models.
  useEffect(() => {
    if (top.length < 2) return;
    if (!white) setWhite(top.find((c) => c.id.startsWith("google/")) ?? top[0]);
    if (!black) setBlack(top.find((c) => c.id.startsWith("anthropic/")) ?? top[1]);
  }, [top, white, black]);

  const ready = !!white && !!black && key.trim().length > 10;

  return (
    <Overlay onClose={onClose}>
      <form
        className="panel"
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) onStart(white!, black!, key.trim());
        }}
      >
        <Head title="New match" onClose={onClose} />
        <div className="picks">
          <ModelSelect side="w" value={white} onChange={setWhite} top={top} rest={rest} />
          <ModelSelect side="b" value={black} onChange={setBlack} top={top} rest={rest} />
          <div className="timeline">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="rgb(242 237 228 / 55%)" strokeWidth="2" strokeLinecap="round">
              <circle cx="12" cy="13" r="8" />
              <path d="M12 9v4l2 2M10 2h4" />
            </svg>
            5 minutes each side
          </div>
        </div>
        <div className="field">
          <label className="label" htmlFor="or-key">
            OpenRouter key
          </label>
          <input
            id="or-key"
            className="input mono"
            type="password"
            autoComplete="off"
            spellCheck={false}
            placeholder="sk-or-v1-…"
            value={key}
            onChange={(e) => setKey(e.target.value)}
          />
          <div className="hint">Stays in your browser.</div>
        </div>
        {error && <div className="error">{error}</div>}
        <button className="btn primary" type="submit" disabled={!ready}>
          Start
        </button>
      </form>
    </Overlay>
  );
}

export function Leaderboard({ entries, onClose }: { entries: LeaderboardEntry[]; onClose: () => void }) {
  const games = entries.reduce((n, e) => n + e.games, 0) / 2;
  return (
    <Overlay onClose={onClose}>
      <div className="panel wide">
        <Head title="Leaderboard" onClose={onClose} />
        {entries.length === 0 ? (
          <div className="empty">No games yet. Finished matches land here, rated from 1500.</div>
        ) : (
          <>
            <div className="rows">
              {entries.map((e, i) => (
                <div className="row" key={e.modelId}>
                  <span className={`rank mono ${i === 0 ? "first" : ""}`}>{i + 1}</span>
                  <span className="model">{e.label}</span>
                  <span className="wdl mono">
                    {e.wins}–{e.draws}–{e.losses}
                  </span>
                  <span className="elo mono">{e.elo}</span>
                </div>
              ))}
            </div>
            <div className="hint">
              Wins–draws–losses over {games} {games === 1 ? "game" : "games"}.
            </div>
          </>
        )}
      </div>
    </Overlay>
  );
}

export function Moves({
  moves,
  pgn,
  onNewMatch,
  onClose,
}: {
  moves: PlayedMove[];
  pgn: string;
  onNewMatch: () => void;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const newest = [...moves].reverse();
  return (
    <Overlay onClose={onClose}>
      <div className="panel wide">
        <Head title="Moves" onClose={onClose} />
        {newest.length === 0 ? (
          <div className="empty">No moves yet.</div>
        ) : (
          <div className="rows scroll">
            {newest.map((m) => (
              <div className="row move-row" key={m.ply}>
                <span className="move-san mono">
                  <span className={`dot sm ${m.color}`} />
                  {Math.ceil(m.ply / 2)}
                  {m.color === "w" ? "." : "…"} {m.san}
                </span>
                <span className="move-why">{m.thought || "—"}</span>
              </div>
            ))}
          </div>
        )}
        <div style={{ display: "flex", gap: 20 }}>
          {pgn && (
            <button
              className="link"
              onClick={() => {
                void navigator.clipboard.writeText(pgn).then(() => {
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1400);
                });
              }}
            >
              {copied ? "Copied" : "Copy PGN"}
            </button>
          )}
          <button className="link" onClick={onNewMatch}>
            New match
          </button>
        </div>
      </div>
    </Overlay>
  );
}

const REASON: Record<GameStatus, string> = {
  active: "",
  checkmate: "Checkmate",
  stalemate: "Stalemate",
  draw_repetition: "Threefold repetition",
  draw_insufficient: "Insufficient material",
  draw_fifty_move: "Fifty-move rule",
  draw_move_limit: "Move limit reached",
  time_forfeit: "ran out of time",
};

export function GameOver({ state, onRematch, onLeaderboard }: { state: MatchState; onRematch: () => void; onLeaderboard: () => void }) {
  const r = state.result;
  if (!r || !state.white || !state.black) return null;
  const loser = r.winner === "w" ? state.black : state.white;
  const winnerPick = r.winner === "w" ? state.white : r.winner === "b" ? state.black : null;
  const why = r.status === "time_forfeit" ? `${loser.label} ${REASON.time_forfeit}` : REASON[r.status];
  const score = r.winner === "w" ? "1–0" : r.winner === "b" ? "0–1" : "½–½";
  const elo = r.winner === "draw" ? null : r.elo[r.winner];
  return (
    <Overlay>
      <div className="panel result">
        <div className="why mono">{why}</div>
        <div className="who">{winnerPick ? `${winnerPick.label} wins` : "Draw"}</div>
        <div className="meta mono">
          {score} · move {Math.max(1, Math.ceil(r.plies / 2))}
          {elo && (
            <>
              {" "}
              · Elo {elo.before} → {elo.after}
            </>
          )}
        </div>
        <div className="actions">
          <button className="btn primary small" onClick={onRematch}>
            Rematch
          </button>
          <button className="btn ghost small" onClick={onLeaderboard}>
            Leaderboard
          </button>
        </div>
      </div>
    </Overlay>
  );
}
