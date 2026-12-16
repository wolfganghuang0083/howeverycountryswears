/**
 * HECS — /phrase/<country>-<n> title & description format.
 *
 * ⚠️ PROVISIONAL FORMAT — pending KDP發行's final phrase-page title format (2026-12-16).
 * To switch formats later, edit ONLY the two templates below (and, if needed, phraseDisplay()).
 *
 * Plain ESM with no imports so both the client (PhrasePage, bundled by Vite) and the
 * build script (scripts/prerender-phrase-meta.mjs, run by Node) use the exact same strings.
 *
 * Placeholders: {phrase} {country} {number} {literal} {feels_like}
 */

// PROVISIONAL title format
export const PHRASE_TITLE_TEMPLATE =
  "{phrase} – Meaning & Usage in {country} | How Every Country Swears";

// PROVISIONAL description format (built from the phrase's existing literal gloss + "feels like" text)
export const PHRASE_DESCRIPTION_TEMPLATE = "{phrase} meaning in {country}: “{literal}”. {feels_like}";

export const PHRASE_DESCRIPTION_MAX = 155;

export const PHRASE_SITE = "https://howeverycountryswears.com";

const clean = (s) => String(s ?? "").replace(/\s+/g, " ").trim();

/** The phrase exactly as stored in countries.json (native script + romanisation), whitespace-normalised. */
export function phraseDisplay(phrase) {
  return clean(phrase);
}

function fill(tpl, vars) {
  return tpl.replace(/\{(phrase|country|number|literal|feels_like)\}/g, (_, k) => clean(vars[k]));
}

function truncate(s, max) {
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1);
  const sp = cut.lastIndexOf(" ");
  const base = (sp >= Math.floor(max * 0.6) ? cut.slice(0, sp) : cut).replace(/[\s,;:.–—-]+$/, "");
  return base + "…";
}

/** @returns {{ title: string, description: string, canonical: string, url: string }} */
export function getPhraseMeta(country, card) {
  const id = `${country.slug}-${card.number}`;
  const vars = {
    phrase: phraseDisplay(card.phrase),
    country: country.name,
    number: card.number,
    literal: String(card.literal ?? "").replace(/[\s.]+$/, ""),
    feels_like: card.feels_like,
  };
  const url = `${PHRASE_SITE}/phrase/${id}`;
  return {
    title: fill(PHRASE_TITLE_TEMPLATE, vars),
    description: truncate(fill(PHRASE_DESCRIPTION_TEMPLATE, vars), PHRASE_DESCRIPTION_MAX),
    canonical: url,
    url,
  };
}

/** Same rule as getPhraseById in lib/data.ts: "<country-slug>-<number>". */
export function splitPhraseId(id) {
  const m = String(id || "").match(/^(.+)-(\d+)$/);
  return m ? { countrySlug: m[1], number: parseInt(m[2], 10) } : null;
}
