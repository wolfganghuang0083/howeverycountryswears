#!/usr/bin/env node
/**
 * HECS — static HTML for the English "shell" pages that Googlebot otherwise receives as the empty
 * SPA shell (dist/index.html): 11 /region/<slug>, 5 /rankings[/<category>], /about.
 *
 * Same mechanism as scripts/prerender-country-meta.mjs: start from the built shell, swap <title>,
 * meta description, og/twitter title+description, og:url and canonical, add JSON-LD, and put the
 * page's main content + internal <a href> links inside #root.
 *
 * No visible change / no flash: the app mounts with createRoot() (client/src/main.tsx), which
 * replaces whatever is inside #root. Until the JS bundle runs, the prerendered markup would be
 * painted unstyled-by-React, so the block is wrapped in <div hidden data-ssg-shell>. Crawlers still
 * read hidden content in the HTML; human visitors see the same empty #root as today until React
 * renders. Nothing here changes client code.
 *
 * Locked regions (Part 8–11): mirrors RegionPage for logged-out visitors — preview countries
 * (egypt, kenya, mexico, samoa) are linked with their first phrase; other locked countries are
 * listed by name WITHOUT links or phrases (the live page shows them as locked teasers).
 * Rankings: mirrors RankingsPage filters; phrases of locked countries are listed as text only
 * (no link, no phrase text), because their phrase pages are not public.
 *
 * Titles: the strings the React pages already set (RegionPage / RankingsPage document.title).
 * Descriptions: existing on-page copy where it exists; otherwise neutral factual English.
 * All new titles/descriptions are listed in the PR for KDP發行 to confirm.
 *
 * Does not touch the sitemap. Runs before og-images.mjs (adds robots/og:image to every page).
 *
 * Usage (after vite build): node scripts/prerender-shell-pages.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const DIST = path.join(ROOT, "dist");
const DATA = path.join(ROOT, "client", "src", "data");
const SITE = "https://howeverycountryswears.com";
// Mirror of client/src/lib/data.ts
const PREVIEW_COUNTRIES = ["egypt", "kenya", "mexico", "samoa"];
const isLockedContent = (partId, slug) => !(slug && PREVIEW_COUNTRIES.includes(slug)) && Number(partId) >= 8;

export function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
// Mirror of getRiskLevel in client/src/lib/data.ts
function riskLevel(risk) {
  const r = String(risk || "");
  if (r.includes("Extreme") || r.includes("🔴")) return "extreme";
  if (r.includes("Severe") || r.includes("⚠️⚠️⚠️")) return "severe";
  if (r.includes("High") || r.includes("🟠")) return "high";
  if (r.includes("Medium") || r.includes("🟡")) return "moderate";
  if (r.includes("Mild")) return "mild";
  return "low";
}

// Mirrors categoriesEn in client/src/pages/RankingsPage.tsx
const RANKING_CATEGORIES = [
  {
    slug: "most-dangerous",
    title: "Most Dangerous",
    description: "Phrases with Extreme or Severe risk ratings — use at your own peril",
    filter: (card) => ["extreme", "severe"].includes(riskLevel(card.risk)),
  },
  {
    slug: "funniest",
    title: "Funniest",
    description: "Creative Genius phrases — the most imaginative insults from around the world",
    filter: (card) => card.type === "Creative Genius",
  },
  {
    slug: "most-creative",
    title: "Most Creative",
    description: "Cultural Special phrases — unique to each country's culture",
    filter: (card) => card.type === "Cultural Special",
  },
  {
    slug: "nuclear-options",
    title: "Nuclear Options",
    description: "The absolute worst thing you can say in each country",
    filter: (card) => card.type === "Nuclear Option",
  },
];
const RANKINGS_INTRO = "Browse the most extreme, creative, and hilarious profanity from around the world";

const metaRe = (attr, key) =>
  new RegExp("<meta\\s+" + attr + "=\"" + key.replace(/[.:]/g, "\\$&") + "\"\\s+content=\"[^\"]*\"\\s*\\/?>", "i");

function setHead(html, { id, title, description, url }) {
  const t = esc(title);
  const d = esc(description);
  const swaps = [
    ["title", /<title>[^<]*<\/title>/i, "<title>" + t + "</title>"],
    ["description", metaRe("name", "description"), "<meta name=\"description\" content=\"" + d + "\" />"],
    ["og:title", metaRe("property", "og:title"), "<meta property=\"og:title\" content=\"" + t + "\" />"],
    ["og:description", metaRe("property", "og:description"), "<meta property=\"og:description\" content=\"" + d + "\" />"],
    ["og:url", metaRe("property", "og:url"), "<meta property=\"og:url\" content=\"" + url + "\" />"],
    ["twitter:title", metaRe("name", "twitter:title"), "<meta name=\"twitter:title\" content=\"" + t + "\" />"],
    ["twitter:description", metaRe("name", "twitter:description"), "<meta name=\"twitter:description\" content=\"" + d + "\" />"],
    ["canonical", /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i, "<link rel=\"canonical\" href=\"" + url + "\" />"],
  ];
  for (const [label, re, rep] of swaps) {
    if (!re.test(html)) throw new Error("[shell-pages] " + id + ": shell has no " + label + " tag");
    html = html.replace(re, rep);
  }
  return html;
}

const a = (href, text) => "<a href=\"" + esc(href) + "\">" + esc(text) + "</a>";

function siteNav(parts) {
  return (
    "<nav aria-label=\"Site\"><ul>" +
    "<li>" + a("/", "Home") + "</li>" +
    "<li>" + a("/blog/", "HECS Blog") + "</li>" +
    "<li>" + a("/rankings", "Rankings") + "</li>" +
    "<li>" + a("/about", "About") + "</li>" +
    "</ul></nav>" +
    "<nav aria-label=\"Regions\"><h2>Regions</h2><ul>" +
    parts.map((p) => "<li>" + a("/region/" + p.slug, p.title) + "</li>").join("") +
    "</ul></nav>"
  );
}

function regionBody(part, parts, bySlug) {
  const locked = Number(part.id) >= 8;
  const countries = part.countries.map((c) => bySlug.get(c.slug) || c);
  const open = countries.filter((c) => !isLockedContent(part.id, c.slug));
  const closed = countries.filter((c) => isLockedContent(part.id, c.slug));
  const item = (c, withPhrase) => {
    const k = c.cards && c.cards[0];
    return (
      "<li>" + a("/country/" + c.slug, c.name + " swear words") +
      (c.culture ? "<p>" + esc(c.culture) + "</p>" : "") +
      (withPhrase && k ? "<p>" + esc(k.phrase) + (k.literal ? " — “" + esc(k.literal) + "”" : "") + "</p>" : "") +
      "</li>"
    );
  };
  let s =
    "<nav aria-label=\"Breadcrumb\">" + a("/", "Home") + " / " + esc(part.title) + "</nav>" +
    "<h1>" + esc(part.title) + "</h1>" +
    "<p>" + countries.length + " countries · " + countries.length * 10 + " phrases</p>";
  if (!locked) {
    s += "<section aria-label=\"Countries in this region\"><h2>Countries in " + esc(part.title) + "</h2><ul>" +
      countries.map((c) => item(c, true)).join("\n") + "</ul></section>";
  } else {
    if (open.length) {
      s += "<section aria-label=\"Free preview\"><h2>Free Preview</h2><p>Get a taste of this region for free!</p><ul>" +
        open.map((c) => item(c, true)).join("\n") + "</ul></section>";
    }
    if (closed.length) {
      s += "<section aria-label=\"Book exclusive countries\"><h2>More Exclusive Content</h2><p>" +
        closed.length + " more countries to unlock!</p><ul>" +
        closed.map((c) => "<li>" + esc(c.name) + "</li>").join("") +
        "</ul></section>";
    }
  }
  return "<main data-ssg-shell=\"region/" + esc(part.slug) + "\">" + s + siteNav(parts) + "</main>";
}

function rankingsBody(cat, countries, parts) {
  const rows = [];
  for (const c of countries) for (const card of c.cards) if (cat.filter(card)) rows.push({ c, card });
  const items = rows
    .map(({ c, card }) => {
      if (isLockedContent(c.part_id, c.slug)) {
        return "<li>" + esc(c.name) + " — " + esc(card.type) + " (book exclusive)</li>";
      }
      return (
        "<li>" + a("/country/" + c.slug, c.name) + ": " +
        a("/phrase/" + c.slug + "-" + card.number, card.phrase) +
        (card.literal ? " — “" + esc(card.literal) + "”" : "") +
        (card.risk ? " · " + esc(card.risk) : "") +
        "</li>"
      );
    })
    .join("\n");
  const tabs =
    "<nav aria-label=\"Ranking categories\"><ul><li>" + a("/rankings", "Rankings") + "</li>" +
    RANKING_CATEGORIES.map((x) => "<li>" + a("/rankings/" + x.slug, x.title) + "</li>").join("") +
    "</ul></nav>";
  return (
    "<main data-ssg-shell=\"rankings/" + esc(cat.slug) + "\">" +
    "<h1>Rankings</h1><p>" + esc(RANKINGS_INTRO) + "</p>" +
    tabs +
    "<section><h2>" + esc(cat.title) + "</h2><p>" + esc(cat.description) + "</p>" +
    "<p>" + rows.length + " phrases found</p><ul>\n" + items + "\n</ul></section>" +
    siteNav(parts) +
    "</main>"
  );
}

function aboutBody(parts) {
  return (
    "<main data-ssg-shell=\"about\">" +
    "<h1>About</h1>" +
    "<p>The story behind the world's first interactive profanity encyclopedia.</p>" +
    "<section><h2>The Book</h2>" +
    "<p><strong>How Every Country Swears</strong> is a cultural guide to global profanity, featuring 1,000 phrases from 100 countries. Each country includes 10 carefully selected expressions with pronunciation guides, literal translations, cultural context, and risk ratings.</p>" +
    "<p>This isn't just a list of bad words. It's an exploration of what different cultures find taboo, funny, sacred, and offensive — and what that reveals about their values, history, and social dynamics.</p>" +
    "<p>The book includes interactive pronunciation links for every phrase, connecting directly to this website where you can hear how each expression sounds.</p>" +
    "<p>" + a("/get-the-book", "Get the Book") + "</p></section>" +
    "<section><h2>Why This Book Exists</h2>" +
    "<h3>1. Self-Defense</h3><p>When a taxi driver in Istanbul is muttering under his breath, or a vendor in Naples is getting heated, wouldn't you like to know if you're being insulted? Knowledge is power. Profane knowledge is <em>survival</em>.</p>" +
    "<h3>2. Cultural Understanding</h3><p>A country's swear words reveal more about its culture than any museum or guidebook. Germans have built compound insults around feces. The Dutch swear with diseases. Australians turned the worst word in English into a term of endearment. These aren't random — they're windows into what each culture fears, values, and finds taboo.</p>" +
    "<h3>3. Better Listening</h3><p>Knowing local profanity can help you understand tone, conflict, humor, and social boundaries. <strong>Recognition travels better than performance.</strong> Understanding a word does not grant you social permission to use it.</p>" +
    "<h3>4. Because It's Fascinating</h3><p>Come on. You picked up this book because the idea of learning 1,000 ways people express frustration, affection, and contempt around the world sounds absolutely delightful. We're not judging. We wrote the damn thing.</p></section>" +
    "<section><h2>About the Author</h2><h3>Wolfgang Huang</h3>" +
    "<p>Wolfgang Huang is a writer, linguist, and cultural explorer with a passion for understanding how language reflects society. His work bridges the gap between academic linguistics and popular culture, making complex cultural phenomena accessible and entertaining.</p>" +
    "<p><em>How Every Country Swears</em> is the culmination of extensive research into profanity across 100 countries, combining native speaker consultations, linguistic analysis, and cultural anthropology into a guide that's both educational and genuinely fun to read.</p></section>" +
    "<section><h2>Get in Touch</h2><p>For media inquiries, academic collaborations, or just to share your favorite swear word, reach out to us.</p><p><a href=\"mailto:contact@howeverycountryswears.com\">Contact Us</a></p></section>" +
    siteNav(parts) +
    "</main>"
  );
}

function jsonLd(type, title, description, url, crumbs) {
  return {
    "@context": "https://schema.org",
    "@type": type,
    name: title,
    description,
    url,
    inLanguage: "en",
    isPartOf: { "@type": "WebSite", name: "How Every Country Swears", url: SITE },
    breadcrumb: {
      "@type": "BreadcrumbList",
      itemListElement: crumbs.map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c[0], item: SITE + c[1] })),
    },
  };
}

function main() {
  const t0 = Date.now();
  const shellPath = path.join(DIST, "index.html");
  if (!fs.existsSync(shellPath)) throw new Error("Missing " + shellPath + " — run vite build first");
  const shell = fs.readFileSync(shellPath, "utf8");
  if (!/<div id="root"><\/div>/.test(shell)) throw new Error("[shell-pages] shell has no empty #root");
  const data = JSON.parse(fs.readFileSync(path.join(DATA, "countries.json"), "utf8"));
  const parts = data.parts;
  const countries = data.countries;
  const bySlug = new Map(countries.map((c) => [c.slug, c]));

  const pages = [];
  for (const p of parts) {
    pages.push({
      rel: "region/" + p.slug,
      title: p.title + " — Swear Words by Region | How Every Country Swears",
      description:
        "Swear words and insults from " + p.title + ": " + p.countries.length + (p.countries.length === 1 ? " country, " : " countries, ") +
        p.countries.length * 10 + " phrases with pronunciation, meaning and risk rating.",
      body: regionBody(p, parts, bySlug),
      ld: (t, d, u) => jsonLd("CollectionPage", t, d, u, [["Home", "/"], [p.title, "/region/" + p.slug]]),
    });
  }
  const first = RANKING_CATEGORIES[0];
  pages.push({
    rel: "rankings",
    title: first.title + " Swear Words Rankings | How Every Country Swears",
    description: RANKINGS_INTRO + ".",
    body: rankingsBody(first, countries, parts),
    ld: (t, d, u) => jsonLd("CollectionPage", t, d, u, [["Home", "/"], ["Rankings", "/rankings"]]),
  });
  for (const cat of RANKING_CATEGORIES) {
    pages.push({
      rel: "rankings/" + cat.slug,
      title: cat.title + " Swear Words Rankings | How Every Country Swears",
      description: cat.title + " swear words rankings: " + cat.description + ".",
      body: rankingsBody(cat, countries, parts),
      ld: (t, d, u) => jsonLd("CollectionPage", t, d, u, [["Home", "/"], ["Rankings", "/rankings"], [cat.title, "/rankings/" + cat.slug]]),
    });
  }
  pages.push({
    rel: "about",
    title: "About How Every Country Swears — The Book, Why It Exists & the Author",
    description:
      "The story behind the world's first interactive profanity encyclopedia: the book (1,000 phrases from 100 countries), why it exists, and the author.",
    body: aboutBody(parts),
    ld: (t, d, u) => jsonLd("AboutPage", t, d, u, [["Home", "/"], ["About", "/about"]]),
  });

  for (const pg of pages) {
    if (!/^[a-z0-9/-]+$/.test(pg.rel)) throw new Error("[shell-pages] bad path " + pg.rel);
    const url = SITE + "/" + pg.rel;
    let html = setHead(shell, { id: pg.rel, title: pg.title, description: pg.description, url });
    const ld = "<script type=\"application/ld+json\">\n" + JSON.stringify(pg.ld(pg.title, pg.description, url), null, 2).replace(/</g, "\\u003c") + "\n<\/script>\n";
    html = html.replace(/<\/head>/i, ld + "</head>");
    html = html.replace("<div id=\"root\"></div>", "<div id=\"root\"><div hidden data-ssg-shell>" + pg.body + "</div></div>");
    const dir = path.join(DIST, pg.rel);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "index.html"), html, "utf8");
    const links = (pg.body.match(/<a\s[^>]*href="\/[^"]*"/g) || []).length;
    console.log("shell page /" + pg.rel + " internal-links=" + links + " title-len=" + pg.title.length + " desc-len=" + pg.description.length);
  }
  console.log("OK shell pages html=" + pages.length + " " + (Date.now() - t0) + "ms");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
