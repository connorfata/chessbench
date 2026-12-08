# ChessBench design

The source of truth for how ChessBench looks and reads. Paper boards (file
"ChessBench — UI (Dec 8)": R1 Today, P1 Match, P2 New match) show these rules
applied. When a board and this file disagree, fix one of them on purpose.

## Principles

1. **The board is the hero.** It should look like a real set photographed on a
   real table: marble pieces, studio light, soft contact shadows, wood grain.
   UI floats over the scene in one glass panel. Nothing sits on the board
   except what the game needs.
2. **Head-to-head at a glance.** Both players are always side by side in one
   row (logo, name, lab, clock). Never split them top and bottom.
3. **You can follow their thoughts.** The side to move streams its reasoning
   live. The moves it is weighing show as chips *and* as rings on the same
   squares on the board. Each past move collapses to one line: the move, the
   takeaway, how long it thought.
4. **Logos, not IDs.** Wherever a model or lab appears, show its logo and a
   human name ("Claude Fable 5.2", "Anthropic"). Raw OpenRouter IDs only in a
   details view.
5. **Cost is never a surprise.** Estimate before Start, running spend during
   the game, cost per game on every model in the picker.
6. **The accent means "live".** Cyan marks only what is happening now: the side
   thinking, its progress, the last move, the live badge. Not buttons, not
   decoration.
7. **Every action has a label.** No icon-only buttons except universally known
   ones (close, search).
8. **Calm by default.** One panel, generous spacing, few sizes. If something
   needs attention (low time, an illegal move, an error) it is the only thing
   that changes colour.

## Typography

Two families, loaded with `next/font`:

- **Inter** for all human text.
- **JetBrains Mono** only for chess notation (SAN like `Nxc3`, `10. Be3`) and
  PGN. Never for names, labels or numbers.

| Role | Size / line | Weight | Notes |
|---|---|---|---|
| Clock | 34 / 38 | 300 | tabular-nums, -0.02em |
| Page title | 28 / 34 | 600 | -0.025em |
| Model name (large) | 18 / 24 | 600 | -0.015em |
| Model name, section title | 15 / 19 | 600 | -0.01em |
| Body, live thinking | 14–15 / 21–23 | 400 | newest sentence in full text colour |
| Secondary | 13 / 19 | 400 | |
| Meta (lab, speed, timers) | 12 / 16 | 400 | |
| Eyebrow (WHITE, BLACK) | 11 / 14 | 600 | uppercase, +0.08em, the only caps style |
| SAN chip | 12–13 | 600 | JetBrains Mono |

- Numbers that change (clocks, money, timers) always use `font-variant-numeric:
  tabular-nums` so they don't jitter.
- Sentence case everywhere except the eyebrow.

## Palette

Dark, warm ground so the lit board glows. Values as CSS tokens in
`src/app/globals.css`.

| Token | Value | Use |
|---|---|---|
| `--ground` | `#0B0806` | page behind the scene |
| `--glass` | `rgb(15 11 8 / 74%)` + `blur(28px)` | the floating panel |
| `--surface` | `rgb(255 255 255 / 4%)` | cards inside the panel |
| `--surface-raised` | `#1A1612` | popovers (model picker) |
| `--line` | `rgb(255 255 255 / 8%)` | hairlines, card borders |
| `--text` | `#F4EFE7` | primary text |
| `--text-2` | `#F4EFE7` at 62% | secondary text, earlier thinking |
| `--text-3` | `#F4EFE7` at 50% | meta. **The floor**: never dimmer for text |
| `--live` | `#5FE3F0` | live dot, progress bar, last-move squares, Start |
| `--live-text` | `#8FF0F8` | cyan text on dark |
| `--on-live` | `#071214` | text on a cyan fill |
| `--low-time` | `#E89A86` | clock under 30 s, illegal-move notice |
| `--piece-white` | `#EEE6D8` | side chip for White |
| `--piece-black` | `#1C1C21` + 45% white ring | side chip for Black |

Contrast on the panel (WCAG): text 16.5, text-2 6.8, text-3 4.8, live-text
14.4, low-time 8.5, on-live on cyan 12.4. All pass AA. Text at 42% (3.7)
fails, which is why 50% is the floor.

Lab colour comes from the lab's logo only. No per-model colour coding in the UI.

## Shape and space

- Radii: panel 24, cards 16, rows and inputs 12, chips 7, pills and buttons 999.
- Spacing on a 4 px grid; panel padding 20, gap between groups 18.
- Elevation: the panel and popovers get one soft shadow
  (`0 30px 80px rgb(0 0 0 / 45%)`); cards inside are flat with a hairline.
- Buttons: outlined pill (`--line` border, `--text`). The only filled button is
  Start match (cyan).

## Scene (3D)

- Assets: Poly Haven CC0 marble chess set; `brown_photostudio_02` HDRI;
  dark wood table.
- One warm key light with soft shadows plus a rim light; AgX tone mapping;
  ambient occlusion; slight depth of field.
- Board sits left of centre so the panel has empty table to sit on.
- Last move: cyan fill and inlay ring on from and to squares (HDR-bright so AgX
  doesn't wash it out). Candidate moves: thin light rings, no fill.
- Captured pieces line up neatly beside the board, by side, not scattered.

## Logos

AI lab marks come from `@lobehub/icons-static-svg` (MIT). Use the `-color`
version where one exists; single-colour marks use `currentColor`, so recolour by
setting `color` (or replacing `currentColor`), never by adding a second `fill`
attribute. Logos sit on a 7% white tile: 30 px in cards, 34 px in picker rows,
16 px inline.
