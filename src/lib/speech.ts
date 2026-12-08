import { isFinished, toBubbles } from "./thinking";

/*
 * Pacing what the models say. Models think privately and then write their whole
 * answer in the last second of the turn (DeepSeek V4.1 Flash: 0.5 s of a 4 s turn;
 * Kimi K3.1 Pro: 1.5 s of 25 s), right before the move lands. Shown as it arrives,
 * the bubbles would flash by. Instead each side's sentences come out one at a time
 * at reading pace, and keep coming after the move has landed, until the other side
 * starts talking.
 */

/** Time between two sentences from the same side. */
export const PACE_MS = 1200;
/** Bubbles shown per side; older ones scroll away. */
export const MAX_BUBBLES = 3;

/** What one side has said for one move: finished sentences, and the one still being written. */
export interface Said {
  /** The ply of the move this is about, so a new turn starts a new utterance. */
  ply: number;
  complete: string[];
  partial: string;
  /** Still its turn: more may come. */
  live: boolean;
}

export function said(ply: number, text: string, live: boolean): Said {
  const all = toBubbles(text);
  const last = all[all.length - 1];
  // Once the move has landed, an unfinished last sentence is as finished as it will get.
  if (!live || !last || isFinished(last)) return { ply, complete: all, partial: "", live };
  return { ply, complete: all.slice(0, -1), partial: last, live };
}

/** How far a side's current utterance has been shown. */
export interface Track {
  ply: number;
  revealed: number;
  lastAt: number;
  /** When its first words appeared, to tell who spoke last. */
  firstAt: number | null;
}

/** Reveals the next sentence when it's due. A new ply starts over. */
export function step(track: Track | null, s: Said | null, now: number, pace = PACE_MS): Track | null {
  if (!s) return null;
  const t: Track =
    track && track.ply === s.ply ? { ...track } : { ply: s.ply, revealed: 0, lastAt: Number.NEGATIVE_INFINITY, firstAt: null };
  if (t.revealed < s.complete.length && now - t.lastAt >= pace) {
    t.revealed += 1;
    t.lastAt = now;
    t.firstAt ??= now;
  }
  // A sentence being written shows as it streams, once everything before it is out.
  if (t.firstAt === null && s.partial && t.revealed === s.complete.length) t.firstAt = now;
  return t;
}

export interface Voice {
  /** The bubbles to show, oldest first, at most MAX_BUBBLES. */
  bubbles: string[];
  /** The last bubble is still being written. */
  streaming: boolean;
  /** More is coming: show typing dots after the bubbles. */
  typing: boolean;
  /** Its turn and it hasn't said anything yet: show how long it has been thinking. */
  silent: boolean;
  /** The other side has spoken since: fade this side back. */
  dim: boolean;
}

const NOTHING: Voice = { bubbles: [], streaming: false, typing: false, silent: false, dim: false };

/**
 * Moves both sides forward to `now`. Whoever started speaking last holds the floor:
 * the other side's remaining sentences come out at once and it fades back.
 */
export function converse(
  tracks: { w: Track | null; b: Track | null },
  says: { w: Said | null; b: Said | null },
  now: number,
  pace = PACE_MS
): { tracks: { w: Track | null; b: Track | null }; voices: { w: Voice; b: Voice }; pending: boolean } {
  const next = { w: step(tracks.w, says.w, now, pace), b: step(tracks.b, says.b, now, pace) };
  const dim = { w: false, b: false };
  const { w, b } = next;
  if (w?.firstAt != null && b?.firstAt != null && w.firstAt !== b.firstAt) {
    const quiet = w.firstAt < b.firstAt ? "w" : "b";
    dim[quiet] = true;
    next[quiet] = { ...next[quiet]!, revealed: says[quiet]!.complete.length };
  }

  const voice = (side: "w" | "b"): Voice => {
    const t = next[side];
    const s = says[side];
    if (!t || !s) return NOTHING;
    const shown = s.complete.slice(0, t.revealed);
    const streaming = Boolean(s.partial) && t.revealed === s.complete.length && !dim[side];
    const all = streaming ? [...shown, s.partial] : shown;
    const queued = t.revealed < s.complete.length;
    const silent = s.live && all.length === 0;
    return {
      bubbles: all.slice(-MAX_BUBBLES),
      streaming,
      typing: !silent && !dim[side] && (queued || (s.live && !streaming)),
      silent,
      dim: dim[side],
    };
  };

  const pending = (["w", "b"] as const).some((side) => next[side] && says[side] && next[side]!.revealed < says[side]!.complete.length);
  return { tracks: next, voices: { w: voice("w"), b: voice("b") }, pending };
}
