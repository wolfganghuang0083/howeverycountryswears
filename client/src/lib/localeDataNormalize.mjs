/**
 * Normalize locale country data (zh-tw) to the English schema used by the React pages.
 *
 * countries-zh-tw.json stores 5 countries (zimbabwe, brazil, venezuela, guatemala, uruguay) in the
 * top-level `countries` array with a different field layout:
 *   country: no culture / dominant_pattern / tone_dependence / friendly_fire_warning / cultural_notes,
 *            but has Chinese `description` / `cultural_context`; region is English.
 *   cards:   `tag` instead of `type`, `pronunciation` instead of `ipa`, no `risk` / `status`,
 *            some carry numeric `risk_level` + `risk_label`.
 * The same file's `parts[].countries` holds a complete copy (parts schema) for those countries.
 * Pages read getAllCountries() (top-level), so e.g. getRecommendations() called
 * `country.dominant_pattern.toLowerCase()` on undefined and every /zh-tw/country/* crashed.
 *
 * Rules (only fill what is missing; never overwrite existing values):
 *   - country fields: take from the parts copy; culture prefers the Chinese top-level description.
 *   - card fields: type <- tag, ipa <- pronunciation; risk from risk_level/risk_label, else from the
 *     parts copy; status from the parts copy.
 */

const RISK_BY_LEVEL = {
  1: "⚠️ 輕度",
  2: "⚠️⚠️ 中度",
  3: "⚠️⚠️⚠️ 嚴重",
  4: "🔴 極端",
};

const isMissing = (v) => v === undefined || v === null || v === "";

function normalizeCard(card, partsCard) {
  const out = { ...card };
  if (isMissing(out.type) && !isMissing(card.tag)) out.type = card.tag;
  if (isMissing(out.ipa) && !isMissing(card.pronunciation)) out.ipa = card.pronunciation;
  if (isMissing(out.risk)) {
    if (typeof card.risk_level === "number" && RISK_BY_LEVEL[card.risk_level]) {
      out.risk = RISK_BY_LEVEL[card.risk_level];
    } else if (partsCard && !isMissing(partsCard.risk)) {
      out.risk = partsCard.risk;
    } else {
      out.risk = "";
    }
  }
  if (isMissing(out.status) && partsCard && !isMissing(partsCard.status)) out.status = partsCard.status;
  if (isMissing(out.emoji) && partsCard && !isMissing(partsCard.emoji)) out.emoji = partsCard.emoji;
  return out;
}

function normalizeCountry(country, partsCountry) {
  const out = { ...country };
  const p = partsCountry || {};
  const legacyLayout = isMissing(country.culture);
  if (isMissing(out.culture)) out.culture = !isMissing(country.description) ? country.description : p.culture || "";
  for (const k of ["dominant_pattern", "tone_dependence", "friendly_fire_warning", "region"]) {
    if (isMissing(out[k])) {
      if (!isMissing(p[k])) out[k] = p[k];
      else if (isMissing(out[k])) out[k] = "";
    }
  }
  // Legacy-layout entries also keep the region name in English; use the Chinese name from parts.
  if (legacyLayout && p.region && /[\u4e00-\u9fff]/.test(p.region)) out.region = p.region;
  if (!Array.isArray(out.cultural_notes)) out.cultural_notes = Array.isArray(p.cultural_notes) ? p.cultural_notes : [];
  const partsCards = new Map((p.cards || []).map((c) => [c.number, c]));
  out.cards = (country.cards || []).map((c) => normalizeCard(c, partsCards.get(c.number)));
  return out;
}

/** Returns a normalized copy of a locale SiteData object (countries + parts[].countries). */
export function normalizeLocaleData(siteData) {
  if (!siteData || !Array.isArray(siteData.countries)) return siteData;
  const partsIndex = new Map();
  for (const part of siteData.parts || []) {
    for (const c of part.countries || []) partsIndex.set(c.slug, c);
  }
  const countries = siteData.countries.map((c) => normalizeCountry(c, partsIndex.get(c.slug)));
  // parts[].countries use the complete layout; normalize them on their own (no-op when complete).
  const parts = (siteData.parts || []).map((part) => ({
    ...part,
    countries: (part.countries || []).map((c) => normalizeCountry(c, partsIndex.get(c.slug))),
  }));
  return { ...siteData, countries, parts };
}
