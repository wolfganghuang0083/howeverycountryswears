/**
 * HECS — /phrase/<country>-<n> title & description.
 *
 * Source of truth: KDP發行 2026-12-16
 *   - per-page strings: client/src/data/phrase-meta.json (verbatim from
 *     2026-12-16_HECS_單字頁標題說明_620頁套用表.csv; 616 pages)
 *   - format spec (fallback for pages not in that table): section 三 of
 *     2026-12-16_HECS_30天行動_CTR內鏈單字頁.html, implemented in fallbackPhraseMeta().
 *
 * Order:
 *   1. masked banned-word pages (MASKED_BANNED_WORD_PAGES): per Albedo's decision, title and
 *      description never contain the phrase; still self-canonical.
 *   2. page listed in phrase-meta.json: exact CSV strings.
 *   3. otherwise: format-spec fallback.
 *
 * Plain ESM so both the client (PhrasePage, bundled by Vite) and the build script
 * (scripts/prerender-phrase-meta.mjs, Node) produce the same strings.
 */
import table from "../data/phrase-meta.json" with { type: "json" };

export const PHRASE_SITE = "https://howeverycountryswears.com";
export const MASKED_BANNED_WORD_PAGES = ["ghana-5", "estonia-6", "latvia-6", "south-korea-3"];

// {L} language/nationality labels (spec section 三).
export const LANGUAGE_LABELS = {
  "united-kingdom": "British English", ireland: "Irish English", scotland: "Scottish",
  "united-states": "American English", canada: "Canadian", jamaica: "Jamaican Patois",
  australia: "Australian English", "new-zealand": "New Zealand English", "south-africa": "South African English",
  nigeria: "Nigerian", ghana: "Ghanaian", "papua-new-guinea": "Tok Pisin", fiji: "Fijian",
  france: "French", germany: "German", italy: "Italian", spain: "Spanish", poland: "Polish",
  russia: "Russian", netherlands: "Dutch", sweden: "Swedish", finland: "Finnish", denmark: "Danish",
  iceland: "Icelandic", norway: "Norwegian", belgium: "Belgium", portugal: "Portuguese", greece: "Greek",
  turkey: "Turkish", ukraine: "Ukrainian", "czech-republic": "Czech", hungary: "Hungarian",
  serbia: "Serbian", croatia: "Croatian", bulgaria: "Bulgarian", austria: "Austrian German",
  switzerland: "Swiss German", estonia: "Estonian", latvia: "Latvian", lithuania: "Lithuanian",
  china: "Chinese", taiwan: "Taiwanese Mandarin", japan: "Japanese", "south-korea": "Korean",
  vietnam: "Vietnamese", thailand: "Thai", indonesia: "Indonesian", malaysia: "Malaysian",
  philippines: "Filipino", india: "Hindi", pakistan: "Urdu", bangladesh: "Bengali", "sri-lanka": "Sinhala",
  nepal: "Nepali", myanmar: "Burmese", cambodia: "Khmer", laos: "Lao", singapore: "Singlish",
  kazakhstan: "Kazakh", mongolia: "Mongolian", uzbekistan: "Uzbek", afghanistan: "Dari",
  // Preview countries (not in the 620-row table; not listed in the spec) — language/country name.
  egypt: "Egyptian Arabic", kenya: "Swahili", mexico: "Mexican Spanish", samoa: "Samoan",
};
const SHORT_LABELS = {
  "Australian English": "Australian", "Swiss German": "Swiss", "British English": "British",
  "American English": "American", "New Zealand English": "New Zealand", "South African English": "South African",
  "Irish English": "Irish", "Austrian German": "Austrian", "Taiwanese Mandarin": "Taiwanese",
  "Mexican Spanish": "Mexican", "Egyptian Arabic": "Egyptian",
};

const TITLE_MAX = 60;
const DESC_MAX = 155;
const clean = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
const isLatin = (ch) => /\p{Script=Latin}/u.test(ch);
const hasNonLatinLetter = (s) => [...s].some((ch) => /\p{L}/u.test(ch) && !isLatin(ch));
const isLatinText = (s) => [...s].some(isLatin) && !hasNonLatinLetter(s);

