// The search pass (open access phase 4). See docs/search-pass.md.
// A member signs in with a one-time link sent by the CRM, so the pass belongs to the email that paid.
// The CRM is the record of who paid: the Worker reads the contact's lodelock-pass tag and lodelock_pass_until date.
// Lodelock takes no payment, stores no card data and sends no email itself.
//
// Off unless set up. It needs DB, ANTHROPIC_API_KEY, ACCOUNT_SECRET (signs the account cookie), PASS_PAGE_URL (the CRM payment page),
// SIGNIN_WEBHOOK_URL (a CRM webhook whose workflow emails the link) and GHL_TOKEN + GHL_LOCATION_ID + GHL_PASS_FIELD_ID.
// Local runs set GHL_TOKEN and SIGNIN_WEBHOOK_URL to "off": no CRM call, LOCAL_PASS_UNTIL stands in for every
// contact's date, and the sign-in link goes to the console.
import { PASS_CAPS, PASS_DAYS, STEP_NAMES } from "../web/costs.js";
import { passUsed, accountUsage } from "./db/store.js";
import validateSaved from "./db/validate-saved-profile.js";
import { SAVED_MAX_BYTES } from "../web/saved.js";
import { postEvent, optEvent } from "./daily.js";

const COOKIE = "lodelock_account";
const YEAR = 365 * 24 * 3600;
const TOKEN_MS = 30 * 60 * 1000;
const MAX_TOKENS = 3;
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,24}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
export const PASS_TAG = "lodelock-pass";
export const GHL_API = "https://services.leadconnectorhq.com";

const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers } });
const today = (now = Date.now()) => new Date(now).toISOString().slice(0, 10);
const hex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
const sha256 = async (text) => hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))));
const off = (v) => String(v ?? "").toLowerCase() === "off";

// The pass is on when every setting it needs is there, including the site key that serves it.
export const passOn = (env) => !!(env?.DB && env.ANTHROPIC_API_KEY && env.ACCOUNT_SECRET && env.PASS_PAGE_URL && env.SIGNIN_WEBHOOK_URL
  && (off(env.GHL_TOKEN) || (env.GHL_TOKEN && env.GHL_LOCATION_ID && env.GHL_PASS_FIELD_ID)));

// --- The account cookie: "<id>.<exp>.<hmac>". It holds no email. ---

