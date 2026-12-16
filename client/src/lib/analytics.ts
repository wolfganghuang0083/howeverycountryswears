/**
 * GA4 Analytics Module
 * Uses gtag() for direct GA4 event sending
 * Measurement ID: G-GVS8FVW8NN
 *
 * Dual-fire: existing event names stay; P0 v0 aliases fire alongside
 * (see docs/analytics-p0-map.md). Call sites should prefer wrappers below.
 */

declare global {
  interface Window {
    gtag: (...args: unknown[]) => void;
    dataLayer: unknown[];
  }
}

export const PREVIEW_COUNTRIES = ["egypt", "kenya", "mexico", "samoa"];

const LOGIN_SUCCESS_SESSION_KEY = "hecs_login_success_fired";
/** In-memory guard so parallel useAuth mounts cannot double-fire before sessionStorage writes. */
let loginSuccessFiredThisLoad = false;

const GA_MEASUREMENT_ID = "G-GVS8FVW8NN";

/** Current SPA location for GA4 page dims (pathname + full URL). */
export function getPageContext(): { page_path: string; page_location: string } {
  if (typeof window === "undefined") {
    return { page_path: "", page_location: "" };
  }
  return {
    page_path: window.location.pathname,
    page_location: window.location.href,
  };
}

/**
 * Send GA4 event with page_path + page_location always present so Explore
 * breakdowns are not "(not set)". Callers may override either param.
 */
function trackEvent(eventName: string, params?: Record<string, unknown>) {
  if (typeof window !== "undefined" && window.gtag) {
    const page = getPageContext();
    const merged: Record<string, unknown> = { ...page, ...params };
    // Caller may pass page_path: undefined (e.g. SSR guard) — keep auto values.
    if (merged.page_path == null || merged.page_path === "") {
      merged.page_path = page.page_path;
    }
    if (merged.page_location == null || merged.page_location === "") {
      merged.page_location = page.page_location;
    }
    window.gtag("event", eventName, merged);
  }
}

/** Last path sent to gtag config — avoids double page_view on first paint. */
let lastSpaPagePath: string | null = null;

/**
 * Sync GA4 page_path/page_location on SPA route changes (wouter).
 * First call only updates config (index.html already sent the landing page_view).
 */
export function trackSpaPageView(pathname?: string) {
  if (typeof window === "undefined" || !window.gtag) return;
  const page_path = pathname ?? window.location.pathname;
  const page_location = window.location.href;
  if (page_path === lastSpaPagePath) return;
  const isFirst = lastSpaPagePath === null;
  lastSpaPagePath = page_path;
  if (isFirst) {
    window.gtag("config", GA_MEASUREMENT_ID, {
      page_path,
      page_location,
      send_page_view: false,
    });
    return;
  }
  window.gtag("config", GA_MEASUREMENT_ID, {
    page_path,
    page_location,
  });
}

