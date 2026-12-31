// Phase 2: the enrichment job, the evidence submission route and the candidate rows. No network, no Claude.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { makeD1 } from "./helpers/d1.mjs";
import { putCompany, getCompany, listCandidates } from "../worker/db/store.js";
import { handleApi } from "../worker/api.js";
import { pageText, fetchPages, checkCandidates, enrich, signalsFrom, normalize, CANDIDATE_SCHEMA, USER_AGENT } from "../worker/enrich.js";
import { FOUNDER_TAGS, ROLES } from "../web/evidence.js";
import validateCompany from "../worker/db/validate-company.js";
import { readOwnPages } from "../worker/own-pages.js";

const schema = JSON.parse(readFileSync(new URL("../schema/company.schema.json", import.meta.url), "utf8"));
const AT = "2026-12-25T00:00:00.000Z";

const SITE = {
  "https://small.example/robots.txt": "User-agent: *\nDisallow: /careers\n",
  "https://small.example/": `<html><head><title>Small Co</title><script>var x = "replace everyone";</script></head>
    <body><h1>Small Co</h1><p>We help bookkeepers close the month faster.</p>
    <p>Our software drafts the entries, and a bookkeeper approves every one.</p></body></html>`,
  "https://small.example/about": `<html><head><title>About</title></head><body>
    <p>I started Small Co in 2019 because I watched my mother&rsquo;s shop drown in paperwork.</p>
    <p>We plan to stay independent for the next 30 years, and we will never sell the company.</p>
    <p>&mdash; Ana Ruiz, founder and CEO</p></body></html>`,
  "https://small.example/careers": "<html><body><p>Secret careers page</p></body></html>",
};

function fakeFetch(site = SITE, seen = []) {
  return async (url, init) => {
    seen.push({ url, ua: init?.headers?.["User-Agent"] });
    const body = site[url];
    if (body === undefined) return new Response("not found", { status: 404, headers: { "Content-Type": "text/html" } });
    const type = url.endsWith("robots.txt") ? "text/plain" : "text/html; charset=utf-8";
    const res = new Response(body, { status: 200, headers: { "Content-Type": type } });
    Object.defineProperty(res, "url", { value: url });
    return res;
  };
}

const reply = (candidates, stop = "end_turn") => ({
  beta: { messages: { create: async (req) => {
    reply.last = req;
    return { stop_reason: stop, model: req.model, content: [{ type: "text", text: JSON.stringify({ candidates }) }] };
  } } },
});

const CANDIDATES = [
  { signal: "founder_mission", tags: ["states_purpose", "founder_values"], kind: "leader", speaker: "Ana Ruiz, founder and CEO", place: "none",
    roles_helped: [], roles_replaced: [], quote: "I started Small Co in 2019 because I watched my mother’s shop drown in paperwork.", url: "https://small.example/about" },
  { signal: "founder_mission", tags: ["long_term_intent"], kind: "leader", speaker: "Ana Ruiz, founder and CEO", place: "none",
    roles_helped: [], roles_replaced: [], quote: "We plan to stay independent for the next 30 years, and we will never sell the company.", url: "https://small.example/about" },
  { signal: "automation_stance", tags: ["human_in_loop", "augments_workers"], kind: "company", speaker: "", place: "product",
    roles_helped: ["bookkeeping"], roles_replaced: [], quote: "Our software drafts the entries, and a bookkeeper approves every one.", url: "https://small.example/" },
  // Paraphrased: the page does not say this.
  { signal: "automation_stance", tags: ["replaces_roles"], kind: "company", speaker: "", place: "product",
    roles_helped: [], roles_replaced: ["bookkeeping"], quote: "Our software replaces your bookkeeper entirely.", url: "https://small.example/" },
  // Cites a page that was never read.
  { signal: "founder_mission", tags: ["bold_goal"], kind: "company", speaker: "", place: "none",
    roles_helped: [], roles_replaced: [], quote: "We will help a million shops by 2030 at the latest.", url: "https://elsewhere.example/" },
];

