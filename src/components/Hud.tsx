"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { averageMoveSeconds, estimateGameCostUsd, formatUsd, isNewModel, type CatalogModel } from "@/lib/catalog";
import { FEATURED_LABS, labOf } from "@/lib/labs";
import { loadMatches, type Pick } from "@/lib/storage";
import type { LeaderboardEntry, ModelPreset, PieceColor } from "@/lib/types";

/* ---------- small pieces ---------- */

export function LabLogo({ modelId, size = 18, tile = 30 }: { modelId: string; size?: number; tile?: number | null }) {
  const lab = labOf(modelId);
  const mark = lab.logo ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={lab.logo} alt="" width={size} height={size} />
  ) : (
    <span className="monogram" style={{ fontSize: Math.round(size * 0.62) }}>
      {lab.name[0]}
    </span>
  );
  if (tile === null) return <span className="logo-bare" style={{ width: size, height: size }} title={lab.name}>{mark}</span>;
  return (
    <span className="logo-tile" style={{ width: tile, height: tile, borderRadius: Math.round(tile * 0.3) }} title={lab.name}>
      {mark}
    </span>
  );
}

const SideChip = ({ side }: { side: PieceColor }) => <span className={`side-chip ${side}`} />;

const sideName = (side: PieceColor) => (side === "w" ? "White" : "Black");

/** Re-renders ~10×/s while `on`, so running clocks tick. */
export function useNow(on: boolean) {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    if (!on) return;
    const id = setInterval(() => setNow(performance.now()), 100);
    return () => clearInterval(id);
  }, [on]);
  return on ? now : performance.now();
}

export function useEscape(handler?: () => void) {
  useEffect(() => {
    if (!handler) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && handler();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [handler]);
}

/* ---------- modals ---------- */

function Modal({ children, onClose, className = "" }: { children: React.ReactNode; onClose?: () => void; className?: string }) {
  useEscape(onClose);
  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className={`modal ${className}`} role="dialog" aria-modal>
        {children}
      </div>
    </div>
  );
}

function ModalHead({ title, sub, onClose }: { title: string; sub?: string; onClose?: () => void }) {
  return (
    <div className="modal-head">
      <div>
        <h2>{title}</h2>
        {sub && <p className="muted">{sub}</p>}
      </div>
      {onClose && (
        <button className="close" onClick={onClose} aria-label="Close">
          <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden>
            <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </button>
      )}
    </div>
  );
}

/* ---------- new match (P2) ---------- */

