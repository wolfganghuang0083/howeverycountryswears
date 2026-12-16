#!/usr/bin/env node
/**
 * HECS — static HTML for every English /phrase/<country>-<n> listed in the sitemap
 * (crawlers that do not run JS, plus api/bot-page.js which serves these files to other bots).
 *
 * Same mechanism as scripts/prerender-country-meta.mjs: start from the built SPA shell
 * dist/index.html, swap <title>, meta description, og/twitter title+description, og:url and
 * canonical, add WebPage JSON-LD, and put a crawlable summary inside #root (React replaces it on mount).
 *
 * Which pages: the /phrase/* URLs in client/public/sitemap.xml (620 = 62 free countries x 10), PLUS
 * every phrase of the 4 PREVIEW_COUNTRIES (egypt, kenya, mexico, samoa: 40 pages whose country pages
 * are public and link to them, although the phrase URLs are not in the sitemap). Total 660.
 * Other book-locked countries (Part 8–11) are NOT prerendered, so their locked phrases (4–10) are not
 * exposed as static HTML; those URLs keep today's behaviour (200 SPA shell).
 * Unknown /phrase/* URLs are deliberately NOT turned into 404s: real phrase pages outside the sitemap
 * (locked countries) must keep working.
 * The build fails if a sitemap phrase URL does not resolve to a phrase in countries.json.
 *
 * Title/description: KDP發行 2026-12-16 per-page table (client/src/data/phrase-meta.json), format-spec
 * fallback, and Albedo's no-phrase wording for the 4 masked banned-word pages — all in
 * client/src/lib/phraseMetaFormat.mjs.
 *
 * Runs after prerender-country-meta.mjs and before og-images.mjs (which adds robots/og:image to
 * every dist/**\/index.html).
 *
 * Usage (after vite build): node scripts/prerender-phrase-meta.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { esc } from "./prerender-country-meta.mjs";

// Mirror of client/src/lib/data.ts PREVIEW_COUNTRIES.
const PREVIEW_COUNTRIES = ["egypt", "kenya", "mexico", "samoa"];
import { getPhraseMeta, splitPhraseId, MASKED_BANNED_WORD_PAGES, PHRASE_SITE as SITE } from "../client/src/lib/phraseMetaFormat.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const DIST = path.join(ROOT, "dist");
const DATA = path.join(ROOT, "client", "src", "data");

const metaRe = (attr, key) =>
  new RegExp(`<meta\\s+${attr}="${key.replace(/[.:]/g, "\\$&")}"\\s+content="[^"]*"\\s*\\/?>`, "i");

function must(html, re, label, id) {
  if (!re.test(html)) throw new Error(`[phrase-meta] ${id}: shell has no ${label} tag`);
}

export function setPhraseHead(html, id, { title, description, url }) {
  const t = esc(title);
  const d = esc(description);
  const swaps = [
    ["title", /<title>[^<]*<\/title>/i, `<title>${t}</title>`],
    ["description", metaRe("name", "description"), `<meta name="description" content="${d}" />`],
    ["og:title", metaRe("property", "og:title"), `<meta property="og:title" content="${t}" />`],
    ["og:description", metaRe("property", "og:description"), `<meta property="og:description" content="${d}" />`],
    ["og:url", metaRe("property", "og:url"), `<meta property="og:url" content="${url}" />`],
    ["twitter:title", metaRe("name", "twitter:title"), `<meta name="twitter:title" content="${t}" />`],
    ["twitter:description", metaRe("name", "twitter:description"), `<meta name="twitter:description" content="${d}" />`],
    ["canonical", /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i, `<link rel="canonical" href="${url}" />`],
  ];
  for (const [label, re, rep] of swaps) {
    must(html, re, label, id);
    html = html.replace(re, rep);
  }
  return html;
}

function phraseBody(country, card, id) {
  const masked = MASKED_BANNED_WORD_PAGES.includes(id);
  const others = country.cards
    .filter((k) => k.number !== card.number)
    .map(
      (k) =>
        `<li><a href="/phrase/${esc(country.slug)}-${esc(k.number)}">${esc(k.phrase)}</a>` +
        (k.literal ? ` — “${esc(k.literal)}”` : "") +
        `</li>`,
    )
    .join("\n");
  return (
    `<main class="phrase-ssg" data-phrase-ssg="${esc(id)}">` +
    `<nav aria-label="Breadcrumb"><a href="/">Home</a> / <a href="/country/${esc(country.slug)}">${esc(country.name)}</a> / #${esc(card.number)}</nav>` +
    `<h1>${esc(country.name)} — Phrase #${esc(card.number)}${masked ? "" : ": " + esc(card.phrase)}</h1>` +
    (card.ipa ? `<p>Pronunciation (IPA): <span class="ipa">${esc(card.ipa)}</span></p>` : "") +
    (card.literal ? `<p>Literal meaning: “${esc(card.literal)}”</p>` : "") +
    (card.feels_like ? `<p>${esc(card.feels_like)}</p>` : "") +
    `<p>${[card.type, card.register, card.risk ? `Risk: ${card.risk}` : ""].filter(Boolean).map(esc).join(" · ")}</p>` +
    `<p><a href="/country/${esc(country.slug)}">See all 10 phrases from ${esc(country.name)}</a></p>` +
    (others ? `<section aria-label="More phrases from ${esc(country.name)}"><h2>More phrases from ${esc(country.name)}</h2><ul>\n${others}\n</ul></section>` : "") +
    `</main>`
  );
}

function webPageLd(country, card, meta, masked = false) {
  const subject = masked ? meta.title : card.phrase;
  return {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: meta.title,
    description: meta.description,
    url: meta.url,
    inLanguage: "en",
    about: { "@type": "Thing", name: subject },
    isPartOf: { "@type": "WebSite", name: "How Every Country Swears", url: SITE },
    breadcrumb: {
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: `${SITE}/` },
        { "@type": "ListItem", position: 2, name: country.name, item: `${SITE}/country/${country.slug}` },
        { "@type": "ListItem", position: 3, name: subject, item: meta.url },
      ],
    },
  };
}

function main() {
  const t0 = Date.now();
  const shellPath = path.join(DIST, "index.html");
  if (!fs.existsSync(shellPath)) throw new Error(`Missing ${shellPath} — run vite build first`);
  const shell = fs.readFileSync(shellPath, "utf8");
  if (!/<div id="root"><\/div>/.test(shell)) throw new Error("[phrase-meta] shell has no empty #root");
  const { countries } = JSON.parse(fs.readFileSync(path.join(DATA, "countries.json"), "utf8"));
  const bySlug = new Map(countries.map((c) => [c.slug, c]));

  const sm = fs.readFileSync(path.join(ROOT, "client", "public", "sitemap.xml"), "utf8");
  const ids = [...sm.matchAll(/<loc>https:\/\/howeverycountryswears\.com\/phrase\/([^<\/]+)<\/loc>/g)].map((m) => m[1]);
  if (!ids.length) throw new Error("[phrase-meta] no /phrase/ URLs in client/public/sitemap.xml");
  const sitemapCount = ids.length;
  // Preview countries: public pages, linked from their prerendered country pages, but absent from the sitemap.
  for (const c of countries) {
    if (!PREVIEW_COUNTRIES.includes(c.slug)) continue;
    for (const k of c.cards) {
      const id = `${c.slug}-${k.number}`;
      if (!ids.includes(id)) ids.push(id);
    }
  }
  if (new Set(ids).size !== ids.length) throw new Error("[phrase-meta] duplicate /phrase/ URLs in sitemap");

  let n = 0;
  let longestTitle = 0;
  let longestDesc = 0;
  for (const id of ids) {
    if (!/^[a-z0-9-]+$/.test(id)) throw new Error(`[phrase-meta] bad sitemap phrase id: ${id}`);
    const parts = splitPhraseId(id);
    const country = parts && bySlug.get(parts.countrySlug);
    const card = country && country.cards.find((k) => k.number === parts.number);
    if (!card) throw new Error(`[phrase-meta] sitemap phrase not found in countries.json: ${id}`);
    const meta = getPhraseMeta(country, card);
    let html = setPhraseHead(shell, id, meta);
    const ld = `<script type="application/ld+json">\n${JSON.stringify(webPageLd(country, card, meta, MASKED_BANNED_WORD_PAGES.includes(id)), null, 2).replace(/</g, "\\u003c")}\n</script>\n`;
    html = html.replace(/<\/head>/i, `${ld}</head>`);
    html = html.replace(/<div id="root"><\/div>/, `<div id="root">${phraseBody(country, card, id)}</div>`);
    const dir = path.join(DIST, "phrase", id);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "index.html"), html, "utf8");
    longestTitle = Math.max(longestTitle, meta.title.length);
    longestDesc = Math.max(longestDesc, meta.description.length);
    n++;
  }
  console.log(
    `OK phrase html=${n} (sitemap /phrase/ urls=${sitemapCount}, preview-country phrases=${ids.length - sitemapCount}) longest title=${longestTitle} longest description=${longestDesc} ${Date.now() - t0}ms`,
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
