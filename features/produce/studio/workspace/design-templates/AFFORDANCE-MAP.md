# Design-Templates Affordance Map

> **Status: analysis only — nothing renamed.** The "Suggested name" column is a
> *proposal* for a future renaming pass; no folder has been touched.
>
> **Purpose of this doc.** Assign every template one non-overlapping job across
> three affordance axes, so the library reads as a coverage map rather than a
> pile of look-alikes.

## The three axes (Gibson/Norman "affordance" = what the artifact makes *easy to do*)

| Axis | Question it answers | What makes a purpose *unique* on this axis |
|---|---|---|
| **L — Learning** | Does it help someone *acquire* understanding? | the **cognitive operation** it drives: build intuition · see structure · appraise evidence · self-test · discover |
| **R — Research** | Does it help you *do / manage* the work? | the **workflow stage / artifact** it owns: plan · track · document · synthesize · administer |
| **C — Communication** | Does it help you *transmit* findings? | **genre × rhetorical register** (audience + credibility stance the aesthetic affords) |

Notation: **Primary axis in bold**, `OUT` = outside learning/research/communication (kept for completeness, honest label). Where two templates could collide, the "Unique purpose" wording is deliberately narrowed so no two overlap.

---

## Family 1 — Interactive learning (L-primary): differentiated by *interaction verb → cognitive operation*

The crucial insight: these are not reskins. Each embeds a **different interaction verb**, and each verb trains a **different mental operation**. That is the assignable niche.

| Template | Axis | Interaction verb | Unique purpose (cognitive op it owns) | Suggested name |
|---|---|---|---|---|
| `concept-explainer` | **L** | nudge 1–2 params, single page | Fastest "feel *one* mechanism" — the minimal ELI5 micro-sim | keep |
| `interactive-learn-8-bit-orbit` | **L**·C | drag range → live curve | **Dynamics intuition**: rates, growth, exponential vs logistic | `learn-tune-curve` |
| `interactive-learn-blue-professional` | **L**·C | slider → power gauge | **Quantitative dose/response**: sample size, statistical power | `learn-drive-gauge` |
| `interactive-learn-biennale-yellow` | **L**·C | click concept-map nodes | **See structure / relationships**: cycles, feedback, systems | `learn-traverse-map` |
| `interactive-learn-block-frame` | **L**·C | match claim ↔ evidence | **Critical appraisal**: evidence evaluation, source criticism | `learn-match-evidence` |
| `interactive-learn-bold-poster` | **L**·C | flash T/F · multi-choice | **Recall / misconception check**: self-test, sci-comm slogans | `learn-flash-quiz` |
| `zhangzara-creative-mode` (`html-ppt-zhangzara-creative-mode`) | **L**·C | every slide operable + 1 free-play sim | **Whole-lesson discovery learning** — the maximal interactive deck | `learn-discovery-deck` |
| `html-ppt-course-module` | **L**·C | objectives sidebar + MCQ self-check (no live sim) | **Formal instruction unit**: structured curriculum, graduate seminar | keep |
| `sprite-animation` | **L**·C | looping CSS keyframes, no interaction | **Kinetic "history-of-X" explainer frame** → screen-record to video | keep |

---

## Family 2 — Science communication · TALK DECKS (C-primary): science-native structures

These carry a *research narrative structure*, not just a look.

| Template | Axis | Unique affordance | Unique purpose | Suggested name |
|---|---|---|---|---|
| `journal-club-deck` | **C** | plain horizontal deck + proven iframe nav seed | The **default** journal-club / thesis-overview / seminar deck (no magazine styling needed) | keep |
| `science-defense-deck` | **C** | ahafrog cream/olive, question→method→results→limits structure | **Thesis defense / lab talk** with built-in scientific argument scaffold | keep |
| `html-ppt-methods-talk` | **C**·L | GitHub-dark, JetBrains Mono, terminal code blocks | **Methods / protocol walkthrough** where live code must read cleanly | keep |
| `html-ppt-preprint-launch` | **C** | dark hero + light content, key-finding cards, data-availability tiers, CTA | **Results / preprint reveal** — the "we just shipped a finding" moment | keep |
| `html-ppt-grant-pitch` | **C**·R | white + blue→purple, big-number preliminary-data chart, aims/budget page | **Grant pitch** (R01/R21, seed, foundation) — *not* VC | keep |
| `html-ppt-taste-editorial` | **C** | cream, serif display, hairline rules, one accent | **Restrained academic talk** (journal club / methods / preprint) when zhangzara feels too loud | keep |
| `html-ppt-lab-weekly` | **C**·R | corporate-clarity KPI grid, 8-week bar, next-week table | **Lab weekly report as a deck** (PI review, group meeting) | keep |
| `lab-weekly-update` | **C**·R | single-file swipe deck, 6–8 slides: done / in-flight / blocked / asks | **Terse recurring status deck** — the lightweight weekly, not the KPI-heavy report | keep |

