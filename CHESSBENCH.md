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

### 2.2 Shared `skill.md` & Turn Input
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
  "move": "Be3",
  "thought": "Develop the dark-squared bishop to reinforce d4 and pressure Black's e4 knight."
}
```
- `move` **must** match one of the provided legal moves. If a provider supports structured JSON schema with `enum: legalMoves`, the harness enforces it directly; otherwise the harness validates against `legalMoves` and silently re-prompts until a legal move is returned.
- `thought`: 1–2 concise sentences displayed in the live commentary ticker and match log.

### 2.3 Clocks & Timeouts
- **Per-Move Timeout:** `60s` default (configurable `15s–180s`).
- **Match Clock:** Classic `3:00`, `5:00`, or `10:00` total thinking budget per side, displayed in the bottom-right corner.

### 2.4 Scoring & Head-to-Head Metrics
All benchmark stats are computed locally from completed matches and exportable as JSON / PGN:
- **Head-to-Head Elo:** Starts at `1500` (`K = 32` for first 20 games, `K = 16` thereafter). Paired matches swap White and Black so neither model gets a first-move advantage.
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

## 4. 3D Tabletop Visual & UI Spec

### 4.1 Aesthetic Direction
Full-bleed, tactile 3D tabletop chess — no heavy dashboard chrome crowding the board:
- **Surface:** Dark brushed-wood tabletop filling 100% of the viewport.
- **Board:** Recessed matte bone/ivory & slate-charcoal wood-grain squares framed by an aged oak rim with crisp engraved `H–A` / `1–8` coordinates.
- **Pieces:** Sculpted 3D Staunton pieces — matte alabaster White vs. carved obsidian Black with realistic PBR shading and soft contact shadows.
- **Captured Pieces:** Removed pieces rest organically on the dark wood tabletop to the left and right of the board.
- **Move Highlights:** Luminous cyan inner glow tracing the origin, path, and destination squares (e.g., `c1 → d2 → e3`).
- **Audio:** Subtle procedural wooden piece-placement & capture clack SFX (toggleable).

### 4.2 Edge-Anchored Circular HUD
Minimal translucent dark-glass circular buttons float at the viewport corners:
- **Top-Left Cluster:** `HIDE` (zen spectator mode), `RESET` (new match), `KEYS` (BYOK & `skill.md` setup modal).
- **Left Rail:**
  - White Model pill (`GEMINI` — clickable to pick model)
  - Black Model pill (`CLAUDE` — clickable to pick model)
  - `PAUSE` / `PLAY` + clock readout (`0:03:00`)
  - `STATS` (opens Elo leaderboard & W-D-L drawer) & `LOG` (opens live reasoning & PGN drawer)
- **Bottom-Left Cluster:** `VIEW` (camera presets + free orbit), `COLORS` (board/wood theme), `SOUND` (SFX on/off), `SKILL` (inspect/edit active `skill.md`).
- **Top-Right:** `◀` step-back button + last move notation (`c1 e3`) + Stockfish eval (`+1.4 SF`).
- **Right Edge:** `180°` smooth camera flip button.
- **Bottom-Right:** Compact White & Black clocks (`0:02:14` / `0:02:27`) with color swatches.
- **Bottom-Center:** Single-line live status & active model reasoning ticker.

---

## 5. Planned Tech Stack

- **Framework:** Next.js (App Router) + TypeScript + Tailwind CSS
- **3D Engine:** Three.js + React Three Fiber (`@react-three/fiber`, `@react-three/drei`)
- **Chess Logic:** `chess.js`
- **Engine Eval:** Stockfish WASM (Web Worker)
- **Default Skill Prompt:** `skills/default-chess-skill.md`
