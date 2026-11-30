#!/usr/bin/env node
/**
 * HECS — build-time share images + per-page share tags (runs LAST in `pnpm build`).
 *
 * 1. Renders batch-1 1200x630 PNGs (scripts/og-batch.mjs) to dist/og/{country,blog}/<slug>.png
 *    with @resvg/resvg-js (devDependency, build only, bundled fonts; no runtime service).
 * 2. Rewrites the <head> of every prerendered dist/**\/index.html so non-JS bots
 *    (api/bot-page.js serves these files) see each page's own share tags:
 *      blog posts: og:title / og:description / og:url (canonical) / og:type=article /
 *                  article:published_time / twitter:title / twitter:description
 *      all pages:  og:image + twitter:image (own PNG or the book-cover fallback),
 *                  robots max-image-preview:large unless the page is noindex.
 *
 * Usage (after vite build + prerender-blog + prerender-country-meta): node scripts/og-images.mjs
 *        node scripts/og-images.mjs --images-only <outDir>   (just the PNGs, for review)
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  SITE, DEFAULT_OG_IMAGE, OG_W, OG_H, FLAGS, OG_COUNTRIES, OG_POSTS, BANNED_WORDS, ogImagePath,
} from "./og-batch.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const DIST = path.join(ROOT, "dist");
const DATA = path.join(ROOT, "client", "src", "data");
const FONTS = path.join(__dirname, "og-fonts");
// Mirror of client/src/lib/data.ts (PREVIEW_COUNTRIES + isLockedContent: part >= 8 is book-locked).
const PREVIEW_COUNTRIES = ["egypt", "kenya", "mexico", "samoa"];
const isLocked = (c) => !PREVIEW_COUNTRIES.includes(c.slug) && Number(c.part_id) >= 8;

const PINK = "#F0198A";
const INK = "#17120F";
const LEVELS = ["Low", "Mild", "Moderate", "Severe", "Extreme"];

export function xml(s) {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
const attr = xml;

/** Risk range from the cards that are public on the live page (locked countries: cards 1–3 only). */
export function riskRange(c) {
  const cards = isLocked(c) ? c.cards.slice(0, 3) : c.cards;
  const idx = [];
  for (const k of cards) {
    const r = String(k.risk || "").toLowerCase();
    const i = LEVELS.findIndex((l) => r.includes(l.toLowerCase()));
    if (i >= 0) idx.push(i);
  }
  if (!idx.length) return null;
  return { min: Math.min(...idx), max: Math.max(...idx) };
}

function wrap(text, max) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let cur = "";
  for (const w of words) {
    if (cur && (cur + " " + w).length > max) { lines.push(cur); cur = w; } else cur = cur ? cur + " " + w : w;
  }
  if (cur) lines.push(cur);
  return lines;
}

function star(cx, cy, r, fill, stroke) {
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.42 : r;
    pts.push(`${(cx + rr * Math.cos(a)).toFixed(1)},${(cy + rr * Math.sin(a)).toFixed(1)}`);
  }
  return `<polygon points="${pts.join(" ")}" fill="${fill}"${stroke ? ` stroke="${stroke}" stroke-width="${(r * 0.18).toFixed(1)}"` : ""}/>`;
}

function unionSvg(x, y, w, h, [blue, white, red], id) {
  const t = Math.min(w, h);
  return (
    `<clipPath id="${id}"><rect x="${x}" y="${y}" width="${w}" height="${h}"/></clipPath>` +
    `<g clip-path="url(#${id})"><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${blue}"/>` +
    `<path d="M${x},${y} L${x + w},${y + h} M${x + w},${y} L${x},${y + h}" stroke="${white}" stroke-width="${(t * 0.2).toFixed(1)}"/>` +
    `<path d="M${x},${y} L${x + w},${y + h} M${x + w},${y} L${x},${y + h}" stroke="${red}" stroke-width="${(t * 0.066).toFixed(1)}"/>` +
    `<rect x="${x}" y="${y + h / 2 - t / 6}" width="${w}" height="${t / 3}" fill="${white}"/>` +
    `<rect x="${x + w / 2 - t / 6}" y="${y}" width="${t / 3}" height="${h}" fill="${white}"/>` +
    `<rect x="${x}" y="${y + h / 2 - t / 10}" width="${w}" height="${t / 5}" fill="${red}"/>` +
    `<rect x="${x + w / 2 - t / 10}" y="${y}" width="${t / 5}" height="${h}" fill="${red}"/></g>`
  );
}

