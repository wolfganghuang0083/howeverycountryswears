#!/usr/bin/env node
/**
 * HECS — static <head> for Traditional Chinese pages (/zh-tw/*) + hreflang pairs with English.
 *
 * Problem: every /zh-tw/* and /es/* route (except /es/blog*) is served the SPA shell
 * dist/index.html, whose canonical is the homepage (https://howeverycountryswears.com) and which
 * has no hreflang. zh-tw pages carry real Traditional Chinese content, so they should be
 * canonical to themselves and paired with their English counterpart.
 *
 * What this does (after the other prerender steps):
 *   1. Writes dist/zh-tw/.../index.html for zh-tw pages that have Chinese content:
 *      /zh-tw, /zh-tw/country/<slug> (100), /zh-tw/region/<slug> (11), /zh-tw/rankings (+4 categories),
 *      /zh-tw/community, /zh-tw/get-the-book, /zh-tw/phrase/<id>.
 *      Each gets <html lang="zh-TW">, its own title (same strings the React page sets),
 *      canonical + og:url = itself, and hreflang en / zh-TW / x-default.
 *      The body stays the empty #root shell, exactly as today (no prerendered body).
 *   2. Adds hreflang en / zh-TW / x-default to the prerendered English /country/<slug> pages
 *      (head only; canonical unchanged).
 *   Not touched: /zh-tw/about (English content), all /es/* (English content except the blog,
 *   which already has its own canonical + hreflang), English pages served from the shared shell
 *   (/, /region/*, /rankings*, /about, /phrase/*, /community, /get-the-book), sitemap.xml.
 *
 * Usage (after the build's prerender steps): node scripts/prerender-locale-meta.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { normalizeLocaleData } from "../client/src/lib/localeDataNormalize.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const DIST = path.join(ROOT, "dist");
const DATA = path.join(ROOT, "client", "src", "data");
const SITE = "https://howeverycountryswears.com";
const MARK = "data-locale-hreflang";

const esc = (s) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const en = JSON.parse(fs.readFileSync(path.join(DATA, "countries.json"), "utf8"));
const zh = normalizeLocaleData(JSON.parse(fs.readFileSync(path.join(DATA, "countries-zh-tw.json"), "utf8")));
const zhBySlug = new Map(zh.countries.map((c) => [c.slug, c]));

// Same category slugs / titleZh as RankingsPage.
const RANKING_ZH = {
  "most-dangerous": "最危險",
  funniest: "最搞笑",
  "most-creative": "最有創意",
  "nuclear-options": "核彈級",
};

function hreflangLinks(enPath, zhPath) {
  const enUrl = SITE + enPath;
  const zhUrl = SITE + zhPath;
  return [
    '<link rel="alternate" hreflang="en" href="' + enUrl + '" ' + MARK + " />",
    '<link rel="alternate" hreflang="zh-TW" href="' + zhUrl + '" ' + MARK + " />",
    '<link rel="alternate" hreflang="x-default" href="' + enUrl + '" ' + MARK + " />",
  ].join("\n");
}

function setOrInsert(html, re, tag) {
  if (re.test(html)) return html.replace(re, tag);
  return html.replace(/<\/head>/i, tag + "\n</head>");
}

function zhHead(shell, { title, zhPath, enPath }) {
  const url = SITE + zhPath;
  let html = shell;
  html = html.replace(/<html([^>]*)\slang="[^"]*"/i, '<html$1 lang="zh-TW"');
  if (title) html = html.replace(/<title>[^<]*<\/title>/i, "<title>" + esc(title) + "</title>");
  html = setOrInsert(html, /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i, '<link rel="canonical" href="' + url + '" />');
  html = setOrInsert(html, /<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/i, '<meta property="og:url" content="' + url + '" />');
  html = html.replace(/<\/head>/i, hreflangLinks(enPath, zhPath) + "\n</head>");
  return html;
}

function writePage(relDir, html) {
  const dir = path.join(DIST, relDir);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "index.html"), html, "utf8");
}

const shell = fs.readFileSync(path.join(DIST, "index.html"), "utf8");
if (/hreflang=/.test(shell)) throw new Error("[locale-meta] shell unexpectedly has hreflang");

let written = 0;
const add = (zhPath, enPath, title) => {
  writePage(zhPath.replace(/^\//, ""), zhHead(shell, { title, zhPath, enPath }));
  written++;
};

add("/zh-tw", "/", "全球髒話文化指南 — 1,000 個片語，100 個國家");
for (const c of en.countries) {
  const z = zhBySlug.get(c.slug);
  add("/zh-tw/country/" + c.slug, "/country/" + c.slug, ((z && z.name) || c.name) + " 髒話 — 10 個片語含發音 | 全球髒話文化指南");
}
for (const p of zh.parts) {
  add("/zh-tw/region/" + p.slug, "/region/" + p.slug, p.title + " — 各國髒話 | 全球髒話文化指南");
}
add("/zh-tw/rankings", "/rankings", RANKING_ZH["most-dangerous"] + "髒話排行榜 | 全球髒話文化指南");
for (const [slug, t] of Object.entries(RANKING_ZH)) {
  add("/zh-tw/rankings/" + slug, "/rankings/" + slug, t + "髒話排行榜 | 全球髒話文化指南");
}
add("/zh-tw/community", "/community", "社群 — 全球髒話文化指南");
add("/zh-tw/get-the-book", "/get-the-book", "購買書籍 — 全球髒話文化指南 | 1,000 個片語 · 100 個國家");
let phrases = 0;
for (const c of en.countries) {
  const z = zhBySlug.get(c.slug);
  for (const card of c.cards) {
    const zc = z && (z.cards || []).find((k) => k.number === card.number);
    const phrase = (zc && zc.phrase) || card.phrase;
    const name = (z && z.name) || c.name;
    add(
      "/zh-tw/phrase/" + c.slug + "-" + card.number,
      "/phrase/" + c.slug + "-" + card.number,
      "「" + phrase + "」— " + name + " 髒話 #" + card.number + " 附發音 | 全球髒話文化指南",
    );
    phrases++;
  }
}

// English country pages (prerendered): add the hreflang set, keep everything else.
let enCountry = 0;
for (const c of en.countries) {
  const file = path.join(DIST, "country", c.slug, "index.html");
  if (!fs.existsSync(file)) continue;
  let html = fs.readFileSync(file, "utf8");
  if (html.includes(MARK)) continue;
  html = html.replace(/<\/head>/i, hreflangLinks("/country/" + c.slug, "/zh-tw/country/" + c.slug) + "\n</head>");
  fs.writeFileSync(file, html, "utf8");
  enCountry++;
}

console.log("OK locale meta: zh-tw pages=" + written + " (phrases=" + phrases + "), en country hreflang=" + enCountry);

// --- Untranslated locale pages: canonical -> the matching English page (option 2, Albedo 12/16) ---
// /es/* pages other than the blog carry English content, as does /zh-tw/about. Their canonical and
// og:url point at the English counterpart (e.g. /es/country/nepal -> /country/nepal, /es -> /).
// /es/about and /zh-tw/about -> /about, as decided (note: /about itself is canonical to the homepage).
// No hreflang is added, nothing is noindexed, /es/blog* and sitemap are not touched.
function englishCanonicalHtml(shellHtml, enPath) {
  const url = enPath === "/" ? SITE : SITE + enPath;
  let html = shellHtml;
  html = setOrInsert(html, /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i, '<link rel="canonical" href="' + url + '" />');
  html = setOrInsert(html, /<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/i, '<meta property="og:url" content="' + url + '" />');
  return html;
}

let untranslated = 0;
const addEn = (localePath, enPath) => {
  writePage(localePath.replace(/^\//, ""), englishCanonicalHtml(shell, enPath));
  untranslated++;
};
const enTargets = [["/", "/"], ["/about", "/about"], ["/community", "/community"], ["/get-the-book", "/get-the-book"], ["/rankings", "/rankings"]];
for (const slug of Object.keys(RANKING_ZH)) enTargets.push(["/rankings/" + slug, "/rankings/" + slug]);
for (const c of en.countries) enTargets.push(["/country/" + c.slug, "/country/" + c.slug]);
for (const p of en.parts) enTargets.push(["/region/" + p.slug, "/region/" + p.slug]);
for (const c of en.countries) for (const card of c.cards) enTargets.push(["/phrase/" + c.slug + "-" + card.number, "/phrase/" + c.slug + "-" + card.number]);
for (const [rest, enPath] of enTargets) addEn(rest === "/" ? "/es" : "/es" + rest, enPath);
addEn("/zh-tw/about", "/about");
console.log("OK untranslated locale canonical -> English: " + untranslated + " pages");
