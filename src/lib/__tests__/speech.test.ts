import { describe, expect, it } from "vitest";
import { converse, MAX_BUBBLES, PACE_MS, said, type Track } from "../speech";

const none = { w: null, b: null };

describe("said", () => {
  it("keeps an unfinished last sentence apart while the turn is live", () => {
    expect(said(7, "Knight's loose. I could take it wi", true)).toEqual({
      ply: 7,
      complete: ["Knight's loose."],
      partial: "I could take it wi",
      live: true,
    });
  });

  it("treats everything as finished once the move has landed", () => {
    expect(said(7, "Knight's loose. I take it", false).complete).toEqual(["Knight's loose.", "I take it"]);
  });
});

describe("converse", () => {
  const answer = "Knight's loose on f6. I could take it with Bxf6. Or castle first with O-O. I'll take.";

  it("shows a side's sentences one at a time at reading pace, even after its move lands", () => {
    let tracks: { w: Track | null; b: Track | null } = none;
    // The whole answer arrives at once and the move lands right after.
    let r = converse(tracks, { w: said(7, answer, false), b: null }, 0);
    expect(r.voices.w.bubbles).toEqual(["Knight's loose on f6."]);
    expect(r.voices.w.typing).toBe(true);
    expect(r.pending).toBe(true);
    tracks = r.tracks;

    r = converse(tracks, { w: said(7, answer, false), b: null }, PACE_MS - 1);
    expect(r.voices.w.bubbles).toHaveLength(1);
    r = converse(r.tracks, { w: said(7, answer, false), b: null }, PACE_MS);
    expect(r.voices.w.bubbles).toHaveLength(2);
    r = converse(r.tracks, { w: said(7, answer, false), b: null }, 2 * PACE_MS);
    r = converse(r.tracks, { w: said(7, answer, false), b: null }, 3 * PACE_MS);
    // Four sentences said, the newest three shown, nothing more coming.
    expect(r.voices.w.bubbles).toEqual(["I could take it with Bxf6.", "Or castle first with O-O.", "I'll take."]);
    expect(r.voices.w.bubbles.length).toBeLessThanOrEqual(MAX_BUBBLES);
    expect(r.voices.w.typing).toBe(false);
    expect(r.pending).toBe(false);
  });

  it("shows the thinking time, not empty dots, while a side hasn't said anything", () => {
    const r = converse(none, { w: null, b: said(8, "", true) }, 0);
    expect(r.voices.b).toMatchObject({ bubbles: [], silent: true, typing: false });
  });

  it("streams the sentence being written once the finished ones are out", () => {
    const r = converse(none, { w: said(7, "Knight's loose. I could ta", true), b: null }, 0);
    expect(r.voices.w).toMatchObject({ bubbles: ["Knight's loose.", "I could ta"], streaming: true, typing: false });
  });

  it("keeps the last speaker bright until the other side says something, then fades it", () => {
    let r = converse(none, { w: said(7, answer, false), b: null }, 0);
    // Black is thinking silently: White keeps the floor.
    r = converse(r.tracks, { w: said(7, answer, false), b: said(8, "", true) }, 500);
    expect(r.voices.w.dim).toBe(false);
    expect(r.voices.b.silent).toBe(true);
    // Black starts talking: White's remaining sentences come out at once and it fades back.
    r = converse(r.tracks, { w: said(7, answer, false), b: said(8, "Bishop's coming. ", true) }, 900);
    expect(r.voices.w.dim).toBe(true);
    expect(r.voices.w.typing).toBe(false);
    expect(r.voices.w.bubbles).toHaveLength(3);
    expect(r.voices.b.dim).toBe(false);
  });

  it("starts over on a side's next turn", () => {
    let r = converse(none, { w: said(7, answer, false), b: null }, 0);
    r = converse(r.tracks, { w: said(9, "", true), b: null }, 10_000);
    expect(r.voices.w).toMatchObject({ bubbles: [], silent: true });
  });
});
