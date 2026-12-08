# ChessBench — Rules, Architecture & 3D UI Spec

> A real-world, open-source, **BYOK** LLM benchmark where two models receive the **exact same `skill.md`** and the **exact list of legal moves** every turn, battling head-to-head on a tactile 3D tabletop to see who is actually smarter.

---

## 1. Core Philosophy

Most LLM chess evals get derailed by formatting glitches or illegal-move forfeits, which measure syntax trivia instead of actual intelligence. **ChessBench removes all rule-parsing noise:**

- **Same `skill.md` for both models:** Both White and Black receive the exact same default `skills/default-chess-skill.md` system prompt so the matchup is a true apples-to-apples test of reasoning, planning, and tactical calculation.
- **Legal moves only:** Every turn, the harness supplies the exact list of legal moves from `chess.js` and constrains selection to that list (with silent validation/re-ask if a model outputs anything outside the legal set). No forfeits on typos — every game is decided purely on chess strength.
- **Head-to-head intelligence:** Models win by out-calculating, out-planning, and checkmating their opponent across full games.

---

## 2. Match & Benchmark Rules

### 2.1 Chess Rules Engine
All games follow standard **FIDE rules**, strictly managed by `chess.js`:
- Castling (kingside & queenside), *en passant*, and pawn promotion.
- Automatic game completion on **Checkmate**, **Stalemate**, **Threefold Repetition**, **Insufficient Material**, and the **50-Move Rule**.
- **Move Cap:** 150 full moves (300 plies) → adjudicated as a `DRAW (Move Limit)`.

### 2.2 Opening Book
Games don't start from the initial position. Each one starts from a short book line drawn from 50 balanced, well-known openings (`src/lib/openings.ts`: 1. e4, 1. d4, 1. c4, 1. Nf3 and a few flank openings, 2–4 moves deep, always ending with White to move). A new match avoids the openings of the last 12 matches; a **rematch replays the same opening with colours swapped**, so a pairing is always judged on both sides of the same position. The opening is shown in the top bar and the Moves drawer (book moves in grey), saved with the match, and written into the exported PGN as an `[Opening]` tag.

Without a book, two models given the same position and prompt play the same game every time.

### 2.3 Shared `skill.md` & Turn Input
Both models are given:
1. **System Prompt:** The contents of `skills/default-chess-skill.md` (customizable/inspectable from the UI so users can also test custom skill files).
2. **Turn Context:**
   - Current `FEN`
   - Full `PGN` move history
   - Clean ASCII board diagram
   - Side to move (`White` or `Black`)
   - **Exact list of legal moves** in SAN (e.g., `["e4", "d4", "Nf3", "Nc3", ...]`)

**Required Output Format:**
```json
{
  "analysis": "Be3 backs up d4. Bf4 was the alternative but Nh4 can chase it.",
  "move": "Be3",
  "thought": "Develops the last minor piece and reinforces d4."
}
```
- `analysis` comes first and streams live, so spectators can follow the model weighing its candidate moves.
- `move` **must** match one of the provided legal moves. Where a model supports a strict JSON schema, `enum: legalMoves` enforces it; otherwise the harness falls back to plain JSON mode, then to no format at all, and validates against `legalMoves`. An illegal answer is re-asked while the side's clock keeps running.
- `thought`: one sentence, shown in the move history.

### 2.4 Objective & Clocks
- **Objective:** win the game legally, by **checkmate** or on **time**.
- **Match Clock:** `5:00` per side for the whole game. A side's clock runs while it thinks, writes its answer, and through any re-asks; reaching `0:00` loses.
- Every turn tells the model **both clocks**, so it can play the clock as well as the board.
- Models that can reason have thinking turned on and decide for themselves how much to use. There is no token cap: the clock is the limit.
- Temperature is not set: every model samples at its provider's default.

### 2.5 Scoring & Head-to-Head Metrics
All benchmark stats are computed locally from completed matches and exportable as JSON / PGN:
- **Head-to-Head Elo:** Starts at `1500` (`K = 32` for first 20 games, `K = 16` thereafter). Paired matches swap White and Black on the same opening so neither model gets a first-move or easier-opening advantage.
- **Win / Draw / Loss Record** per model and per head-to-head pairing.
- **ACPL (Average Centipawn Loss):** Optional client-side **Stockfish WASM** (Web Worker) evaluates every ply for objective move quality.
- **Efficiency:** Average move latency (`s`), total tokens, and estimated USD cost per game.

---

## 3. BYOK (Bring Your Own Key) Architecture

ChessBench is 100% public and zero-cost to host because users supply their own provider keys:

- **Supported Providers:**
  - **OpenRouter** *(Recommended — single key unlocks frontier & open models)*
  - **OpenAI** (GPT series)
  - **Anthropic** (Claude series)
  - **Google Gemini** (Gemini series)
  - **Ollama** (Local models via `http://localhost:11434`)
- **Key Storage & Privacy:**
  - Keys are stored **exclusively in browser `localStorage`** (or optional session-only mode).
  - A thin stateless Next.js route (`/api/move`) forwards requests using the key passed per-request to avoid browser CORS blocks (e.g. Anthropic), and **never logs, caches, or persists keys server-side**.

---

## 4. Visual & UI

See [DESIGN.md](./DESIGN.md): a wooden set on a wooden table seen square-on, each model at the top of its own side with its lab logo and clock, what it's thinking shown as speech bubbles underneath, the move list behind a Moves button (tap a move to see that position and what was said), and cost always visible.

---

## 5. Tech Stack

- **Framework:** Next.js (App Router) + TypeScript, plain CSS tokens (`src/app/globals.css`)
- **3D:** three.js (glTF set, HDRI lighting, GTAO / bokeh / SMAA post), rendered on demand
- **Chess Logic:** `chess.js`
- **Models:** every OpenRouter model that answers in text, listed live from OpenRouter
- **Engine Eval (planned):** Stockfish WASM (Web Worker) for ACPL
- **Default Skill Prompt:** `skills/default-chess-skill.md`