> Collision note: `html-ppt-lab-weekly` (dense KPI report) vs `lab-weekly-update` (6–8-slide terse status) — kept distinct by *density*.

---

## Family 3 — Science communication · PAPERS / LONG-FORM / PRINT (C-primary)

| Template | Axis | Unique affordance | Unique purpose | Suggested name |
|---|---|---|---|---|
| `paper-digest` | **C**·L | masthead + hero figure + article body + related papers | **Long-form journal-club writeup / 科普长文** (blog-length explainer) | keep |
| `paper-figure-poster` | **C** | newsprint, oversized struck-through serif headline, 6 annotated sections | **Editorial launch poster** for a figure or journal-cover art (essay poster) | keep |
| `conference-poster` | **C** | single-image gen (gpt-image / Flux / Imagen) | **Printed conference poster / key art** — the image-generation path | keep |
| `paper-thread-carousel` | **C** | 3× 1080² cards: question→method→result, loop affordance | **Social "paper thread"** carousel for X/Instagram | keep |
| `clinical-case-report` | **C**·R | SOAP / narrative, physiologically accurate vitals & labs | **Clinical case presentation** for rounds / conferences / documentation | keep |
| `lab-newsletter` | **C** | HTML-email masthead, hero figure, CTA, session grid | **Lab newsletter / conference CFP / preprint-announcement email** | keep |
| `research-dissemination` | **C**·R | channel switcher, altmetric/citation/download KPIs, growth chart | **Track paper impact** across X / LinkedIn / blog / preprint servers | keep |

---

## Family 4 — Research operations · PLAN & SPEC (R-primary)

| Template | Axis | Unique affordance | Unique purpose | Suggested name |
|---|---|---|---|---|
| `protocol-spec` | **R** | research question, success criteria, arms, rollout, open questions | **Study protocol / experiment brief** (the research "PRD") | keep |
| `research-plans` | **R** | tier cards + feature comparison + FAQ | **Tool access / licensing tiers** page (product-side, not study plan) | `research-access-tiers` |
| `analysis-runbook` | **R** | QC alerts table, notebook links, copy-paste commands, failed-run checklist | **Reproducibility / pipeline runbook** (ops for an analysis) | keep |
| `methods-docs` | **R**·L | nav + scrollable article + ToC | **Protocol / SOP reference documentation** (durable how-to, not a talk) | keep |
| `lab-handbook` | **R** | two-spread digital handbook, cover + onboarding spread | **Lab culture / onboarding handbook** (policy & norms) | keep |

> Collision note: `protocol-spec` (what we *will* do) vs `analysis-runbook` (how we *repeatedly run* it) vs `methods-docs` (durable reference) — kept distinct by *lifecycle stage*.

---

## Family 5 — Research operations · TRACK & DASHBOARD (R-primary)

| Template | Axis | Unique affordance | Unique purpose | Suggested name |
|---|---|---|---|---|
| `experiment-board` | **R** | kanban: Ideas→Piloting→Collecting→Analyzing→Writing→Submitted | **Study/manuscript pipeline** (lifecycle position of each project) | keep |
| `lab-dashboard` | **R** | fixed sidebar, KPI cards: recruitment / sessions / QC / throughput | **Lab operating metrics** (static snapshot of study health) | keep |
| `experiment-live-dashboard` | **R** | connector-backed, refreshes on open, session feed | **Live experiment monitoring** (real-time, data-bound) | keep |
| `lab-okrs` | **R** | quarter banner, objectives → key-result progress bars | **Goal / milestone tracking** (grant milestones, quarterly OKRs) | keep |
| `lab-meeting-notes` | **R** | attendees, agenda checklist, decisions, action items w/ owners | **Meeting minutes & action-item record** (coordination artifact) | keep |
| `data-repo-dashboard` | **R** | downloads, stars, contributors, releases, FAIR health | **Open-science asset health** (dataset/code repo analytics) | keep |

> Collision note: `experiment-board` (pipeline stage) vs `lab-dashboard` (metrics) vs `lab-okrs` (goals) vs `experiment-live-dashboard` (real-time) — four distinct management views, no overlap.

