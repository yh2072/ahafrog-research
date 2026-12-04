# Journal club slide layouts

**8 paste-ready slide skeletons.** Drop into `<body>` of `assets/template.html`. Don't write slides from scratch — pick the closest layout, paste, swap copy.

## Pre-flight

1. **Read `assets/template.html`** end-to-end — every class below is defined in its `<style>` block. The fixed counter, progress bar, hint, and the 5-rule nav script at the bottom are already wired up; do not re-implement them.
2. **Plan the slide list AND theme rhythm before pasting any slide.** See "Theme rhythm" below — this is the single biggest determinant of whether the deck feels alive or sleepy.
3. **Read the active DESIGN.md** — map its tokens to the six `:root` variables in the seed.

## Theme rhythm — the rule that prevents 6-slide sleep

Every `<section class="slide">` MUST include exactly one of:

- `light` — default white-paper surface
- `dark` — inverted, fg-on-bg
- `hero light` — same as light + extra padding (for cover, big stat, big quote)
- `hero dark` — same as dark + extra padding

**Rules:**

- No 3+ same-theme slides in a row. `light light light` → boring.
- For decks with **8+ slides**: at least one `hero dark` AND at least one `hero light`.
- A `dark` slide every 3–4 slides creates the "breath" that makes the next light slide hit harder.
- The cover is almost always `hero light`. The closing is often `hero dark` or `hero light`.

Before emitting, run mentally: list every slide's class. If you see `light × 5 in a row`, change one to `dark`.

## Class inventory

> `slide` `light` `dark` `hero` `center` `eyebrow` `h-hero` `h-xl` `h-md` `lead` `meta` `stat-num` `unit` `stat-caption` `quote-mark` `quote-text` `quote-author` `pt-grid` `pt` `pipeline` `step` `nb` `ba-grid` `ba-col` `ba-label` `ph-img` `wide` `tall`

If you reach for a class not on this list, define it in the seed's `<style>` first.

---

## Layout 1 — Cover (slide 1)

`hero light center`. One eyebrow with date/context, one big serif headline (≤ 8 words for the punch), one lead sentence.

```html
<section class="slide hero light center" data-screen-label="01 Cover">
  <div class="eyebrow">Journal club · Nat Neurosci · Mar 2026</div>
  <h1 class="h-hero">Ripples tune cortex by predicted uncertainty.</h1>
  <p class="lead">Frank et al. · human iEEG · visuomotor paradigm without explicit memory demand.</p>
</section>
```

## Layout 2 — Body slide (eyebrow + headline + lead)

The workhorse. Use 3–6× per deck. Vary `light` / `dark` for rhythm.

```html
<section class="slide light" data-screen-label="04 Background">
  <p class="eyebrow">Background</p>
  <h2 class="h-xl">Predictive coding needs a precision signal before evidence arrives.</h2>
  <p class="lead">Hippocampal ripples track context uncertainty. Visual cortex gamma tracks surprise. This paper asks whether the two are linked prestimulus.</p>
</section>
```

## Layout 3 — Big stat (data billboard)

`hero light center` or `hero dark center`. One number. Don't put 3 numbers on one slide — split into 3 stat slides.

```html
<section class="slide hero dark center" data-screen-label="05 Big stat">
  <div class="stat-num">d<span class="unit">=</span>1.2</div>
  <p class="stat-caption">prestimulus ripple rate increase after unpredictable streams, paired t(18), p &lt; .001.</p>
</section>
```

## Layout 4 — Three-point row

A small headline above three rule-topped points. Each point ≤ 2 sentences.

```html
<section class="slide light" data-screen-label="04 Key findings">
  <p class="eyebrow">Key findings</p>
  <h2 class="h-xl">Three links between ripples and predictive coding.</h2>
  <div class="pt-grid">
    <div class="pt">
      <h3>Prestimulus ripples</h3>
      <p>Increase in frequency and duration after unpredictable visual streams — before each stimulus appears.</p>
    </div>
    <div class="pt">
      <h3>Uncertainty gamma</h3>
      <p>Occipital and fusiform gamma tracks expected information gain and is suppressed when ripples are strong.</p>
    </div>
    <div class="pt">
      <h3>Prediction error</h3>
      <p>Post-stimulus surprise responses are shaped by prestimulus ripple rate — consistent with precision weighting.</p>
    </div>
  </div>
</section>
```

