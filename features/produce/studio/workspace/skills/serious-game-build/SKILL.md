---
name: serious-game-build
description: |
  Open Serious Game — build a playable web game from a brief (later: from a System Card
  distilled out of research knowledge) by using OpenGame's template + debug-protocol layer.
  Two drive modes: SKILL MODE (the OpenDesign agent — e.g. local Claude — is the driver, zero
  API key; OpenGame's Game Skill / templates / Debug protocol / bench / asset pipeline are the
  skill+knowledge layer) and ENGINE MODE (OpenGame's own qwen runtime drives, requires a model
  backend resolved by the Driver Adapter). Pedagogy invariant: the result is a serious game, NOT
  a quiz.
triggers:
  - "serious game"
  - "严肃游戏"
  - "把知识做成游戏"
  - "knowledge to game"
  - "opengame"
  - "playable game from a paper"
od:
  mode: prototype
  scenario: education
  upstream: "https://github.com/leigest519/OpenGame"
  engine_path: "../../game"                # vendored OpenGame engine (npm monorepo, node>=20; built with `npm install && npm run build` -> game/dist/cli.js)
  preview:
    type: project                          # multi-file Vite/Phaser project, served (not srcDoc)
    entry: index.html
---

# Open Serious Game — build skill

Turn a game brief (Phase 1 target: a **System Card** distilled from research knowledge —
see `serious-game-brief`, planned) into a **playable multi-file web game**, reusing the
vendored OpenGame engine's skill layer. The pedagogy invariant is the one hard rule: the
core loop must be *doing/experiencing* the knowledge structure, **never** a
"pick-the-labeled-correct-answer" quiz.

## Two drive modes (pick by what AI backend is available)

The **Driver Adapter** decides which mode is possible from OpenDesign's configured AI backend:

- **SKILL MODE — zero API key (default when no raw-model backend exists).**
  The OpenDesign agent (e.g. the machine's logged-in Claude) is the driver. OpenGame's
  qwen runtime is NOT invoked; instead its **templates**, **Debug protocol**, **GDD docs**,
  **bench**, and **asset pipeline** are used as the agent's skill + knowledge layer. This uses
  almost every OpenGame file except the (now redundant) driver runtime.
- **ENGINE MODE — needs a raw model endpoint.**
  OpenGame's own runtime (`game/dist/cli.js`, `opengame -p …`) drives, with the model resolved
  by the Driver Adapter (native `AuthType` openai/anthropic/gemini/vertex/qwen-oauth). Use when
  a key, a BYOK `/api/proxy/*` route, or an MMS route is configured. See the design spec.

**Why the split exists:** OpenGame's runtime is itself an agent needing a *raw model with
tool-use*; the local Claude is an *agent*, not a raw model server, so it cannot slot into
OpenGame's model slot. With no key, Skill Mode is the only path that actually runs — and it is
zero-key because the agent is already logged in.

## The Game Skill loop (Skill Mode) — what the driver agent does

Source layer (vendored engine, do not edit):
- M0 meta-template / core scaffold: `game/agent-test/templates/core/`
  (Vite + TypeScript + Tailwind + **Phaser 3.90**; scenes Preloader → TitleScreen → Level →
  UI overlays; `BaseGameScene`, `LevelManager`, `StateMachine`, `utils.ts`, `gameConfig.json`.
  Build = `tsc --noEmit && vite build`; dev = `vite`.)
- Module families: `game/agent-test/templates/modules/{platformer,top_down,grid_logic,tower_defense,ui_heavy}/`
- Debug seed protocol: `game/agent-test/debug-skill/seed-protocol/manifest.json`
  (proactive pre-checks + reactive signature→cause→fix entries)
- GDD docs: `game/agent-test/docs/gdd/` (Phase 1: the System Card is written here as the GDD)

Loop:
1. **Scaffold** — copy the M0 `core/` template into the output project dir; fold in the chosen
   module family's `src/` + `gameConfig.json`. Preserve the toolchain and conventions.
2. **Implement** — build the game in the template's scene/entity patterns (extend
   `BaseGameScene`, keep `gameConfig.json` as the config interface). Draw visuals with Phaser
   graphics / generated textures or generated assets — **no invented `.png` paths**.
3. **Build** — `npm install` then `npm run build` (`tsc --noEmit && vite build`).
4. **Debug loop** — on failure, match the error against the Debug protocol
   (signature → root cause → verified fix; common Phaser+TS classes: mismatched texture keys,
   missing scene registration, bad import paths, TS types), repair, rebuild. REPEAT until green.
5. **Preview** — serve the built project (`npm run dev` / `npm run preview`) as a **project
   artifact** (multi-file — not the srcDoc bridge).
6. **Feed the loops** — novel fixes are candidate Debug-protocol entries; a passing product is a
   candidate for Template-Skill accretion — **gated** on the non-quiz + Learning/Fidelity checks
   (OSG-Bench, planned) so the evolving library grows toward serious games, not arcade/quiz.

## Serious-game pedagogy (layered in by `serious-game-brief` + OSG-Bench, planned)

Phase 1 wires this build path first. The knowledge→game distillation (System Card: the
learnable structure, chosen pattern, win-state, source fidelity notes) and the verification
axes (Learning Validity, Source Fidelity, non-quiz guard) are added by the `serious-game-brief`
skill and OSG-Bench in later plans. Until then this skill accepts a plain game brief.

## Status

- Vendored engine builds under Node 24 (`npm install && npm run build` → `game/dist/cli.js`). ✅
- Skill Mode zero-key run is the first proven path (local Claude agent + this template/debug layer).
- Engine Mode + full Driver Adapter code + System Card + OSG-Bench: subsequent plans.