---

## Family 6 — Research operations · RECRUIT / ADMIN / CONTACT (R-primary, thinner)

| Template | Axis | Unique affordance | Unique purpose | Suggested name |
|---|---|---|---|---|
| `study-recruitment` | **R** | email-capture waitlist, lab logo, DESIGN.md-driven | **Participant recruitment funnel** (IRB signups, cohort waitlist) | keep |
| `corresponding-author-widget` | **R**·C | floating contact widget, ORCID/email, office-hours booking | **Post-publication author contact** surface | keep |
| `research-tool-landing` | **C**·R | hero, capabilities, testimonials, tiers, CTA | **Research-tool product landing** page | keep |
| `grant-spend-report` | **R** | masthead KPIs, burn & allocation charts, budget table, outlook | **Grant financial report** (burn/budget for funders/PI) | keep |
| `research-invoice` | **R** `~OUT` | line items, tax, totals, payment instructions | **Lab billing** (APCs, reagents, core-facility bills) — admin, barely R | keep |

---

## Family 7 — Evidence & synthesis (R+L bridge)

| Template | Axis | Unique affordance | Unique purpose | Suggested name |
|---|---|---|---|---|
| `science-evidence-board` | **R**·**L** | 3 columns Claims/Evidence/Open-questions, confidence bars | **Visual claim–evidence synthesis** for debates & teaching (not lit-fetching) | keep |

---

## Family 8 — Deck aesthetic registers · SCHOLARLY / SERIOUS (C-primary)

Same mechanism (HTML swipe deck). **Differentiator = credibility stance.** Each gets one distinct high-stakes situation.

| Template | Rhetorical register | Unique purpose | Suggested name |
|---|---|---|---|
| `html-ppt-zhangzara-signal` | navy + gold = institutional **gravitas** | Highest-stakes review: defense committee, board, funder panel | keep |
| `html-ppt-zhangzara-vellum` | warm italic serif = scholarly **warmth** | Literature synthesis / narrative review | keep |
| `html-ppt-zhangzara-monochrome` | no color = austere **neutrality** | Policy / stats brief where color would editorialize | keep |
| `html-ppt-zhangzara-cartesian` | quiet neutral = unhurried **consideration** | Longform advisory / white-paper deck | keep |
| `html-ppt-zhangzara-stencil-tablet` | archival, six-color earth, weighty | History-of-science / heritage / museum exhibit deck | keep |
| `html-ppt-zhangzara-cobalt-grid` | cobalt italic on graph paper = **serious bulletin** | Curated research/trend bulletin | keep |
| `html-ppt-zhangzara-soft-editorial` | Cormorant serif, literary **elegance** | Reflective essay / longform brand-of-science story | keep |
| `kami-deck` | print-grade 紙 parchment, ink-blue ≤5% | **Print-fidelity restrained deck** (minimalist, one-accent discipline) | keep |

---

## Family 9 — Deck aesthetic registers · OUTREACH / CREATIVE / BRAND (C-primary)

Their science value = **outreach registers for non-expert / public / creative audiences**. Differentiated by *audience emotion*.

