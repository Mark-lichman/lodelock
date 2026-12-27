// Phase 1 of the open access plan: the person's own key, used from the browser.
// Every call goes to a fake fetch. No test reaches Anthropic or spends money.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { READ_STEP, PLAN_STEP, FALLBACK, MODEL, runStep } from "../web/ai.js";
import { createMessage, checkKey, runWithKey, saveKey, forgetKey, getKey, remembered, aiChoice, looksLikeKey, API } from "../web/anthropic.js";
import { readProfile } from "../worker/profile.js";
import { strategy } from "../worker/strategy.js";
import { siteAi } from "../worker/site.js";
import { handleAi } from "../worker/ai-routes.js";
import { strategyRequest } from "../web/strategy.js";

const resume = readFileSync(new URL("./fixtures/resume.txt", import.meta.url), "utf8");
const KEY = "sk-ant-api03-" + "x".repeat(40);
const goodRead = { summary: "Backend engineer with 11 years on data platforms.", skills: [{ name: "Python", level: "expert", years: 9 }],
  experience: { years: 11.5, recent_titles: ["Staff Software Engineer"], domains: ["health"] } };

// A fake fetch that records each call and answers with one status and body.
function fakeFetch(status, body) {
  const calls = [];
  const fn = async (url, opts = {}) => {
    calls.push({ url, ...opts, json: opts.body ? JSON.parse(opts.body) : null });
    return { ok: status >= 200 && status < 300, status, json: async () => body };
  };
  fn.calls = calls;
  return fn;
}
const message = (out, stop = "end_turn") => ({ stop_reason: stop, model: MODEL, content: [{ type: "text", text: JSON.stringify(out) }] });

// A storage stand-in for sessionStorage and localStorage.
class Store {
  constructor() { this.m = new Map(); }
  getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }
  setItem(k, v) { this.m.set(k, String(v)); }
  removeItem(k) { this.m.delete(k); }
}
beforeEach(() => { globalThis.sessionStorage = new Store(); globalThis.localStorage = new Store(); });

test("a call on the person's key goes to api.anthropic.com only, with the browser headers", async () => {
  const f = fakeFetch(200, message(goodRead));
  const res = await runWithKey(READ_STEP, { resume }, KEY, f);
  assert.equal(res.status, 200);
  assert.equal(res.data.read.skills[0].name, "Python");
  assert.equal(f.calls.length, 1);
  const call = f.calls[0];
  assert.equal(call.url, `${API}/messages`);
  assert.ok(call.url.startsWith("https://api.anthropic.com/"));
  assert.equal(call.method, "POST");
  assert.equal(call.headers["x-api-key"], KEY);
  assert.equal(call.headers["anthropic-version"], "2023-06-01");
  assert.equal(call.headers["anthropic-dangerous-direct-browser-access"], "true");
  assert.equal(call.headers["anthropic-beta"], FALLBACK.betas.join(","));
  // betas travel in the header, as the SDK sends them, and never in the body.
  assert.equal(call.json.betas, undefined);
  assert.equal(call.json.fallbacks, "default");
  assert.equal(call.json.model, MODEL);
  assert.ok(!JSON.stringify(call.json).includes(KEY));
});

test("the browser and the Worker send the same request for the same input", async () => {
  const f = fakeFetch(200, message(goodRead));
  await runWithKey(READ_STEP, { resume }, KEY, f);
  let sdk;
  await readProfile({ beta: { messages: { create: async (p) => { sdk = p; return message(goodRead); } } } }, { resume });
  const { betas, ...rest } = sdk;
  assert.deepEqual(betas, FALLBACK.betas);
  assert.deepEqual(f.calls[0].json, rest);
});

test("the plan draft runs on the person's key with the same checks as the Worker", async () => {
  const registry = JSON.parse(readFileSync(new URL("../web/registry.json", import.meta.url), "utf8"));
  const company = registry.companies[0];
  const mission = { roles: [{ title: "Data engineer", buyer: "clinics", problem: "slow claims", offer: "pipelines" }], weights: { ownership: 2 } };
  const body = strategyRequest(mission, company, "Python and SQL");
  const bad = fakeFetch(200, message({ nope: 1 }));
  const viaKey = await runWithKey(PLAN_STEP, body, KEY, bad);
  const viaSite = await strategy({ beta: { messages: { create: async () => message({ nope: 1 }) } } }, body);
  assert.equal(viaKey.status, 502);
  assert.deepEqual(viaKey, viaSite);
  assert.equal((await runWithKey(PLAN_STEP, { mission }, KEY, bad)).status, 400);
  assert.equal(bad.calls.length, 1, "a request that fails its own check never goes out");
});

