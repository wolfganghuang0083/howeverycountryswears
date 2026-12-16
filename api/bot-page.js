// Serves HTML to non-search-engine bot UAs (routed here by vercel.json `has: user-agent`)
// (no DB logging). The response must be byte-identical to what the static route serves:
//   filesystem (dist/<path>/index.html, dist/index.html for "/") -> SPA fallback (dist/index.html)
//   -> 404.html for unknown /country/* and /phrase/* (see vercel.json) -> platform 404 for blog paths.
// Logging runs after the response and never fails the page.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { NOT_FOUND_HTML, escapeUa } from "./_lib/notFoundTemplate.js";
// Inlined (was imported from _lib/pageHits.js) so this route never loads the DB driver.
function headerStr(h) {
  return Array.isArray(h) ? h[0] || "" : typeof h === "string" ? h : "";
}

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DIST_CANDIDATES = [path.join(process.cwd(), "dist"), path.join(HERE, "..", "dist")];
// Mirror of the SPA-fallback rewrite in vercel.json (paths NOT matching fall through to 404).
const SPA_FALLBACK_RE = /^\/((?!api\/|(?:es|zh-tw)\/blog(?:\/|$)|blog(?:\/|$)).*)$/;
// English /country/* only: locale country pages are not prerendered and still use the SPA shell.
const COUNTRY_EN_RE = /^\/country(?:\/.*)?$/;
// English /phrase/*: prerendered files are served from the filesystem above; anything else is a 404.
const PHRASE_EN_RE = /^\/phrase(?:\/.*)?$/;
const CZECHIA_RE = /^\/(?:(es|zh-tw)\/)?country\/czechia\/?$/i;

export function normalizePath(rawPath) {
  let p = "/";
  try { p = decodeURIComponent(rawPath || "/"); } catch { return null; }
  if (!p.startsWith("/")) p = "/" + p;
  if (p.includes("\0") || p.split("/").includes("..")) return null;
  return p;
}

export function czechiaLocation(p) {
  const m = String(p || "").match(/^\/(es|zh-tw)\//i);
  const prefix = m ? `/${m[1].toLowerCase()}` : "";
  return `${prefix}/country/czech-republic`;
}

async function readFirst(rel) {
  for (const base of DIST_CANDIDATES) {
    const full = path.join(base, rel);
    if (!full.startsWith(base + path.sep)) continue;
    try { return await readFile(full); } catch { /* next */ }
  }
  return null;
}

async function resolveHtml(rawPath) {
  const p = normalizePath(rawPath);
  if (!p) return null;
  const rel = p.replace(/^\/+|\/+$/g, "");
  if (rel) {
    const dirIndex = await readFirst(path.posix.join(rel, "index.html"));
    if (dirIndex) return dirIndex;
  } else {
    return readFirst("index.html");
  }
  // Unknown English country URLs must not fall through to the homepage shell.
  if (COUNTRY_EN_RE.test(p)) return null;
  // Unknown English phrase URLs must not fall through to the homepage shell.
  if (PHRASE_EN_RE.test(p)) return null;
  if (SPA_FALLBACK_RE.test(p)) return readFirst("index.html");
  return null; // -> 404 like the platform
}

export default async function handler(req, res) {
  const q = req.query || {};
  const rawPath = typeof q.__hecs_path === "string" ? q.__hecs_path : "/";
  const p = normalizePath(rawPath);

  if (p && CZECHIA_RE.test(p)) {
    const loc = czechiaLocation(p);
    res.statusCode = 301;
    res.setHeader("Location", loc);
    res.setHeader("Cache-Control", "public, max-age=0, must-revalidate");
    res.end();
    return;
  }

  let body = null;
  try { body = await resolveHtml(rawPath); } catch { body = null; }

  if (body) {
    res.statusCode = 200;
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=0, must-revalidate");
    res.setHeader("Content-Length", String(body.length));
    res.end(req.method === "HEAD" ? undefined : body);
  } else {
    const custom404 = p && COUNTRY_EN_RE.test(p) ? await readFirst("404.html") : null;
    if (custom404) {
      res.statusCode = 404;
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.setHeader("Cache-Control", "public, max-age=0, must-revalidate");
      res.setHeader("X-Robots-Tag", "noindex, nofollow");
      res.setHeader("Content-Length", String(custom404.length));
      res.end(req.method === "HEAD" ? undefined : custom404);
      return;
    }
    const id = headerStr(req.headers["x-vercel-id"]);
    // Platform 404 is content-negotiated: HTML page when Accept has text/html, else plain text.
    const wantsHtml = headerStr(req.headers["accept"]).includes("text/html");
    const txt = wantsHtml
      ? Buffer.from(
          NOT_FOUND_HTML.split("__HECS_VERCEL_ID__").join(id)
            .split("__HECS_UA__").join(escapeUa(headerStr(req.headers["user-agent"]))),
          "utf8",
        )
      : Buffer.from(`The page could not be found\n\nNOT_FOUND\n\n${id}\n`, "utf8");
    res.statusCode = 404;
    res.setHeader("Content-Type", wantsHtml ? "text/html; charset=utf-8" : "text/plain; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=0, must-revalidate");
    res.setHeader("X-Vercel-Error", "NOT_FOUND");
    res.setHeader("Content-Length", String(txt.length));
    res.end(req.method === "HEAD" ? undefined : txt);
  }
  // No page_hits logging: bot views no longer touch the database (lets Neon suspend).
}
