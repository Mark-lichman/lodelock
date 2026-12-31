import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { buildMission, QUESTIONS, SIGNALS } from "../web/mission.js";
import { matchAll, matchCompany, fitTags, fitLayoffs, highlights, FIT_POINTS, SIGNAL_LABELS } from "../web/match.js";
import { buildRegistry } from "../scripts/build-registry.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const schema = JSON.parse(readFileSync(join(here, "..", "schema", "company.schema.json"), "utf8"));
const today = new Date("2026-12-24T12:00:00Z");
const registry = JSON.parse(buildRegistry());

// A mission that wants legal protection, no layoffs, low investor pressure and reinvestment.
const strict = buildMission({
  answers: {
    hard_year: ["keep_everyone"], owners_trust: ["foundation", "employees"], owners_avoid: ["venture"],
    investor_pull: ["as_little"], mission_lock: ["law"], founder_votes: ["depends"], business_model: ["nice"],
    profits: ["reinvest"], customer_record: ["a_lot"], dealbreakers: ["none"],
  },
  today,
});

const company = (signals) => ({ id: "acme", name: "Acme", country: "US", last_reviewed: "2026-12-01", signals });
const src = (published) => [{ url: "https://example.com", title: "T", publisher: "P", kind: "primary", ...(published ? { published } : {}) }];

test("web/registry.json matches the registry files", () => {
  const onDisk = readFileSync(join(here, "..", "web", "registry.json"), "utf8").replace(/\r\n/g, "\n");
  assert.equal(onDisk, buildRegistry(), "run npm run build");
});

test("every signal has a label, and the matcher knows every tag in the schema", () => {
  assert.deepEqual(Object.keys(SIGNAL_LABELS), SIGNALS);
  const props = schema.properties.signals.properties;
  for (const key of SIGNALS) {
    if (key === "layoffs" || key === "automation_stance") continue;
    for (const tag of props[key].properties.tags.items.enum) {
      const r = fitTags(key, [tag], strict);
      assert.ok(r.fit in FIT_POINTS, `${key}:${tag} -> ${r.fit}`);
      assert.ok(r.reason, `${key}:${tag} has a reason`);
    }
  }
});

test("every company in the registry ranks, and every rank carries its evidence", () => {
  const { ranked, ruledOut, unchecked } = matchAll(strict, registry, today);
  assert.equal(ranked.length + ruledOut.length + unchecked.length, registry.companies.length);
  for (const m of ranked) {
    assert.equal(m.rows.length, SIGNALS.length);
    for (const r of m.rows) {
      assert.ok(r.reason, `${m.id}.${r.key} has a reason`);
      if (r.fit !== "none" && r.signal.status !== "unknown") {
        const cited = r.signal.sources.length || (r.signal.events ?? []).some((e) => e.sources.length);
        assert.ok(cited, `${m.id}.${r.key} cites a source`);
      }
    }
  }
  for (let i = 1; i < ranked.length; i++) assert.ok(ranked[i - 1].score >= ranked[i].score, "sorted by score");
});

test("scores stay between -100 and 100", () => {
  for (const m of matchAll(strict, registry, today).ranked) assert.ok(m.score >= -100 && m.score <= 100, `${m.id} ${m.score}`);
});

test("a company with no evidence scores 0, and evidence raises the score", () => {
  assert.equal(matchCompany(company({}), strict, today).score, 0);
  const good = company({ legal_purpose: { status: "verified", tags: ["benefit_corp"], sources: src() } });
  assert.ok(matchCompany(good, strict, today).score > 0);
});

test("claimed evidence counts half of verified", () => {
  const v = matchCompany(company({ legal_purpose: { status: "verified", tags: ["benefit_corp"], sources: src() } }), strict, today).score;
  const c = matchCompany(company({ legal_purpose: { status: "claimed", tags: ["benefit_corp"], sources: src() } }), strict, today).score;
  assert.ok(c > 0 && c < v);
});

test("ownership follows the trust and wary lists", () => {
  assert.equal(fitTags("ownership", ["foundation", "public"], strict).fit, "meets");
  assert.equal(fitTags("ownership", ["public", "employees"], strict).fit, "partial");
  assert.equal(fitTags("ownership", ["venture"], strict).fit, "against");
  assert.equal(fitTags("ownership", ["parent"], strict).fit, "neutral");
});

test("founder control depends on the stance", () => {
  const want = { stances: { founder_control: "want" } }, avoid = { stances: { founder_control: "avoid" } };
  assert.equal(fitTags("founder_control", ["control"], want).fit, "meets");
  assert.equal(fitTags("founder_control", ["control"], avoid).fit, "against");
  assert.equal(fitTags("founder_control", ["none"], avoid).fit, "meets");
  assert.equal(fitTags("founder_control", ["control"], {}).fit, "neutral");
});

