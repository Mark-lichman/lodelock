// Launch plan phase 3: the daily job email. Every CRM call goes to a fake. No network, no Claude.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { makeD1 } from "./helpers/d1.mjs";
import { putCompany } from "../worker/db/store.js";
import { handleAi } from "../worker/ai-routes.js";
import { accountCookie } from "../worker/pass.js";
import { dailyRoles, dailyEmail, dailyEvent, optEvent, runDaily, dailyDue, DAILY_MAX } from "../worker/daily.js";
import { buildMission, readSitMap, DEMO_SIT } from "../web/mission.js";
import { SAVED_FORMAT } from "../web/saved.js";

const NOW = new Date("2026-12-28T13:05:00Z");
const ORIGIN = "https://site.test";
const SECRET = "test-secret-0123456789";
const mission = buildMission({ map: readSitMap(DEMO_SIT), chosen: [0], answers: {}, today: NOW });
const want = { titles: ["Product Manager"], functions: ["product"], levels: ["senior"], remote: "ok", locations: [], pay_floor: 150000 };
const saved = { format: SAVED_FORMAT, saved_at: NOW.toISOString(), mission, want, search: { months: 6 } };

const match = (id, extra = {}) => ({ id, name: id.toUpperCase(), score: 0, depth: "partial", dealbreakers: [], ...extra });
const role = (id, company, title, extra = {}) => ({ id: `ashby:${company}:${id}`, company_id: company, title, function: "product", level: "senior",
  location: "Remote", remote: true, pay_min: null, pay_max: null, url: `https://jobs.ashbyhq.com/${company}/${id}`, first_seen: "2026-12-27", ...extra });
const links = { company: (id) => `${ORIGIN}/lodelock/company.html?id=${id}`, account: `${ORIGIN}/lodelock/account.html`, request: `${ORIGIN}/lodelock/match.html#requestBox` };

test("the daily roles skip sent roles, dealbreakers and misfits, and put title fits and higher scores first", () => {
  const matches = new Map([["good", match("good", { score: 12 })], ["fair", match("fair", { score: 3 })], ["none", match("none", { depth: "none" })], ["bad", match("bad", { score: 20, dealbreakers: ["x"] })]]);
  const roles = [
    role(1, "fair", "Senior Product Manager"),
    role(2, "good", "Senior Product Manager"),
    role(3, "none", "Product Manager, Growth"),
    role(4, "bad", "Product Manager"),
    role(5, "good", "Senior Product Owner"),
    role(6, "good", "Staff Engineer", { function: "engineering" }),
    role(7, "good", "Product Manager", { pay_max: 120000 }),
    role(8, "good", "Product Manager, Payments"),
  ];
  const out = dailyRoles({ saved, matches, roles, sent: new Set(["ashby:good:8"]) });
  assert.deepEqual(out.items.map((i) => i.role.id.split(":")[2]), ["2", "1", "3", "5"]);
  assert.equal(out.items[3].fit.state, "near");
  assert.equal(out.total, 4);
  assert.equal(dailyRoles({ saved, matches, roles, max: 2 }).items.length, 2);
  // One company fills at most three places.
  const many = Array.from({ length: 6 }, (_, i) => role(20 + i, "good", "Senior Product Manager"));
  const capped = dailyRoles({ saved, matches, roles: [...many, role(1, "fair", "Senior Product Manager")] });
  assert.deepEqual(capped.items.map((i) => i.role.company_id), ["good", "good", "good", "fair"]);
  assert.equal(capped.total, 7);
});