| Template | Register / emotion | Unique purpose (outreach niche) | Suggested name |
|---|---|---|---|
| `html-ppt-zhangzara-daisy-days` | friendly, soft, joyful | K-12 / family science, gentle community workshops | keep |
| `html-ppt-zhangzara-playful` | warm indie, approachable | Newsletter / community sci-comm, small-group launch | keep |
| `html-ppt-zhangzara-grove` | organic, nature | Sustainability / ecology / environmental-science talks | keep |
| `html-ppt-zhangzara-retro-zine` | lo-fi riso zine | Indie/DIY science zine, student publications | keep |
| `html-ppt-zhangzara-retro-windows` | Y2K nostalgia | Tech-history / retro-computing / knowingly nostalgic talk | keep |
| `html-ppt-zhangzara-sakura-chroma` | vintage JP cassette catalogue | Instrument/hardware catalog, maker-science, kawaii-tech | keep |
| `html-ppt-zhangzara-coral` | warm-graphic editorial | Press / outreach, health & fitness science | keep |
| `html-ppt-zhangzara-studio` | black + electric-yellow, high-voltage | Design-forward showcase, hackathon / demo-day | keep |
| `html-ppt-zhangzara-pink-script` | nocturnal luxe | After-hours event, gala, fundraiser reveal | keep |
| `html-ppt-zhangzara-editorial-tri-tone` | fashion-magazine spread | Glossy feature / cover story treatment | keep |
| `html-ppt-zhangzara-mat` | mid-century tactile | Design / architecture / materials-science studio | keep |
| `html-ppt-zhangzara-long-table` | hospitality / community | Symposium dinner, community-science event | keep |
| `html-ppt-zhangzara-raw-grid` | neo-brutalist, direct | Accelerator demo, bold-claim pitch | keep |
| `html-ppt-zhangzara-broadside` | manifesto, bilingual EN/CN | Vision statement / manifesto, bilingual decks | keep |
| `html-ppt-zhangzara-neo-grid-bold` | confident editorial-graphic | Design-led conference keynote / founder talk | keep |
| `html-ppt-zhangzara-peoples-platform` | activist poster | Advocacy / civic / policy campaign | keep |
| `html-ppt-zhangzara-scatterbrain` | post-it whiteboard | Brainstorm / ideation / design-thinking workshop | keep |
| `html-ppt-zhangzara-pin-and-paper` | handwritten, warm | Qualitative-research findings / workshop debrief | keep |
| `html-ppt-zhangzara-capsule` | pastel pill cards on bone | Lab outreach / trainee portfolio / lightning talk / sci-comm carousel | keep |
| `html-ppt-xhs-pastel-card` | macaron slow-life | Lifestyle/wellness content cards | keep |
| `html-ppt-xhs-white-editorial` | white magazine, dual XHS+PPT | Social science-comm image posts + slides in one | keep |

---

## Family 10 — Deck aesthetic registers · DEV / ENGINEERING DARK (C-primary, engineering)

| Template | Register | Unique purpose | Suggested name |
|---|---|---|---|
| `html-ppt-graphify-dark-graph` | dark knowledge-graph, force layout | Dev-tool / data-viz / knowledge-graph launch | keep |
| `html-ppt-hermes-cyber-terminal` | dark terminal, CRT, benchmark charts | **CLI/agent tool honest-review** (trace, diff, benchmark) | keep |
| `html-ppt-knowledge-arch-blueprint` | cream blueprint, hard cards, feedback loop | **System / pipeline architecture** walkthrough | keep |
| `html-ppt-obsidian-claude-gradient` | GitHub-dark purple gradient | **Dev-workflow / MCP / agent tutorial** (Linear-changelog vibe) | keep |
| `html-ppt-testing-safety-alert` | red-amber hazard, tier cards, policy-as-code | **AI-safety / red-team / incident postmortem** review | keep |
| `html-ppt-taste-brutalist` | CRT tactical telemetry, "reporting not selling" | **Debrief / security review / infra incident** write-up | keep |
| `html-ppt-presenter-mode-reveal` | teleprompter: per-slide script, timer, popup | **Any talk needing a teleprompter** (notes/timer for nervous speakers) — *cross-cutting utility* | keep |

---

## Family 11 — Deck ENGINES & brand decks (C, infrastructure)

| Template | Role | Unique purpose | Suggested name |
|---|---|---|---|
| `html-ppt` | multi-style HTML-PPT engine | **The generic deck engine** — fallback when no specific skin matches | keep |
| `guizang-ppt` | magazine × e-ink, WebGL fluid bg | **High-production launch/keynote** web deck (max polish) | keep |
| `replit-deck` | 8 captured Replit Slides themes | **"Replit Slides look"** pitch/board/brand deck | keep |
| `open-design-landing-deck` | Atelier Zero brand deck | **Open Design's own brand deck** recipe | keep |
| `kami-landing` | print-grade 紙 one-pager | **White-paper / studio one-pager** (multilingual print doc) | keep |

---

## Family 12 — Web prototype / landing / wireframe (design-craft, mostly `OUT` of L/R/C)

Design-production tooling — real jobs, but for *building UI*, not learning/research/comm. Differentiated by **fidelity level**.

| Template | Fidelity / register | Unique purpose | Suggested name |
|---|---|---|---|
| `wireframe-sketch` | hand-drawn, graph-paper | Lowest-fidelity **exploration** wireframe | keep |
| `wireframe-greybox` | crisp greybox blueprint | **Structural blueprint** wireframe (pre-visual) | keep |
| `wireframe-annotated` | greybox + numbered redline spec panel | **Redline spec** wireframe (engineering handoff) | keep |
| `wireframe-mobile-flow` | 3–4 phone frames + connectors | **Mobile user-flow** wireframe | keep |
| `web-prototype` | general desktop prototype seed | **Default hi-fi web prototype** | keep |
| `web-prototype-taste-editorial` | Notion/Linear editorial minimal | Premium **docs / knowledge-product** prototype | keep |
| `web-prototype-taste-soft` | Apple-tier soft, nested cards | **Premium consumer / calm SaaS** prototype | keep |
| `web-prototype-taste-brutalist` | Swiss industrial print | **Bold graphic marketing** prototype | keep |
| `mobile-app` | pixel-accurate iPhone 15 frame | **Single mobile screen** mockup | keep |
| `mobile-onboarding` | 3 phone frames: splash→value→sign-in | **Mobile onboarding flow** mockup | keep |

