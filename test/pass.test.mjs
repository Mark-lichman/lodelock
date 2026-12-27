// Phase 4 of the open access plan: the search pass. Every CRM and Claude call goes to a fake.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { makeD1 } from "./helpers/d1.mjs";
import { handleAi } from "../worker/ai-routes.js";
import { passOn, fieldDate, crmPassUntil, buyUrl, GHL_API } from "../worker/pass.js";
import { putCompany, listUsage } from "../worker/db/store.js";
import { MODEL } from "../web/ai.js";
import { PASS_CAPS } from "../web/costs.js";

const resume = readFileSync(new URL("./fixtures/resume.txt", import.meta.url), "utf8");
const ORIGIN = "https://site.test";
const EMAIL = "pat@example.com";
const FIELD = "fieldPassUntil";
const future = (days) => new Date(Date.now() + days * 86400_000).toISOString().slice(0, 10);
const goodRead = { summary: "Backend engineer with 11 years on data platforms.", skills: [{ name: "Python", level: "expert", years: 9 }],
  experience: { years: 11.5, recent_titles: ["Staff Software Engineer"], domains: ["health"] } };
const USAGE = { input_tokens: 4000, output_tokens: 2000 };

// A fake CRM: one contact per email, plus the sign-in webhook. Records every call.
function fakeCrm(contacts = {}) {
  const calls = [];
  const fn = async (url, opts = {}) => {
    calls.push({ url, opts });
    if (url === "https://crm.test/hook") return new Response("{}", { status: 200 });
    if (url.startsWith(`${GHL_API}/contacts/search/duplicate`)) {
      const email = new URL(url).searchParams.get("email");
      return new Response(JSON.stringify({ contact: contacts[email] ?? null }), { status: 200 });
    }
    return new Response("no", { status: 404 });
  };
  fn.calls = calls;
  fn.contacts = contacts;
  return fn;
}
const paid = (until) => ({ id: "c1", tags: ["lc-waitlist", "lodelock-pass"], customFields: [{ id: FIELD, value: until }] });

