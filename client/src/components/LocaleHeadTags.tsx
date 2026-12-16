import { useEffect, useLayoutEffect } from "react";
import { useLocation } from "wouter";
import { getCountryBySlug, getPhraseById, getPartBySlug } from "@/lib/data";

const SITE = "https://howeverycountryswears.com";
const MARK = "data-locale-hreflang";
let zhApplied = false;
let untranslatedApplied = false;

/**
 * Client-side mirror of scripts/prerender-locale-meta.mjs for SPA navigations.
 * zh-tw pages with Chinese content: canonical + og:url = the zh-tw URL itself.
 * zh-tw <-> en pairs get hreflang en / zh-TW / x-default.
 * English pages that are NOT prerendered country pages have no static hreflang (they share the
 * SPA shell file), so it is added here after render. Blog routes manage their own tags.
 * Not applied: /zh-tw/about and all /es/* (English content), dashboard/auth/utility routes.
 */
type Pair = { enPath: string; zhPath: string; zh: boolean } | null;

function stripTrailing(p: string): string {
  return p.length > 1 ? p.replace(/\/+$/, "") : p;
}

export function localePairFor(pathname: string): Pair {
  const path = stripTrailing(pathname.split("?")[0].split("#")[0] || "/");
  const zh = path === "/zh-tw" || path.startsWith("/zh-tw/");
  const rest = zh ? path.slice("/zh-tw".length) || "/" : path;
  if (/^\/(blog|dashboard|go|book-activate|admin|subscribe)(\/|$)/.test(rest)) return null;
  let ok = false;
  if (rest === "/" || rest === "/community" || rest === "/get-the-book" || rest === "/rankings") ok = true;
  else if (/^\/rankings\/(most-dangerous|funniest|most-creative|nuclear-options)$/.test(rest)) ok = true;
  else {
    let m = rest.match(/^\/country\/([a-z0-9-]+)$/);
    if (m) ok = !!getCountryBySlug(m[1] === "czechia" ? "czech-republic" : m[1]);
    m = rest.match(/^\/region\/([a-z0-9-]+)$/);
    if (m) ok = !!getPartBySlug(m[1]);
    m = rest.match(/^\/phrase\/(.+)$/);
    if (m) ok = !!getPhraseById(m[1]);
  }
  if (!ok) return null;
  return { enPath: rest, zhPath: rest === "/" ? "/zh-tw" : "/zh-tw" + rest, zh };
}

/**
 * Untranslated locale pages (option 2, Albedo 12/16): /es/* other than the blog, and /zh-tw/about,
 * carry English content, so their canonical + og:url point at the matching English page.
 * Returns the absolute English URL, or null. Mirrors the static pages written by
 * scripts/prerender-locale-meta.mjs. /es/about and /zh-tw/about -> /about.
 */
export function untranslatedCanonicalFor(pathname: string): string | null {
  const path = stripTrailing(pathname.split("?")[0].split("#")[0] || "/");
  if (path === "/zh-tw/about") return SITE + "/about";
  if (path !== "/es" && !path.startsWith("/es/")) return null;
  const rest = path.slice("/es".length) || "/";
  if (rest === "/about") return SITE + "/about";
  const pair = localePairFor(rest);
  if (!pair || pair.zh) return null;
  return pair.enPath === "/" ? SITE : SITE + pair.enPath;
}

/**
 * English pages whose static HTML is canonical to itself (#167: 11 region, 5 rankings, /about).
 * Returns the absolute self URL, or null. Other English pages keep the shell canonical (homepage).
 */
export function englishSelfCanonicalFor(pathname: string): string | null {
  const path = stripTrailing(pathname.split("?")[0].split("#")[0] || "/");
  if (path === "/about" || path === "/rankings") return SITE + path;
  if (/^\/rankings\/(most-dangerous|funniest|most-creative|nuclear-options)$/.test(path)) return SITE + path;
  const m = path.match(/^\/region\/([a-z0-9-]+)$/);
  if (m && getPartBySlug(m[1])) return SITE + path;
  return null;
}

