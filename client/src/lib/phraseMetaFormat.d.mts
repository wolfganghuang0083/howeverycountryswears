// Types for phraseMetaFormat.mjs (shared by the client and scripts/prerender-phrase-meta.mjs).
export const PHRASE_SITE: string;
export const MASKED_BANNED_WORD_PAGES: string[];
export const LANGUAGE_LABELS: Record<string, string>;
export function phraseParts(raw: string): { display: string; native: string };
export function getPhraseMeta(
  country: { slug: string; name: string; cards?: { number: number; phrase: string }[] },
  card: { number: number; phrase: string; literal?: string; feels_like?: string },
): { title: string; description: string; canonical: string; url: string; source: "csv" | "fallback" | "masked-no-phrase" };
export function splitPhraseId(id: string): { countrySlug: string; number: number } | null;
