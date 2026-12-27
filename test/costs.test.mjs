// Phase 3 of the open access plan: measure what each AI step costs from token counts, with no text kept.
// Every Claude call goes to a fake. No test reaches Anthropic or spends money.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { makeD1 } from "./helpers/d1.mjs";
import { usageOf, usageError, costOf, percentile, summarize, passCaps, PRICES } from "../web/costs.js";
import { READ_STEP, MODEL, runStep } from "../web/ai.js";
import { runWithKey } from "../web/anthropic.js";
import { readProfile } from "../worker/profile.js";
import { handleApi } from "../worker/api.js";
import { handleAi } from "../worker/ai-routes.js";
import { putCompany, listUsage } from "../worker/db/store.js";

const resume = readFileSync(new URL("./fixtures/resume.txt", import.meta.url), "utf8");
const KEY = "sk-ant-api03-" + "x".repeat(40);
const USAGE = { input_tokens: 4000, output_tokens: 2000, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
const goodRead = { summary: "Backend engineer with 11 years on data platforms.", skills: [{ name: "Python", level: "expert", years: 9 }],
  experience: { years: 11.5, recent_titles: ["Staff Software Engineer"], domains: ["health"] } };
const message = (out, stop = "end_turn", usage = USAGE) => ({ stop_reason: stop, model: MODEL, usage, content: [{ type: "text", text: JSON.stringify(out) }] });
const row = (step, input, output, model = MODEL) => ({ step, model, input, output, cache_read: 0, cache_write: 0 });

test("a usage row holds the step, the model and four counts, never text", () => {
  const u = usageOf("read", message(goodRead));
  assert.deepEqual(u, { step: "read", model: MODEL, input: 4000, output: 2000, cache_read: 0, cache_write: 0 });
  assert.equal(usageOf("read", { content: [] }), null, "no usage, no row");
  assert.equal(usageOf("other", message(goodRead)), null, "only the three paid steps");
  assert.equal(usageOf("plan", { model: MODEL, usage: { input_tokens: -5, output_tokens: "9" } }).input, 0, "bad counts become 0");
});

test("cost follows the Opus 5.5 price, and an unknown model uses it too", () => {
  assert.equal(costOf(row("read", 4000, 2000)).toFixed(4), "0.0560");
  assert.equal(costOf({ ...row("read", 0, 0), cache_read: 1_000_000, cache_write: 1_000_000 }), PRICES[MODEL].cache_read + PRICES[MODEL].cache_write);
  assert.equal(costOf(row("read", 4000, 2000, "claude-opus-4-8")).toFixed(4), "0.0700", "a fallback model has its own price");
  assert.equal(costOf(row("read", 4000, 2000, "claude-new-9")), costOf(row("read", 4000, 2000)));
});

test("the summary gives the median and 90th percentile per step", () => {
  assert.equal(percentile([], 0.5), null);
  assert.equal(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 0.9), 9);
  assert.equal(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 0.5), 5);
  const rows = Array.from({ length: 10 }, (_, i) => row("plan", 6000, 1000 * (i + 1)));
  const s = summarize(rows);
  assert.equal(s.plan.calls, 10);
  assert.equal(s.plan.output.median, 5000);
  assert.equal(s.plan.output.p90, 9000);
  assert.equal(s.plan.cost.p90, costOf(row("plan", 6000, 9000)));
  assert.equal(s.read.calls, 0);
  assert.equal(s.read.cost.median, null);
});

test("pass caps fit whole typical searches into $5 at the 90th percentile", () => {
  // With no calls yet, the plan's estimates give its caps: 3 searches, so 3 reads, 9 drafts and 30 enrichments.
  const none = passCaps(summarize([]));
  assert.deepEqual(none.caps, { read: 3, plan: 9, enrich: 30 });
  assert.deepEqual(none.estimated, ["read", "plan", "enrich"]);
  // Dearer drafts lower every cap together.
  const dear = passCaps(summarize([row("read", 4000, 2000), row("plan", 6000, 15000), row("enrich", 12000, 3000)]));
  assert.equal(dear.searches, 2);
  assert.deepEqual(dear.caps, { read: 2, plan: 6, enrich: 20 });
  assert.deepEqual(dear.estimated, []);
  assert.ok(dear.search_cost.p90 * dear.searches <= 5);
  // A pass always covers at least one search.
  assert.equal(passCaps(summarize([row("plan", 6000, 200000)])).searches, 1);
});

test("a step reports usage even when the check rejects the reply, and a lost row never fails the step", async () => {
  const seen = [];
  const cut = await runStep(READ_STEP, { resume }, async () => message(goodRead, "max_tokens"), { onUsage: (u) => seen.push(u) });
  assert.equal(cut.status, 502);
  assert.equal(seen.length, 1, "Anthropic bills a cut reply, so it counts");
  const ok = await runStep(READ_STEP, { resume }, async () => message(goodRead), { onUsage: () => { throw new Error("db down"); } });
  assert.equal(ok.status, 200);
  const none = await runStep(READ_STEP, { resume: "" }, async () => message(goodRead), { onUsage: (u) => seen.push(u) });
  assert.equal(seen.length, 1, "no call, no row");
  assert.notEqual(none.status, 200);
});

