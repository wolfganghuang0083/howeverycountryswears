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

// ------------------------------------------------------------------ flags
// Every flag is drawn at its official aspect ratio (FLAGS[slug].ratio = height/width) inside the
// left panel, with the site's pop-art border + pink offset shadow.

/** n-pointed star centred at (cx, cy); inner radius ratio by point count. */
function star(cx, cy, r, fill, { points = 5, stroke = null, sw = 0 } = {}) {
  const inner = points === 7 ? 0.45 : 0.382;
  const pts = [];
  for (let i = 0; i < points * 2; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / points;
    const rr = i % 2 ? r * inner : r;
    pts.push(`${(cx + rr * Math.cos(a)).toFixed(2)},${(cy + rr * Math.sin(a)).toFixed(2)}`);
  }
  return `<polygon points="${pts.join(" ")}" fill="${fill}"${stroke ? ` stroke="${stroke}" stroke-width="${sw.toFixed(2)}" paint-order="stroke"` : ""}/>`;
}

/**
 * Union Jack in a 2:1 box (x, y, w, h). Widths in units of h/30 (official 30x60 pattern):
 * St Andrew white saltire 6; St Patrick red saltire 2, counterchanged (offset to one side of the
 * diagonal: broad white 3 / red 2 / narrow white 1, pinwheel order); St George white cross 10, red 6.
 */
export function unionSvg(x, y, w, h, [blue, white, red], id) {
  const u = h / 30;
  const cx = x + w / 2, cy = y + h / 2;
  const corners = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  const arms = corners.map(([kx, ky]) => {
    const dx = kx - cx, dy = ky - cy, len = Math.hypot(dx, dy);
    const nx = dy / len, ny = -dx / len; // d rotated 90° counter-clockwise (screen coords)
    const o = 2 * u;
    const P = (px, py) => `${px.toFixed(2)},${py.toFixed(2)}`;
    return `<polygon points="${P(cx, cy)} ${P(kx, ky)} ${P(kx + nx * o, ky + ny * o)} ${P(cx + nx * o, cy + ny * o)}" fill="${red}"/>`;
  });
  return (
    `<clipPath id="${id}"><rect x="${x}" y="${y}" width="${w}" height="${h}"/></clipPath>` +
    `<g clip-path="url(#${id})"><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${blue}"/>` +
    `<path d="M${x},${y} L${x + w},${y + h} M${x + w},${y} L${x},${y + h}" stroke="${white}" stroke-width="${(6 * u).toFixed(2)}"/>` +
    arms.join("") +
    `<rect x="${x}" y="${cy - 5 * u}" width="${w}" height="${10 * u}" fill="${white}"/>` +
    `<rect x="${cx - 5 * u}" y="${y}" width="${10 * u}" height="${h}" fill="${white}"/>` +
    `<rect x="${x}" y="${cy - 3 * u}" width="${w}" height="${6 * u}" fill="${red}"/>` +
    `<rect x="${cx - 3 * u}" y="${y}" width="${6 * u}" height="${h}" fill="${red}"/></g>`
  );
}

/** US: 13 stripes, canton 0.4 of the width over 7 stripes, 50 stars in 9 rows (6/5 alternating). */
function usSvg(x, y, w, h) {
  const out = [];
  const sh = h / 13;
  for (let i = 0; i < 13; i++) out.push(`<rect x="${x}" y="${(y + i * sh).toFixed(2)}" width="${w}" height="${(sh + 0.3).toFixed(2)}" fill="${i % 2 ? "#FFFFFF" : "#B22234"}"/>`);
  const cw = w * 0.4, ch = sh * 7;
  out.push(`<rect x="${x}" y="${y}" width="${cw.toFixed(2)}" height="${ch.toFixed(2)}" fill="#3C3B6E"/>`);
  const r = (h * 0.0616) / 2;
  for (let row = 0; row < 9; row++) {
    const cols = row % 2 ? [2, 4, 6, 8, 10] : [1, 3, 5, 7, 9, 11];
    for (const c of cols) out.push(star(x + (c * cw) / 12, y + ((row + 1) * ch) / 10, r, "#FFFFFF"));
  }
  return out.join("");
}

