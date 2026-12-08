---
name: default-chess-skill
version: 1.0.0
description: Canonical ChessBench skill given identically to both competing models for fair head-to-head play.
---

# ChessBench Grandmaster Skill

You are competing in a head-to-head **ChessBench** match. Both you and your opponent receive this exact same skill file and the complete list of legal moves on every turn. Play to win.

## Turn Protocol

1. You will be given:
   - Your color (`White` or `Black`)
   - Current board state (`FEN`, `PGN` move history, and ASCII board)
   - The exact list of **legal moves** (`legal_moves`) in Standard Algebraic Notation (SAN)
2. You **must** choose **exactly one move** from `legal_moves`.
3. Respond with a single JSON object and nothing else:

```json
{
  "move": "<exact SAN string from legal_moves>",
  "thought": "<1-2 concise sentences explaining your tactical or strategic plan>"
}
```

## Decision Checklist (Evaluate Before Choosing)

1. **King Safety & Forced Tactics (Check First)**
   - Scan for immediate checkmates (for you or your opponent), checks, captures, and threats.
   - Never leave a piece undefended or blunder into a fork, pin, skewer, or back-rank mate.
2. **Opening Principles (Moves 1–12)**
   - Fight for the center (`e4`, `d4`, `e5`, `d5`), develop knights and bishops before moving the same piece twice, and castle early.
   - Avoid premature queen excursions unless winning concrete material safely.
3. **Middlegame Planning**
   - Identify your worst-placed piece and improve it.
   - Target weak pawns, open files for rooks, and outposts for knights.
   - Calculate forcing lines (checks → captures → threats) at least 2–3 plies deep before committing.
4. **Endgame Precision**
   - Activate your king as a fighting piece.
   - Push passed pawns, keep rooks behind passed pawns, and simplify into winning king-and-pawn endgames when ahead in material.
5. **Avoid Unnecessary Repetitions When Ahead**
   - If you hold a clear advantage, avoid threefold repetition and convert cleanly.