const small = { id: "small-co", name: "Small Co", country: "US", website: "https://small.example", last_reviewed: "2026-12-25", review: "unreviewed", signals: {} };

test("page text drops scripts and tags and decodes entities", () => {
  const t = pageText(SITE["https://small.example/about"]);
  assert.match(t, /my mother’s shop/);
  assert.match(t, /— Ana Ruiz/);
  assert.doesNotMatch(pageText(SITE["https://small.example/"]), /replace everyone/);
});

test("a wildcard rule in robots.txt blocks only the pages it names", async () => {
  const robots = "User-agent: *\nDisallow: /*.pdf$\nDisallow: */cart/\nDisallow: /*?\nDisallow: /careers\n";
  const site = { ...SITE, "https://small.example/robots.txt": robots };
  const read = ["https://small.example/", "https://small.example/about"];
  assert.deepEqual((await fetchPages("https://small.example", fakeFetch(site))).map((p) => p.url), read);
  assert.deepEqual((await readOwnPages("https://small.example", fakeFetch(site), { userAgent: USER_AGENT })).map((p) => p.url), read);
  const shut = { ...SITE, "https://small.example/robots.txt": "User-agent: *\nDisallow: /*\n" };
  assert.deepEqual(await fetchPages("https://small.example", fakeFetch(shut)), []);
  assert.deepEqual(await readOwnPages("https://small.example", fakeFetch(shut), { userAgent: USER_AGENT }), []);
});

test("the job reads only allowed pages on the company's own host, with an honest User-Agent", async () => {
  const seen = [];
  const pages = await fetchPages("https://small.example", fakeFetch(SITE, seen));
  assert.deepEqual(pages.map((p) => p.url), ["https://small.example/", "https://small.example/about"]);
  assert.ok(!seen.some((s) => s.url.endsWith("/careers")), "robots.txt blocks /careers");
  assert.ok(seen.every((s) => s.ua === USER_AGENT));
  assert.deepEqual(await fetchPages("http://small.example", fakeFetch()), [], "https only");
});

test("a quote survives only if it is on the page word for word", async () => {
  const pages = await fetchPages("https://small.example", fakeFetch());
  const { kept, dropped } = checkCandidates(CANDIDATES, pages);
  assert.equal(kept.length, 3);
  assert.deepEqual(dropped.map((d) => d.why), ["quote not found word for word", "cites a page that was not read"]);
  assert.equal(kept[0].kind, "leader");
  assert.equal(kept[0].speaker, "Ana Ruiz, founder and CEO");
  for (const k of kept) assert.ok(normalize(pages.find((p) => p.url === k.url).text).includes(normalize(k.quote)));
});

test("tags that do not fit the signal or place are dropped", async () => {
  const pages = await fetchPages("https://small.example", fakeFetch());
  const odd = [{ ...CANDIDATES[2], tags: ["retrains_staff"] }, { ...CANDIDATES[0], tags: ["human_in_loop", "states_purpose"] }];
  const { kept, dropped } = checkCandidates(odd, pages);
  assert.deepEqual(kept.map((k) => k.tags), [["states_purpose"]]);
  assert.equal(dropped[0].why, "no tag fits", "retrains_staff is an inside tag, not a product tag");
});

test("enrich sends the pages to Claude with a schema and handles a decline", async () => {
  const res = await enrich(small, { fetchFn: fakeFetch(), client: reply(CANDIDATES) });
  assert.equal(res.status, 200);
  assert.equal(res.candidates.length, 3);
  assert.equal(reply.last.model, "claude-opus-5-5");
  assert.deepEqual(reply.last.fallbacks, "default");
  assert.equal(reply.last.output_config.format.schema, CANDIDATE_SCHEMA);
  assert.match(reply.last.messages[0].content, /=== PAGE https:\/\/small\.example\/about/);
  assert.equal((await enrich(small, { fetchFn: fakeFetch(), client: reply([], "refusal") })).status, 422);
  assert.equal((await enrich(small, { fetchFn: fakeFetch(), client: reply([], "max_tokens") })).status, 502);
  assert.equal((await enrich({ ...small, website: undefined }, { fetchFn: fakeFetch(), client: reply([]) })).status, 400);
});