## Layout 5 — Pipeline (numbered steps)

Workflow / process / how-it-works. Up to 4 steps; if you need more, split across two slides.

```html
<section class="slide dark" data-screen-label="06 Methods">
  <p class="eyebrow">Methods</p>
  <h2 class="h-md">Four analysis stages, end to end.</h2>
  <div class="pipeline">
    <div class="step">
      <span class="nb">01</span>
      <h3>Record</h3>
      <p>Depth electrodes in hippocampus, occipital, and fusiform during visuomotor task.</p>
    </div>
    <div class="step">
      <span class="nb">02</span>
      <h3>Detect</h3>
      <p>Ripple events in 80–140 Hz band; prestimulus window −500 to 0 ms.</p>
    </div>
    <div class="step">
      <span class="nb">03</span>
      <h3>Model</h3>
      <p>GLM linking ripple rate to uncertainty gamma and post-stimulus surprise.</p>
    </div>
    <div class="step">
      <span class="nb">04</span>
      <h3>Validate</h3>
      <p>Leave-one-subject-out cross-validation; permutation tests on null labels.</p>
    </div>
  </div>
</section>
```

## Layout 6 — Big quote / pull quote

`hero light center`. One quote, one attribution. Italic-feel via the serif display, not actual `<em>`.

```html
<section class="slide hero light center" data-screen-label="07 Quote">
  <div class="quote-mark">"</div>
  <p class="quote-text">These results link hippocampal ripples with precision-weighted prediction errors — relevant for perceptual synthesis and subsequent encoding.</p>
  <p class="quote-author">— Frank et al., Nature Neuroscience (2026)</p>
</section>
```

## Layout 7 — Before / after (comparison)

Two columns, same shape, contrasting state. Don't decorate the columns — the contrast comes from copy and from picking one column to tint with the accent.

```html
<section class="slide light" data-screen-label="08 Before / after">
  <p class="eyebrow">Prior work vs. this study</p>
  <h2 class="h-md">From post-hoc surprise to prestimulus precision.</h2>
  <div class="ba-grid">
    <div class="ba-col">
      <p class="ba-label">Before · canonical view</p>
      <h3>Hippocampus updates beliefs after prediction error.</h3>
      <p>Ripples tied to replay and consolidation. Cortical gamma tracks surprise only after the stimulus.</p>
    </div>
    <div class="ba-col">
      <p class="ba-label" style="color: var(--accent);">After · Frank et al.</p>
      <h3>Ripples signal expected information gain before each trial.</h3>
      <p>Prestimulus ripple rate modulates uncertainty gamma and shapes the subsequent prediction-error response.</p>
    </div>
  </div>
</section>
```

## Layout 8 — Closing / takeaway

`hero dark center` or `hero light center`. One sentence on the takeaway, one supporting line. The audience leaves remembering this.

```html
<section class="slide hero dark center" data-screen-label="09 Discussion">
  <div class="eyebrow">Discussion</div>
  <h2 class="h-hero">Ripples as a precision channel for predictive coding.</h2>
  <p class="lead">Open question: do pharmacological ripple suppression change learning rates in the same paradigm?</p>
</section>
```

---

## Default arcs

**6-slide journal club (the minimum):**
1. `hero light center` — Cover (Layout 1)
2. `light`            — Background / question (Layout 2)
3. `hero dark center` — Big stat (Layout 3)
4. `light`            — Three findings (Layout 4)
5. `hero light center`— Quote (Layout 6)
6. `hero dark center` — Discussion (Layout 8)

**10-slide methods talk:**
1. `hero light center` — Cover
2. `light`            — Background / question
3. `hero dark center` — Big stat 1
4. `light`            — Three findings
5. `dark`             — Methods pipeline (Layout 5)
6. `hero light center`— Quote
7. `light`            — Before / after (Layout 7)
8. `hero dark center` — Big stat 2
9. `light`            — Limitations / future work
10. `hero dark center`— Discussion / grant aim

After laying out, mentally read the class list — `light dark light dark` should show alternation, not blocks of the same theme.