function presetsAsCatalog(presets: ModelPreset[]): CatalogModel[] {
  return presets
    .filter((p) => p.provider === "openrouter")
    .map((p) => ({
      id: p.modelId,
      label: p.label,
      created: 0,
      promptPrice: p.costPer1MInputUsd / 1e6,
      completionPrice: p.costPer1MOutputUsd / 1e6,
      reasoning: false,
    }));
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
  const [catalog, setCatalog] = useState<CatalogModel[]>([]);
  const [catalogLoaded, setCatalogLoaded] = useState(false);
  const [hasLocalKey, setHasLocalKey] = useState(false);
  const [hiddenBySettings, setHiddenBySettings] = useState(0);
  const [white, setWhite] = useState<Pick | null>(initialWhite);
  const [black, setBlack] = useState<Pick | null>(initialBlack);
  const [key, setKey] = useState(initialKey);
  const [editingKey, setEditingKey] = useState(false);
  const [picking, setPicking] = useState<PieceColor | null>(null);
  const matches = useMemo(() => loadMatches(), []);

  // With a key, the list is what this OpenRouter account can actually run.
  useEffect(() => {
    const controller = new AbortController();
    const saved = initialKey.trim();
    fetch("/api/models", {
      headers: saved ? { "x-openrouter-key": saved } : {},
      signal: controller.signal,
    })
      .then((r) => r.json())
      .then((d) => {
        const live: CatalogModel[] = d.catalog ?? [];
        setCatalog(live.length ? live : presetsAsCatalog(d.models ?? []));
        setHiddenBySettings(Number(d.hiddenBySettings) || 0);
        setHasLocalKey(Boolean(d.hasLocalOpenRouterKey));
        setCatalogLoaded(true);
      })
      .catch(() => {
        setCatalogLoaded(true);
      });
    return () => controller.abort();
  }, [initialKey]);

  // First visit: the newest Gemini against the newest Claude.
  useEffect(() => {
    if (catalog.length < 2) return;
    const newest = (prefix: string) => catalog.find((m) => m.id.startsWith(prefix));
    const asPick = (m?: CatalogModel) => (m ? { id: m.id, label: m.label } : null);
    if (!white) setWhite(asPick(newest("google/") ?? catalog[0]));
    if (!black) setBlack(asPick(newest("anthropic/") ?? catalog[1]));
  }, [catalog, white, black]);

  const byId = useMemo(() => new Map(catalog.map((m) => [m.id, m])), [catalog]);
  const costOf = (p: Pick | null) => {
    const m = p && byId.get(p.id);
    return m ? estimateGameCostUsd(m) : null;
  };
  const wCost = costOf(white);
  const bCost = costOf(black);
  const total = wCost !== null && bCost !== null ? wCost + bCost : null;

  const hasKey = key.trim().length > 10;
  const ready = !!white && !!black && (hasKey || hasLocalKey);
  const showKeyInput = editingKey || (!hasKey && !hasLocalKey);

  return (
    <Modal onClose={picking ? undefined : onClose} className="new-match">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) onStart(white!, black!, key.trim());
        }}
      >
        <ModalHead
          title="New match"
          sub="Two models, the same skill file, legal moves only. The clock runs while they think."
          onClose={onClose}
        />

        <div className="slots">
          <ModelSlot side="w" pick={white} model={white ? byId.get(white.id) : undefined} matches={matches} open={picking === "w"} onOpen={() => setPicking(picking === "w" ? null : "w")} />
          <span className="vs">VS</span>
          <ModelSlot side="b" pick={black} model={black ? byId.get(black.id) : undefined} matches={matches} open={picking === "b"} onOpen={() => setPicking(picking === "b" ? null : "b")} />
          {picking && (
            <ModelPicker
              side={picking}
              catalog={catalog}
              hiddenBySettings={hiddenBySettings}
              matches={matches}
              selected={picking === "w" ? white : black}
              onPick={(p) => {
                if (picking === "w") setWhite(p);
                else setBlack(p);
                setPicking(null);
              }}
              onClose={() => setPicking(null)}
            />
          )}
        </div>

        <div className="terms">
          <div className="term">
            <span className="term-label">
              <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden>
                <circle cx="12" cy="13" r="8" fill="none" stroke="currentColor" strokeWidth="1.8" />
                <path d="M12 9v4l2 2M10 2h4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
              5 minutes each side
            </span>
            <span className="muted">Out of time loses</span>
          </div>
          <div className="term">
            <span className="term-label">
              <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden>
                <path d="M12 3v18M17 7.5c0-1.9-2.2-3-5-3s-5 1.1-5 3 2.2 2.8 5 3.4 5 1.6 5 3.6-2.2 3-5 3-5-1.1-5-3" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
              {total === null
                ? !catalogLoaded && white && black
                  ? "Loading model pricing…"
                  : "Cost shows once both models are picked"
                : `About ${formatUsd(total)} for this game`}
            </span>
            <span className="muted">Estimate · long games cost more</span>
          </div>
          <div className="term key">
            {showKeyInput ? (
              <div className="key-edit">
                <div className="key-edit-head">
                  <label htmlFor="or-key" className="term-label">
                    <KeyIcon /> OpenRouter key
                  </label>
                  {(hasKey || hasLocalKey) && (
                    <button
                      type="button"
                      className="link"
                      onClick={() => {
                        setKey(initialKey);
                        setEditingKey(false);
                      }}
                    >
                      Cancel
                    </button>
                  )}
                </div>
                <input
                  id="or-key"
                  className="input"
                  type="password"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="sk-or-v1-…"
                  value={key}
                  autoFocus={editingKey}
                  onChange={(e) => setKey(e.target.value)}
                />
                <span className="muted small">
                  Stays in this browser.{hasLocalKey && !hasKey ? " Leave empty to use the key in .env.local." : ""}
                </span>
              </div>
            ) : (
              <>
                <span className="term-label">
                  <KeyIcon />
                  {hasKey ? "OpenRouter key saved in this browser" : "Using the OpenRouter key in .env.local"}
                </span>
                <button type="button" className="link" onClick={() => setEditingKey(true)}>
                  {hasKey ? "Change" : "Use another"}
                </button>
              </>
            )}
          </div>
        </div>

        {error && <div className="error">{error}</div>}

        <button className="start" type="submit" disabled={!ready}>
          Start match
        </button>
      </form>
    </Modal>
  );
}

const KeyIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden>
    <circle cx="8" cy="15" r="4" fill="none" stroke="currentColor" strokeWidth="1.8" />
    <path d="M11 12l8-8M16 7l2 2M14 9l2 2" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

