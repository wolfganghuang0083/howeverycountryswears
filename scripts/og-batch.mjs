/**
 * HECS — per-page share images (Open Graph / Twitter), batch 1.
 * Shared by prerender-blog.mjs, prerender-country-meta.mjs (JSON-LD image) and og-images.mjs (PNG + head tags).
 *
 * Image copy rules (商業席): only the country name, its risk range, and one short English
 * "recognize it, don't use it" line. Never card phrase text, no sexual content, and none of the
 * words unlock / price / weekly. Every other page keeps the book cover (DEFAULT_OG_IMAGE).
 */
export const SITE = "https://howeverycountryswears.com";
export const DEFAULT_OG_IMAGE =
  "https://d2xsxph8kpxj0f.cloudfront.net/310519663213089248/DxiapP3ZDvXs6SvszhZhBd/Swear-Book-Cover-PopArt-V2-eBook_52a815e1.webp";
export const OG_W = 1200;
export const OG_H = 630;

// layout: "us" = Stars and Stripes, "union" = Union Jack, "ensign" = blue ensign with Union Jack
// canton + Southern Cross (AU/NZ), "h"/"v" = horizontal/vertical stripes, "disc" = Japan.
// ratio = official height / width (drawn at that ratio). weights = relative stripe sizes.
// Spain and Peru use their official plain civil flags; Mexico gets a simplified central emblem.
export const FLAGS = {
  "united-states": { layout: "us", ratio: 10 / 19 },
  "united-kingdom": { layout: "union", ratio: 1 / 2, colors: ["#012169", "#FFFFFF", "#C8102E"] },
  australia: { layout: "ensign", ratio: 1 / 2 },
  "new-zealand": { layout: "ensign", ratio: 1 / 2 },
  germany: { layout: "h", ratio: 3 / 5, colors: ["#000000", "#DD0000", "#FFCE00"] },
  france: { layout: "v", ratio: 2 / 3, colors: ["#002395", "#FFFFFF", "#ED2939"] },
  spain: { layout: "h", ratio: 2 / 3, colors: ["#AA151B", "#F1BF00", "#AA151B"], weights: [1, 2, 1] },
  italy: { layout: "v", ratio: 2 / 3, colors: ["#009246", "#FFFFFF", "#CE2B37"] },
  japan: { layout: "disc", ratio: 2 / 3 },
  mexico: { layout: "v", ratio: 4 / 7, colors: ["#006847", "#FFFFFF", "#CE1126"], emblem: true },
  peru: { layout: "v", ratio: 2 / 3, colors: ["#D91023", "#FFFFFF", "#D91023"] },
  netherlands: { layout: "h", ratio: 2 / 3, colors: ["#AE1C28", "#FFFFFF", "#21468B"] },
};

// 10 country pages: popular, not book-locked, not on the avoid/fix list (EE, GH, KE, LV, KR).
export const OG_COUNTRIES = {
  "united-states": "Same word, five tones. Learn which one you just heard.",
  "united-kingdom": "In the UK the insult is often the friendly part. Recognize it, don't copy it.",
  australia: "In Australia rough words can mean mates. Recognize it, don't try it.",
  germany: "German swearing is precise. Know it when you hear it; keep it out of your mouth.",
  france: "In France one word can be a shrug or a fight. Recognize it, don't use it.",
  spain: "In Spain swearing is punctuation. Recognize the rhythm, don't join in.",
  italy: "In Italy the hands say half of it. Recognize it, don't perform it.",
  japan: "Japanese rudeness lives in politeness levels. Learn to hear it, not use it.",
  mexico: "In Mexico one word can bond or wound. Recognize it, don't test it.",
  "new-zealand": "Kiwi banter stays mild until it doesn't. Recognize it, don't use it.",
};

// 5 live (draft:false) EN blog posts -> country shown on the card. The card text is the post's
// own title (from client/src/data/blog-posts.json), not the country page's recognition line.
export const OG_POSTS = {
  "peru-swears-recognition-guide-1": { country: "peru" },
  "spain-swears-recognition-guide-1": { country: "spain" },
  "united-kingdom-swears-recognition-guide-3": { country: "united-kingdom" },
  "united-states-swears-recognition-guide-5": { country: "united-states" },
  "netherlands-swears-recognition-guide-4": { country: "netherlands" },
};

export const BANNED_WORDS = /\b(unlock\w*|price\w*|pricing|weekly)\b/i;

/** Site-relative path of the batch-1 PNG, or null (=> cover fallback). kind: "country" | "blog". */
export function ogImagePath(kind, slug) {
  if (kind === "country" && OG_COUNTRIES[slug]) return `/og/country/${slug}.png`;
  if (kind === "blog" && OG_POSTS[slug]) return `/og/blog/${slug}.png`;
  return null;
}
/** Absolute image URL for meta tags / JSON-LD (cover when not in the batch). */
export function ogImageUrl(kind, slug) {
  const p = ogImagePath(kind, slug);
  return p ? `${SITE}${p}` : DEFAULT_OG_IMAGE;
}