export default function LocaleHeadTags() {
  const [location] = useLocation();
  // useLayoutEffect: runs before CountryPage's passive effect snapshots the canonical, so an
  // English country page entered from zh-tw snapshots the shell default (SITE), not the zh-tw URL.
  useLayoutEffect(() => {
    const head = document.head;
    head.querySelectorAll("link[" + MARK + "]").forEach((el) => el.remove());
    const pair = localePairFor(location);
    const canonical = head.querySelector("link[rel=canonical]");
    const og = head.querySelector('meta[property="og:url"]');
    const path = stripTrailing(location.split("?")[0] || "/");
    const isBlog = /^\/(es\/)?blog(\/|$)/.test(path);
    const zh = !!(pair && pair.zh);
    if (!zh && !isBlog) {
      // English (or untranslated) page: canonical as a fresh load of this URL would have it.
      // English country pages: CountryPage sets and restores its own canonical afterwards.
      const enCountry = /^\/country\/[a-z0-9-]+$/.test(path);
      if (!enCountry && canonical) canonical.setAttribute("href", SITE);
      // English country page entered from a region / rankings / about page: reset to the shell
      // default before CountryPage snapshots the canonical, so leaving it restores the homepage.
      if (enCountry && canonical && englishSelfCanonicalFor((canonical.getAttribute("href") || "").replace(SITE, "") || "/")) {
        canonical.setAttribute("href", SITE);
      }
      if (zhApplied || untranslatedApplied) {
        if (enCountry && canonical) canonical.setAttribute("href", SITE);
        if (og) og.setAttribute("content", SITE);
        document.documentElement.lang = "en";
        zhApplied = false;
        untranslatedApplied = false;
      }
    } else if (!zh && isBlog && (zhApplied || untranslatedApplied)) {
      // SPA blog pages keep the shell canonical (SITE); drop the zh-tw one.
      if (canonical) canonical.setAttribute("href", SITE);
      if (og) og.setAttribute("content", SITE);
      document.documentElement.lang = "en";
      zhApplied = false;
      untranslatedApplied = false;
    }
    if (!pair) return;
    const enUrl = SITE + pair.enPath;
    const zhUrl = SITE + pair.zhPath;
    for (const [lang, href] of [["en", enUrl], ["zh-TW", zhUrl], ["x-default", enUrl]]) {
      const l = document.createElement("link");
      l.rel = "alternate";
      l.hreflang = lang;
      l.href = href;
      l.setAttribute(MARK, "");
      head.appendChild(l);
    }
  }, [location]);

  // After CountryPage's cleanup (which restores the canonical it snapshotted) has run.
  useEffect(() => {
    const pair = localePairFor(location);
    const untranslated = untranslatedCanonicalFor(location);
    if (untranslated) {
      const c = document.head.querySelector("link[rel=canonical]");
      const o = document.head.querySelector('meta[property="og:url"]');
      if (c) c.setAttribute("href", untranslated);
      if (o) o.setAttribute("content", untranslated);
      untranslatedApplied = true;
      return;
    }
    if (!pair || !pair.zh) return;
    const zhUrl = SITE + pair.zhPath;
    const canonical = document.head.querySelector("link[rel=canonical]");
    const og = document.head.querySelector('meta[property="og:url"]');
    if (canonical) canonical.setAttribute("href", zhUrl);
    if (og) og.setAttribute("content", zhUrl);
    document.documentElement.lang = "zh-TW";
    zhApplied = true;
    untranslatedApplied = false;
  }, [location]);

  // English region / rankings / about pages keep their self canonical (#167). useLayoutEffect runs
  // after child passive cleanups, and the observer re-applies if a lazily loaded page's cleanup
  // restores an older canonical later.
  const fixEnglishCanonical = () => {
    const path = stripTrailing(location.split("?")[0] || "/");
    const canonical = document.head.querySelector("link[rel=canonical]");
    if (!canonical) return;
    const self = englishSelfCanonicalFor(path);
    if (self) {
      if (canonical.getAttribute("href") !== self) canonical.setAttribute("href", self);
      return;
    }
    // Leftover self URL on another English, non-country, non-phrase page (incl. blog after SPA navigation) -> homepage.
    if (/^\/(es|zh-tw)(\/|$)/.test(path) || /^\/(country|phrase)\//.test(path)) return;
    const cur = canonical.getAttribute("href") || "";
    if (englishSelfCanonicalFor(cur.replace(SITE, "") || "/")) canonical.setAttribute("href", SITE);
  };
  useLayoutEffect(() => {
    fixEnglishCanonical();
  }, [location]);
  useEffect(() => {
    const canonical = document.head.querySelector("link[rel=canonical]");
    if (!canonical) return;
    const mo = new MutationObserver(() => fixEnglishCanonical());
    mo.observe(canonical, { attributes: true, attributeFilter: ["href"] });
    fixEnglishCanonical();
    return () => mo.disconnect();
  }, [location]);
  return null;
}