test("own-key errors name the key and the Anthropic account", async () => {
  const run = async (status, body) => (await runWithKey(READ_STEP, { resume }, KEY, fakeFetch(status, body)));
  const bad = await run(401, { type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } });
  assert.equal(bad.status, 401); assert.equal(bad.data.code, "bad_key");
  assert.match(bad.data.error, /did not accept this key/);
  const broke = await run(400, { type: "error", error: { type: "invalid_request_error", message: "Your credit balance is too low to access the Anthropic API." } });
  assert.equal(broke.data.code, "no_credit");
  assert.match(broke.data.error, /out of credit/);
  assert.match((await run(529, { type: "error", error: { type: "overloaded_error", message: "Overloaded" } })).data.error, /Anthropic is busy/);
  assert.match((await run(429, {})).data.error, /Anthropic is busy/);
  const offline = await runWithKey(READ_STEP, { resume }, KEY, async () => { throw new TypeError("Failed to fetch"); });
  assert.match(offline.data.error, /Could not reach Anthropic/);
});

test("the site key keeps its own error messages", async () => {
  const busy = await runStep(READ_STEP, { resume }, async () => { throw Object.assign(new Error("rate"), { status: 429 }); });
  assert.equal(busy.status, 503);
  assert.match(busy.data.error, /Lots of people/);
});

test("checking a key lists models, a free call, and never saves a bad key", async () => {
  const f = fakeFetch(200, { data: [] });
  assert.deepEqual(await checkKey(KEY, f), { ok: true });
  assert.equal(f.calls[0].method, "GET");
  assert.ok(f.calls[0].url.startsWith(`${API}/models`));
  const none = fakeFetch(200, {});
  const typo = await checkKey("my key", none);
  assert.equal(typo.ok, false);
  assert.equal(none.calls.length, 0, "a key with the wrong shape is never sent");
  const no = await checkKey(KEY, fakeFetch(401, { error: { type: "authentication_error", message: "invalid x-api-key" } }));
  assert.equal(no.ok, false);
  assert.match(no.error, /did not accept this key/);
  assert.equal(getKey(), "");
  assert.ok(looksLikeKey(KEY));
  assert.ok(!looksLikeKey("sk-ant-short"));
});

test("the key stays in this tab unless the person asks to remember it", () => {
  saveKey(KEY);
  assert.equal(sessionStorage.getItem("lodelock_ai_key"), KEY);
  assert.equal(localStorage.getItem("lodelock_ai_key"), null);
  assert.equal(remembered(), false);
  assert.equal(aiChoice(), "key");
  saveKey(KEY, true);
  assert.equal(sessionStorage.getItem("lodelock_ai_key"), null);
  assert.equal(localStorage.getItem("lodelock_ai_key"), KEY);
  assert.equal(remembered(), true);
  forgetKey();
  assert.equal(getKey(), "");
  assert.equal(localStorage.getItem("lodelock_ai_key"), null);
  assert.equal(aiChoice(), "ask");
});

test("createMessage throws the API status, so the step can name the error", async () => {
  await assert.rejects(createMessage(KEY, { model: MODEL, messages: [] }, fakeFetch(401, { error: { message: "invalid x-api-key" } })), (e) => e.status === 401);
});

test("the site key serves AI steps only when it is set and not switched off", () => {
  assert.equal(siteAi({}), false);
  assert.equal(siteAi({ ANTHROPIC_API_KEY: "k" }), true);
  assert.equal(siteAi({ ANTHROPIC_API_KEY: "k", SITE_KEY_AI: "off" }), false);
  assert.equal(siteAi({ ANTHROPIC_API_KEY: "k", SITE_KEY_AI: "OFF" }), false);
  assert.equal(siteAi({ ANTHROPIC_API_KEY: "k", SITE_KEY_AI: "on" }), true);
});

test("the Worker answers own_key and the status route when the site key is off", async () => {
  const env = { ANTHROPIC_API_KEY: "k", SITE_KEY_AI: "off" };
  const deps = { client: () => { throw new Error("no call"); }, fetch: async () => { throw new Error("no fetch"); } };
  const ai = await handleAi(new Request("https://site.test/api/lodelock/ai"), env, deps);
  assert.deepEqual(await ai.json(), { site: false, pass: { enabled: false } });
  const post = new Request("https://site.test/api/lodelock/profile", { method: "POST", headers: { Origin: "https://site.test" }, body: "{}" });
  const res = await handleAi(post, env, deps);
  assert.equal(res.status, 403);
  assert.equal((await res.json()).code, "own_key");
});