async function sign(secret, data) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data)));
  return btoa(String.fromCharCode(...mac)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function same(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export async function accountCookie(secret, id, now = Date.now()) {
  const exp = Math.floor(now / 1000) + YEAR;
  return `${id}.${exp}.${await sign(secret, `${id}.${exp}`)}`;
}

// The signed-in account row, or null.
export async function accountOf(req, env, now = Date.now()) {
  if (!passOn(env)) return null;
  const raw = (req.headers.get("Cookie") || "").split(/;\s*/).find((c) => c.startsWith(COOKIE + "="));
  if (!raw) return null;
  const [id, exp, sig] = raw.slice(COOKIE.length + 1).split(".");
  if (!/^[a-f0-9]{24}$/.test(id || "") || !/^\d+$/.test(exp || "") || !sig || Number(exp) * 1000 < now) return null;
  if (!same(sig, await sign(env.ACCOUNT_SECRET, `${id}.${exp}`))) return null;
  return env.DB.prepare("SELECT id, email, pass_until, pass_checked_at, daily_on FROM accounts WHERE id = ?").bind(id).first();
}

const setCookie = (url, value, maxAge) =>
  `${COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${url.protocol === "https:" ? "; Secure" : ""}`;

// --- The CRM read ---

// A date from a CRM custom field: "2027-03-26", an ISO time or epoch milliseconds. Returns YYYY-MM-DD or null.
export function fieldDate(v) {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" || /^\d{10,13}$/.test(String(v)) ? Number(v) : Date.parse(String(v));
  if (!Number.isFinite(n)) return null;
  const d = new Date(n).toISOString().slice(0, 10);
  return DATE.test(d) ? d : null;
}

// The pass end date the CRM holds for an email, or null. Throws when the CRM cannot be read.
export async function crmPassUntil(env, email, fetchFn) {
  if (off(env.GHL_TOKEN)) return DATE.test(env.LOCAL_PASS_UNTIL ?? "") ? env.LOCAL_PASS_UNTIL : null;
  const u = `${GHL_API}/contacts/search/duplicate?locationId=${encodeURIComponent(env.GHL_LOCATION_ID)}&email=${encodeURIComponent(email)}`;
  const r = await fetchFn(u, { headers: { Authorization: `Bearer ${env.GHL_TOKEN}`, Version: "2021-07-28", Accept: "application/json" } });
  if (!r.ok) throw new Error(`CRM answered ${r.status}`);
  const contact = (await r.json())?.contact;
  if (!contact || !(contact.tags ?? []).map((t) => String(t).toLowerCase()).includes(PASS_TAG)) return null;
  const field = (contact.customFields ?? contact.customField ?? []).find((f) => f.id === env.GHL_PASS_FIELD_ID);
  return fieldDate(field?.value ?? field?.field_value);
}

async function refreshPass(env, account, fetchFn) {
  const until = await crmPassUntil(env, account.email, fetchFn);
  const at = new Date().toISOString();
  await env.DB.prepare("UPDATE accounts SET pass_until = ?, pass_checked_at = ? WHERE id = ?").bind(until, at, account.id).run();
  return { ...account, pass_until: until, pass_checked_at: at };
}

// --- What a pass allows ---

// The pass window: PASS_DAYS ending on pass_until. Returns { active, until, since, used, left } or null with no pass.
export async function passState(db, account, now = Date.now()) {
  if (!account?.pass_until) return null;
  const until = account.pass_until;
  const start = new Date(`${until}T00:00:00Z`);
  start.setUTCDate(start.getUTCDate() - PASS_DAYS);
  const since = start.toISOString();
  const used = await passUsed(db, account.id, since);
  const left = Object.fromEntries(Object.entries(PASS_CAPS).map(([s, cap]) => [s, Math.max(0, cap - (used[s] ?? 0))]));
  return { active: until >= today(now), until, since, used, left, caps: PASS_CAPS };
}

// May this request run `step` on the site's key through a pass? Returns { account } or { status, data }.
export async function passGate(req, env, step, now = Date.now()) {
  const account = await accountOf(req, env, now);
  if (!account) return { status: 403, data: { error: "This site runs AI steps on your own key or a search pass.", code: "own_key" } };
  const pass = await passState(env.DB, account, now);
  if (!pass) return { status: 403, data: { error: "You have no search pass yet. Get one on your account page, or use your own key.", code: "no_pass" } };
  if (!pass.active) {
    return { status: 403, data: { error: `Your search pass ended on ${pass.until}. AI steps now use the free versions. Renew for $5.`, code: "pass_ended" } };
  }
  if (!pass.left[step]) {
    return { status: 403, data: { error: `You used all ${PASS_CAPS[step]} ${STEP_NAMES[step]} in your pass. This one uses the free version. Renew your pass for more.`, code: "cap" } };
  }
  return { account };
}

// What GET /api/lodelock/ai says about the pass, for the chooser.
export async function passSummary(req, env) {
  if (!passOn(env)) return { enabled: false };
  const account = await accountOf(req, env);
  const pass = account ? await passState(env.DB, account) : null;
  return { enabled: true, signed_in: !!account, active: !!pass?.active, until: pass?.until ?? null, left: pass?.left ?? null };
}

// --- Routes under /api/lodelock/account ---

function sameOrigin(req, url) {
  try { return new URL(req.headers.get("Origin") || "").host === url.host; } catch { return false; }
}

async function readJson(req, max = 4000) {
  if (Number(req.headers.get("Content-Length") || 0) > max) return null;
  let text;
  try { text = await req.text(); } catch { return null; }
  if (new TextEncoder().encode(text).length > max) return null;
  try { return JSON.parse(text); } catch { return null; }
}

// --- The saved profile (docs/plan-launch-jointlc.md, phase 1) ---

async function getSaved(env, account) {
  const row = await env.DB.prepare("SELECT body FROM saved_profiles WHERE account_id = ?").bind(account.id).first();
  if (!row) return null;
  try { return JSON.parse(row.body); } catch { return null; }
}

// POST /account/profile {saved}: checks the copy against schema/saved-profile.schema.json, then keeps one per account.
async function putSaved(req, env, account) {
  const b = await readJson(req, SAVED_MAX_BYTES + 200);
  if (!b) return json({ error: `The saved profile is at most ${SAVED_MAX_BYTES / 1000} KB.` }, 413);
  const saved = b.saved;
  if (!validateSaved(saved)) {
    const e = validateSaved.errors?.[0];
    return json({ error: `This is not a saved profile: ${e?.instancePath || "the top"} ${e?.message ?? "is wrong"}.` }, 400);
  }
  const at = new Date().toISOString();
  const body = JSON.stringify({ ...saved, saved_at: at });
  await env.DB.prepare("INSERT INTO saved_profiles (account_id, body, saved_at) VALUES (?, ?, ?) ON CONFLICT(account_id) DO UPDATE SET body = excluded.body, saved_at = excluded.saved_at")
    .bind(account.id, body, at).run();
  return json({ ok: true, saved_at: at });
}

// --- The daily job email (docs/plan-launch-jointlc.md, phase 3) ---

const dailyReady = (env) => !!(env.DAILY_WEBHOOK_URL && env.DAILY_OPT_WEBHOOK_URL && env.SITE_ORIGIN);

// Turns the email on or off. The CRM workflow adds or removes the lodelock-daily tag, so the CRM changes first.
async function setDaily(env, account, on, deps) {
  if (!(await postEvent(env.DAILY_OPT_WEBHOOK_URL, optEvent(account.email, on), deps.fetch))) return false;
  await env.DB.prepare("UPDATE accounts SET daily_on = ? WHERE id = ?").bind(on ? 1 : 0, account.id).run();
  return true;
}

// POST /account/daily {on}: needs the saved profile with at least one title, since the email reads it on the server.
async function daily(req, env, account, deps) {
  if (!dailyReady(env)) return json({ error: "The daily email is not set up on this site yet." }, 503);
  const b = await readJson(req);
  if (typeof b?.on !== "boolean") return json({ error: "Send on: true or false." }, 400);
  if (b.on) {
    const saved = await getSaved(env, account);
    if (!saved) return json({ error: "Save your profile to your account first. The email reads it on the server." }, 409);
    if (!saved.want?.titles?.length) return json({ error: "Add the titles you want on the profile page first, then save again." }, 409);
  }
  if (!(await setDaily(env, account, b.on, deps))) return json({ error: "We could not reach the community CRM. Try again in a minute." }, 502);
  return json({ ok: true, daily: { on: b.on, ready: true } });
}

// POST /account/signin {email}: makes a one-time link and hands it to the CRM, which emails it.
// It answers the same whether or not the email has an account, so it does not tell who is a member.
async function signin(req, env, url, deps) {
  const b = await readJson(req);
  const email = String(b?.email ?? "").trim().toLowerCase();
  if (email.length > 254 || !EMAIL.test(email)) return json({ error: "Enter a valid email address." }, 400);
  const now = Date.now();
  const open = await env.DB.prepare("SELECT COUNT(*) AS n FROM signin_tokens WHERE email = ? AND expires_at > ? AND used_at IS NULL")
    .bind(email, new Date(now).toISOString()).first();
  if ((open?.n ?? 0) >= MAX_TOKENS) return json({ error: "We sent several links already. Use the newest one, or wait 30 minutes." }, 429);
  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  await env.DB.prepare("INSERT INTO signin_tokens (hash, email, expires_at) VALUES (?, ?, ?)")
    .bind(await sha256(token), email, new Date(now + TOKEN_MS).toISOString()).run();
  const link = `${url.origin}${env.ACCOUNT_PAGE || "/lodelock/account.html"}?t=${token}`;
  if (off(env.SIGNIN_WEBHOOK_URL)) {
    console.log(`[local] sign-in link for a local test: ${link}`);
  } else {
    const payload = { event: "lodelock-signin", email, link, expires_minutes: TOKEN_MS / 60000, tags: ["lc-lodelock-signin"] };
    const ok = await deps.fetch(env.SIGNIN_WEBHOOK_URL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) })
      .then((r) => r.ok, () => false);
    if (!ok) return json({ error: "We could not send the link. Try again in a minute." }, 502);
  }
  return json({ ok: true, sent: true });
}