test("layoffs only count inside the last 3 years", () => {
  const old = { status: "verified", events: [{ date: "2020-08-11", share: 0.25, status: "verified", sources: src() }] };
  assert.equal(fitLayoffs(old, strict, today).fit, "meets");
  const recentSmall = { status: "verified", events: [{ date: "2025-05-19", share: 0.01, status: "verified", sources: src() }] };
  assert.equal(fitLayoffs(recentSmall, strict, today).fit, "partial");
  const recentBig = { status: "verified", events: [{ date: "2025-05-19", share: 0.12, status: "verified", sources: src() }] };
  assert.equal(fitLayoffs(recentBig, strict, today).fit, "against");
  const unknownSize = { status: "claimed", events: [{ date: "2025-05-19", count: 40, status: "claimed", sources: src() }] };
  assert.equal(fitLayoffs(unknownSize, strict, today).fit, "against", "avoid treats an unknown size as a layoff that counts");
  assert.equal(fitLayoffs(recentBig, { stances: { layoffs: "accept" } }, today).fit, "partial");
  const parent = { status: "claimed", events: [{ date: "2025-05-19", share: 0.3, entity: "Parent Foundation", status: "claimed", sources: src() }] };
  assert.equal(fitLayoffs(parent, strict, today).fit, "meets", "a related entity's layoff is not scored");
});

test("dealbreakers move companies to the ruled-out list, with reasons", () => {
  const picky = { ...strict, dealbreakers: ["big_layoff_3y", "activist_on_board", "regulator_penalty_3y", "too_little_public"] };
  const { ranked, ruledOut } = matchAll(picky, registry, today);
  const out = Object.fromEntries(ruledOut.map((m) => [m.id, m.dealbreakers.map((d) => d.id)]));
  assert.ok(out.etsy?.includes("activist_on_board"));
  assert.ok(out.etsy?.includes("big_layoff_3y"), "Etsy cut 12% in August 2026");
  assert.ok(out.twilio?.includes("activist_on_board"));
  assert.ok(out["novo-nordisk"]?.includes("big_layoff_3y"), "Novo cut 11.5% in September 2025");
  assert.ok(out["devoted-health"]?.includes("regulator_penalty_3y"), "CMS penalty in May 2026");
  for (const m of ruledOut) for (const d of m.dealbreakers) assert.ok(d.reason);
  assert.ok(!ranked.some((m) => m.dealbreakers.length));
});

test("a penalty older than 3 years does not trip the dealbreaker", () => {
  const c = company({ customer_outcomes: { status: "verified", tags: ["penalty"], sources: src("2019-01-01") } });
  assert.deepEqual(matchCompany(c, { ...strict, dealbreakers: ["regulator_penalty_3y"] }, today).dealbreakers, []);
});

test("highlights only use signals that matter", () => {
  const m = matchCompany(registry.companies.find((c) => c.id === "patagonia"), strict, today);
  const { good, bad } = highlights(m);
  assert.ok(good.length > 0);
  for (const r of [...good, ...bad]) assert.ok(r.weight >= 2);
});

test("every question option is reachable from the mission file", () => {
  for (const q of QUESTIONS) for (const o of q.options) {
    const m = buildMission({ answers: { [q.id]: [o.id] }, today });
    const { ranked, ruledOut, unchecked } = matchAll(m, registry, today);
    assert.equal(ranked.length + ruledOut.length + unchecked.length, registry.companies.length);
  }
});

test("Duolingo's contractor policy scores against for a mission that avoids replacing people", () => {
  const duolingo = registry.companies.find((c) => c.id === "duolingo");
  const row = (answer) => matchCompany(duolingo, buildMission({ answers: { automation: [answer] }, today }), today).rows.find((r) => r.key === "automation_stance");
  assert.equal(row("avoid").fit, "against");
  assert.equal(row("accept_hitl").fit, "concern");
  assert.equal(duolingo.depth, "light", "press reports only");
  assert.ok(duolingo.signals.automation_stance.counter.sources.length, "the CEO's reply stays on the record");
});

test("a company with no evidence goes to the unchecked list, by name, never ranked", () => {
  const reg = { companies: [
    company({ b_corp: { status: "verified", tags: ["certified"], sources: src() } }),
    { id: "zeta", name: "Zeta", country: "XX", last_reviewed: "2026-12-01", review: "unreviewed", signals: {} },
    { id: "beta", name: "Beta", country: "XX", last_reviewed: "2026-12-01", review: "unreviewed", signals: {} },
  ] };
  const { ranked, ruledOut, unchecked } = matchAll(strict, reg, today);
  assert.deepEqual(ranked.map((m) => m.id), ["acme"]);
  assert.equal(ruledOut.length, 0);
  assert.deepEqual(unchecked.map((m) => m.id), ["beta", "zeta"]);
});
