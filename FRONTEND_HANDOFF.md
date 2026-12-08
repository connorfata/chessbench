# Frontend Handoff (3D Tabletop UI)

The Next.js backend, chess engine, BYOK provider adapters, `skill.md` loader, and Elo aggregator are complete and tested. This document describes everything needed to build the **3D Tabletop UI** in `src/app/page.tsx` and `src/components/`.

## 1. Visual Design Reference
- **Paper Design File:** https://app.paper.design/file/01M9B7HBQYZCPJVBYBQNRNBVGW
  - **Artboard 1:** `01 · 3D Tabletop Arena (Live Match)` — full-bleed dark brushed-wood tabletop (`#161B1A`), recessed bone (`#C5BE93`) & slate (`#272D2B`) chessboard with engraved `H–A` / `1–8` rim, sculpted matte alabaster & obsidian Staunton 3D pieces, captured pieces resting on the left/right wood table, glowing cyan (`#22B8CF`) move-path square highlights, translucent circular edge HUD buttons, bottom-right clocks, and single-line bottom reasoning ticker.
  - **Artboard 2:** `02 · Overlays — BYOK Keys & Elo Stats` — smoked-glass (`rgba(12,16,16,0.82)`) overlays for BYOK keys + `skill.md` selection and Elo/W-D-L/ACPL standings + live reasoning log.
- **Typography:** `Space Grotesk` (HUD/headings), `JetBrains Mono` (clocks, notation `c1 e3`, Elo/ACPL), `Inter` (reasoning body).
- **Recommended 3D Packages to Install:**
  ```bash
  npm install three @types/three @react-three/fiber @react-three/drei lucide-react
  ```

## 2. Backend API Endpoints

### `POST /api/move`
Executes one strictly legal LLM turn using the user's BYOK key (never stored server-side).

**Request Body (`MoveRequest` in `src/lib/types.ts`):**
```json
{
  "fen": "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
  "pgn": "",
  "provider": "openrouter",
  "model": "google/gemini-2.5-pro",
  "apiKey": "sk-or-v1-...",
  "baseUrl": "http://localhost:11434",
  "skillMarkdown": "...optional custom skill.md..."
}
```

**Response Body (`MoveResponse` in `src/lib/types.ts`):**
```json
{
  "move": {
    "san": "Be3",
    "uci": "c1e3",
    "from": "c1",
    "to": "e3",
    "piece": "b",
    "flags": "n",
    "pathSquares": ["c1", "d2", "e3"]
  },
  "thought": "Develop the dark-squared bishop to reinforce d4.",
  "nextFen": "...",
  "nextPgn": "...",
  "turn": "b",
  "status": "active",
  "winner": null,
  "inCheck": false,
  "capturedPieces": { "white": ["p", "p"], "black": ["p"] },
  "legalMoveCount": 29,
  "telemetry": {
    "provider": "openrouter",
    "model": "google/gemini-2.5-pro",
    "latencyMs": 1340,
    "inputTokens": 480,
    "outputTokens": 42,
    "estimatedCostUsd": 0.00102
  }
}
```
- Use `move.pathSquares` directly to render the glowing cyan square highlights on the 3D board.
- Use `capturedPieces.white` and `capturedPieces.black` to position captured pieces on the dark wood tabletop beside the board.

### `GET /api/skill`
Returns `{ defaultFilename, defaultSkill, presets }` loaded from `skills/*.md`.

### `GET /api/models`
Returns `{ models: ModelPreset[] }` for populating the White (`GEMINI`) and Black (`CLAUDE`) circular selectors.

### `GET /api/health`
Returns `{ status: "ok", startingFen }`.

## 3. Shared Client-Safe Utilities
- `src/lib/types.ts` — All TypeScript interfaces (`MoveRequest`, `MoveResponse`, `MatchRecord`, `LeaderboardEntry`, `ModelPreset`, `SkillPreset`)
- `src/lib/elo.ts` — `buildLeaderboard(matches)` & `calculateEloUpdate(...)` (can run directly in browser against `localStorage` match history!)
- `src/lib/chess-engine.ts` — `STARTING_FEN`, `computeCapturedPieces`, `computePathSquares`

## 4. Browser Storage Keys (Suggested Convention)
- `chessbench:keys` — `{ openrouter?, openai?, anthropic?, gemini?, ollamaBaseUrl? }`
- `chessbench:matches` — `MatchRecord[]` (fed into `buildLeaderboard()` for the `STATS` overlay)
- `chessbench:skill` — Optional custom `skill.md` override
