/**
 * Reading a model's thinking while it is still being written: the string value of a
 * key in JSON that may be cut off mid-way, and the legal moves the text talks about.
 */

/**
 * The value of `"key": "…"` in possibly incomplete JSON, decoded as far as it goes.
 * Returns "" when the key hasn't started yet.
 */
export function partialJsonString(json: string, key: string): string {
  const start = json.match(new RegExp(`"${key}"\\s*:\\s*"`));
  if (!start || start.index === undefined) return "";
  let out = "";
  for (let i = start.index + start[0].length; i < json.length; i++) {
    const ch = json[i];
    if (ch === '"') return out;
    if (ch !== "\\") {
      out += ch;
      continue;
    }
    const next = json[i + 1];
    if (next === undefined) return out; // cut off mid-escape
    i++;
    if (next === "n") out += "\n";
    else if (next === "t") out += "\t";
    else if (next === "u") {
      const hex = json.slice(i + 1, i + 5);
      if (hex.length < 4) return out;
      out += String.fromCharCode(parseInt(hex, 16));
      i += 4;
    } else out += next; // \" \\ \/
  }
  return out;
}

const SAN_TOKEN = /(?:^|[^A-Za-z0-9])((?:O-O(?:-O)?)|(?:[KQRBN][a-h]?[1-8]?x?[a-h][1-8])|(?:[a-h]x[a-h][1-8](?:=[QRBN])?)|(?:[a-h][1-8](?:=[QRBN])?))(?=[^A-Za-z0-9]|$)/g;
// "the knight on e4", "pressure against f7": a bare square, not a pawn move.
const SQUARE_CONTEXT = /\b(on|to|at|from|of|the|square|squares|against|onto|into|toward|towards|via|over|controls?|covers?|hits?|eyes|attacks?|defends?|guards?)\s*$/i;

// "Nf3 defends e5 and d4, h4, g5": a run of three or more squares is a list of places.
const SQUARE_RUN = /\b[a-h][1-8](?:\s*(?:,|and|or)\s*[a-h][1-8]){2,}\b/g;

const strip = (san: string) => san.replace(/[+#!?]+$/, "");

/**
 * Legal moves the text mentions, in the order they were last mentioned (most recent
 * last), at most `limit`. "Nf6" counts for "Ndf6" when only one knight can go there.
 */
export function mentionedMoves(text: string, legalMoves: string[], limit = 4): string[] {
  const byStripped = new Map(legalMoves.map((m) => [strip(m), m]));
  const runs = [...text.matchAll(SQUARE_RUN)].map((r) => [r.index ?? 0, (r.index ?? 0) + r[0].length]);
  const seen: string[] = [];
  for (const match of text.matchAll(SAN_TOKEN)) {
    const token = match[1];
    const at = (match.index ?? 0) + match[0].indexOf(token);
    const before = text.slice(0, at);
    const isBareSquare = /^[a-h][1-8]$/.test(token);
    if (isBareSquare && (SQUARE_CONTEXT.test(before) || runs.some(([a, b]) => at >= a && at < b))) continue;

    let legal = byStripped.get(token);
    if (!legal && /^[KQRBN]/.test(token)) {
      const piece = token[0];
      const dest = token.slice(-2);
      const capture = token.includes("x");
      const options = legalMoves.filter((m) => {
        const s = strip(m);
        return s[0] === piece && s.slice(-2) === dest && (!capture || s.includes("x"));
      });
      if (options.length === 1) legal = options[0];
    }
    if (!legal) continue;
    const prev = seen.indexOf(legal);
    if (prev !== -1) seen.splice(prev, 1);
    seen.push(legal);
  }
  return seen.slice(-limit);
}

/**
 * Thinking out loud, split into speech bubbles: one per sentence. While the text is
 * still streaming, the last bubble may be a sentence in progress. Move numbers
 * ("after 7. Bb3") don't end a sentence.
 */
export function toBubbles(text: string): string[] {
  const clean = text.replace(/\*\*/g, "").replace(/\s+/g, " ").trim();
  if (!clean) return [];
  return clean
    .split(/(?<=[.!?])(?<!(?:^|\s)\d{1,3}\.)\s+(?=[A-Z0-9"'(])/)
    .map((b) => b.trim())
    .filter(Boolean);
}

/** True when the bubble ends a sentence (so the model is between thoughts). */
export const isFinished = (bubble: string) => /[.!?)"']$/.test(bubble.trim());

export type Segment = { text: string; kind: "text" | "move" | "candidate" };

/**
 * Splits a bubble so moves can be set in notation type. Moves in `candidates` (the
 * ones being weighed right now) are marked; other piece moves and castling are set
 * as moves; a bare square only counts when it's a candidate.
 */
export function moveSegments(text: string, candidates: string[] = []): Segment[] {
  const marked = new Set(candidates.map(strip));
  const out: Segment[] = [];
  let last = 0;
  for (const match of text.matchAll(SAN_TOKEN)) {
    const token = match[1];
    const at = (match.index ?? 0) + match[0].indexOf(token);
    const kind = marked.has(token) ? "candidate" : /^[a-h][1-8]$/.test(token) ? null : "move";
    if (!kind) continue;
    if (at > last) out.push({ text: text.slice(last, at), kind: "text" });
    out.push({ text: token, kind });
    last = at + token.length;
  }
  if (last < text.length) out.push({ text: text.slice(last), kind: "text" });
  return out;
}