// POST /account/verify {token}: uses the link once, makes or finds the account, reads the pass and sets the cookie.
async function verify(req, env, url, deps) {
  const b = await readJson(req);
  const token = String(b?.token ?? "");
  if (!/^[a-f0-9]{64}$/.test(token)) return json({ error: "This sign-in link is not valid. Send a new one." }, 400);
  const now = new Date().toISOString();
  const hash = await sha256(token);
  // Mark the token used in the same statement that checks it, so a link works once.
  const used = await env.DB.prepare("UPDATE signin_tokens SET used_at = ? WHERE hash = ? AND used_at IS NULL AND expires_at > ?").bind(now, hash, now).run();
  if (!(used?.meta?.changes ?? used?.changes)) return json({ error: "This sign-in link has expired or was used. Send a new one." }, 410);
  const { email } = await env.DB.prepare("SELECT email FROM signin_tokens WHERE hash = ?").bind(hash).first();
  let account = await env.DB.prepare("SELECT id, email, pass_until, pass_checked_at, daily_on FROM accounts WHERE email = ?").bind(email).first();
  if (!account) {
    const id = hex(crypto.getRandomValues(new Uint8Array(12)));
    await env.DB.prepare("INSERT INTO accounts (id, email, created_at) VALUES (?, ?, ?)").bind(id, email, now).run();
    account = { id, email, pass_until: null, pass_checked_at: null };
  }
  try { account = await refreshPass(env, account, deps.fetch); } catch { /* The CRM is down: keep the last known date. */ }
  await env.DB.prepare("DELETE FROM signin_tokens WHERE expires_at < ?").bind(now).run();
  return json({ ok: true }, 200, { "Set-Cookie": setCookie(url, await accountCookie(env.ACCOUNT_SECRET, account.id), YEAR) });
}

