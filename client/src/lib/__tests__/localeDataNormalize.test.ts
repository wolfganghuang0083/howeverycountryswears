/**
 * zh-tw locale data normalization (run: node --test client/src/lib/__tests__/localeDataNormalize.test.ts).
 * Regression for /zh-tw/country/* "Cannot read properties of undefined (reading 'toLowerCase')"
 * and /zh-tw/rankings, /zh-tw/phrase/<legacy>-N "reading 'includes'".
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { normalizeLocaleData } from "../localeDataNormalize.mjs";

const DATA = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../data");
const zh = JSON.parse(fs.readFileSync(path.join(DATA, "countries-zh-tw.json"), "utf8"));
const en = JSON.parse(fs.readFileSync(path.join(DATA, "countries.json"), "utf8"));
const LEGACY = ["zimbabwe", "brazil", "venezuela", "guatemala", "uruguay"];

test("raw zh-tw JSON still has the 5 legacy-layout countries (documents the root cause)", () => {
  const bad = zh.countries.filter((c: any) => typeof c.dominant_pattern !== "string").map((c: any) => c.slug);
  assert.deepEqual(bad.sort(), [...LEGACY].sort());
});

test("normalized zh-tw countries all have the fields the pages call string methods on", () => {
  const n = normalizeLocaleData(zh);
  assert.equal(n.countries.length, 100);
  for (const c of n.countries) {
    for (const k of ["culture", "dominant_pattern", "tone_dependence", "region"]) {
      assert.equal(typeof c[k], "string", c.slug + "." + k);
    }
    assert.ok(Array.isArray(c.cultural_notes), c.slug + ".cultural_notes");
    assert.doesNotThrow(() => c.dominant_pattern.toLowerCase());
    assert.doesNotThrow(() => c.tone_dependence.includes("x"));
    assert.equal(c.cards.length, 10, c.slug + " cards");
    for (const card of c.cards) {
      assert.equal(typeof card.risk, "string", c.slug + "#" + card.number + ".risk");
      assert.doesNotThrow(() => card.risk.includes("x"));
      assert.equal(typeof card.type, "string", c.slug + "#" + card.number + ".type");
      assert.equal(typeof card.ipa, "string", c.slug + "#" + card.number + ".ipa");
    }
  }
});

test("legacy countries keep their Chinese text and borrow only missing fields", () => {
  const n = normalizeLocaleData(zh);
  const parts = new Map<string, any>();
  for (const p of zh.parts) for (const c of p.countries) parts.set(c.slug, c);
  for (const slug of LEGACY) {
    const raw = zh.countries.find((c: any) => c.slug === slug);
    const c = n.countries.find((x: any) => x.slug === slug);
    assert.equal(c.culture, raw.description, slug + " culture from Chinese description");
    assert.equal(c.tone_dependence, parts.get(slug).tone_dependence);
    assert.match(c.region, /[\u4e00-\u9fff]/, slug + " region in Chinese");
    c.cards.forEach((card: any, i: number) => {
      assert.equal(card.literal, raw.cards[i].literal, slug + " literal stays Chinese");
      assert.equal(card.feels_like, raw.cards[i].feels_like);
      assert.equal(card.phrase, raw.cards[i].phrase);
    });
  }
});

test("already-complete zh-tw countries and parts copies are unchanged", () => {
  const n = normalizeLocaleData(zh);
  for (let i = 0; i < zh.countries.length; i++) {
    if (LEGACY.includes(zh.countries[i].slug)) continue;
    assert.deepEqual(n.countries[i], zh.countries[i], zh.countries[i].slug);
  }
  assert.deepEqual(n.parts, zh.parts);
});

test("English data has 100 countries", () => {
  assert.equal(en.countries.length, 100);
});