/** Australia / New Zealand: blue ensign, Union Jack in the upper hoist quarter + stars. */
function ensignSvg(x, y, w, h, slug) {
  const out = [`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#012169"/>`];
  out.push(unionSvg(x, y, w / 2, h / 2, ["#012169", "#FFFFFF", "#C8102E"], `u_${slug}`));
  const X = (f) => x + f * w, Y = (f) => y + f * h;
  if (slug === "australia") {
    out.push(star(X(0.25), Y(0.75), h * 0.15, "#FFFFFF", { points: 7 })); // Commonwealth Star
    // Southern Cross: Alpha, Beta, Gamma, Delta (7-pointed) + Epsilon (5-pointed)
    for (const [fx, fy] of [[0.75, 0.8333], [0.6333, 0.4583], [0.75, 0.1667], [0.8667, 0.4]])
      out.push(star(X(fx), Y(fy), h / 14, "#FFFFFF", { points: 7 }));
    out.push(star(X(0.8083), Y(0.5833), h / 24, "#FFFFFF"));
  } else {
    // NZ Southern Cross: four red 5-pointed stars with white outline.
    for (const [fx, fy, d] of [[0.75, 0.8, 0.1], [0.6667, 0.4667, 0.0833], [0.75, 0.1667, 0.0833], [0.8583, 0.4, 0.075]])
      out.push(star(X(fx), Y(fy), (h * d) / 2, "#C8102E", { stroke: "#FFFFFF", sw: h * 0.012 }));
  }
  return out.join("");
}

function stripesSvg(flag, x, y, w, h) {
  const out = [];
  const weights = flag.weights || flag.colors.map(() => 1);
  const total = weights.reduce((a, b) => a + b, 0);
  let pos = 0;
  flag.colors.forEach((col, i) => {
    const size = ((flag.layout === "v" ? w : h) * weights[i]) / total;
    out.push(
      flag.layout === "v"
        ? `<rect x="${(x + pos).toFixed(2)}" y="${y}" width="${(size + 0.3).toFixed(2)}" height="${h}" fill="${col}"/>`
        : `<rect x="${x}" y="${(y + pos).toFixed(2)}" width="${w}" height="${(size + 0.3).toFixed(2)}" fill="${col}"/>`,
    );
    pos += size;
  });
  return out.join("");
}

function flagBody(flag, slug, x, y, w, h) {
  switch (flag.layout) {
    case "us": return usSvg(x, y, w, h);
    case "union": return unionSvg(x, y, w, h, flag.colors, "u_main");
    case "ensign": return ensignSvg(x, y, w, h, slug);
    case "disc":
      return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#FFFFFF"/><circle cx="${x + w / 2}" cy="${y + h / 2}" r="${(h * 0.3).toFixed(2)}" fill="#BC002D"/>`;
    default:
      return (
        stripesSvg(flag, x, y, w, h) +
        (flag.emblem
          ? `<g><ellipse cx="${x + w / 2}" cy="${y + h * 0.5}" rx="${(h * 0.14).toFixed(2)}" ry="${(h * 0.16).toFixed(2)}" fill="none" stroke="#3A7D32" stroke-width="${(h * 0.035).toFixed(2)}" stroke-dasharray="${(h * 0.05).toFixed(2)} ${(h * 0.02).toFixed(2)}"/>` +
            `<ellipse cx="${x + w / 2}" cy="${y + h * 0.48}" rx="${(h * 0.075).toFixed(2)}" ry="${(h * 0.1).toFixed(2)}" fill="#8C5A2B"/></g>`
          : "")
      );
  }
}

