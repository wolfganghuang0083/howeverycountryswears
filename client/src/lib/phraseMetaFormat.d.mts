// Types for phraseMetaFormat.mjs (shared by the client and scripts/prerender-phrase-meta.mjs).
export const PHRASE_TITLE_TEMPLATE: string;
export const PHRASE_DESCRIPTION_TEMPLATE: string;
export const PHRASE_DESCRIPTION_MAX: number;
export const PHRASE_SITE: string;
export function phraseDisplay(phrase: string): string;
export function getPhraseMeta(
  country: { slug: string; name: string },
  card: { number: number; phrase: string; literal?: string; feels_like?: string },
): { title: string; description: string; canonical: string; url: string };
export function splitPhraseId(id: string): { countrySlug: string; number: number } | null;
