"use client";

import type { MatchRecord } from "./types";

// Everything lives in this browser only. The key is sent per request to our
// /api/move relay and never stored server-side.
const KEY = "chessbench:keys";
const MATCHES = "chessbench:matches";
const PICKS = "chessbench:picks";

export interface Pick {
  id: string;
  label: string;
}

function read<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or blocked: the match still plays, it just won't be remembered.
  }
}

export const loadOpenRouterKey = () => read<{ openrouter?: string }>(KEY, {}).openrouter ?? "";
export const saveOpenRouterKey = (k: string) =>
  write(KEY, { ...read<Record<string, string>>(KEY, {}), openrouter: k.trim() });

export const loadMatches = () => read<MatchRecord[]>(MATCHES, []);
export function appendMatch(record: MatchRecord): MatchRecord[] {
  const next = [...loadMatches(), record];
  write(MATCHES, next);
  return next;
}

export const loadPicks = () => read<{ white?: Pick; black?: Pick }>(PICKS, {});
export const savePicks = (white: Pick, black: Pick) => write(PICKS, { white, black });