test("the candidate schema's tag and role lists match the company schema", () => {
  const props = schema.properties.signals.properties;
  assert.deepEqual(props.founder_mission.properties.tags.items.enum, FOUNDER_TAGS);
  assert.deepEqual(schema.$defs.automationSignal.properties.product.properties.helps.items.enum, ROLES);
  const tags = CANDIDATE_SCHEMA.properties.candidates.items.properties.tags.items.enum;
  for (const t of schema.$defs.automationSignal.properties.inside.properties.tags.items.enum) assert.ok(tags.includes(t), t);
});

test("new signals from candidates pass the schema and score as light evidence", async () => {
  const pages = await fetchPages("https://small.example", fakeFetch());
  const { kept } = checkCandidates(CANDIDATES, pages);
  const added = signalsFrom(small, kept, { accessed: "2026-12-25" });
  assert.deepEqual(Object.keys(added), ["founder_mission", "automation_stance"]);
  assert.deepEqual(added.founder_mission.tags, ["states_purpose", "founder_values", "long_term_intent"]);
  assert.deepEqual(added.automation_stance.product, { tags: ["human_in_loop", "augments_workers"], helps: ["bookkeeping"] });
  const doc = { ...small, signals: added };
  assert.ok(validateCompany(doc), JSON.stringify(validateCompany.errors));
  assert.deepEqual(signalsFrom({ ...small, signals: added }, kept, { accessed: "2026-12-25" }), {}, "existing signals are left alone");
});

// --- API ---

const hash = (k) => createHash("sha256").update(k).digest("hex");
const MAINT = "maintainer-key-0123456789abcdef";
const FETCH = "fetcher-key-0123456789abcdef0000";
const envFor = (db) => ({ DB: db, LODELOCK_KEYS: JSON.stringify({ [hash(MAINT)]: "maintainer:tester", [hash(FETCH)]: "fetcher:weekly" }) });
const call = (env, path, init = {}, deps) => handleApi(new Request(`https://lodelock.test/api/lodelock/v1/${path}`, init), env, deps);
const post = (data, key) => ({ method: "POST", headers: { "Content-Type": "application/json", ...(key ? { Authorization: `Bearer ${key}` } : {}) }, body: JSON.stringify(data) });

test("POST /evidence stores a submission outside the record, as unreviewed", async () => {
  const db = makeD1();
  await putCompany(db, small, { writer: "import", at: AT });
  const ok = await call(envFor(db), "evidence", post({ company: "small-co", signal: "founder_mission", url: "https://small.example/about", quote: "We plan to stay independent for the next 30 years." }));
  assert.equal(ok.status, 201);
  assert.equal(ok.headers.get("Access-Control-Allow-Origin"), "*");
  const [row] = await listCandidates(db, "small-co");
  assert.equal(row.kind, "company", "a link on the company's own site counts as its own words");
  assert.equal(row.status, "extracted");
  assert.equal(row.added_by, "submission:web", "a submission with no via counts as the web form");
  assert.match(row.id, /^sub:small-co:/);
  await call(envFor(db), "evidence", post({ company: "small-co", signal: "layoffs", url: "https://news.example/story", quote: "Small Co cut two jobs in March.", via: "agent" }));
  const layoff = (await listCandidates(db, "small-co")).find((r) => r.signal === "layoffs");
  assert.equal(layoff.kind, "secondary");
  assert.equal(layoff.added_by, "submission:agent", "the writer records where the submission came from");
  assert.deepEqual((await getCompany(db, "small-co")).signals, {}, "the record does not change");
  const got = await (await call(envFor(db), "companies/small-co")).json();
  assert.equal(got.candidates.length, 2);
});

