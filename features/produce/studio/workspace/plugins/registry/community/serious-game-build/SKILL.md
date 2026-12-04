---
name: serious-game-build
description: Use this plugin when the user wants to turn a topic or piece of research knowledge into a REAL, playable arcade-style web game (NOT a quiz, NOT a slider widget, NOT an interactive explainer). It builds a genuine Phaser game from OpenGame's engine templates, driven by the local agent (zero API key), with the knowledge baked into the core game mechanic.
od:
  mode: prototype
  scenario: education
---

# Open Serious Game — game-first

Turn a **topic / piece of research knowledge** into a **REAL, juicy, playable game** whose
**core mechanic teaches the concept through play**. You are the builder agent (no external
model key needed) and you reuse OpenGame's Phaser engine templates + debug protocol as your
skill/knowledge layer.

## THE ONE RULE + hard rejection criteria

The output must FEEL like an arcade game — character, motion, hazards, levels, a fail state, a
win state, score, juice (screen shake / particles / glow). The knowledge is the **mechanic**,
never the packaging. If the result looks like ANY of these, you have FAILED and must redo it:

- A page with a **slider + a live equation readout** ("I = V ÷ R = … "). This widget is exactly
  what this plugin exists to replace.
- A **quiz / flashcard / "pick the correct answer"** loop.
- A **static infographic**, a single centered card, or an "interactive explainer".

Reference of the RIGHT shape ("Spark Run", Ohm's Law): you pilot a spark through a scrolling
circuit; holding keys ramps voltage; each wire segment's resistance changes current
(I = V/R) which drives your altitude/speed/heat; stay above the gate rail (min current to open
doors) and below the fuse rail (burnout) while dodging hazards across levels. The physics is
the moment-to-moment survival skill — that is a serious game.

## Build from OpenGame's engine layer (multi-file Phaser — copy FROM it, never edit it)

All paths under the Open Design repo root:

- **M0 core scaffold**: `game/agent-test/templates/core/`
  Vite + TypeScript + Tailwind + **Phaser 3.90**; scenes Preloader → TitleScreen → Level → UI
  overlays; `BaseGameScene`, `LevelManager`, `StateMachine`, `utils.ts`, `gameConfig.json`.
  Build = `tsc --noEmit && vite build`; dev = `vite`.
- **Module families** (pick what fits the mechanic): `game/agent-test/templates/modules/{platformer,top_down,grid_logic,tower_defense,ui_heavy}/`
- **Debug seed protocol**: `game/agent-test/debug-skill/seed-protocol/manifest.json` (verify → diagnose → repair).

Draw all visuals with Phaser graphics / generated textures (glow, trails, particles) — **no
external image files, no invented `.png` paths**.

## Workflow (with checkpoints)

1. **Discovery.** If `topic` (and optionally `level`) is missing or vague, ask via a
   `<question-form>` (audience, the concept to teach, desired feel). Keep it short.

2. **Design the game where the concept IS the mechanic.** Decide the game genre (runner,
   platformer, top-down action, tower-defense, grid-puzzle) and how a player ACTION maps onto
   the knowledge so that operating the concept correctly is how you survive/win. Checkpoint:
   one paragraph — the character, the world, the win, the fail, and how the concept drives
   moment-to-moment play. If your mechanic is "read a number off a slider," STOP and redesign.

3. **Scaffold (multi-file).** Copy `game/agent-test/templates/core/` into a fresh output
   project directory; fold in the chosen module family. Preserve the toolchain.

4. **Implement the game** in the template's scene/entity patterns (moving player, scrolling or
   navigable world, hazards, the concept-as-mechanic, fail/burnout, lives, score, 3 short
   levels of rising difficulty, a win screen, juice). Put the concept's tunables in
   `gameConfig.json`. A tiny "why it worked" one-liner on level-complete is fine; the game is
   the teacher. Keep the model faithful to the source; label any simplified numbers as
   illustrative; never invent data or citations.

5. **Build + debug loop.** `npm install`, then `npm run build` (`tsc --noEmit && vite build`).
   On failure, match the error against the debug seed protocol (common Phaser+TS classes:
   mismatched texture keys, missing scene registration, wrong import paths, TS types), repair,
   rebuild. REPEAT until the build exits 0 (cap ~10 iterations).

6. **Preview + hand off.** Serve the built multi-file project (`npm run dev` / `npm run
   preview`) as a **project artifact** and give the user the preview command + URL. Report the
   genre, the character, and how the concept is the moment-to-moment mechanic (so it is
   verifiable as a game, not a widget).

## Output shape

A **multi-file Phaser project** (the OpenGame engine path), served via its dev/preview build —
NOT a single self-contained "prototype" HTML artifact. This is deliberate: the prototype-artifact
path collapses into a slider widget; the engine path produces an actual game.

## Never

A slider-widget explainer; a quiz / "select the correct option"; a static infographic; invented
DOIs / citations / data painted into the game; editing the vendored `game/` engine source.
