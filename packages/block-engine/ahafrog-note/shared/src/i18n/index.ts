// Translating the engine's own UI copy.
//
// The engine ships its labels as English literals spread across ~2600 source
// files, and this package is a fork we re-sync from upstream -- so translating
// in place would turn every future sync into a merge conflict over prose. This
// is the alternative: one lookup, called at the few points where copy reaches
// the screen, against a table the host installs at boot.
//
// Lookup is by the English source string. That keeps the call sites honest --
// `t('Code Block')` still reads as what the user sees -- and means a string the
// table does not cover falls through to English rather than to a missing-key
// placeholder.

export type LocaleTable = Record<string, string>;

let table: LocaleTable = {};

/**
 * Install the table the engine translates against. Called once by each host.
 *
 * Merges rather than replaces: the block engine and the surrounding product
 * both contribute copy, and they are registered from different places.
 */
export function setLocaleTable(next: LocaleTable): void {
  table = { ...table, ...next };
}

export function getLocaleTable(): LocaleTable {
  return table;
}

/**
 * The translation of an English source string, or the string itself.
 */
export function t(source: string): string {
  return table[source] ?? source;
}

/**
 * `t` for copy that may be absent, so call sites keep `undefined` meaning
 * "there is no description" rather than turning it into an empty string.
 */
export function tOptional(source?: string): string | undefined {
  return source === undefined ? undefined : t(source);
}