function flagSvg(flag, w, h) {
  const out = [];
  if (flag.layout === "union") return unionSvg(0, 0, w, h, flag.colors, "u1");
  if (flag.layout === "ensign") {
    out.push(`<rect x="0" y="0" width="${w}" height="${h}" fill="${flag.colors[0]}"/>`);
    out.push(unionSvg(0, 0, w, Math.round(h * 0.42), flag.colors, "u2"));
    const white = flag.colors[1];
    const nz = flag.stars !== white;
    const s = (cx, cy, r) => star(cx, cy, r, flag.stars, nz ? white : null);
    if (!nz) out.push(star(w * 0.3, h * 0.66, 34, white)); // Commonwealth star
    out.push(s(w * 0.72, h * 0.56, 20), s(w * 0.56, h * 0.72, 20), s(w * 0.86, h * 0.7, 20), s(w * 0.72, h * 0.9, 22));
    if (!nz) out.push(star(w * 0.79, h * 0.78, 11, white));
    return out.join("");
  }
  if (flag.layout === "disc") {
    out.push(`<rect x="0" y="0" width="${w}" height="${h}" fill="${flag.colors[0]}"/>`);
    out.push(`<circle cx="${w / 2}" cy="${h / 2}" r="${Math.round(w * 0.3)}" fill="${flag.colors[1]}"/>`);
    return out.join("");
  }
  const weights = flag.weights || flag.colors.map(() => 1);
  const total = weights.reduce((a, b) => a + b, 0);
  let pos = 0;
  flag.colors.forEach((col, i) => {
    const size = ((flag.layout === "v" ? w : h) * weights[i]) / total;
    out.push(
      flag.layout === "v"
        ? `<rect x="${pos.toFixed(2)}" y="0" width="${(size + 0.5).toFixed(2)}" height="${h}" fill="${col}"/>`
        : `<rect x="0" y="${pos.toFixed(2)}" width="${w}" height="${(size + 0.5).toFixed(2)}" fill="${col}"/>`,
    );
    pos += size;
  });
  if (flag.canton) out.push(`<rect x="0" y="0" width="${Math.round(w * 0.62)}" height="${Math.round((h * 4) / 7)}" fill="${flag.canton}"/>`);
  return out.join("");
}