async function show(env, account) {
  const pass = await passState(env.DB, account);
  const usage = await accountUsage(env.DB, account.id);
  return { signed_in: true, email: account.email, checked_at: account.pass_checked_at, pass, buy_url: buyUrl(env, account.email), usage,
    daily: { on: account.daily_on === 1, ready: dailyReady(env) } };
}

// The CRM payment page with the member email filled in.
export function buyUrl(env, email) {
  try {
    const u = new URL(env.PASS_PAGE_URL);
    if (email) u.searchParams.set("email", email);
    return u.toString();
  } catch { return null; }
}

// Handles /api/lodelock/account and its sub-routes. Returns null for other paths.
export async function handleAccount(req, env, deps = { fetch: (u, o) => fetch(u, o) }) {
  const url = new URL(req.url);
  if (url.pathname !== "/api/lodelock/account" && !url.pathname.startsWith("/api/lodelock/account/")) return null;
  if (!passOn(env)) return json({ error: "Accounts and the search pass are not set up on this server." }, 404);
  const sub = url.pathname.slice("/api/lodelock/account".length);
  if (req.method === "GET" && sub === "") {
    const account = await accountOf(req, env);
    return json(account ? await show(env, account) : { signed_in: false });
  }
  if (req.method === "GET" && sub === "/profile") {
    const account = await accountOf(req, env);
    if (!account) return json({ error: "Sign in first." }, 401);
    return json({ saved: await getSaved(env, account) });
  }
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);
  if (!sameOrigin(req, url)) return json({ error: "Not allowed." }, 403);
  const ip = req.headers.get("CF-Connecting-IP") || "local";
  if (env.SUBMIT_LIMIT && !(await env.SUBMIT_LIMIT.limit({ key: ip })).success) return json({ error: "Too many tries in a row. Wait a minute." }, 429);
  if (sub === "/signin") return signin(req, env, url, deps);
  if (sub === "/verify") return verify(req, env, url, deps);
  if (sub === "/signout") return json({ ok: true }, 200, { "Set-Cookie": setCookie(url, "", 0) });
  if (sub === "/daily") {
    const account = await accountOf(req, env);
    if (!account) return json({ error: "Sign in first." }, 401);
    return daily(req, env, account, deps);
  }
  if (sub === "/profile" || sub === "/profile/delete") {
    const account = await accountOf(req, env);
    if (!account) return json({ error: "Sign in first." }, 401);
    if (sub === "/profile") return putSaved(req, env, account);
    // The daily email reads the saved profile, so deleting it turns the email off too.
    if (account.daily_on === 1 && !(await setDaily(env, account, false, deps))) {
      return json({ error: "We could not turn off your daily email in the community CRM, so the profile stays. Try again in a minute." }, 502);
    }
    await env.DB.prepare("DELETE FROM saved_profiles WHERE account_id = ?").bind(account.id).run();
    return json({ ok: true, deleted: true, daily_off: account.daily_on === 1 });
  }
  if (sub === "/refresh") {
    const account = await accountOf(req, env);
    if (!account) return json({ error: "Sign in first." }, 401);
    try { return json(await show(env, await refreshPass(env, account, deps.fetch))); } catch {
      return json({ error: "We could not reach the community CRM. Try again in a minute." }, 502);
    }
  }
  return json({ error: "No such route." }, 404);
}