/** Left panel (panelW x OG_H): flag at its official ratio, centred, border + pink offset shadow. */
function flagPanel(flag, slug, panelW) {
  const w = panelW - 64;
  const h = Math.round(w * flag.ratio);
  const x = 28, y = Math.round((OG_H - h) / 2) - 6;
  return (
    `<rect x="0" y="0" width="${panelW}" height="${OG_H}" fill="#241C17"/>` +
    `<rect x="${x + 12}" y="${y + 12}" width="${w}" height="${h}" fill="${PINK}"/>` +
    flagBody(flag, slug, x, y, w, h) +
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="#FFFFFF" stroke-width="4"/>`
  );
}

function assertClean(text, country) {
  if (BANNED_WORDS.test(text)) throw new Error(`[og] banned word in copy for ${country.slug}: ${text}`);
  const low = text.toLowerCase();
  for (const k of country.cards) {
    const p = String(k.phrase || "").trim();
    if (p.length >= 3 && low.includes(p.toLowerCase())) throw new Error(`[og] card phrase text in copy for ${country.slug}`);
  }
}

/** Wrap to maxLines; if it overflows, cut at a word boundary and add an ellipsis. */
export function wrapClamp(text, max, maxLines) {
  const lines = wrap(text, max);
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  let last = kept[maxLines - 1];
  while (last.length > max - 1) last = last.replace(/\s*\S+$/, "");
  kept[maxLines - 1] = last.replace(/[\s,:;–—-]+$/, "") + "…";
  return kept;
}

/**
 * Country card: brand, country name, risk range, one recognition line.
 * Blog card:    brand + "HECS BLOG", post title (wrapped/clamped), country name, risk range.
 */
export function cardSvg({ country, line, title, kind }) {
  const flag = FLAGS[country.slug];
  if (!flag) throw new Error(`[og] no flag for ${country.slug}`);
  assertClean(country.name, country);
  const risk = riskRange(country);
  const FW = 380;
  const X = FW + 60;
  const AVAIL = OG_W - X - 50;
  const riskLabel = risk ? (risk.min === risk.max ? LEVELS[risk.min] : `${LEVELS[risk.min]} to ${LEVELS[risk.max]}`) : "Varies";
  const meter = (segY) =>
    LEVELS.map((lvl, i) => {
      const on = risk && i >= risk.min && i <= risk.max;
      const x = X + i * (128 + 10);
      return (
        `<rect x="${x}" y="${segY}" width="128" height="22" rx="4" fill="${on ? PINK : "#3A322C"}"/>` +
        `<text x="${x + 64}" y="${segY + 50}" text-anchor="middle" font-family="DejaVu Sans" font-weight="bold" font-size="17" fill="${on ? "#FFFFFF" : "#7A6F66"}">${lvl.toUpperCase()}</text>`
      );
    }).join("") +
    `<text x="${X}" y="${segY - 16}" font-family="DejaVu Sans" font-weight="bold" font-size="20" letter-spacing="1" fill="#B8ADA3">RISK: ${xml(riskLabel.toUpperCase())}</text>`;
  const name = country.name.toUpperCase();
  let body;
  if (kind === "blog") {
    if (!title) throw new Error(`[og] blog card needs a title (${country.slug})`);
    assertClean(title, country);
    const tl = wrapClamp(title, 30, 3);
    const nameSize = Math.min(64, Math.floor(AVAIL / (name.length * 0.46)));
    body =
      `<text x="${X}" y="122" font-family="DejaVu Sans" font-weight="bold" font-size="19" letter-spacing="1" fill="#B8ADA3">HECS BLOG</text>` +
      tl.map((l, i) => `<text x="${X}" y="${180 + i * 50}" font-family="DejaVu Sans" font-weight="bold" font-size="38" fill="#FFF7EF">${xml(l)}</text>`).join("") +
      `<text x="${X}" y="${180 + tl.length * 50 + 52}" font-family="Bangers" font-size="${nameSize}" letter-spacing="1" fill="#FFFFFF">${xml(name)}</text>` +
      meter(470);
  } else {
    assertClean(line, country);
    const nameSize = Math.min(128, Math.floor(AVAIL / (name.length * 0.46)));
    body =
      `<text x="${X}" y="${118 + nameSize * 0.95}" font-family="Bangers" font-size="${nameSize}" letter-spacing="1" fill="#FFFFFF">${xml(name)}</text>` +
      meter(345) +
      wrap(line, 34).slice(0, 3).map((l, i) => `<text x="${X}" y="${468 + i * 44}" font-family="DejaVu Sans" font-weight="bold" font-size="33" fill="#FFF7EF">${xml(l)}</text>`).join("");
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${OG_W}" height="${OG_H}" viewBox="0 0 ${OG_W} ${OG_H}">
<rect width="${OG_W}" height="${OG_H}" fill="${INK}"/>
<g>${flagPanel(flag, country.slug, FW)}</g>
<rect x="${FW}" y="0" width="14" height="${OG_H}" fill="${PINK}"/>
<text x="${X}" y="82" font-family="Bangers" font-size="40" letter-spacing="2" fill="${PINK}">HOW EVERY COUNTRY SWEARS</text>
${body}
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
  const posts = JSON.parse(fs.readFileSync(path.join(DATA, "blog-posts.json"), "utf8"));
  for (const [slug, v] of Object.entries(OG_POSTS)) {
    const post = posts.find((p) => p.slug === slug && (p.lang || "en") === "en");
    if (!post || post.draft) throw new Error(`[og] ${slug} is not a live EN post`);
    jobs.push({ kind: "blog", slug, rel: ogImagePath("blog", slug), country: get(v.country), title: post.title });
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
      if (p) { img = SITE + p; alt = `${post.title} (${countryName.get(OG_POSTS[post.slug].country)}). HECS Blog`; }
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