test("POST /evidence refuses bad input", async () => {
  const db = makeD1();
  await putCompany(db, small, { writer: "import", at: AT });
  const good = { company: "small-co", signal: "founder_mission", url: "https://small.example/about", quote: "We plan to stay independent." };
  assert.equal((await call(envFor(db), "evidence", post({ ...good, signal: "vibes" }))).status, 400);
  assert.equal((await call(envFor(db), "evidence", post({ ...good, url: "http://small.example" }))).status, 400);
  assert.equal((await call(envFor(db), "evidence", post({ ...good, url: "javascript:alert(1)" }))).status, 400);
  assert.equal((await call(envFor(db), "evidence", post({ ...good, quote: "short" }))).status, 400);
  assert.equal((await call(envFor(db), "evidence", post({ ...good, company: "nobody" }))).status, 404);
  assert.equal((await call(envFor(db), "evidence", post({ ...good, via: "maintainer" }))).status, 400, "via grants nothing and takes only the listed values");
  const limited = { ...envFor(db), SUBMIT_LIMIT: { limit: async () => ({ success: false }) } };
  assert.equal((await call(limited, "evidence", post(good))).status, 429);
});

test("POST /companies/<id>/enrich adds new signals and keeps the rest as candidates", async () => {
  const db = makeD1();
  const withFounder = { ...small, signals: { founder_mission: { value: "v", status: "claimed", tags: ["states_purpose"], summary: "s",
    sources: [{ url: "https://small.example/about", title: "About", publisher: "Small Co", accessed: "2026-12-20", kind: "company", quote: "q" }] } } };
  await putCompany(db, withFounder, { writer: "import", at: AT });
  const deps = { client: () => reply(CANDIDATES), fetch: fakeFetch() };
  assert.equal((await call(envFor(db), "companies/small-co/enrich", post({}), deps)).status, 401);
  assert.equal((await call(envFor(db), "companies/small-co/enrich", post({}, FETCH), deps)).status, 401, "a fetcher key cannot enrich");
  assert.equal((await call(envFor(db), "companies/small-co/enrich", post({}, MAINT))).status, 503, "no client, no enrichment");
  const res = await call(envFor(db), "companies/small-co/enrich", post({}, MAINT), deps);
  assert.equal(res.status, 200);
  const out = await res.json();
  assert.deepEqual(out.added, ["automation_stance"]);
  assert.equal(out.candidates, 2, "two founder_mission quotes wait, because the record has that signal");
  assert.equal(out.dropped.length, 2);
  const doc = await getCompany(db, "small-co");
  assert.equal(doc.signals.automation_stance.status, "extracted");
  assert.equal(doc.signals.founder_mission.status, "claimed", "the existing signal is untouched");
  assert.equal(doc.review, "unreviewed");
  const cands = await listCandidates(db, "small-co");
  assert.equal(cands.length, 2);
  assert.ok(cands.every((c) => c.signal === "founder_mission" && c.added_by === "maintainer:tester" && c.kind === "leader"));
  // A later record write keeps the candidate rows.
  await putCompany(db, { ...doc, last_reviewed: "2026-12-26" }, { writer: "maintainer:tester", at: AT, reason: "test" });
  assert.equal((await listCandidates(db, "small-co")).length, 2);
});

test("an automation stance with a leader source round-trips through the store", async () => {
  const db = makeD1();
  const doc = { ...small, signals: { automation_stance: {
    status: "extracted", summary: "s",
    product: { tags: ["replaces_roles"], replaces: ["customer_support"] },
    inside: { tags: ["ai_hiring_freeze"] },
    sources: [{ url: "https://small.example/blog", title: "Blog", publisher: "Small Co", accessed: "2026-12-25", kind: "leader", speaker: "Ana Ruiz, CEO", quote: "We stopped hiring support staff." }],
    counter: { summary: "c", sources: [{ url: "https://news.example/a", title: "A", publisher: "News", accessed: "2026-12-25", kind: "secondary" }] },
  } } };
  assert.ok(validateCompany(doc), JSON.stringify(validateCompany.errors));
  await putCompany(db, doc, { writer: "import", at: AT });
  assert.deepStrictEqual(await getCompany(db, "small-co"), doc);
});