/** Card copy is exactly: brand, (blog tag), country name, risk range, one recognition line. */
export function cardSvg({ country, line, kind }) {
  const flag = FLAGS[country.slug];
  if (!flag) throw new Error(`[og] no flag colors for ${country.slug}`);
  if (BANNED_WORDS.test(line) || BANNED_WORDS.test(country.name)) throw new Error(`[og] banned word in copy for ${country.slug}`);
  for (const k of country.cards) {
    const p = String(k.phrase || "").trim();
    if (p.length >= 3 && line.toLowerCase().includes(p.toLowerCase())) throw new Error(`[og] card phrase text in line for ${country.slug}`);
  }
  const risk = riskRange(country);
  const FW = 380;
  const X = FW + 60;
  const AVAIL = OG_W - X - 50;
  const name = country.name.toUpperCase();
  const nameSize = Math.min(128, Math.floor(AVAIL / (name.length * 0.46)));
  const lines = wrap(line, 34).slice(0, 3);
  const seg = 128, gap = 10, segY = 345;
  const meter = LEVELS.map((lvl, i) => {
    const on = risk && i >= risk.min && i <= risk.max;
    const x = X + i * (seg + gap);
    return (
      `<rect x="${x}" y="${segY}" width="${seg}" height="22" rx="4" fill="${on ? PINK : "#3A322C"}"/>` +
      `<text x="${x + seg / 2}" y="${segY + 50}" text-anchor="middle" font-family="DejaVu Sans" font-weight="bold" font-size="17" fill="${on ? "#FFFFFF" : "#7A6F66"}">${lvl.toUpperCase()}</text>`
    );
  }).join("");
  const riskLabel = risk ? (risk.min === risk.max ? LEVELS[risk.min] : `${LEVELS[risk.min]} to ${LEVELS[risk.max]}`) : "Varies";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${OG_W}" height="${OG_H}" viewBox="0 0 ${OG_W} ${OG_H}">
<rect width="${OG_W}" height="${OG_H}" fill="${INK}"/>
<g>${flagSvg(flag, FW, OG_H)}</g>
<rect x="${FW}" y="0" width="14" height="${OG_H}" fill="${PINK}"/>
<text x="${X}" y="82" font-family="Bangers" font-size="40" letter-spacing="2" fill="${PINK}">HOW EVERY COUNTRY SWEARS</text>
${kind === "blog" ? `<text x="${X}" y="118" font-family="DejaVu Sans" font-weight="bold" font-size="19" letter-spacing="1" fill="#B8ADA3">HECS BLOG · RECOGNITION GUIDE</text>` : ""}
<text x="${X}" y="${118 + nameSize * 0.95}" font-family="Bangers" font-size="${nameSize}" letter-spacing="1" fill="#FFFFFF">${xml(name)}</text>
<text x="${X}" y="${segY - 16}" font-family="DejaVu Sans" font-weight="bold" font-size="20" letter-spacing="1" fill="#B8ADA3">RISK: ${xml(riskLabel.toUpperCase())}</text>
${meter}
${lines.map((l, i) => `<text x="${X}" y="${468 + i * 44}" font-family="DejaVu Sans" font-weight="bold" font-size="33" fill="#FFF7EF">${xml(l)}</text>`).join("\n")}
<text x="${X}" y="${OG_H - 26}" font-family="DejaVu Sans" font-weight="bold" font-size="21" fill="${PINK}">howeverycountryswears.com</text>
</svg>`;
}

async function renderPng(svg) {
  const { Resvg } = await import("@resvg/resvg-js");
  const r = new Resvg(svg, {
    fitTo: { mode: "original" },
    font: {
      loadSystemFonts: false,
      fontFiles: [path.join(FONTS, "Bangers-Regular.ttf"), path.join(FONTS, "DejaVuSans-Bold.ttf")],
      defaultFontFamily: "DejaVu Sans",
    },
  });
  const png = r.render();
  if (png.width !== OG_W || png.height !== OG_H) throw new Error(`[og] bad size ${png.width}x${png.height}`);
  return png.asPng();
}

export function batchJobs() {
  const { countries } = JSON.parse(fs.readFileSync(path.join(DATA, "countries.json"), "utf8"));
  const bySlug = new Map(countries.map((c) => [c.slug, c]));
  const get = (slug) => {
    const c = bySlug.get(slug);
    if (!c) throw new Error(`[og] unknown country ${slug}`);
    return c;
  };
  const jobs = [];
  for (const [slug, line] of Object.entries(OG_COUNTRIES)) {
    const c = get(slug);
    if (isLocked(c)) throw new Error(`[og] ${slug} is book-locked; not allowed in batch`);
    jobs.push({ kind: "country", slug, rel: ogImagePath("country", slug), country: c, line });
  }
  for (const [slug, v] of Object.entries(OG_POSTS)) {
    jobs.push({ kind: "blog", slug, rel: ogImagePath("blog", slug), country: get(v.country), line: v.line });
  }
  return jobs;
}

async function writeImages(outRoot, flat) {
  const jobs = batchJobs();
  const written = [];
  for (const j of jobs) {
    const png = await renderPng(cardSvg(j));
    const file = flat ? path.join(outRoot, `${j.kind}-${j.slug}.png`) : path.join(outRoot, ...j.rel.split("/").filter(Boolean));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, png);
    written.push(file);
  }
  return written;
}

// ---------------------------------------------------------------- head tags
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const unesc = (s) => String(s).replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const keyRe = (a, key) => new RegExp(`<meta\\s+${a}="${key.replace(/[.:]/g, "\\$&")}"\\s+content="[^"]*"\\s*\\/?>\\n?`, "i");

/** Replace the tag in place, or insert it before </head>. */
export function setMeta(html, a, key, value) {
  const tag = `<meta ${a}="${key}" content="${esc(value)}" />`;
  const re = keyRe(a, key);
  if (re.test(html)) return html.replace(re, (m) => tag + (m.endsWith("\n") ? "\n" : ""));
  return html.replace(/<\/head>/i, `    ${tag}\n  </head>`);
}
function dropMeta(html, a, key) {
  return html.replace(new RegExp(`\\s*<meta\\s+${a}="${key.replace(/[.:]/g, "\\$&")}"\\s+content="[^"]*"\\s*\\/?>`, "gi"), "");
}
function getTitle(html) {
  const m = html.match(/<title>([^<]*)<\/title>/i);
  return m ? unesc(m[1]) : "";
}
function getMeta(html, a, key) {
  const m = html.match(keyRe(a, key));
  const v = m && m[0].match(/content="([^"]*)"/);
  return v ? unesc(v[1]) : "";
}
function getCanonical(html) {
  const m = html.match(/<link\s+rel="canonical"\s+href="([^"]*)"/i);
  return m ? unesc(m[1]) : "";
}