function speedLine(model: CatalogModel | undefined, matches: ReturnType<typeof loadMatches>, id: string) {
  const s = averageMoveSeconds(id, matches);
  const parts: string[] = [];
  if (s !== null) parts.push(`~${Math.max(1, Math.round(s))}s a move`);
  if (model) parts.push(`~${formatUsd(estimateGameCostUsd(model))} a game`);
  return parts;
}

function ModelSlot({
  side,
  pick,
  model,
  matches,
  open,
  onOpen,
}: {
  side: PieceColor;
  pick: Pick | null;
  model: CatalogModel | undefined;
  matches: ReturnType<typeof loadMatches>;
  open: boolean;
  onOpen: () => void;
}) {
  return (
    <button type="button" className={`slot ${open ? "open" : ""}`} onClick={onOpen} aria-expanded={open} aria-label={`${sideName(side)}: ${pick?.label ?? "choose a model"}`}>
      <span className="card-top">
        <span className="eyebrow">
          <SideChip side={side} /> {sideName(side).toUpperCase()}
        </span>
        <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden className="chev">
          <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
      <span className="slot-who">
        {pick ? <LabLogo modelId={pick.id} size={26} tile={44} /> : <span className="logo-tile" style={{ width: 44, height: 44 }} />}
        <span className="who">
          <span className="model-name lg">{pick?.label ?? "Choose a model"}</span>
          <span className="lab">{pick ? labOf(pick.id).name : "Any OpenRouter model"}</span>
        </span>
      </span>
      <span className="slot-meta">
        {pick && speedLine(model, matches, pick.id).map((t) => <span key={t}>{t}</span>)}
      </span>
    </button>
  );
}

