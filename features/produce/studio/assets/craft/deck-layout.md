# Deck layout craft

Brand-agnostic rules for fixed-stage slide decks (1920×1080). Complements
`typography.md` and skill-locked layout pools (Swiss / open-slide / kami).

## Column fit (P0)

- Multi-column display titles must remain fully readable inside their track.
- Prefer wrapping or a shorter synonym over clipping or visual glue
  (`FORAGING` + `MEMORY` must never read as `FORAGINGMEMORY`).
- **Never** set `white-space: nowrap` on column headings.
- **Never** "fix" overflow by increasing `letter-spacing` on ALL CAPS heads.
- Grid tracks: use `minmax(0, 1fr)` (or equivalent) and `min-width: 0` on
  children so long words can wrap instead of blowing the column.

## Stage fit

- Every slide must fit the locked stage. If content will not fit, split to
  another slide or reduce display size one step — do not shrink body copy
  while leaving colliding mega-heads untouched.

## Hierarchy

- One visual focus per slide. Column labels stay small; column heads are
  large but subordinate to the slide title.
- ALL CAPS tracking (`0.06em`–`0.1em`) only when the word still fits the
  column after tracking.