function setup({ contacts = {}, site = "off", reply = () => ({ stop_reason: "end_turn", model: MODEL, usage: USAGE, content: [{ type: "text", text: JSON.stringify(goodRead) }] }) } = {}) {
  const db = makeD1();
  const env = { DB: db, ANTHROPIC_API_KEY: "k", SITE_KEY_AI: site, ACCOUNT_SECRET: "test-secret-0123456789", PASS_PAGE_URL: "https://crm.test/pass",
    SIGNIN_WEBHOOK_URL: "https://crm.test/hook", GHL_TOKEN: "pit-test", GHL_LOCATION_ID: "loc1", GHL_PASS_FIELD_ID: FIELD };
  const crm = fakeCrm(contacts);
  const claude = [];
  const deps = { client: () => ({ beta: { messages: { create: async (p) => { claude.push(p); return reply(p); } } } }), fetch: crm };
  const call = (path, { method = "GET", body, cookie, origin = ORIGIN } = {}) => handleAi(new Request(`${ORIGIN}${path}`, {
    method, headers: { "Content-Type": "application/json", ...(origin ? { Origin: origin } : {}), ...(cookie ? { Cookie: cookie } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  }), env, deps);
  return { db, env, crm, claude, deps, call };
}

// Sign in the way a person does: ask for a link, take it from the CRM webhook, open it.
async function signIn(s, email = EMAIL) {
  assert.equal((await s.call("/api/lodelock/account/signin", { method: "POST", body: { email } })).status, 200);
  const hook = s.crm.calls.filter((c) => c.url === "https://crm.test/hook").at(-1);
  const link = JSON.parse(hook.opts.body).link;
  const token = new URL(link).searchParams.get("t");
  const res = await s.call("/api/lodelock/account/verify", { method: "POST", body: { token } });
  assert.equal(res.status, 200);
  return { cookie: res.headers.get("Set-Cookie").split(";")[0], token, link };
}

test("the pass is off until every setting is there", () => {
  const { env } = setup();
  assert.equal(passOn(env), true);
  for (const k of ["DB", "ANTHROPIC_API_KEY", "ACCOUNT_SECRET", "PASS_PAGE_URL", "SIGNIN_WEBHOOK_URL", "GHL_PASS_FIELD_ID"]) assert.equal(passOn({ ...env, [k]: undefined }), false, k);
  assert.equal(passOn({ ...env, GHL_TOKEN: "off", GHL_LOCATION_ID: undefined, GHL_PASS_FIELD_ID: undefined }), true, "a local run needs no CRM ids");
});

test("the CRM date field reads as a plain date in any of its forms", () => {
  assert.equal(fieldDate("2027-03-26"), "2027-03-26");
  assert.equal(fieldDate("2027-03-26T00:00:00.000Z"), "2027-03-26");
  assert.equal(fieldDate(Date.UTC(2027, 2, 26)), "2027-03-26");
  assert.equal(fieldDate(String(Date.UTC(2027, 2, 26))), "2027-03-26");
  assert.equal(fieldDate(""), null);
  assert.equal(fieldDate("soon"), null);
});

test("the CRM read needs the pass tag and the date field, and sends the token only to the CRM", async () => {
  const { env } = setup();
  const crm = fakeCrm({ [EMAIL]: paid("2027-03-26"), "notag@example.com": { tags: [], customFields: [{ id: FIELD, value: "2027-03-26" }] } });
  assert.equal(await crmPassUntil(env, EMAIL, crm), "2027-03-26");
  assert.equal(await crmPassUntil(env, "notag@example.com", crm), null, "a date without the tag is no pass");
  assert.equal(await crmPassUntil(env, "nobody@example.com", crm), null);
  const c = crm.calls[0];
  assert.ok(c.url.startsWith(`${GHL_API}/contacts/search/duplicate?locationId=loc1&email=`));
  assert.equal(c.opts.headers.Authorization, "Bearer pit-test");
  assert.equal(c.opts.headers.Version, "2021-07-28");
  assert.equal(await crmPassUntil({ ...env, GHL_TOKEN: "off", LOCAL_PASS_UNTIL: "2027-01-01" }, EMAIL, crm), "2027-01-01");
  assert.equal(crm.calls.length, 3, "a local run calls no CRM");
  assert.equal(buyUrl(env, EMAIL), "https://crm.test/pass?email=pat%40example.com");
});

test("a sign-in link works once, keeps only a hash and says nothing about who is a member", async () => {
  const s = setup({ contacts: { [EMAIL]: paid(future(60)) } });
  assert.equal((await s.call("/api/lodelock/account/signin", { method: "POST", body: { email: "no" } })).status, 400);
  assert.equal((await s.call("/api/lodelock/account/signin", { method: "POST", body: { email: EMAIL }, origin: "https://evil.test" })).status, 403);
  const stranger = await s.call("/api/lodelock/account/signin", { method: "POST", body: { email: "new@example.com" } });
  assert.deepEqual(await stranger.json(), { ok: true, sent: true }, "the same answer for any email");
  const { cookie, token, link } = await signIn(s);
  assert.ok(link.startsWith(`${ORIGIN}/lodelock/account.html?t=`));
  assert.match(cookie, /^lodelock_account=[a-f0-9]{24}\.\d+\./);
  assert.ok(!cookie.includes("pat"), "the cookie holds no email");
  const stored = s.db.raw.prepare("SELECT hash FROM signin_tokens").all().map((r) => r.hash);
  assert.ok(!stored.includes(token), "only the hash is kept");
  const again = await s.call("/api/lodelock/account/verify", { method: "POST", body: { token } });
  assert.equal(again.status, 410);
  // Three open links per email at most.
  for (let i = 0; i < 3; i++) await s.call("/api/lodelock/account/signin", { method: "POST", body: { email: "busy@example.com" } });
  assert.equal((await s.call("/api/lodelock/account/signin", { method: "POST", body: { email: "busy@example.com" } })).status, 429);
});

test("an expired link fails, and a forged cookie signs no one in", async () => {
  const s = setup();
  await s.call("/api/lodelock/account/signin", { method: "POST", body: { email: EMAIL } });
  const token = new URL(JSON.parse(s.crm.calls.at(-1).opts.body).link).searchParams.get("t");
  s.db.raw.prepare("UPDATE signin_tokens SET expires_at = '2000-01-01T00:00:00.000Z'").run();
  assert.equal((await s.call("/api/lodelock/account/verify", { method: "POST", body: { token } })).status, 410);
  const forged = `lodelock_account=${"a".repeat(24)}.9999999999.bad`;
  assert.deepEqual(await (await s.call("/api/lodelock/account", { cookie: forged })).json(), { signed_in: false });
});

test("the account page shows the pass, what is left, the payment link and usage", async () => {
  const until = future(60);
  const s = setup({ contacts: { [EMAIL]: paid(until) } });
  const { cookie } = await signIn(s);
  const me = await (await s.call("/api/lodelock/account", { cookie })).json();
  assert.equal(me.email, EMAIL);
  assert.equal(me.pass.active, true);
  assert.equal(me.pass.until, until);
  assert.deepEqual(me.pass.left, PASS_CAPS);
  assert.equal(me.buy_url, "https://crm.test/pass?email=pat%40example.com");
  const ai = await (await s.call("/api/lodelock/ai", { cookie })).json();
  assert.deepEqual(ai, { site: false, pass: { enabled: true, signed_in: true, active: true, until, left: PASS_CAPS } });
  const out = await s.call("/api/lodelock/account/signout", { method: "POST" });
  assert.match(out.headers.get("Set-Cookie"), /Max-Age=0/);
});

test("the site key runs a step for a pass holder, and only for one", async () => {
  const s = setup({ contacts: { [EMAIL]: paid(future(60)) } });
  const read = (cookie) => s.call("/api/lodelock/profile", { method: "POST", body: { resume }, cookie });
  const anon = await read();
  assert.equal(anon.status, 403);
  assert.equal((await anon.json()).code, "own_key");
  const { cookie } = await signIn(s);
  const res = await read(cookie);
  assert.equal(res.status, 200);
  const rows = await listUsage(s.db, { since: "2000-01-01" });
  assert.equal(rows.length, 1);
  assert.equal(s.claude.length, 1);
  const me = await (await s.call("/api/lodelock/account", { cookie })).json();
  assert.equal(me.pass.left.read, PASS_CAPS.read - 1);
  assert.deepEqual(me.usage.map((u) => u.step), ["read"]);
});

test("a member with no pass, or an ended one, gets the free version", async () => {
  const s = setup({ contacts: { "old@example.com": paid("2026-01-01") } });
  const none = await signIn(s, "none@example.com");
  const r1 = await s.call("/api/lodelock/profile", { method: "POST", body: { resume }, cookie: none.cookie });
  assert.equal((await r1.json()).code, "no_pass");
  const old = await signIn(s, "old@example.com");
  const r2 = await s.call("/api/lodelock/profile", { method: "POST", body: { resume }, cookie: old.cookie });
  const d2 = await r2.json();
  assert.equal(d2.code, "pass_ended");
  assert.match(d2.error, /ended on 2026-01-01/);
  assert.equal(s.claude.length, 0, "no Claude call without a live pass");
});

test("a step stops at its cap, and a failed reply does not count", async () => {
  let stop = "max_tokens";
  const s = setup({ contacts: { [EMAIL]: paid(future(60)) }, reply: () => ({ stop_reason: stop, model: MODEL, usage: USAGE, content: [{ type: "text", text: JSON.stringify(goodRead) }] }) });
  const { cookie } = await signIn(s);
  const read = () => s.call("/api/lodelock/profile", { method: "POST", body: { resume }, cookie });
  assert.equal((await read()).status, 502);
  stop = "end_turn";
  for (let i = 0; i < PASS_CAPS.read; i++) assert.equal((await read()).status, 200);
  const capped = await read();
  assert.equal(capped.status, 403);
  const d = await capped.json();
  assert.equal(d.code, "cap");
  assert.match(d.error, /You used all 3 resume reads in your pass/);
  assert.equal(s.claude.length, PASS_CAPS.read + 1);
});

test("Check again reads the CRM, so a new payment turns the pass on", async () => {
  const s = setup();
  const { cookie } = await signIn(s);
  assert.equal((await (await s.call("/api/lodelock/account", { cookie })).json()).pass, null);
  s.crm.contacts[EMAIL] = paid(future(90));
  const res = await s.call("/api/lodelock/account/refresh", { method: "POST", cookie });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).pass.active, true);
  assert.equal((await s.call("/api/lodelock/account/refresh", { method: "POST" })).status, 401);
});

