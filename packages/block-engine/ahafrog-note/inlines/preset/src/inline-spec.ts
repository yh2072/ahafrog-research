import type { AffineTextAttributes } from '@blocksuite/affine-shared/types';
import {
  type InlineRootElement,
  InlineSpecExtension,
} from '@blocksuite/std/inline';
import type { ExtensionType } from '@blocksuite/store';
import { html } from 'lit';
import { z } from 'zod';

export type AffineInlineRootElement = InlineRootElement<AffineTextAttributes>;

export const BoldInlineSpecExtension =
  InlineSpecExtension<AffineTextAttributes>({
    name: 'bold',
    schema: z.object({
      bold: z.literal(true).optional().nullable().catch(undefined),
    }),
    match: delta => {
      return !!delta.attributes?.bold;
    },
    renderer: ({ delta }) => {
      return html`<affine-text .delta=${delta}></affine-text>`;
    },
  });

export const ItalicInlineSpecExtension =
  InlineSpecExtension<AffineTextAttributes>({
    name: 'italic',
    schema: z.object({
      italic: z.literal(true).optional().nullable().catch(undefined),
    }),
    match: delta => {
      return !!delta.attributes?.italic;
    },
    renderer: ({ delta }) => {
      return html`<affine-text .delta=${delta}></affine-text>`;
    },
  });

export const UnderlineInlineSpecExtension =
  InlineSpecExtension<AffineTextAttributes>({
    name: 'underline',
    schema: z.object({
      underline: z.literal(true).optional().nullable().catch(undefined),
    }),
    match: delta => {
      return !!delta.attributes?.underline;
    },
    renderer: ({ delta }) => {
      return html`<affine-text .delta=${delta}></affine-text>`;
    },
  });

export const StrikeInlineSpecExtension =
  InlineSpecExtension<AffineTextAttributes>({
    name: 'strike',
    schema: z.object({
      strike: z.literal(true).optional().nullable().catch(undefined),
    }),
    match: delta => {
      return !!delta.attributes?.strike;
    },
    renderer: ({ delta }) => {
      return html`<affine-text .delta=${delta}></affine-text>`;
    },
  });

export const CodeInlineSpecExtension =
  InlineSpecExtension<AffineTextAttributes>({
    name: 'inline-code',
    schema: z.object({
      code: z.literal(true).optional().nullable().catch(undefined),
    }),
    match: delta => {
      return !!delta.attributes?.code;
    },
    renderer: ({ delta }) => {
      return html`<affine-text .delta=${delta}></affine-text>`;
    },
  });

export const BackgroundInlineSpecExtension =
  InlineSpecExtension<AffineTextAttributes>({
    name: 'background',
    schema: z.object({
      background: z.string().optional().nullable().catch(undefined),
    }),
    match: delta => {
      return !!delta.attributes?.background;
    },
    renderer: ({ delta }) => {
      return html`<affine-text .delta=${delta}></affine-text>`;
    },
  });

export const ColorInlineSpecExtension =
  InlineSpecExtension<AffineTextAttributes>({
    name: 'color',
    schema: z.object({
      color: z.string().optional().nullable().catch(undefined),
    }),
    match: delta => {
      return !!delta.attributes?.color;
    },
    renderer: ({ delta }) => {
      return html`<affine-text .delta=${delta}></affine-text>`;
    },
  });

// Zotero citation: an inline run carrying a `citation` attribute, rendered as a
// clickable <ahafrog-citation> so the host can locate the cited item.
export const CitationInlineSpecExtension =
  InlineSpecExtension<AffineTextAttributes>({
    name: 'citation',
    schema: z.object({
      citation: z.string().optional().nullable().catch(undefined),
    }),
    match: delta => {
      return !!(delta.attributes as Record<string, unknown>)?.citation;
    },
    renderer: ({ delta }) => {
      return html`<ahafrog-citation .delta=${delta}></ahafrog-citation>`;
    },
  });

// Zotero annotation quoted into a note (highlight / underline). A wrapper, so
// bold, links and the rest inside the quote still render as themselves. Without
// a spec the attributes were dropped from every render and the quote read as
// plain text -- nothing said it was a passage from the PDF.
export const AnnotationInlineSpecExtension =
  InlineSpecExtension<AffineTextAttributes>({
    name: 'annotation',
    schema: z.object({
      annotation: z.string().optional().nullable().catch(undefined),
      annotationClass: z.string().optional().nullable().catch(undefined),
    }),
    match: delta => {
      return !!(delta.attributes as Record<string, unknown>)?.annotation;
    },
    renderer: ({ delta, children }) => {
      let attrs = delta.attributes as Record<string, unknown>;
      return html`<ahafrog-annotation
        .annotation=${String(attrs.annotation ?? '')}
        .annotationClass=${String(attrs.annotationClass ?? '')}
        >${children}</ahafrog-annotation
      >`;
    },
    wrapper: true,
  });

export const InlineSpecExtensions: ExtensionType[] = [
  BoldInlineSpecExtension,
  ItalicInlineSpecExtension,
  UnderlineInlineSpecExtension,
  StrikeInlineSpecExtension,
  CodeInlineSpecExtension,
  BackgroundInlineSpecExtension,
  ColorInlineSpecExtension,
  CitationInlineSpecExtension,
  AnnotationInlineSpecExtension,
];
