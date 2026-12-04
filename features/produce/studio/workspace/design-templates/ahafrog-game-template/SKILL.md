---
name: ahafrog-game-template
description: |
  AhaFrog Game Template (formerly Creative Mode) — a fully interactive, game-based learning micro-lesson deck wearing a
  cream-paper poster art system: confident multi-color accents (green, pink, orange, yellow)
  and ultra-heavy Archivo Black display. EVERY slide is an operable surface on one underlying
  topic-system — the learner flips switches, drags meaningful sliders, breaks components,
  re-slopes a live chart, drives a worked calculation, toggles lab modes — and learns each rule
  from cause → effect, never by picking a labeled answer. One slide is a full free-play
  SIMULATION; the rest are interactive information visualizations. Reusable for ANY learning or
  science topic — physics, chemistry, biology/ecology, statistics, CS, medicine, economics,
  history methods, earth science.
triggers:
  - "ahafrog-game-template"
  - "game template"
  - "game genre lesson"
  - "creative-mode"
  - "zhangzara-creative-mode"
  - "interactive lesson"
  - "micro-lesson"
  - "educational game"
  - "game-based learning"
  - "science simulation"
  - "interactive courseware"
  - "explain with a simulation"
  - "teach a concept interactively"
  - "互动课件"
  - "教学微课"
  - "科学模拟"
  - "html deck"
  - "html slides"
od:
  mode: deck
  scenario: education
  upstream: "https://github.com/zarazhangrui/beautiful-html-templates/tree/main/templates/creative-mode"
  upstream_license: MIT
  preview:
    type: html
    entry: example.html
  design_system:
    requires: false
  speaker_notes: false
  animations: true
---

# AhaFrog Game Template — Interactive Micro-Lesson (every slide operable)

> A single self-contained HTML deck that teaches by letting the learner **operate a
> system** and read the **cause → effect** — on *every* slide — dressed in a cream-paper
> poster art system.

## Genre variants

This base ships game-genre re-topics as sibling folders — each keeps the exact art system
and `deck-stage.js` runtime, re-mapping the "operate → risk vs payoff" spine to a genre's
core mechanic:

| Variant | System operated | Free-play win / fail |
|---------|-----------------|----------------------|
| `ahafrog-game-template-racing` | Traction budget: apex speed `v ≤ √(μ·g·r)` | Hold the racing line vs slide off |
| `ahafrog-game-template-card` | Draw odds + mana curve (hypergeometric) | Healthy curve vs mana screw / flood |
| `ahafrog-game-template-roguelike` | Push-your-luck EV vs ruin `p^n` | Bank loot vs permadeath |
| `ahafrog-game-template-rpg` | Stat allocation → DPS vs EHP | Beat the boss check vs glass-cannon death |

The reusable spine, for authoring a new genre: slider **U** = the "push" knob, slider **R** =
the mitigating knob, meter **I** (hard `I_MAX`) = the RISK channel that *breaks* when exceeded,
meter **P** (comfort band) = the PAYOFF channel (a target state reachable by many paths).

This is a *learning* skin, not slideware. The deck keeps the full Creative Mode visual
identity — cream canvas, saturated multi-accent palette, ultra-heavy Archivo Black display,
ink borders, offset drop-shadows, mono technical labels — and makes **each slide an
interactive view of one underlying topic-system**. One slide is a full free-play simulation;
the others are information visualizations you can *touch* (drag, toggle, break, re-plot). The
art system and the `assets/deck-stage.js` navigation runtime are load-bearing; preserve both.

## The core principle

**One system, eight operable views.** Rather than eight unrelated widgets, pick a single
underlying system for the topic and let every slide manipulate it from a different angle. This
gives a consistent mental model and consistent art. On every slide the learner **operates
something and reads a causal result**; nowhere do they pick a labeled correct option.

## The demo in `example.html`