test("pass enrichment runs on the site key for a holder, even where the site key is open", async () => {
  const site = { "https://small.example/robots.txt": "User-agent: *\nAllow: /\n",
    "https://small.example/": "<html><head><title>Small</title></head><body><p>We help bookkeepers close the month faster, every month.</p></body></html>" };
  const s = setup({ site: "on", contacts: { [EMAIL]: paid(future(60)) },
    reply: (p) => ({ stop_reason: "end_turn", model: p.model, usage: { input_tokens: 12000, output_tokens: 3000 }, content: [{ type: "text", text: JSON.stringify({ candidates: [] }) }] }) });
  const crm = s.deps.fetch;
  s.deps.fetch = async (url, opts) => {
    if (site[url] === undefined) return crm(url, opts);
    const r = new Response(site[url], { status: 200, headers: { "Content-Type": url.endsWith(".txt") ? "text/plain" : "text/html" } });
    Object.defineProperty(r, "url", { value: url });
    return r;
  };
  await putCompany(s.db, { id: "small-co", name: "Small Co", country: "US", website: "https://small.example", last_reviewed: "2026-12-25", review: "unreviewed", signals: {} },
    { writer: "import", at: "2026-12-25T00:00:00.000Z" });
  assert.equal((await s.call("/api/lodelock/enrich", { method: "POST", body: { company: "small-co" } })).status, 403, "no pass, no enrichment");
  const { cookie } = await signIn(s);
  const res = await s.call("/api/lodelock/enrich", { method: "POST", body: { company: "small-co" }, cookie });
  assert.equal(res.status, 200);
  assert.equal((await s.call("/api/lodelock/enrich", { method: "POST", body: { company: "nope" }, cookie })).status, 404);
  const me = await (await s.call("/api/lodelock/account", { cookie })).json();
  assert.equal(me.pass.left.enrich, PASS_CAPS.enrich - 1);
});