/** {P} / {N} per spec section 三. */
export function phraseParts(raw) {
  let s = clean(raw);
  let native = "";
  let display = s;
  const m = s.match(/^(.*?)\s*\(([^()]+)\)(.*)$/);
  if (m && hasNonLatinLetter(m[1]) && isLatinText(m[2])) {
    native = clean(m[1]);
    display = clean(m[2] + (m[3] ? " " + m[3] : ""));
  } else if (hasNonLatinLetter(s)) {
    native = s;
  }
  const tidy = (x) => {
    let prev;
    do {
      prev = x;
      x = x.replace(/\s*\([^()]*\)\s*$/, "").replace(/[!?¡¿\s]+$/, "").trim();
    } while (x !== prev && x);
    return x || prev;
  };
  const slash = (x) => (/\s\/\s/.test(x) ? x.split(/\s\/\s/)[0].trim() : x);
  display = slash(tidy(display));
  if (native) native = slash(tidy(native)) || native;
  return { display, native: native && native !== display ? native : "" };
}

function fallbackPhraseMeta(country, card, siblings) {
  const L0 = LANGUAGE_LABELS[country.slug] || country.name;
  const { display } = phraseParts(card.phrase);
  let P = display;
  // Same-country duplicate phrases: add the card number.
  if (siblings && siblings.some((k) => k.number !== card.number && phraseParts(k.phrase).display === display)) {
    P = display + " (#" + card.number + ")";
  }
  const titleForms = (L) => [
    P + " Meaning in " + L + " — Pronunciation & How Strong It Is",
    P + " Meaning in " + L + " — Pronunciation & Risk",
    P + " Meaning in " + L,
    P + " in " + L + ": Meaning",
  ];
  let title = titleForms(L0).find((t) => t.length <= TITLE_MAX);
  if (!title && SHORT_LABELS[L0]) title = titleForms(SHORT_LABELS[L0]).find((t) => t.length <= TITLE_MAX);
  if (!title) title = P + " Meaning in " + (SHORT_LABELS[L0] || L0);

  const { native } = phraseParts(card.phrase);
  const Pd = display;
  const descs = [
    native
      ? "What does " + Pd + " (" + native + ") mean in " + L0 + "? Pronunciation, literal meaning, risk rating and when it sounds friendly or hostile. Recognition, not permission."
      : null,
    "What does " + Pd + " mean in " + L0 + "? Pronunciation, literal meaning, risk rating and when it sounds friendly or hostile. Recognition, not permission.",
    Pd + " in " + L0 + ": pronunciation, literal meaning, risk rating and the setting that changes how strong it sounds.",
    Pd + " in " + L0 + ": pronunciation, literal meaning and risk rating.",
  ].filter(Boolean);
  const description = descs.find((d) => d.length <= DESC_MAX) || descs[descs.length - 1];
  return { title, description };
}

/**
 * Masked banned-word pages, per Albedo's decision (relayed by KDP發行 2026-12-16):
 * title/description never contain the phrase itself.
 */
export const MASKED_TITLE_TEMPLATE = "Offensive {Language} Slur: Meaning, Context & How Strong It Is";
export const MASKED_DESCRIPTION_TEMPLATE =
  "What this offensive {Language} slur means, the contexts where it's used, and how strong it is compared with other {Language} insults.";
function maskedPhraseMeta(country) {
  const L = LANGUAGE_LABELS[country.slug] || country.name;
  return {
    title: MASKED_TITLE_TEMPLATE.split("{Language}").join(L),
    description: MASKED_DESCRIPTION_TEMPLATE.split("{Language}").join(L),
  };
}

/**
 * @returns {{ title: string, description: string, canonical: string, url: string,
 *             source: "csv" | "fallback" | "masked-no-phrase" }}
 */
export function getPhraseMeta(country, card) {
  const id = country.slug + "-" + card.number;
  const url = PHRASE_SITE + "/phrase/" + id;
  let m;
  let source;
  if (MASKED_BANNED_WORD_PAGES.includes(id)) {
    m = maskedPhraseMeta(country);
    source = "masked-no-phrase";
  } else if (table.pages[id]) {
    m = { title: table.pages[id].title, description: table.pages[id].description };
    source = "csv";
  } else {
    m = fallbackPhraseMeta(country, card, country.cards);
    source = "fallback";
  }
  return { title: m.title, description: m.description, canonical: url, url, source };
}

/** Same rule as getPhraseById in lib/data.ts: "<country-slug>-<number>". */
export function splitPhraseId(id) {
  const m = String(id || "").match(/^(.+)-(\d+)$/);
  return m ? { countrySlug: m[1], number: parseInt(m[2], 10) } : null;
}