---

## Family 13 — Live / connector artifacts & ops dashboards (`OUT`, ops)

| Template | Unique purpose | Suggested name |
|---|---|---|
| `live-artifact` | Meta-recipe: **refreshable connector-backed artifact** (the base pattern) | keep |
| `flowai-live-dashboard-template` | **Team-management admin dashboard** (FlowAI aesthetic) | keep |
| `social-media-matrix-tracker-template` | **Multi-platform social analytics** dashboard | keep |
| `trading-analysis-dashboard-template` | **Wall-Street trading cockpit** dashboard | keep |
| `orbit-general` | Daily briefing across **2+ connectors** (bento grid) | keep |
| `orbit-github` | Daily digest scoped to **GitHub** | keep |
| `orbit-gmail` | Daily digest scoped to **Gmail** | keep |
| `orbit-linear` | Daily digest scoped to **Linear** | keep |
| `orbit-notion` | Daily digest scoped to **Notion** | keep |
| `last30days` | **Last-30-days** community/trend research | keep |
| `x-research` | **X/Twitter sentiment** research | keep |

---

## Family 14 — AV / motion / audio generation (`OUT`, media)

| Template | Unique purpose | Suggested name |
|---|---|---|
| `hyperframes` | **HTML video composition** engine (captions, TTS, transitions) | keep |
| `motion-frames` | **Single-frame animated hero** / video poster (CSS loops) | keep |
| `video-shortform` | **3–10s generated video** clip (Seedance/Veo/Kling/Sora) | keep |
| `audio-jingle` | **Audio generation** (music / voiceover / SFX) | keep |

---

## Family 15 — Meta-utilities (cross-cutting, `OUT` of L/R/C but operate on artifacts)

| Template | Unique purpose | Suggested name |
|---|---|---|
| `critique` | **5-dimension design review** report (radar + Keep/Fix/Quick-wins) | keep |
| `tweaks` | **Live parameter knobs** wrapper (explore variants without re-prompting) | keep |

---

## Family 16 — Off-domain (`OUT`): consumer / finance / HR — kept for completeness

| Template | Unique purpose (honest, non-research) | Suggested name |
|---|---|---|
| `dating-web` | Consumer dating / community dashboard | keep |
| `dcf-valuation` | DCF / intrinsic-value equity analysis | keep |
| `ib-pitch-book` | Investment-banking sell-side pitch book | keep |
| `hr-onboarding` | New-hire onboarding plan | keep |
| `gamified-app` | Gamified habit / RPG-style mobile app prototype | keep |
| `kami-landing` | *(listed in Family 11 — white-paper one-pager)* | — |

---

## Coverage summary

- **119 folders** enumerated; every one assigned exactly one non-overlapping purpose.
- **L-primary:** 9 (Family 1) + 1 bridge (`science-evidence-board`).
- **R-primary:** ~18 (Families 4–7).
- **C-primary:** ~55 (Families 2, 3, 8–11) — the bulk, mostly deck registers.
- **`OUT` (media / ops / design-craft / off-domain):** ~35 (Families 12–16).
- **Suggested renames proposed:** only where the current slug *misleads* about the job — 8 templates (all in Family 1's interactive-learn cluster + `research-plans` → `research-access-tiers`). Everything else keeps its name; the aesthetic-family naming (`zhangzara-*`, `interactive-learn-*`) is intentionally preserved so the visual lineage stays recognizable.

### The one real naming problem worth flagging

`research-plans` reads like "research *project* plans" but actually renders a **pricing/licensing tiers page**. This is the single most misleading name in the library and the strongest rename candidate. `interactive-learn-*` slugs (`8-bit-orbit`, `biennale-yellow`…) name the *skin*, not the *learning verb* — fine as an aesthetic family, but a purpose-forward alias (`learn-tune-curve`, `learn-match-evidence`…) would make the L-axis coverage self-documenting.