test("the email links each role to its company page, escapes text and stays far under the 1MB webhook limit", () => {
  const matches = new Map([["good", match("good", { score: 12, name: "Good <Co>" })], ["none", match("none", { depth: "none" })]]);
  const roles = [role(1, "good", "Senior Product Manager", { pay_min: 180000, pay_max: 220000 }), role(2, "none", "Product Manager")];
  const mail = dailyEmail(dailyRoles({ saved, matches, roles }), links);
  assert.equal(mail.subject, "2 new roles that fit you");
  assert.match(mail.html, /Good &lt;Co&gt;/);
  assert.match(mail.html, /\$180k to 220k/);
  assert.match(mail.html, /Mission \+12, partial evidence\. <a href="https:\/\/site\.test\/lodelock\/company\.html\?id=good">See the evidence<\/a>/);
  assert.match(mail.html, /Not scored yet\. <a href="https:\/\/site\.test\/lodelock\/company\.html\?id=none">See what is known<\/a>/);
  assert.match(mail.text, /Change what you get: https:\/\/site\.test\/lodelock\/account\.html/);

  // The largest email: 15 roles with the longest titles, places and company names the database allows.
  const big = new Map(Array.from({ length: DAILY_MAX }, (_, i) => [`c${i}`, match(`c${i}`, { name: "N".repeat(120), score: 40 })]));
  const longest = Array.from({ length: 40 }, (_, i) => role(i, `c${i % DAILY_MAX}`, `Product Manager ${"T".repeat(180)}`, { location: "L".repeat(200), url: `https://jobs.ashbyhq.com/${"b".repeat(200)}/${"j".repeat(280)}` }));
  const picked = dailyRoles({ saved, matches: big, roles: longest });
  assert.equal(picked.items.length, DAILY_MAX);
  const event = dailyEvent("a@example.com", dailyEmail(picked, links), picked.items.length);
  assert.ok(new TextEncoder().encode(JSON.stringify(event)).length < 100_000);
  assert.match(event.html, /The 15 best of 40\./);
});

test("the events carry the email and the email body, never the mission, resume or stories", () => {
  assert.deepEqual(optEvent("a@example.com", true), { event: "lodelock-daily-on", email: "a@example.com", tags: ["lodelock-daily"] });
  assert.equal(optEvent("a@example.com", false).event, "lodelock-daily-off");
  const e = dailyEvent("a@example.com", { subject: "s", html: "h", text: "t" }, 1);
  assert.deepEqual(Object.keys(e).sort(), ["count", "email", "event", "html", "subject", "tags", "text"]);
});

// --- On an in-memory database with a fake CRM ---

function setup(extra = {}) {
  const db = makeD1();
  const env = { DB: db, ANTHROPIC_API_KEY: "k", ACCOUNT_SECRET: SECRET, PASS_PAGE_URL: "https://crm.test/pass", SIGNIN_WEBHOOK_URL: "off", GHL_TOKEN: "off",
    DAILY_WEBHOOK_URL: "https://crm.test/daily", DAILY_OPT_WEBHOOK_URL: "https://crm.test/opt", SITE_ORIGIN: ORIGIN, BOARD_CHECKS_PER_RUN: "0", ...extra };
  const calls = [];
  const fetchFn = async (url, opts = {}) => { calls.push({ url, body: opts.body ? JSON.parse(opts.body) : null }); return new Response("{}", { status: url.startsWith("https://crm.test/") ? 200 : 404 }); };
  const call = (path, { method = "POST", body, cookie } = {}) => handleAi(new Request(`${ORIGIN}${path}`, {
    method, headers: { "Content-Type": "application/json", Origin: ORIGIN, ...(cookie ? { Cookie: cookie } : {}) }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  }), env, { fetch: fetchFn, client: () => null });
  return { db, env, calls, fetchFn, call };
}

async function member(db, { id = "a".repeat(24), email = "member@example.com", profile = saved, on = 0 } = {}) {
  await db.prepare("INSERT INTO accounts (id, email, created_at, daily_on) VALUES (?, ?, ?, ?)").bind(id, email, NOW.toISOString(), on).run();
  if (profile) await db.prepare("INSERT INTO saved_profiles (account_id, body, saved_at) VALUES (?, ?, ?)").bind(id, JSON.stringify(profile), NOW.toISOString()).run();
  return `lodelock_account=${await accountCookie(SECRET, id)}`;
}

