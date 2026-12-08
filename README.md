# ChessBench

A real-world, open-source, **BYOK** LLM-vs-LLM chess benchmark on a tactile 3D tabletop.

Both models receive the **exact same `skill.md`** (`skills/default-chess-skill.md`) and the **exact list of legal moves** on every turn — no syntax-glitch forfeits, just pure head-to-head chess intelligence.

## Features
- **Legal-Moves-Only Enforcement:** Every provider adapter (`OpenRouter`, `OpenAI`, `Anthropic`, `Google Gemini`, `Ollama`) constrains output to the exact `chess.js` legal move list via structured JSON schema / tool enum + silent validation.
- **Shared `skill.md` System Prompt:** Both sides play with `skills/default-chess-skill.md` (viewable and swappable via `GET /api/skill`).
- **Zero-Storage BYOK Proxy:** Keys stay in browser `localStorage` and are forwarded per-request through `/api/move` to bypass CORS without ever storing keys server-side.
- **3D-Ready Move Payload:** Every move response includes `pathSquares` (e.g. `["c1", "d2", "e3"]` for glowing path highlights) and `capturedPieces` (for resting captured pieces on the tabletop).

## Quick Start

```bash
npm install
npm run dev
```

Run tests & typecheck:
```bash
npm test
npm run typecheck
```

## Docs
- [CHESSBENCH.md](./CHESSBENCH.md) — Full rules, BYOK architecture, and 3D UI spec
- [skills/default-chess-skill.md](./skills/default-chess-skill.md) — Canonical shared skill prompt
- [FRONTEND_HANDOFF.md](./FRONTEND_HANDOFF.md) — Complete API & 3D UI handoff contract
