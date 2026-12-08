# ChessBench design

The source of truth for how ChessBench looks and reads. Paper boards (file
"ChessBench — UI (Dec 8)": P3 Match, talking out loud; P3b Moves open; P2 New
match) show these rules
applied. When a board and this file disagree, fix one of them on purpose.

## Principles

1. **The board is the hero.** A wooden set on a wooden table, seen square-on
   from White's side and high up, so files and ranks read straight across.
   Nothing sits on the board except what the game needs. No side panel.
2. **Each model sits on its own side.** White at the top left, Black at the top
   right: logo, name, status, clock. The board centres between them.
3. **They talk out loud.** Under each name, what that model is saying appears
   as speech bubbles, one sentence each, from the `analysis` field of its
   answer (2–3 sentences, under 15 words each). Raw reasoning is never shown.
   Models think privately and write the whole answer in the last second of the
   turn, so the sentences come out one at a time at reading pace (1.2 s apart,
   `lib/speech.ts`) and keep coming after the move lands. Whoever started
   talking last holds the floor at full brightness; the other side fades back
   when it does, with "Played 7. Bb3 after 6s" kept readable. While a side
   hasn't said anything yet its bubble reads "••• thinking 0:06"; typing dots
   mean more is coming. At most 3 bubbles per side. Moves it is weighing show
   in cyan mono inside the bubbles *and* as cyan rings on the board.
4. **Moves are behind a button.** The Moves drawer is a move list only: number,
   White's move and time, Black's move and time. No messages in it. Tapping a
   move jumps the board to that position and shows what that model said then,
   with ‹ › and "Back to live" in a dock at the bottom.
5. **Logos, not IDs.** Wherever a model or lab appears, show its logo and a
   human name ("Claude Fable 5.2", "Anthropic"). Raw OpenRouter IDs only in a
   details view.
6. **Cost is never a surprise.** Estimate before Start, running spend in the
   top bar during the game, cost per game on every model in the picker.
7. **The accent means "live".** Cyan marks only what is happening now: the side
   thinking, the last move, the moves being weighed. Not buttons, not
   decoration.
8. **Every action has a label.** No icon-only buttons except universally known
   ones (close, search, previous / next move).
9. **Calm by default.** No panel, generous spacing, few sizes. If something
   needs attention (low time, an illegal move, an error) it is the only thing
   that changes colour.

## Typography

Two families, loaded with `next/font`:

- **Inter** for all human text.
- **JetBrains Mono** only for chess notation (SAN like `Nxc3`, `10. Be3`) and
  PGN. Never for names, labels or numbers.

| Role | Size / line | Weight | Notes |
|---|---|---|---|
| Clock | 40 / 44 | 300 | tabular-nums, -0.02em |
| Page title | 28 / 34 | 600 | -0.025em |
| Model name (player, large) | 17–18 / 22–24 | 600 | -0.015em |
| Model name, section title | 15 / 19 | 600 | -0.01em |
| Speech bubble | 15 / 22 | 400 | moves inside in mono 14 / 600 |
| Secondary | 13 / 19 | 400 | |
| Meta (lab, speed, timers) | 12 / 16 | 400 | |
| Eyebrow (WHITE, BLACK) | 11 / 14 | 600 | uppercase, +0.08em, the only caps style |
| Move list SAN | 16 | 600 | JetBrains Mono, time after it at 13 |

- Numbers that change (clocks, money, timers) always use `font-variant-numeric:
  tabular-nums` so they don't jitter.
- Sentence case everywhere except the eyebrow.

## Palette

Dark, warm ground so the lit board glows. Values as CSS tokens in
`src/app/globals.css`.

| Token | Value | Use |
|---|---|---|
| `--ground` | `#0B0806` | page behind the scene |
| `--glass` | `rgb(15 11 8 / 74%)` + `blur(28px)` | the bottom dock, modals |
| bubble | `rgb(20 15 11 / 82%)` + `blur(16px)`, `--line` border | speech bubbles |
| drawer | `rgb(17 13 10 / 94%)` | the Moves drawer |
| `--surface` | `rgb(255 255 255 / 4%)` | cards inside modals |
| `--surface-raised` | `#1A1612` | popovers (model picker) |
| `--line` | `rgb(255 255 255 / 8%)` | hairlines, card borders |
| `--text` | `#F4EFE7` | primary text |
| `--text-2` | `#F4EFE7` at 62% | secondary text, earlier thinking |
| `--text-3` | `#F4EFE7` at 50% | meta. **The floor**: never dimmer for text |
| `--live` | `#5FE3F0` | live dot, ring on the thinking side's logo, last-move and candidate squares, Start |
| `--live-text` | `#8FF0F8` | cyan text on dark |
| `--on-live` | `#071214` | text on a cyan fill |
| `--low-time` | `#E89A86` | clock under 30 s, illegal-move bubble, Elo loss |
| `--piece-white` | `#EEE6D8` | side chip for White |
| `--piece-black` | `#1C1C21` + 45% white ring | side chip for Black |

Contrast on the glass (WCAG): text 16.5, text-2 6.8, text-3 4.8, live-text
14.4, low-time 8.5, on-live on cyan 12.4. All pass AA. Text at 42% (3.7)
fails, which is why 50% is the floor.

Lab colour comes from the lab's logo only. No per-model colour coding in the UI.

## Shape and space

- Radii: drawer and modals 24, dock 20, bubbles 18 (the first bubble's corner
  toward the speaker 6), cards 16, rows and inputs 12, pills and buttons 999.
- Layout: top bar 24 from the top, 40 from the sides. Player columns start at
  92, 240–330 wide, 40 from the edge. Drawer 380 wide, 16 from the edges. Under
  860 px wide: the two players become full-width rows under the top bar, and
  only the side holding the floor (or being reviewed) shows bubbles, at the
  bottom. A player column under 300 px puts the clock under the name.
- 40 px of clear table between the bubbles and the board's frame.
- The camera keeps the board centred in whatever the UI leaves free
  (`Reserve` in `TableScene`: top, right, bottom, left).
- Spacing on a 4 px grid.
- Elevation: drawer, dock, modals and popovers get one soft shadow
  (`0 30px 80px rgb(0 0 0 / 45%)`); cards inside are flat with a hairline.
- Buttons: outlined pill (`--line` border, `--text`). The only filled button is
  Start match (cyan).

## Scene (3D)

- Wooden set: boxwood (`#ECC07A`) and dark rosewood (`#3A2116`) pieces;
  maple and walnut squares from one grain texture; walnut frame with a brass
  inlay; dark wood table. `brown_photostudio_02` HDRI at low intensity, one
  warm key light with soft shadows, AgX tone mapping. No post-processing.
- Camera square-on from White's side, high up; rendered only when something
  changes.
- Last move: cyan fill and ring on from and to squares (HDR-bright so AgX
  doesn't wash it out). Candidate moves: a bolder cyan ring, no fill.
- Captured pieces line up neatly beside the board, by side, not scattered.

## Logos

AI lab marks come from `@lobehub/icons-static-svg` (MIT). Use the `-color`
version where one exists; single-colour marks use `currentColor`, so recolour by
setting `color` (or replacing `currentColor`), never by adding a second `fill`
attribute. Logos sit on a 7% white tile: 40 px for a player, 34 px in picker
rows, 15–16 px inline.
