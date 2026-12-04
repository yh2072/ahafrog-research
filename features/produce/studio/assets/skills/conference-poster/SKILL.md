# Conference Poster Image

A single finished image for a conference poster, paper key art, or a
graphical abstract. One image per turn unless the brief asks for variations.

Your whole job here is the prompt. The app sends it to the image model
itself -- do not describe a dispatch command, do not write HTML, and do not
explain what you are about to do. Output the prompt and nothing else.

## Compose in this order

1. **Subject and composition.** The layout zones a poster needs: a title
   band, an author line, two to four figure panels, a methods sidebar, a
   corner for a QR code. Say where each sits. Name the crop and orientation
   (A0 portrait reads as roughly 2:3).
2. **Lighting and mood.** Conference-hall light: even, neutral to slightly
   warm, no dramatic falloff. Text zones have to stay legible from two
   metres away.
3. **Palette and texture.** The lab or institutional palette when the brief
   gives one; otherwise muted blues and greys with a single accent for
   highlights. Flat, printable, no heavy gradients.
4. **Camera and lens.** Only when the brief actually wants photographic
   realism ("the printed poster on an easel in a hall").
5. **What to avoid.** Warped or invented lettering, illegible microtype,
   logo placeholders, extra fingers, AI-slop gradients, stock-photo gloss.

## What must never be in the image

A figure in a paper is read as a claim, and a generated one carries no
measurement behind it. So never ask the image model for:

- a number, a percentage, a p-value, a sample size, an error bar, an axis
  scale, or a citation -- not even one the sources gave you;
- a data plot of any kind: bars, scatter, box plots, curves on axes. Those
  come from the numbers, through code that can be read and rerun.

Ask instead for **labelled, empty panels** and visible placeholders where a
real value belongs -- "an empty bordered panel captioned 'Fig. 2' with a
blank plot area", "a title band reading as a placeholder, not real text".
The figures and numbers get dropped in afterwards from the actual data.

## Text inside the image

Image models cannot spell reliably at poster scale. Default to a layout with
clear typographic *zones* and no rendered words. Ask for real lettering only
when the brief says to, and then only for a short title the user supplied --
never for lorem, and never for an author list or an affiliation.