/** Infer page_type from pathname for v0 alias params. */
export function getPageTypeFromPath(pathname?: string): string {
  const p =
    pathname ??
    (typeof window !== "undefined" ? window.location.pathname : "");
  if (/\/blog(\/|$)/.test(p)) return "blog";
  if (/\/country\//.test(p)) return "country";
  if (/\/(region|part)\//.test(p)) return "region";
  if (/\/phrase\//.test(p)) return "phrase";
  if (/\/(get-the-book|buy)/.test(p)) return "buy";
  if (/\/about(\/|$)/.test(p)) return "about";
  if (/\/community(\/|$)/.test(p)) return "community";
  if (/\/ranking/.test(p)) return "rankings";
  if (/\/dashboard(\/|$)/.test(p)) return "dashboard";
  if (p === "/" || /^\/(es|zh-tw)\/?$/.test(p)) return "home";
  return "other";
}

// ============================================================
// KEY EVENTS (Conversions)
// ============================================================

/** User completes OAuth sign-up (legacy; prefer trackLoginSuccess for session login) */
export function trackSignUp(method: string = "oauth") {
  trackEvent("sign_up", { method });
}

/** Signup modal / method chosen — no PII. */
export function trackSignupStart(params: {
  method: string;
  surface?: string;
  cta_id?: string;
}) {
  trackEvent("signup_start", {
    method: params.method,
    surface: params.surface,
    cta_id: params.cta_id,
  });
}

/**
 * Fire login_success once per browser session when auth first resolves with a user.
 * Does not fire sign_up (first-ever user is unclear from /api/auth/me alone).
 */
export function trackLoginSuccess(params?: {
  method?: string;
  page_type?: string;
}) {
  if (typeof window === "undefined") return;
  if (loginSuccessFiredThisLoad) return;
  try {
    if (sessionStorage.getItem(LOGIN_SUCCESS_SESSION_KEY)) {
      loginSuccessFiredThisLoad = true;
      return;
    }
    sessionStorage.setItem(LOGIN_SUCCESS_SESSION_KEY, "1");
  } catch {
    // sessionStorage unavailable — in-memory guard still limits to once per page load
  }
  loginSuccessFiredThisLoad = true;
  trackEvent("login_success", {
    method: params?.method ?? "github",
    page_type: params?.page_type ?? getPageTypeFromPath(),
  });
}

export type PurchaseClickOpts = {
  destination?: string;
  content_id?: string;
  page_type?: string;
};

/** User clicks Amazon / book purchase CTA — dual-fires book_cta_click */
export function trackPurchaseClick(
  context: string,
  country?: string,
  opts?: PurchaseClickOpts,
) {
  const destination = opts?.destination ?? "amazon";
  const page_type = opts?.page_type ?? getPageTypeFromPath();
  const extra: Record<string, unknown> = {};
  if (opts?.content_id) extra.content_id = opts.content_id;

  trackEvent("purchase_click", {
    context,
    // GA4 registers cta_id (not context) as a custom dimension; keep context for backward compat.
    cta_id: context,
    country,
    ...extra,
  });
  trackEvent("book_cta_click", {
    cta_id: context,
    context,
    destination,
    country,
    page_type,
    ...extra,
  });
}

/** User views the Buy Book page */
export function trackBookPageView() {
  trackEvent("book_page_view");
}

// ============================================================
// EXPLORATION EVENTS
// ============================================================

/** User plays a phrase pronunciation — dual-fires audio_play */
export function trackPhrasePlay(params: {
  country: string;
  phrase_index: number;
  is_free_preview: boolean;
  is_locked: boolean;
}) {
  trackEvent("phrase_play", params);
  trackEvent("audio_play", {
    content_id: String(params.phrase_index),
    country: params.country,
    page_type: getPageTypeFromPath(),
    phrase_index: params.phrase_index,
  });
}

/** User views a country page — dual-fires country_page_view */
export function trackCountryView(params: {
  country: string;
  part_id: number;
  is_preview_country: boolean;
  is_locked: boolean;
}) {
  trackEvent("country_view", params);
  trackEvent("country_page_view", {
    country: params.country,
    page_path:
      typeof window !== "undefined" ? window.location.pathname : undefined,
    part_id: params.part_id,
    is_preview_country: params.is_preview_country,
    is_locked: params.is_locked,
  });
}

/** User views a region page */
export function trackRegionView(params: {
  region: string;
  part_id: number;
  is_locked: boolean;
}) {
  trackEvent("region_view", params);
}

/** User scrolls to depth milestone on country page */
export function trackCountryScrollDepth(country: string, depthPercent: number) {
  trackEvent("country_scroll_depth", {
    country,
    depth_percent: depthPercent,
  });
}

/**
 * Blog post reached read threshold (30s on page OR 50% scroll).
 * Call once per post view from BlogPostPage.
 */
export function trackBlogRead(params: {
  post_id: string;
  category?: string;
  country?: string;
  read_seconds: number;
}) {
  trackEvent("blog_read", {
    post_id: params.post_id,
    slug: params.post_id,
    category: params.category,
    country: params.country,
    read_seconds: params.read_seconds,
    page_type: "blog",
  });
}

// ============================================================
// INTERACTION & SOCIAL EVENTS
// ============================================================

/** User shares a phrase */
export function trackPhraseShare(params: {
  country: string;
  phrase_index: number;
  platform: "twitter" | "facebook" | "whatsapp" | "copy";
}) {
  trackEvent("phrase_share", params);
}

/** User rates a phrase */
export function trackPhraseRate(params: {
  country: string;
  phrase_index: number;
  rating_value: number;
}) {
  trackEvent("phrase_rate", params);
}

/** User uses search */
export function trackSearchUse(searchTerm: string, resultsCount: number) {
  trackEvent("search_use", {
    search_term: searchTerm,
    results_count: resultsCount,
  });
}

/** User clicks a recommendation card */
export function trackRecommendationClick(params: {
  from_country: string;
  to_country: string;
  recommendation_type: "same_region" | "similar_style" | "contrast";
}) {
  trackEvent("recommendation_click", params);
}

// ============================================================
// PAYWALL EVENTS
// ============================================================

/** User sees locked content — dual-fires gray_card_view (no IntersectionObserver) */
export function trackPaywallView(params: {
  country?: string;
  context: "country_page" | "phrase_card" | "region_page";
}) {
  trackEvent("paywall_view", params);
  trackEvent("gray_card_view", {
    country: params.country,
    page_type: getPageTypeFromPath(),
    card_type: params.context,
    context: params.context,
  });
}

/** User clicks Sign In on paywall */
export function trackPaywallLoginClick(params: {
  country?: string;
  context: "country_page" | "phrase_card" | "region_page";
}) {
  trackEvent("paywall_login_click", params);
}

/** User clicks Get the Book on paywall — dual-fires book_cta_click */
export function trackPaywallBookClick(params: {
  country?: string;
  context: "country_page" | "phrase_card" | "region_page";
  phrases_previewed?: number;
}) {
  trackEvent("paywall_book_click", params);
  trackEvent("book_cta_click", {
    cta_id: params.context,
    context: params.context,
    destination: "amazon",
    country: params.country,
    page_type: getPageTypeFromPath(),
    phrases_previewed: params.phrases_previewed,
  });
}

/** User enters a preview country from a locked region */
export function trackPreviewCountryEntry(params: {
  country: string;
  source_region: string;
}) {
  trackEvent("preview_country_entry", params);
}

// ============================================================
// MILESTONE EVENTS
// ============================================================

const MILESTONE_KEY = "hecs_milestones";

function getMilestones(): Set<string> {
  try {
    const stored = localStorage.getItem(MILESTONE_KEY);
    return stored ? new Set(JSON.parse(stored)) : new Set();
  } catch {
    return new Set();
  }
}

function saveMilestone(key: string) {
  const milestones = getMilestones();
  milestones.add(key);
  try {
    localStorage.setItem(MILESTONE_KEY, JSON.stringify([...milestones]));
  } catch {
    // localStorage unavailable
  }
}

/** Track countries explored milestone (3, 5, 10, 20) */
export function trackCountriesExploredMilestone(count: number) {
  const thresholds = [3, 5, 10, 20];
  for (const threshold of thresholds) {
    if (count >= threshold) {
      const key = `countries_${threshold}`;
      const milestones = getMilestones();
      if (!milestones.has(key)) {
        saveMilestone(key);
        trackEvent("countries_explored_milestone", {
          milestone_count: threshold,
          actual_count: count,
        });
      }
    }
  }
}

/** Track first play event */
/** Soft (non-blocking) signup prompt shown — e.g. after 3rd logged-out play. */
export function trackSignupPromptView(params: {
  surface: string;
  cta_id: string;
  trigger: string;
  play_count?: number;
}) {
  trackEvent("signup_prompt_view", params);
}

/** Click on a soft signup prompt's Join free button. */
export function trackSignupClick(params: {
  surface: string;
  cta_id: string;
  play_count?: number;
}) {
  trackEvent("signup_click", params);
}

export function trackFirstPlay() {
  const milestones = getMilestones();
  if (!milestones.has("first_play")) {
    saveMilestone("first_play");
    trackEvent("first_play");
  }
}

/** Track first share event */
export function trackFirstShare() {
  const milestones = getMilestones();
  if (!milestones.has("first_share")) {
    saveMilestone("first_share");
    trackEvent("first_share");
  }
}

// ============================================================
// NEWSLETTER / JOIN FREE FUNNEL
// ============================================================

/**
 * Legacy CRM Preview submit event — kept harmless alongside newsletter_signup.
 */
export function trackNewsletterSubscribeSubmit(params: {
  country?: string;
  locale?: string;
  source_path: string;
}) {
  trackEvent("newsletter_subscribe_submit", {
    country: params.country,
    locale: params.locale,
    source_path: params.source_path,
  });
}

/** User clicks Join free CTA (inline / sticky / modal submit button). No PII. */
export function trackNewsletterCtaClick(params: {
  surface: string;
  cta_id: string;
  page_type?: string;
  country?: string;
}) {
  trackEvent("newsletter_cta_click", {
    surface: params.surface,
    cta_id: params.cta_id,
    page_type: params.page_type ?? getPageTypeFromPath(),
    country: params.country,
  });
}

/** Modal opened (graycard / etc). Inline forms do not fire this. */
export function trackNewsletterModalOpen(params: {
  surface: string;
  cta_id: string;
}) {
  trackEvent("newsletter_modal_open", {
    surface: params.surface,
    cta_id: params.cta_id,
  });
}

/** submit_ids that already sent signup_complete in this page load (one event per submit). */
const signupCompleteFired = new Set<string>();

/** True only for a successful signup write response ({ ok: true }). */
export function isSignupWriteSuccess(result: unknown): boolean {
  return Boolean(result && typeof result === "object" && (result as { ok?: unknown }).ok === true);
}

/**
 * signup_complete — the completed-signup key event (Albedo final name; newsletter_signup is NOT
 * this event). Call ONLY after the signup API confirmed a real write:
 *   - Join free form: trpc newsletter.subscribe resolved with { ok: true } (row upserted)
 *   - Google / magic-link account: auth callback upserted the user and returned ?signup=google|email
 *     and /api/auth/me resolved with that user.
 * Never on modal open, button click, magic-link request, or a failed request.
 * `submit_id` is required: the same submit never fires twice. Returns true if the event was sent.
 * No email / PII.
 */
/** signup_complete `method` values (exactly these three; 數據席 slices join_free for ad stop-loss). */
export type SignupCompleteMethod = "join_free" | "google" | "magic_link";

/** Maps the auth callback's ?signup= value to the signup_complete method (null = not a signup return). */
export function authSignupMethod(signupParam: string | null): "google" | "magic_link" | null {
  if (signupParam === "google") return "google";
  if (signupParam === "email") return "magic_link";
  return null;
}

export function trackSignupComplete(params: {
  submit_id: string;
  method: SignupCompleteMethod;
  surface: string;
  cta_id?: string;
  source?: string;
  country?: string;
  marketing_consent?: boolean;
}): boolean {
  if (!params.submit_id || signupCompleteFired.has(params.submit_id)) return false;
  signupCompleteFired.add(params.submit_id);
  trackEvent("signup_complete", {
    method: params.method,
    surface: params.surface,
    cta_id: params.cta_id,
    source: params.source,
    country: params.country,
    marketing_consent: params.marketing_consent,
    page_type: getPageTypeFromPath(),
  });
  return true;
}

const ACCOUNT_SEEN_KEY = "hecs_account_seen";

/**
 * Marks that this browser has had a signed-in account and returns whether it had one BEFORE
 * this call. The auth callback's ?signup=google|email is also used for returning logins and the
 * API (unchanged here) does not say "new account", so signup_complete for the auth path only
 * fires when this browser never had an account before. Storage unavailable => treated as seen
 * (no event) to avoid over-counting.
 */
export function markAccountSeen(): boolean {
  try {
    const seen = localStorage.getItem(ACCOUNT_SEEN_KEY) === "1";
    localStorage.setItem(ACCOUNT_SEEN_KEY, "1");
    return seen;
  } catch {
    return true;
  }
}

/**
 * Join free / newsletter.subscribe success handler body (shared by JoinFree and its test).
 * Fires signup_complete only for a { ok: true } write response with a per-submit context id.
 */
export function signupCompleteFromSubscribe(
  data: unknown,
  variables: { sourcePath?: string; marketingConsent?: boolean },
  context: { submitId?: string } | undefined,
  meta: { surface: string; cta_id?: string; country?: string },
): boolean {
  if (!isSignupWriteSuccess(data) || !context?.submitId) return false;
  return trackSignupComplete({
    submit_id: context.submitId,
    method: "join_free",
    surface: meta.surface,
    cta_id: meta.cta_id,
    source: variables.sourcePath,
    country: meta.country,
    marketing_consent: variables.marketingConsent,
  });
}

/** New id per form submit (passed through mutation context). */
export function newSignupSubmitId(prefix = "submit"): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

/** Fired after subscribe API success. No email / PII. */
export function trackNewsletterSignup(params: {
  surface: string;
  cta_id: string;
  method?: string;
  country?: string;
}) {
  trackEvent("newsletter_signup", {
    surface: params.surface,
    cta_id: params.cta_id,
    method: params.method ?? "email",
    country: params.country,
  });
}

/** Audio unlocked via email gate (every successful unlock submit). No PII. */
export function trackAudioUnlock(params: {
  opt_in: boolean;
  surface: string;
  cta_id: string;
  country?: string;
}) {
  trackEvent("audio_unlock", {
    opt_in: params.opt_in,
    surface: params.surface,
    cta_id: params.cta_id,
    country: params.country,
  });
}

/** Fired on /subscribe/confirmed after successful confirm. No PII. */
export function trackNewsletterConfirm(params?: { method?: string }) {
  trackEvent("newsletter_confirm", {
    method: params?.method ?? "email",
  });
}

/** Welcome/service email queued or dry-run previewed. No PII. */
export function trackWelcomeEmailQueued(params: {
  variant: "unlocked" | "optin_welcome" | "magic" | "google";
  surface?: string;
  cta_id?: string;
}) {
  trackEvent("welcome_email_queued", {
    variant: params.variant,
    surface: params.surface,
    cta_id: params.cta_id,
  });
}

/**
 * Blog body inline Amazon link click — book_cta_click only (cta_id=blog_body_book).
 * Does not fire purchase_click, so the key event keeps its existing definition.
 */
export function trackBlogBodyBookClick(params: { content_id?: string; country?: string; link_url?: string }) {
  trackEvent("book_cta_click", {
    cta_id: "blog_body_book",
    context: "blog_body_book",
    destination: "amazon",
    page_type: "blog",
    content_id: params.content_id,
    country: params.country,
    link_url: params.link_url,
  });
}