test("the person's key reports counts only: no key and no resume text", async () => {
  const sent = [];
  const fetchFn = async () => ({ ok: true, status: 200, json: async () => message(goodRead) });
  const res = await runWithKey(READ_STEP, { resume }, KEY, fetchFn, { onUsage: (u) => sent.push(u) });
  assert.equal(res.status, 200);
  assert.equal(sent.length, 1);
  const text = JSON.stringify(sent[0]);
  assert.ok(!text.includes(KEY.slice(0, 20)) && !text.includes("Python") && !text.includes("Engineer"));
  assert.equal(usageError(sent[0]), null, "the row passes the Worker's check");
});

test("the site key logs each read with the payer, through the Worker route", async () => {
  const seen = [];
  const client = { beta: { messages: { create: async () => message(goodRead) } } };
  const res = await readProfile(client, { resume }, { onUsage: (u) => seen.push(u) });
  assert.equal(res.status, 200);
  assert.equal(seen[0].step, "read");
  const db = makeD1();
  const env = { DB: db, ANTHROPIC_API_KEY: "k" };
  const req = new Request("https://site.test/api/lodelock/profile", { method: "POST", headers: { Origin: "https://site.test" }, body: JSON.stringify({ resume }) });
  const out = await handleAi(req, env, { client: () => client, fetch: async () => { throw new Error("no fetch"); } });
  assert.equal(out.status, 200);
  const rows = await listUsage(db, { since: "2000-01-01" });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].payer, "site");
});

// --- API ---

const hash = (k) => createHash("sha256").update(k).digest("hex");
const MAINT = "maintainer-key-0123456789abcdef";
const envFor = (db) => ({ DB: db, LODELOCK_KEYS: JSON.stringify({ [hash(MAINT)]: "maintainer:tester" }) });
const call = (env, path, init = {}, deps) => handleApi(new Request(`https://lodelock.test/api/lodelock/v1/${path}`, init), env, deps);
const post = (data, key) => ({ method: "POST", headers: { "Content-Type": "application/json", ...(key ? { Authorization: `Bearer ${key}` } : {}) }, body: JSON.stringify(data) });

test("POST /usage keeps a row from a person's key, and refuses text or bad counts", async () => {
  const db = makeD1();
  const env = envFor(db);
  assert.equal((await call(env, "usage", post(row("read", 4000, 2000)))).status, 201);
  assert.equal((await call(env, "usage", post({ ...row("read", 1, 1), text: "my resume" }))).status, 400, "no extra fields");
  assert.equal((await call(env, "usage", post({ ...row("read", 1, 1), step: "chat" }))).status, 400);
  assert.equal((await call(env, "usage", post({ ...row("read", 1, 1), input: -1 }))).status, 400);
  assert.equal((await call(env, "usage", post({ ...row("read", 1, 1), model: "<script>" }))).status, 400);
  assert.equal((await call(env, "usage", post([row("read", 1, 1)]))).status, 400);
  const rows = await listUsage(db, { since: "2000-01-01" });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].payer, "key");
  assert.deepEqual(Object.keys(rows[0]).sort(), ["at", "cache_read", "cache_write", "input", "model", "output", "payer", "step"]);
  const limited = { ...env, SUBMIT_LIMIT: { limit: async () => ({ success: false }) } };
  assert.equal((await call(limited, "usage", post(row("read", 1, 1)))).status, 429);
});

test("GET /usage summarizes cost per step and payer, with the pass caps", async () => {
  const db = makeD1();
  const env = envFor(db);
  for (let i = 1; i <= 10; i++) await call(env, "usage", post(row("plan", 6000, 1000 * i)));
  const res = await call(env, "usage?days=30");
  assert.equal(res.status, 200);
  const out = await res.json();
  assert.equal(out.days, 30);
  assert.equal(out.calls, 10);
  assert.equal(out.key.plan.calls, 10);
  assert.equal(out.site.plan.calls, 0);
  assert.equal(out.steps.plan.output.p90, 9000);
  assert.deepEqual(out.pass.estimated, ["read", "enrich"]);
  assert.ok(out.pass.caps.plan >= 3);
});

test("the site's enrichment logs its usage as a site row", async () => {
  const db = makeD1();
  await putCompany(db, { id: "small-co", name: "Small Co", country: "US", website: "https://small.example", last_reviewed: "2026-12-25", review: "unreviewed", signals: {} },
    { writer: "import", at: "2026-12-25T00:00:00.000Z" });
  const site = { "https://small.example/robots.txt": "User-agent: *\nAllow: /\n", "https://small.example/": "<html><head><title>Small</title></head><body><p>We help bookkeepers close the month faster, every month.</p></body></html>" };
  const fetchFn = async (url) => {
    if (site[url] === undefined) return new Response("no", { status: 404 });
    const r = new Response(site[url], { status: 200, headers: { "Content-Type": url.endsWith(".txt") ? "text/plain" : "text/html" } });
    Object.defineProperty(r, "url", { value: url });
    return r;
  };
  const client = { beta: { messages: { create: async (req) => ({ stop_reason: "end_turn", model: req.model, usage: { input_tokens: 12000, output_tokens: 3000 },
    content: [{ type: "text", text: JSON.stringify({ candidates: [] }) }] }) } } };
  const res = await call(envFor(db), "companies/small-co/enrich", post({}, MAINT), { client: () => client, fetch: fetchFn });
  assert.equal(res.status, 200);
  const rows = await listUsage(db, { since: "2000-01-01" });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].step, "enrich");
  assert.equal(rows[0].payer, "site");
  assert.equal(rows[0].input, 12000);
});