function ModelPicker({
  side,
  catalog,
  hiddenBySettings,
  matches,
  selected,
  onPick,
  onClose,
}: {
  side: PieceColor;
  catalog: CatalogModel[];
  hiddenBySettings: number;
  matches: ReturnType<typeof loadMatches>;
  selected: Pick | null;
  onPick: (p: Pick) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [lab, setLab] = useState<string | null>(null);
  const [cursor, setCursor] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  useEscape(onClose);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const t = e.target as HTMLElement;
      if (box.current && !box.current.contains(t) && !t.closest(".slot")) onClose();
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [onClose]);

  const labs = useMemo(() => FEATURED_LABS.filter((k) => catalog.some((m) => labOf(m.id).key === k)), [catalog]);

  const sections = useMemo(() => {
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    const matchesQuery = (m: CatalogModel) => {
      const hay = `${m.label} ${m.id} ${labOf(m.id).name}`.toLowerCase();
      return terms.every((t) => hay.includes(t));
    };
    const pool = catalog.filter((m) => (!lab || labOf(m.id).key === lab) && matchesQuery(m));
    if (terms.length || lab) return [{ title: lab && !terms.length ? labOf(`${lab}/x`).name.toUpperCase() : "RESULTS", rows: pool }];
    // Anything released this week goes first, from any lab, so a new model can be
    // put on the board the day it lands.
    const fresh = pool.filter((m) => isNewModel(m));
    const ids = new Set(fresh.map((m) => m.id));
    const featured: CatalogModel[] = [];
    for (const k of FEATURED_LABS) {
      featured.push(...pool.filter((m) => labOf(m.id).key === k && !ids.has(m.id)).slice(0, 2));
    }
    featured.forEach((m) => ids.add(m.id));
    return [
      { title: "NEW THIS WEEK", rows: fresh },
      { title: "NEWEST FROM EACH LAB", rows: featured },
      { title: "ALL MODELS, NEWEST FIRST", rows: pool.filter((m) => !ids.has(m.id)) },
    ];
  }, [catalog, query, lab]);

  const flat = useMemo(() => sections.flatMap((s) => s.rows), [sections]);
  // Fit the list into the window below wherever the picker opened.
  const [listMax, setListMax] = useState(360);
  useLayoutEffect(() => {
    const fit = () => {
      const el = list.current;
      if (!el) return;
      const room = window.innerHeight - el.getBoundingClientRect().top - 52;
      setListMax(Math.max(180, Math.min(360, room)));
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);
  useEffect(() => setCursor(0), [query, lab]);
  useEffect(() => {
    list.current?.querySelector(`[data-i="${cursor}"]`)?.scrollIntoView({ block: "nearest" });
  }, [cursor]);

  let i = -1;
  return (
    <div className={`picker ${side === "w" ? "left" : "right"}`} ref={box} role="listbox" aria-label={`Model for ${sideName(side)}`}>
      <div className="search">
        <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden>
          <circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" strokeWidth="1.8" />
          <path d="M20 20l-4-4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
        <input
          autoFocus
          placeholder={`Search ${catalog.length} models`}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setCursor((c) => Math.min(flat.length - 1, c + 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setCursor((c) => Math.max(0, c - 1));
            } else if (e.key === "Enter") {
              e.preventDefault();
              const m = flat[cursor];
              if (m) onPick({ id: m.id, label: m.label });
            }
          }}
        />
      </div>
      <div className="lab-filters">
        <button
          type="button"
          className={`lab-chip all ${lab === null ? "on" : ""}`}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => setLab(null)}
        >
          All
        </button>
        {labs.map((k) => (
          <button
            type="button"
            key={k}
            className={`lab-chip ${lab === k ? "on" : ""}`}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setLab(lab === k ? null : k)}
            aria-label={labOf(`${k}/x`).name}
            title={labOf(`${k}/x`).name}
          >
            <LabLogo modelId={`${k}/x`} size={15} tile={null} />
          </button>
        ))}
      </div>
      <div className="picker-list" ref={list} style={{ maxHeight: listMax }}>
        {flat.length === 0 && <div className="muted small pad">No models match “{query}”.</div>}
        {sections.map((s) =>
          s.rows.length === 0 ? null : (
            <div key={s.title}>
              <div className="eyebrow section">{s.title}</div>
              {s.rows.map((m) => {
                i += 1;
                const idx = i;
                const meta = [labOf(m.id).name];
                const speed = averageMoveSeconds(m.id, matches);
                if (speed !== null) meta.push(`~${Math.max(1, Math.round(speed))}s a move`);
                return (
                  <button
                    type="button"
                    key={m.id}
                    data-i={idx}
                    role="option"
                    aria-selected={selected?.id === m.id}
                    className={`model-row ${selected?.id === m.id ? "selected" : ""} ${cursor === idx ? "cursor" : ""}`}
                    onMouseEnter={() => setCursor(idx)}
                    onClick={() => onPick({ id: m.id, label: m.label })}
                  >
                    <LabLogo modelId={m.id} size={19} tile={34} />
                    <span className="who">
                      <span className="model-name">{m.label}</span>
                      <span className="lab">{meta.join(" · ")}</span>
                    </span>
                    <span className="price">{formatUsd(estimateGameCostUsd(m))}</span>
                    <span className="check">
                      {selected?.id === m.id && (
                        <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden>
                          <path d="M5 12l5 5 9-10" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          )
        )}
      </div>
      <div className="picker-foot muted small">
        Price is an estimate for one game.
        {hiddenBySettings > 0 && (
          <>
            {" "}
            {hiddenBySettings} more {hiddenBySettings === 1 ? "model is" : "models are"} hidden by your{" "}
            <a href="https://openrouter.ai/settings/privacy" target="_blank" rel="noreferrer">
              OpenRouter privacy settings
            </a>
            .
          </>
        )}
      </div>
    </div>
  );
}

/* ---------- leaderboard + moves ---------- */

export function Leaderboard({ entries, onClose }: { entries: LeaderboardEntry[]; onClose: () => void }) {
  const games = entries.reduce((n, e) => n + e.games, 0) / 2;
  return (
    <Modal onClose={onClose} className="list-modal">
      <ModalHead
        title="Leaderboard"
        sub={entries.length ? `Elo from ${games} ${games === 1 ? "game" : "games"} in this browser, starting at 1500.` : undefined}
        onClose={onClose}
      />
      {entries.length === 0 ? (
        <p className="muted">No games yet. Finished matches land here, rated from 1500.</p>
      ) : (
        <div className="table">
          <div className="table-row head">
            <span>#</span>
            <span>Model</span>
            <span className="num">W–D–L</span>
            <span className="num">Elo</span>
          </div>
          {entries.map((e, i) => (
            <div className="table-row" key={e.modelId}>
              <span className="muted tnum">{i + 1}</span>
              <span className="model-cell">
                <LabLogo modelId={e.modelId} size={16} tile={28} />
                <span>
                  <span className="model-name">{e.label}</span>
                  <span className="lab">{labOf(e.modelId).name}</span>
                </span>
              </span>
              <span className="num tnum muted">
                {e.wins}–{e.draws}–{e.losses}
              </span>
              <span className="num tnum strong">{e.elo}</span>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}