- **Topic:** 物理 / 电学 — 欧姆定律与电路 (Ohm's Law & circuits), a `lang="zh-CN"` learner UI.
- **The system:** `I = U / R`, `P = I²R`, a closed loop, a rated current limit.
- **Every slide is interactive:**

  | # | Slide | Interaction (operate → causal effect) |
  |---|-------|----------------------------------------|
  | 01 | 封面 | Click the poster switch → the lamp lights (closed vs open). |
  | 02 | 动手实验 | **Full simulation.** Toggle the switch, drag voltage & rheostat (the rheostat also has a **draggable wiper on the circuit itself**) → live ammeter, power/brightness bar, glowing bulb, animated current. **Win:** hold the lamp in the safe-bright band → `ctx.success` (a brief celebration, then a "已完成" badge so the sim stays playable). **Fail:** overcurrent burns the filament → `ctx.mistake`. Nudges via `ctx.toast`. |
  | 03 | 四个量 | Drag **U** and **R**; **I** and **P** recompute live across the grid (which is cause, which is effect). |
  | 04 | 电路组成 | **Drag-and-drop build.** Drag the four components (电源/开关/导线/灯泡) from a tray into the loop's slots; complete the loop → current flows and the bulb lights; drag one back out → it breaks. Native HTML5 drag-and-drop with a click-to-place fallback for accessibility. |
  | 05 | I–V 测量 | Drag the resistance → every bar re-computes `I = U/R`. All bars share one color (it is one data series, not categories) and a fixed 0–6 A axis (the true max), so the whole staircase rises/falls with R (slope = 1/R) and never clips. |
  | 06 | 解题四步 | **Drag value cards** into the formula's U and R slots → the calculation flows through the four solving steps and the "验合理" verdict flips safe/overload. Native DnD + click-to-place. |
  | 07 | 串联并联 | Toggle series⇄parallel, then **drag a bulb into the 拔下区** → series: all go dark; parallel: only that bulb dark, others stay lit; the matching table column highlights. Native DnD + click-toggle. |
  | 08 | 小结 | Click to light the closing lamp, press the stamp to seal completion, replay the lesson. |

- All numbers are **teaching illustrations**. Never invent DOIs, citations, or real datasets;
  label sample data as illustrative.

## The learning mechanism (this is the point)

Design each slide so the player **operates a system and learns from cause → effect**, never by
picking a labeled correct answer.

- **Invent a topic-specific system** and give each slide a control onto it. Pick controls that
  *fit*: drag entities in-world, click sim objects, toggles, meaningful sliders, `<canvas>`
  ticks, Matter.js — not one fixed pattern. Concentration/temperature/force sliders, a
  predator-prey tick, a titration drip, a projectile launch, a supply-demand market — whatever
  the concept is.
- **Continuous feedback.** Every control has a visible downstream effect *in the sim* as it
  moves (a gauge, a chart, a moving body, a color/scale change) — the learner sees the
  relationship, not just a verdict.
- **At least one slide is a free-play win/fail simulation.** Win = a target STATE, reachable by
  more than one valid path (a manifold, not a single answer): `ctx.success(msg, 'characterKey')`.
  Fail = a wrong CAUSAL outcome the system produces (overload, extinction, overshoot, crash):
  `ctx.mistake(msg)`. Gentle course-corrections: `ctx.toast(msg)`.
- **The other slides are operable info-viz:** linked calculators, break-it diagrams, live
  charts, worked-example pipelines, mode toggles — each still reads as cause → effect.

### The `ctx` feedback contract

`example.html` implements a small in-deck `ctx` so the pattern is self-contained (no host
runtime required). Reuse the shape when you re-topic:

```js
ctx.toast(msg)                 // transient mono pill — soft nudge, no penalty
ctx.mistake(msg)               // a wrong causal outcome happened (latches until reset)
ctx.success(msg, characterKey) // the target state was reached & held; characterKey picks a mascot mood
```

Keep the **difficulty / pedagogy policy** in one obvious place. In the demo it is the `SPEC`
object plus `classify(state)` (band width = difficulty; the burnout threshold = how punishing).
Surface those constants so a stage is easy to make harder or gentler.

### Wiring pattern

All slides stay mounted (the deck hides inactive ones), so wire every slide's interaction once
on `DOMContentLoaded`. One `initSlideN()` per slide, each guarded in a `try/catch` so a single
failure can't take the deck down. Event-driven controls (clicks, `input` on ranges) need no
per-slide teardown; only slide 2's animation loop uses `requestAnimationFrame`.

**Drag-and-drop:** prefer native HTML5 DnD (`draggable="true"` + `dragstart`/`dragover`/`drop`)
for object→slot moves — it is element-based, so it works under the deck's `scale()` transform
without any pointer-coordinate math. Keep the state transitions in small pure helpers
(`place(comp, slot)`, `toTray(comp)`, `refresh()`), and add a **click-to-place fallback**
(click an object to select, click a slot to drop; click a placed object to return it): this makes
the flow keyboard/AT-accessible AND headless-testable, since jsdom's DnD support is unreliable but
its click/DOM handling is solid. Completion must be causal (a closed loop lights), never a graded
match to labeled slots.

## Never

Quiz, classify, sort, match, fill-in-the-blank, reveal-only cards, `bindTagChoices`,
`mountSequencePicker`, `checkAnswer`, answer-key checks, `meta.quiz` items. If the "interaction"
is choosing a labeled correct option, it is the wrong shape — make it a system the learner operates.
Also: no `<img>` / invented `.png` paths — draw with `<canvas>`, inline SVG, or CSS.

## Non-negotiables (visual)

1. **Keep the original art system.** Preserve ALL CSS, fonts, color tokens, decorative SVGs,
   borders/offset shadows, layout grids, slide frames, the `.slide-meta` progress line + dots,
   and the keyboard/wheel/tap navigation runtime.
2. **Do not restyle into a new UI.** No stripping to a flat dashboard, no shrinking the deck to
   one centered card, no second palette. New lab controls, gauges, sliders, toggles, and charts
   must be built from the *same* vocabulary (ink borders, cream/accent fills, Archivo Black
   numerics, mono labels, corner brackets, offset drop-shadows). The demo ships an `.i-hint`,
   `.i-range`, `.i-btn` shared kit that already speaks this vocabulary — extend it, don't import
   a foreign control style.
3. **Ugly = failure.** If the result looks thinner or more generic than the source example,
   stop, restore the visual shell, then re-apply the interaction.
4. **CJK display honesty.** Archivo Black has no CJK glyphs; for a Chinese (or other CJK) UI, add
   a heavy CJK face (`Noto Sans SC` weight 900) to the `.display` stack and set `font-weight:900`,
   so headings stay poster-heavy. This preserves the *intent* of the art system, not just the
   Latin-only font.
5. **Straight quotes in markup.** Author every HTML attribute with ASCII `"` — a smart quote
   (`"`) as a delimiter silently breaks the class/selector wiring. (Chinese "…" in visible text
   is fine.)
6. **Chart honesty (avoid built-in misconceptions).** On a quantitative chart, **one data series
   = one color** — cycling the multi-accent palette across bars of the *same* quantity implies
   they are different categories and teaches a falsehood. Reserve the multi-accent palette for
   genuinely *categorical* encodings (the U/I/R/P grid, the series/parallel table). And the axis
   must span the real value range so every bar/point height equals its true value — **never clip
   bars to a too-small fixed axis** (a bar shorter than its own label is a lie). Prefer a fixed
   axis at the true maximum when you want a control (like resistance) to visibly raise/lower the
   whole plot; use auto-scaling only when you also relabel the axis.

## Workflow (to re-topic for any subject)

1. **Clone `example.html` AND the `assets/` folder.** The HTML references
   `assets/deck-stage.js` (navigation, scaling, print); it must sit next to the cloned HTML, or
   inline it into a single `<script>` block. Leave the navigation runtime as shipped.
2. **Pick the topic and its single underlying system.** Decide the free-play simulation slide
   (win/fail) and how each other slide operates the same system.
3. **Rebuild each slide's interactive interior** in the Creative Mode vocabulary — controls
   panel, a framed "stage" or live chart/diagram, instruments/verdict. Wire it to the `ctx`
   contract where there is a win/fail; otherwise drive live info-viz from `input`/`click`.
4. **Re-theme all copy** to the lesson — headlines, definitions, chart values, comparison rows.
   Match existing dimensions; duplicate a layout to add a slide, drop from the bottom to shorten,
   and keep the page-number labels in sync.
5. **Designing missing layouts:** if a stage needs a layout the template lacks, design it from
   scratch using the same fonts, palette, decorative vocabulary, spacing rhythm, and component
   grammar — never bail to a different template.
6. **Verify.** Exercise every slide's interaction (win AND fail on the sim slide); confirm no
   slide overflows 1920×1080 or clips text. A headless jsdom pass that drives each control and
   asserts the DOM result is a reliable check when a live preview is flaky.

## Best for

Any concept that has an underlying *system* — a relationship, a dynamic, a trade-off — that a
learner understands better by operating it than by reading it: physics laws, chemical equilibria,
population dynamics, statistical estimators, algorithms, epidemiological curves, market forces,
experimental method. Also a strong, confident pick when the teacher wants to lead with taste.

## Avoid for

Purely declarative reference material with no operable system, or contexts that demand
institutional restraint — the saturated multi-accent palette reads as expressive, not formal.

## Output contract

Emit between `<artifact>` tags:

```
<artifact identifier="zhangzara-creative-mode" type="text/html" title="Deck Title">
<!doctype html>
<html>...</html>
</artifact>
```

## Source & license

The visual system is vendored from upstream MIT-licensed
[`zarazhangrui/beautiful-html-templates`](https://github.com/zarazhangrui/beautiful-html-templates/tree/main/templates/creative-mode).

The full upstream MIT license text — including the original copyright notice — ships in this skill at
[`LICENSE`](./LICENSE) and must be redistributed alongside any copy of `example.html`,
`template.json`, or any vendored `assets/` runtime. See `template.json` for the upstream metadata snapshot.
