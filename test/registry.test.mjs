// The company list the pages read: the slim records, the /registry route, the fallbacks and the search.
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeD1 } from "./helpers/d1.mjs";
import { putCompany } from "../worker/db/store.js";
import { handleApi } from "../worker/api.js";
import { buildMission } from "../web/mission.js";
import { matchAll, matchCompany } from "../web/match.js";
import { slimRegistry, fromApi, loadRegistry, loadCompany, nameMatches } from "../web/registry.js";
import { loadDocs } from "../scripts/build-registry.mjs";

const TODAY = new Date("2026-12-31T12:00:00Z");
const docs = loadDocs();
const MISSION = buildMission({
  answers: {
    hard_year: ["keep_everyone"], owners_trust: ["foundation", "employees"], owners_avoid: ["venture"],
    investor_pull: ["as_little"], mission_lock: ["law"], founder_votes: ["guard"], business_model: ["must"],
    profits: ["reinvest"], customer_record: ["a_lot"], founder_words: ["a_lot"], automation: ["avoid"],
    dealbreakers: ["big_layoff_3y", "regulator_penalty_3y", "activist_on_board", "too_little_public"],
  },
  today: TODAY,
});

async function loaded(list = docs) {
  const db = makeD1();
  for (const d of list) await putCompany(db, d, { writer: "import", at: "2026-12-25T00:00:00.000Z" });
  return db;
}
const api = (db) => (path) => handleApi(new Request(`https://lodelock.test${path}`), { DB: db });
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
const html = () => new Response("<!doctype html>", { status: 200, headers: { "Content-Type": "text/html" } });

// Everything a card and a ranking read.
const result = (all) => [...all.ranked, ...all.ruledOut, ...all.unchecked].map((m) => ({
  id: m.id, name: m.name, country: m.country, website: m.website, score: m.score, fullScore: m.fullScore, depth: m.depth, review: m.review,
  book: m.in_incorruptible, reviewed: m.last_reviewed, evidence: m.evidence, dealbreakers: m.dealbreakers,
  rows: m.rows?.map((r) => [r.key, r.fit, r.reason, r.weight, r.confidence]),
}));

test("a slim record gives the same match as the full record, for every company", () => {
  const full = { companies: docs.map(fromApi) };
  for (const factor of [1, 0.5]) {
    const a = matchAll(MISSION, full, TODAY, { factor }), b = matchAll(MISSION, slimRegistry(docs), TODAY, { factor });
    assert.deepEqual(result(b), result(a));
    assert.ok(a.ruledOut.length, "the mission rules out at least one company, so the dealbreaker reasons are compared too");
  }
});

test("the slim list holds no quotes and no summaries", () => {
  const text = JSON.stringify(slimRegistry(docs));
  assert.doesNotMatch(text, /"(quote|summary|title|mission_statement)":/);
});

test("GET /registry returns every company that is not hidden", async () => {
  const db = await loaded();
  db.raw.prepare("UPDATE companies SET review = 'hidden' WHERE id = ?").run(docs[0].id);
  const res = await api(db)("/api/lodelock/v1/registry");
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("Access-Control-Allow-Origin"), "*");
  assert.match(res.headers.get("Cache-Control"), /max-age=3600/);
  const data = await res.json();
  assert.equal(data.slim, true);
  assert.deepEqual(data.companies.map((c) => c.id).sort(), docs.slice(1).map((d) => d.id).sort());
});

test("the pages read the live list, and the file only when the API does not answer", async () => {
  const db = await loaded();
  const live = await loadRegistry(api(db));
  assert.equal(live.companies.length, docs.length);
  const file = { companies: [{ id: "from-file", name: "From file" }] };
  const withApi = (answer) => async (url) => (url === "./registry.json" ? json(file) : answer());
  for (const answer of [() => { throw new Error("offline"); }, () => json({ error: "x" }, 500), html, () => json({ format: "lodelock-registry/1", companies: [] })]) {
    assert.equal((await loadRegistry(withApi(answer))).companies[0].id, "from-file");
  }
  await assert.rejects(loadRegistry(async () => json({}, 500)));
});

test("a company page and a plan open for a company that only the database holds", async () => {
  const id = docs[0].id;
  const db = await loaded();
  const read = await loadCompany(id, api(db));
  assert.equal(read.live, true);
  assert.deepEqual(matchCompany(read.company, MISSION, TODAY).score, matchCompany(fromApi(docs[0]), MISSION, TODAY).score);
  assert.ok(Object.values(read.company.signals).some((s) => s.sources?.some((x) => x.title)), "the evidence comes with it");
  const never = async (url) => { if (url === "./registry.json") throw new Error("the file is not read"); return api(db)(url); };
  assert.equal(await loadCompany("no-such-company", never), null);
  db.raw.prepare("UPDATE companies SET review = 'hidden' WHERE id = ?").run(id);
  assert.equal(await loadCompany(id, never), null, "a hidden company stays hidden, even when the file still lists it");
  db.raw.prepare("UPDATE companies SET review = 'unreviewed' WHERE id = ?").run(id);
  assert.equal((await loadCompany(id, never)).company.review, "unreviewed");
  const offline = async (url) => { if (url === "./registry.json") return json({ companies: [{ id: "a", name: "A" }] }); throw new Error("offline"); };
  assert.deepEqual(await loadCompany("a", offline), { company: { id: "a", name: "A" }, candidates: [], live: false });
  assert.equal(await loadCompany("b", offline), null);
});

test("the search finds a company by part of its name or website", () => {
  const c = { name: "Ben & Jerry's", website: "https://www.benjerry.com" };
  for (const q of ["", "ben", "JERRY", "jerrys", "ben jerry", "benjerry.com", "  ben  "]) assert.ok(nameMatches(c, q), q);
  for (const q of ["bosch", "ben bosch", "www."]) assert.ok(!nameMatches(c, q), q);
  assert.ok(nameMatches({ name: "Nestlé" }, "nestle"));
});

test("a company checked in part is not ruled out for publishing too little", () => {
  const wants = { ...MISSION, dealbreakers: ["too_little_public"] };
  const src = [{ kind: "company", url: "https://example.com", title: "T", publisher: "P", accessed: "2026-12-31" }];
  const one = { id: "a", name: "A", country: "US", last_reviewed: "2026-12-31", signals: { b_corp: { status: "verified", tags: ["certified"], sources: src } } };
  assert.equal(matchAll(wants, { companies: [one] }, TODAY).ruledOut.length, 0);
  const looked = Object.fromEntries(["legal_purpose", "ownership", "mission_guardian", "founder_control", "governance_fortress", "mission_drive"].map((k) => [k, { status: "unknown" }]));
  const [out] = matchAll(wants, { companies: [{ ...one, signals: { ...one.signals, ...looked } }] }, TODAY).ruledOut;
  assert.equal(out.dealbreakers[0].reason, "No public evidence found for 6 of 12 governance signals");
});
