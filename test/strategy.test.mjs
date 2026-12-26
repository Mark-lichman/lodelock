import { test } from "node:test";
import assert from "node:assert/strict";
import Ajv2020 from "ajv/dist/2020.js";
import { buildMission, readSitMap, DEMO_SIT } from "../web/mission.js";
import { templatePlan, planToMarkdown, strategyRequest, isDraft, DRAFT_SCHEMA } from "../web/strategy.js";
import { strategy, prompt, MODEL } from "../worker/strategy.js";
import { buildRegistry } from "../scripts/build-registry.mjs";

const today = new Date("2026-12-24T12:00:00Z");
const registry = JSON.parse(buildRegistry());
const mission = buildMission({
  map: readSitMap(DEMO_SIT), chosen: [0],
  answers: { hard_year: ["keep_everyone"], mission_lock: ["law"], owners_trust: ["foundation"], dealbreakers: ["none"] },
  today,
});
const patagonia = registry.companies.find((c) => c.id === "patagonia");
const validDraft = new Ajv2020({ strict: false }).compile(DRAFT_SCHEMA);

test("the template plan has every part, for every company", () => {
  for (const company of registry.companies) {
    const p = templatePlan({ mission, company, today });
    assert.ok(isDraft(p.draft), company.id);
    assert.ok(validDraft(p.draft), `${company.id}: ${JSON.stringify(validDraft.errors)}`);
    assert.equal(p.draft.weeks.length, 6);
    assert.equal(p.source, "template");
  }
});

test("the template asks about weak or unchecked evidence that matters", () => {
  const p = templatePlan({ mission, company: patagonia, today });
  assert.match(p.draft.summary, /^Patagonia scores/);
  assert.ok(p.draft.questions.some((q) => /^Layoffs:/.test(q)), "layoffs matter a lot and Patagonia's evidence is claimed");
  assert.match(p.draft.project.what, /Fractional data lead for clinics/);
});

test("the Markdown has every section and a checkbox per task", () => {
  const md = planToMarkdown(templatePlan({ mission, company: patagonia, today }));
  for (const h of ["# 90-day plan: Patagonia", "## Skill gaps", "## Portfolio project", "## Outreach", "## Questions to ask", "## Week by week", "### Weeks 11-12"]) assert.ok(md.includes(h), h);
  assert.ok((md.match(/^- \[ \] /gm) || []).length >= 12);
});

test("isDraft rejects partial drafts", () => {
  const d = templatePlan({ mission, company: patagonia, today }).draft;
  assert.equal(isDraft({ ...d, weeks: [] }), false);
  assert.equal(isDraft({ ...d, project: { ...d.project, steps: "x" } }), false);
  assert.equal(isDraft(null), false);
});

test("the request sends roles and public evidence, clipped, and nothing else", () => {
  const big = { ...mission, roles: [{ title: "x".repeat(999), buyer: "b", problem: "p", offer: "o" }, ...mission.roles, ...mission.roles, ...mission.roles] };
  const req = strategyRequest(big, patagonia, "y".repeat(5000));
  assert.equal(req.mission.roles.length, 3);
  assert.equal(req.mission.roles[0].title.length, 120);
  assert.equal(req.skills.length, 800);
  assert.deepEqual(Object.keys(req), ["mission", "skills", "company"]);
  assert.ok(!("answers" in req.mission), "raw answers stay in the browser");
  assert.ok(req.company.signals.every((s) => !("sources" in s)));
});

function fakeClient(response) {
  const calls = [];
  return { calls, beta: { messages: { create: async (params) => { calls.push(params); if (response instanceof Error) throw response; return response; } } } };
}
const ok = (draft) => ({ stop_reason: "end_turn", model: MODEL, content: [{ type: "text", text: JSON.stringify(draft) }] });
const body = () => strategyRequest(mission, patagonia, "Python and SQL");

test("the Worker asks Opus 5.5 for structured output with a refusal fallback", async () => {
  const draft = templatePlan({ mission, company: patagonia, today }).draft;
  const client = fakeClient(ok(draft));
  const r = await strategy(client, body());
  assert.equal(r.status, 200);
  assert.deepEqual(r.data.draft, draft);
  const p = client.calls[0];
  assert.equal(p.model, "claude-opus-5-5");
  assert.equal(p.fallbacks, "default");
  assert.deepEqual(p.betas, ["server-side-fallback-2026-07-01"]);
  assert.equal(p.output_config.format.type, "json_schema");
  assert.equal(p.output_config.effort, "medium");
  assert.ok(!("thinking" in p) && !("temperature" in p));
  assert.match(p.messages[0].content, /COMPANY: Patagonia/);
  assert.match(p.messages[0].content, /Fractional data lead for clinics/);
});

test("the Worker handles refusals, cut-off and broken output", async () => {
  assert.equal((await strategy(fakeClient({ stop_reason: "refusal", content: [] }), body())).status, 422);
  assert.equal((await strategy(fakeClient({ stop_reason: "max_tokens", content: [] }), body())).status, 502);
  assert.equal((await strategy(fakeClient({ stop_reason: "end_turn", content: [{ type: "text", text: "{oops" }] }), body())).status, 502);
  assert.equal((await strategy(fakeClient(ok({ summary: "x" })), body())).status, 502);
});

test("the Worker maps API errors and bad input", async () => {
  assert.equal((await strategy(fakeClient(Object.assign(new Error("rate"), { status: 429 })), body())).status, 503);
  assert.equal((await strategy(fakeClient(Object.assign(new Error("down"), { status: 500 })), body())).status, 502);
  assert.equal((await strategy(fakeClient(new TypeError("bug")), body())).status, 500);
  assert.equal((await strategy(fakeClient(ok({})), {})).status, 400);
  assert.equal((await strategy(fakeClient(ok({})), { company: { name: "X" }, mission: {} })).status, 400);
});

test("the prompt clips hostile input", () => {
  const p = prompt({ company: { name: "A".repeat(10_000), signals: Array(50).fill({ key: "k", summary: "s".repeat(10_000) }) }, mission: { roles: [] }, skills: "z".repeat(10_000) });
  assert.ok(p.length < 12_000, String(p.length));
});

test("own words keep no end mark inside the plan's sentences", async () => {
  const { templatePlan } = await import("../web/strategy.js");
  const registry = JSON.parse((await import("node:fs")).readFileSync(new URL("../web/registry.json", import.meta.url), "utf8"));
  const mission = { format: "lodelock-mission/1", roles: [], own_words: { work: "Lead product for AI tools that take admin work off clinicians." }, weights: {}, dealbreakers: [] };
  const plan = templatePlan({ mission, company: registry.companies[0], skills: "", today: new Date("2026-12-25") });
  const text = JSON.stringify(plan);
  assert.doesNotMatch(text, /clinicians\.[ ,]/);
  assert.match(plan.draft.project.title, /clinicians$/);
});