async function addRoles(db, rows) {
  await putCompany(db, { id: "tide", name: "Tide Co", country: "US", last_reviewed: "2026-12-01", review: "unreviewed", signals: {} }, { writer: "maintainer:t" });
  for (const r of rows) {
    await db.prepare(`INSERT INTO roles (id, company_id, title, function, level, location, remote, pay_min, pay_max, url, first_seen, last_seen)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(r.id, r.company_id, r.title, r.function, r.level, r.location, 1, r.pay_min, r.pay_max, r.url, r.first_seen, r.first_seen).run();
  }
}

test("the account turns the email on only with a saved profile, and the CRM hears each change", async () => {
  const s = setup();
  const bare = await member(s.db, { id: "b".repeat(24), email: "bare@example.com", profile: null });
  const none = await s.call("/api/lodelock/account/daily", { body: { on: true }, cookie: bare });
  assert.equal(none.status, 409);
  const cookie = await member(s.db);
  assert.equal((await (await s.call("/api/lodelock/account", { method: "GET", cookie })).json()).daily.on, false);
  const on = await s.call("/api/lodelock/account/daily", { body: { on: true }, cookie });
  assert.equal(on.status, 200);
  assert.deepEqual(s.calls.at(-1), { url: "https://crm.test/opt", body: optEvent("member@example.com", true) });
  assert.deepEqual((await (await s.call("/api/lodelock/account", { method: "GET", cookie })).json()).daily, { on: true, ready: true });
  // Deleting the saved profile turns the email off first.
  const del = await (await s.call("/api/lodelock/account/profile/delete", { cookie })).json();
  assert.equal(del.daily_off, true);
  assert.deepEqual(s.calls.at(-1).body, optEvent("member@example.com", false));
  assert.equal((await s.db.prepare("SELECT daily_on FROM accounts WHERE email = 'member@example.com'").first()).daily_on, 0);
});

test("the email waits for its settings on the site", async () => {
  const s = setup({ DAILY_OPT_WEBHOOK_URL: undefined });
  const cookie = await member(s.db);
  assert.equal((await s.call("/api/lodelock/account/daily", { body: { on: true }, cookie })).status, 503);
  assert.match((await runDaily({ ...s.env, DAILY_WEBHOOK_URL: undefined }, { fetchFn: s.fetchFn, now: NOW })).skipped, /DAILY_WEBHOOK_URL/);
});

test("the daily run sends each new role once, and a day with no new role sends nothing", async () => {
  const s = setup();
  await member(s.db, { on: 1 });
  await member(s.db, { id: "c".repeat(24), email: "off@example.com" });
  await addRoles(s.db, [role(1, "tide", "Senior Product Manager"), role(2, "tide", "Staff Engineer", { function: "engineering" }), role(3, "tide", "Product Manager", { first_seen: "2026-11-01" })]);

  const first = await runDaily(s.env, { fetchFn: s.fetchFn, now: NOW });
  assert.deepEqual(first, { accounts: 1, sent: 1, empty: 0, failed: 0, skipped: null });
  const sent = s.calls.filter((c) => c.url === "https://crm.test/daily");
  assert.equal(sent.length, 1);
  assert.equal(sent[0].body.email, "member@example.com");
  assert.equal(sent[0].body.count, 1);
  assert.match(sent[0].body.html, /Senior Product Manager/);
  assert.doesNotMatch(JSON.stringify(sent[0].body), /answers|weights|resume/);

  // The same day again: nothing. The next day: the role went out already, so no email.
  assert.equal((await runDaily(s.env, { fetchFn: s.fetchFn, now: NOW })).accounts, 0);
  const next = await runDaily(s.env, { fetchFn: s.fetchFn, now: new Date("2026-12-29T13:05:00Z") });
  assert.deepEqual({ sent: next.sent, empty: next.empty }, { sent: 0, empty: 1 });
  assert.equal(s.calls.filter((c) => c.url === "https://crm.test/daily").length, 1);
});

test("a failed post leaves the day open for the next hour, and the cron runs the email only on its hour", async () => {
  const s = setup();
  await member(s.db, { on: 1 });
  await addRoles(s.db, [role(1, "tide", "Senior Product Manager")]);
  const fail = await runDaily(s.env, { fetchFn: async () => new Response("no", { status: 500 }), now: NOW });
  assert.equal(fail.failed, 1);
  assert.equal((await s.db.prepare("SELECT COUNT(*) AS n FROM daily_sent").first()).n, 0);

  assert.equal(dailyDue(s.env, new Date("2026-12-28T12:05:00Z")), false);
  assert.equal(dailyDue(s.env, NOW), true);
  assert.equal(dailyDue({ DAILY_HOUR: "7" }, new Date("2026-12-28T07:59:00Z")), true);
  const run = await runDaily({ ...s.env, DAILY_WEBHOOK_URL: "off" }, { fetchFn: s.fetchFn, now: NOW });
  assert.equal(run.sent, 1);
});

test("the account page has the daily email box", () => {
  const html = readFileSync(new URL("../web/account.html", import.meta.url), "utf8");
  assert.match(html, /Email me new roles that fit/);
  assert.match(html, /post\("\/daily", \{ on \}\)/);
});
