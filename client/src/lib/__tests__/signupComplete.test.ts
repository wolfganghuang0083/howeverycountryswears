/**
 * Browserless test for the signup_complete GA4 event (run: node --test client/src/lib/__tests__/signupComplete.test.ts).
 * Uses @tanstack/query-core's MutationObserver (the engine behind trpc useMutation) with a mocked
 * fetch, wired exactly like JoinFree: onMutate -> { submitId }, onSuccess -> signupCompleteFromSubscribe.
 * No network, no DB, no email.
 */
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

// query-core is a dependency of @tanstack/react-query (pnpm keeps it nested): resolve through it.
const req = createRequire(import.meta.url);
const coreReq = createRequire(req.resolve("@tanstack/react-query"));
const { MutationObserver, QueryClient } = await import(pathToFileURL(coreReq.resolve("@tanstack/query-core")).href);

type Ev = { name: string; params: Record<string, unknown> };
const events: Ev[] = [];
const store = new Map<string, string>();
(globalThis as any).window = {
  location: { pathname: "/blog/peru-swears-recognition-guide-1/", href: "https://example.test/blog/peru-swears-recognition-guide-1/" },
  gtag: (_cmd: string, name: string, params: Record<string, unknown>) => events.push({ name, params }),
};
(globalThis as any).localStorage = {
  getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
  setItem: (k: string, v: string) => void store.set(k, String(v)),
};

const A = await import("../analytics.ts");
const signupEvents = () => events.filter((e) => e.name === "signup_complete");

function joinFreeObserver(fetchImpl: () => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>) {
  const client = new QueryClient();
  return new MutationObserver(client, {
    mutationFn: async (vars: { email: string; sourcePath: string; marketingConsent: boolean }) => {
      const res = await fetchImpl();
      const body = await res.json();
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return body;
    },
    onMutate: () => ({ submitId: A.newSignupSubmitId("joinfree") }),
    onSuccess: (data: unknown, variables: any, context: any) => {
      A.signupCompleteFromSubscribe(data, variables, context, { surface: "blog", cta_id: "blog_footer", country: undefined });
    },
    retry: false,
  } as any);
}
const vars = { email: "x@example.test", sourcePath: "/blog/peru-swears-recognition-guide-1/", marketingConsent: true };

beforeEach(() => { events.length = 0; });

test("success write ({ ok: true }) fires exactly one signup_complete with surface/source", async () => {
  const obs = joinFreeObserver(async () => ({ ok: true, status: 200, json: async () => ({ ok: true, status: "pending", marketingConsent: true }) }));
  await obs.mutate(vars);
  const ev = signupEvents();
  assert.equal(ev.length, 1);
  assert.equal(ev[0].params.surface, "blog");
  assert.equal(ev[0].params.cta_id, "blog_footer");
  assert.equal(ev[0].params.source, vars.sourcePath);
  assert.equal(ev[0].params.method, "join_free");
  assert.equal(ev[0].params.page_type, "blog");
  assert.equal(JSON.stringify(ev[0].params).includes("x@example.test"), false, "no email/PII in params");
});

test("failed request (HTTP 500) fires nothing", async () => {
  const obs = joinFreeObserver(async () => ({ ok: false, status: 500, json: async () => ({ error: "boom" }) }));
  await assert.rejects(obs.mutate(vars));
  assert.equal(signupEvents().length, 0);
});

test("network error fires nothing", async () => {
  const obs = joinFreeObserver(async () => { throw new TypeError("fetch failed"); });
  await assert.rejects(obs.mutate(vars));
  assert.equal(signupEvents().length, 0);
});

test("200 without ok:true (no confirmed write) fires nothing", async () => {
  const obs = joinFreeObserver(async () => ({ ok: true, status: 200, json: async () => ({ ok: false }) }));
  await obs.mutate(vars);
  assert.equal(signupEvents().length, 0);
});

test("modal open / CTA click / signup_start never fire signup_complete", () => {
  A.trackNewsletterModalOpen({ surface: "graycard", cta_id: "g1" });
  A.trackNewsletterCtaClick({ surface: "graycard", cta_id: "g1" });
  A.trackSignupStart({ method: "modal", surface: "graycard", cta_id: "g1" });
  assert.equal(signupEvents().length, 0);
  assert.ok(events.length >= 3);
});

test("same submit never fires twice; two separate submits fire once each", () => {
  const ctx = { submitId: "joinfree_fixed" };
  assert.equal(A.signupCompleteFromSubscribe({ ok: true }, vars, ctx, { surface: "about" }), true);
  assert.equal(A.signupCompleteFromSubscribe({ ok: true }, vars, ctx, { surface: "about" }), false);
  assert.equal(signupEvents().length, 1);
  assert.notEqual(A.newSignupSubmitId("joinfree"), A.newSignupSubmitId("joinfree"));
});

test("auth path: first account on this browser counts, a later login does not", () => {
  store.clear();
  assert.equal(A.markAccountSeen(), false); // brand-new browser -> useAuth fires signup_complete
  assert.equal(A.markAccountSeen(), true); // returning login -> no event
});

test("method values: join_free / google / magic_link exactly", () => {
  assert.equal(A.authSignupMethod("google"), "google");
  assert.equal(A.authSignupMethod("email"), "magic_link");
  assert.equal(A.authSignupMethod(null), null);
  assert.equal(A.authSignupMethod("github"), null);
  A.trackSignupComplete({ submit_id: "auth_google_1", method: A.authSignupMethod("google")!, surface: "auth_callback" });
  A.trackSignupComplete({ submit_id: "auth_email_2", method: A.authSignupMethod("email")!, surface: "auth_callback" });
  A.signupCompleteFromSubscribe({ ok: true }, vars, { submitId: "joinfree_m" }, { surface: "home" });
  assert.deepEqual(signupEvents().map((e) => e.params.method), ["google", "magic_link", "join_free"]);
});