export function setRobotsLarge(html) {
  const m = html.match(/<meta\s+name="robots"\s+content="([^"]*)"\s*\/?>/i);
  if (m) {
    if (/noindex|max-image-preview/i.test(m[1])) return html;
    return html.replace(m[0], `<meta name="robots" content="${esc(m[1] + ", max-image-preview:large")}" />`);
  }
  return html.replace(/<\/head>/i, `    <meta name="robots" content="max-image-preview:large" />\n  </head>`);
}

export function setImage(html, url, alt) {
  html = setMeta(html, "property", "og:image", url);
  html = setMeta(html, "name", "twitter:image", url);
  if (url.endsWith(".png")) {
    html = setMeta(html, "property", "og:image:type", "image/png");
    html = setMeta(html, "property", "og:image:width", String(OG_W));
    html = setMeta(html, "property", "og:image:height", String(OG_H));
    html = setMeta(html, "property", "og:image:alt", alt);
    html = setMeta(html, "name", "twitter:image:alt", alt);
  } else {
    for (const k of ["og:image:type", "og:image:width", "og:image:height", "og:image:alt"]) html = dropMeta(html, "property", k);
    html = dropMeta(html, "name", "twitter:image:alt");
  }
  return html;
}

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full, out);
    else if (e.name === "index.html") out.push(full);
  }
  return out;
}

function patchHeads() {
  const posts = JSON.parse(fs.readFileSync(path.join(DATA, "blog-posts.json"), "utf8"));
  const postAt = new Map(posts.map((p) => [(p.lang === "es" ? "es/blog/" : "blog/") + p.slug, p]));
  const { countries } = JSON.parse(fs.readFileSync(path.join(DATA, "countries.json"), "utf8"));
  const countryName = new Map(countries.map((c) => [c.slug, c.name]));
  let n = 0, own = 0;
  for (const file of walk(DIST)) {
    const rel = path.relative(DIST, path.dirname(file)).split(path.sep).join("/");
    let html = fs.readFileSync(file, "utf8");
    const post = postAt.get(rel);
    const cm = rel.match(/^country\/([a-z0-9-]+)$/);
    let img = DEFAULT_OG_IMAGE;
    let alt = "";
    if (post) {
      const url = `${SITE}/${rel}/`;
      html = setMeta(html, "property", "og:title", post.title);
      html = setMeta(html, "property", "og:description", post.description || "");
      html = setMeta(html, "property", "og:url", url);
      html = setMeta(html, "property", "og:type", "article");
      if (/^\d{4}-\d{2}-\d{2}$/.test(String(post.date || ""))) html = setMeta(html, "property", "article:published_time", post.date);
      html = setMeta(html, "name", "twitter:title", post.title);
      html = setMeta(html, "name", "twitter:description", post.description || "");
      const p = post.lang === "es" ? null : ogImagePath("blog", post.slug);
      if (p) { img = SITE + p; alt = `${countryName.get(OG_POSTS[post.slug].country)}: recognize it, don't use it. How Every Country Swears`; }
    } else if (rel === "blog" || rel === "es/blog") {
      // Blog indexes: own title/description/url instead of the homepage ones.
      html = setMeta(html, "property", "og:title", getTitle(html));
      html = setMeta(html, "property", "og:description", getMeta(html, "name", "description"));
      html = setMeta(html, "property", "og:url", getCanonical(html));
      html = setMeta(html, "name", "twitter:title", getTitle(html));
      html = setMeta(html, "name", "twitter:description", getMeta(html, "name", "description"));
    } else if (cm) {
      const p = ogImagePath("country", cm[1]);
      if (p) { img = SITE + p; alt = `${countryName.get(cm[1])}: recognize it, don't use it. How Every Country Swears`; }
    }
    if (img !== DEFAULT_OG_IMAGE) own++;
    html = setImage(html, img, alt);
    html = setRobotsLarge(html);
    fs.writeFileSync(file, html, "utf8");
    n++;
  }
  // Root shell (dist/index.html) is also the SPA fallback; give it the robots directive too.
  return { n, own };
}

async function main() {
  const args = process.argv.slice(2);
  if (args[0] === "--images-only") {
    const out = path.resolve(args[1] || path.join(ROOT, "og-review"));
    const files = await writeImages(out, true);
    console.log(files.join("\n"));
    return;
  }
  if (!fs.existsSync(path.join(DIST, "index.html"))) throw new Error("[og] dist/index.html missing — run vite build first");
  const files = await writeImages(path.join(DIST), false);
  console.log(`OK og images=${files.length}`);
  const r = patchHeads();
  console.log(`OK og heads=${r.n} own-image=${r.own}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