// --- Company page ---

test("the company page puts layoff history first, then people and automation", async () => {
  const { companyPage } = await import("../web/company.js");
  const { buildRegistry } = await import("../scripts/build-registry.mjs");
  const { buildMission } = await import("../web/mission.js");
  const registry = JSON.parse(buildRegistry());
  const today = new Date("2026-12-25T12:00:00Z");
  const html = companyPage(registry.companies.find((c) => c.id === "duolingo"), buildMission({ answers: { automation: ["avoid"] }, today }), today);
  const order = [...html.matchAll(/<h2>([^<]+)<\/h2>/g)].map((m) => m[1]);
  assert.deepEqual(order.slice(0, 5), ["Layoff history", "People and automation", "Founder mission", "Governance signals", "Roles"]);
  assert.match(html, /data-place="inside">[\s\S]*?<p class="pos"><b>Replaces people<\/b>/);
  assert.match(html, /fortune\.com\/2025\/08\/18\/duolingo/);
  assert.match(html, /A later statement that softens this/);
  assert.match(html, /<span class="badge b-against">/);
});

test("a company with no confirmed country links the blocked registries and the correction form", async () => {
  const { companyPage } = await import("../web/company.js");
  const { BLOCKED_REGISTRIES } = await import("../web/registries.js");
  const today = new Date("2026-12-25");
  const company = { id: "acme-health", name: "Acme & Co", country: "XX", last_reviewed: "2026-12-01", review: "unreviewed", signals: {} };
  const html = companyPage(company, null, today);
  assert.match(html, /<a href="#country-check">Country not confirmed<\/a>/);
  assert.match(html, /<section class="warn-box" id="country-check">/);
  assert.match(html, /Headquarters not confirmed/);
  for (const r of BLOCKED_REGISTRIES) assert.ok(html.includes(`href="${r.url}"`), r.state);
  const form = /href="(https:\/\/github\.com\/Mark-lichman\/lodelock\/issues\/new\?[^"]+)"/.exec(html)[1].replace(/&amp;/g, "&");
  const q = new URL(form).searchParams;
  assert.equal(q.get("template"), "correction.yml");
  assert.equal(q.get("company"), "acme-health");
  assert.equal(q.get("title"), "Correction: Acme & Co, headquarters country");
  // A known country shows as before, with no warning.
  const known = companyPage({ ...company, country: "US" }, null, today);
  assert.doesNotMatch(known, /country-check/);
  assert.match(known, /<p class="meta">US · /);
});

test("the company page escapes registry text and drops non-web links", async () => {
  const { companyPage } = await import("../web/company.js");
  const evil = { id: "x", name: "<img src=x onerror=alert(1)>", country: "US", last_reviewed: "2026-12-01", signals: {
    founder_mission: { value: "v", status: "extracted", tags: ["states_purpose"], sources: [{ url: "javascript:alert(1)", title: "<b>t</b>", publisher: "p", kind: "company", quote: "\"><script>" }] },
  } };
  const html = companyPage(evil, null, new Date("2026-12-25"));
  assert.doesNotMatch(html, /<img src=x/);
  assert.doesNotMatch(html, /href="javascript:/);
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /Nobody has checked this company for layoffs yet/);
  assert.match(html, /Light evidence|Partial evidence/);
});

// --- Open access phase 2: enrichment on a person's own key ---

test("GET /companies/<id>/pages reads the pages once a day, within robots.txt", async () => {
  const db = makeD1();
  await putCompany(db, small, { writer: "import", at: AT });
  const seen = [];
  const res = await call(envFor(db), "companies/small-co/pages", {}, { fetch: fakeFetch(SITE, seen) });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("Access-Control-Allow-Origin"), "*");
  const data = await res.json();
  assert.deepEqual(data.pages.map((p) => p.url), ["https://small.example/", "https://small.example/about"]);
  assert.ok(!seen.some((s) => s.url.endsWith("/careers")), "robots.txt blocks /careers");
  const again = await call(envFor(db), "companies/small-co/pages", {}, { fetch: async () => { throw new Error("no second read"); } });
  assert.deepEqual((await again.json()).pages, data.pages, "the second call uses the saved pages");
  assert.equal((await call(envFor(db), "companies/nobody/pages", {}, { fetch: fakeFetch() })).status, 404);
});

test("POST /companies/<id>/candidates keeps only quotes found word for word in the saved pages", async () => {
  const db = makeD1();
  await putCompany(db, small, { writer: "import", at: AT });
  assert.equal((await call(envFor(db), "companies/small-co/candidates", post({ candidates: CANDIDATES }))).status, 409, "pages must be read first");
  await call(envFor(db), "companies/small-co/pages", {}, { fetch: fakeFetch() });
  const res = await call(envFor(db), "companies/small-co/candidates", post({ candidates: CANDIDATES }));
  assert.equal(res.status, 200);
  const out = await res.json();
  assert.deepEqual(out.added.sort(), ["automation_stance", "founder_mission"]);
  assert.equal(out.dropped.length, 2);
  const doc = await getCompany(db, "small-co");
  assert.equal(doc.signals.founder_mission.status, "extracted");
  assert.ok(validateCompany(doc), JSON.stringify(validateCompany.errors));
  // A second run adds nothing to the record: the signals exist, so the quotes wait for a maintainer as "key:" rows.
  const second = await (await call(envFor(db), "companies/small-co/candidates", post({ candidates: CANDIDATES }))).json();
  assert.deepEqual(second.added, []);
  assert.equal(second.candidates, 3);
  const rows = await listCandidates(db, "small-co");
  assert.ok(rows.every((r) => /^key:small-co:/.test(r.id) && /^key:[0-9a-f]{16}$/.test(r.added_by)));
});

test("POST /companies/<id>/candidates refuses too many, and a paraphrase changes nothing", async () => {
  const db = makeD1();
  await putCompany(db, small, { writer: "import", at: AT });
  await call(envFor(db), "companies/small-co/pages", {}, { fetch: fakeFetch() });
  assert.equal((await call(envFor(db), "companies/small-co/candidates", post({ candidates: Array(13).fill(CANDIDATES[0]) }))).status, 400);
  assert.equal((await call(envFor(db), "companies/small-co/candidates", post({ candidates: "x" }))).status, 400);
  const fake = await (await call(envFor(db), "companies/small-co/candidates", post({ candidates: [CANDIDATES[3]] }))).json();
  assert.deepEqual(fake.added, []);
  assert.equal(fake.dropped[0].why, "quote not found word for word");
  assert.deepEqual((await getCompany(db, "small-co")).signals, {});
  const limited = { ...envFor(db), SUBMIT_LIMIT: { limit: async () => ({ success: false }) } };
  assert.equal((await call(limited, "companies/small-co/candidates", post({ candidates: [] }))).status, 429);
});

test("the site's enrichment and a person's key send the same request", async () => {
  const { runWithKey } = await import("../web/anthropic.js");
  const { ENRICH_STEP } = await import("../web/ai.js");
  const pages = await fetchPages("https://small.example", fakeFetch());
  await enrich(small, { fetchFn: fakeFetch(), client: reply(CANDIDATES) });
  let sent;
  const f = async (url, init) => { sent = { url, ...init, json: JSON.parse(init.body) }; return { ok: true, status: 200, json: async () => ({ stop_reason: "end_turn", model: "m", content: [{ type: "text", text: JSON.stringify({ candidates: CANDIDATES }) }] }) }; };
  const res = await runWithKey(ENRICH_STEP, { company: small, pages }, "sk-ant-api03-" + "x".repeat(40), f);
  assert.equal(res.status, 200);
  assert.equal(res.data.candidates.length, CANDIDATES.length);
  assert.equal(sent.url, "https://api.anthropic.com/v1/messages");
  const { betas, ...rest } = reply.last;
  assert.deepEqual(sent.json, rest);
});
