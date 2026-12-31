// Phase 6: the long plan. Target role, research list, dated touchpoints and the fact check. No network, no Claude.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { buildMission, readSitMap, DEMO_SIT } from "../web/mission.js";
import { emptyProfile } from "../web/profile.js";
import { buildRegistry } from "../scripts/build-registry.mjs";
import { longPlan, targetRole, teamOf, researchList, touchpoints, asksSpaced, factCheck, checkPlan, applyAi, sourceText, fullMarkdown, LADDERS, SPAN, onOpen, DEFAULT_MONTHS } from "../web/attention.js";
import { strategyRequest, LONG_SCHEMA } from "../web/strategy.js";
import { strategy, prompt } from "../worker/strategy.js";

const TODAY = new Date("2026-12-25T12:00:00Z");
const registry = JSON.parse(buildRegistry());
const duolingo = registry.companies.find((c) => c.id === "duolingo");
const mission = buildMission({ map: readSitMap(DEMO_SIT), chosen: [0], answers: { hard_year: ["keep_everyone"] }, today: TODAY });
const schema = JSON.parse(readFileSync(new URL("../schema/plan.schema.json", import.meta.url), "utf8"));
const ajv = new Ajv2020({ strict: true, allErrors: true });
addFormats(ajv);
const validPlan = ajv.compile(schema);

function profile(months = 6) {
  const p = emptyProfile(TODAY);
  p.want = { titles: ["Engineering Manager"], functions: ["engineering"], levels: ["senior", "lead"], remote: "ok", locations: ["Pittsburgh"] };
  p.skills = [{ name: "Python", level: "expert" }];
  p.experience = { years: 12, recent_titles: ["Senior Engineering Manager"] };
  p.search.months = months;
  return p;
}
const role = (id, title, extra = {}) => ({ id: `greenhouse:duolingo:${id}`, company_id: "duolingo", title, function: "engineering", level: "lead", location: "Pittsburgh, PA", remote: null, url: `https://x.example/${id}`, first_seen: "2026-12-01", last_seen: "2026-12-24", closed_at: null, ...extra });
const ROLES = [role(1, "Senior Engineering Manager, Growth"), role(2, "Engineering Manager, Growth - Monetization"), role(3, "Engineering Manager, Learning"), role(4, "Product Designer", { function: "design", level: "mid" })];
const HISTORY = [{ function: "engineering", level: "lead", n: 6 }, { function: "design", level: "mid", n: 3 }];

test("the target role names a role and a team from the roles history, never a person", () => {
  assert.equal(teamOf("Senior Engineering Manager, Growth"), "Growth");
  assert.equal(teamOf("Engineering Manager, Client Platform - Application Stability"), "Client Platform");
  assert.equal(teamOf("Staff Engineer (Payments)"), "Payments");
  assert.equal(teamOf("Software Engineer, Remote"), null);
  assert.equal(teamOf("Product Designer"), null);
  const t = targetRole(duolingo, ROLES, HISTORY, profile());
  assert.equal(t.role, "Engineering manager, Growth");
  assert.equal(t.team, "Growth");
  assert.equal(t.why, "6 engineering roles seen in 12 months, 3 open now, 2 of the roles that fit you name the Growth team.");
  assert.deepEqual(t.role_ids, ["greenhouse:duolingo:1", "greenhouse:duolingo:2"]);
  // One title per team is too thin: no team is named.
  const spread = targetRole(duolingo, [role(1, "Engineering Manager, Growth"), role(2, "Engineering Manager, Learning")], HISTORY, profile());
  assert.equal(spread.role, "Engineering manager");
  assert.equal(spread.team, "Engineering");
  const none = targetRole(duolingo, [], [], profile());
  assert.match(none.why, /No roles history yet/);
  assert.equal(none.role, "Engineering manager");
});

test("the research list is searches the person runs, with a LinkedIn people search and no names", () => {
  const t = targetRole(duolingo, ROLES, HISTORY, profile());
  const list = researchList(duolingo, t);
  assert.ok(list.length >= 2 && list.length <= 8);
  assert.equal(list[0].kind, "connections", "people you know come first");
  assert.match(list[0].url, /network=/);
  assert.ok(list.some((r) => r.kind === "people_search" && r.url.startsWith("https://www.linkedin.com/search/results/people/?keywords=")));
  for (const r of list) assert.doesNotThrow(() => new URL(r.url));
  assert.ok(list.find((r) => r.kind === "blog").url.includes(encodeURIComponent("site:duolingo.com")));
});

test("every length maps who you know, asks for a talk by week 6, ends with a review, and spaces asks 90 days apart", () => {
  const ctx = { company: "Duolingo", target: { role: "Engineering manager, Growth", team: "Growth" }, project: "Streak data tool" };
  const start = new Date("2026-12-26T00:00:00Z");
  const kinds = (m) => touchpoints(m, start, ctx).map((t) => t.kind);
  const day = (d) => (new Date(d) - start) / 86400_000;
  assert.deepEqual(kinds(1), ["connect", "talk", "share", "review"]);
  assert.deepEqual(kinds(3), ["connect", "follow", "talk", "engage", "share", "review"]);
  assert.deepEqual(kinds(6), ["connect", "follow", "talk", "engage", "contribute", "publish", "share", "ask", "review"]);
  assert.equal(kinds(12).length, 11);
  for (const m of [1, 3]) assert.ok(!kinds(m).includes("contribute") && !kinds(m).includes("publish"), `${m} month search skips slow steps`);
  for (const m of [1, 3, 6, 12]) {
    const tps = touchpoints(m, start, ctx);
    assert.equal(tps[0].kind, "connect", `${m} months: starts with who you know`);
    assert.ok(day(tps.find((t) => t.kind === "talk").window.start) <= 41, `${m} months: the talk comes by week 6`);
    assert.equal(tps.at(-1).kind, "review");
    assert.ok(asksSpaced(tps), `${m} months: asks 90 days apart`);
    assert.equal(tps.filter((t) => t.kind === "ask").length, { 1: 0, 3: 0, 6: 1, 12: 2 }[m]);
    for (let i = 1; i < tps.length; i++) assert.ok(tps[i].window.start >= tps[i - 1].window.start, "windows start in order");
    for (const t of tps) assert.ok(t.window.end >= t.window.start);
    assert.ok(day(tps.at(-1).window.end) <= SPAN[m], `${m} months: ends within the search`);
  }
  // Short searches share past work, because there is no project write-up yet.
  assert.match(touchpoints(3, start, ctx).find((t) => t.kind === "share").action, /past work/);
  assert.match(touchpoints(6, start, ctx).find((t) => t.kind === "share").action, /write-up of Streak data tool/);
  assert.deepEqual(Object.keys(LADDERS).map(Number), [1, 3, 6, 12]);
  // The referral waits for a role to open, not for a date.
  const open = onOpen(ctx);
  assert.match(open.action, /within three days/);
  assert.match(open.draft_message, /referring me/);
});

test("the fact check removes sentences with numbers from no source, swaps dashes and flags stock phrases", () => {
  const src = "Led a team of 6 engineers. Cut costs 40%.";
  const r = factCheck("I led a team of 6 engineers — and cut costs 40%. I grew revenue 3x. Would you have 20 minutes? I would love to reach out.", src);
  assert.equal(r.text, "I led a team of 6 engineers, and cut costs 40%. Would you have 20 minutes? I would love to reach out.");
  assert.equal(r.removed.length, 1);
  assert.match(r.removed[0].why, /3x/);
  assert.deepEqual(r.flags, ['stock phrase "reach out"']);
  assert.equal(factCheck("Here is <link> for <topic 2>.", "").text, "Here is <link> for <topic 2>.", "placeholders are not claims");
});

test("the long plan fits the schema, cites its target and checks every draft", () => {
  for (const months of [1, 3, 6, 12]) {
    const plan = longPlan({ mission, company: duolingo, profile: profile(months), roles: ROLES, history: HISTORY, today: TODAY });
    assert.ok(validPlan(plan), `${months}: ${JSON.stringify(validPlan.errors)}`);
    assert.equal(plan.search_months, months);
    assert.equal(plan.touchpoints[0].window.start, "2026-12-26");
  }
  const noProfile = longPlan({ mission, company: duolingo, today: TODAY });
  assert.ok(validPlan(noProfile), JSON.stringify(validPlan.errors));
  assert.equal(noProfile.search_months, DEFAULT_MONTHS);
  assert.equal(DEFAULT_MONTHS, 3);
  assert.ok(noProfile.on_open, "every new plan has the referral step");
  assert.equal(longPlan({ mission, company: duolingo, search: { months: 1 }, today: TODAY }).search_months, 1, "the mission page answer, without a profile");
  assert.equal(longPlan({ mission, company: duolingo, profile: profile(12), search: { months: 1 }, today: TODAY }).search_months, 12, "the profile wins");
  for (const c of registry.companies) assert.ok(validPlan(longPlan({ mission, company: c, today: TODAY })), c.id);
  const md = fullMarkdown(longPlan({ mission, company: duolingo, profile: profile(), roles: ROLES, history: HISTORY, today: TODAY }));
  assert.match(md, /commit\.\n\n## Target role/);
  for (const h of ["# Plan: Duolingo", "## Target role: Engineering manager, Growth", "## Research list", "## Touchpoints over 6 months", "### When a role opens", "### Ask: ", "## Your first 90 days", "### Skill gaps", "#### Weeks 11-12"]) assert.ok(md.includes(h), h);
});

test("an AI draft replaces the messages, and the fact check runs on them", () => {
  const plan = longPlan({ mission, company: duolingo, profile: profile(), roles: ROLES, history: HISTORY, today: TODAY });
  const sources = sourceText({ profile: profile(), mission, company: duolingo, roles: ROLES, target: plan.target });
  const ai = { draft: plan.draft, messages: { engage: "Your post on <topic> was sharp. I cut build times 70% at my last job.", share: "I built a small tool after your post: <link>.", ask: "Could we talk for 20 minutes about the Growth team?" } };
  const next = applyAi(plan, ai, sources);
  assert.equal(next.source, "ai");
  const engage = next.touchpoints.find((t) => t.kind === "engage");
  assert.equal(engage.draft_message, "Your post on <topic> was sharp.");
  assert.match(engage.checks[0], /70%/);
  assert.equal(next.touchpoints.find((t) => t.kind === "ask").draft_message, "Could we talk for 20 minutes about the Growth team?");
  assert.ok(validPlan(next), JSON.stringify(validPlan.errors));
  // Checking again leaves a checked plan as it is.
  assert.deepEqual(checkPlan(next, sources).touchpoints.map((t) => t.draft_message), next.touchpoints.map((t) => t.draft_message));
});

test("the AI request sends skills, strengths, titles and roles, never the resume, rules or pay floor", async () => {
  const p = { ...profile(), resume_text: "SECRET RESUME TEXT", rules: ["SECRET RULE"], strengths: ["Calm in a crisis"] };
  p.want.pay_floor = 987654;
  const plan = longPlan({ mission, company: duolingo, profile: p, roles: ROLES, history: HISTORY, today: TODAY });
  const body = strategyRequest(mission, duolingo, "", { profile: p, target: plan.target, roles: ROLES, months: 6 });
  const text = JSON.stringify(body);
  for (const secret of ["SECRET RESUME TEXT", "SECRET RULE", "987654"]) assert.ok(!text.includes(secret), secret);
  assert.deepEqual(body.long.profile.skills, ["Python"]);
  assert.equal(body.long.target.role, "Engineering manager, Growth");
  assert.match(prompt(body), /Target role: Engineering manager, Growth/);
  // The output schema has no field for a person's name.
  const keys = JSON.stringify(LONG_SCHEMA).match(/"(\w+)":\s*\{/g).join(" ");
  assert.doesNotMatch(keys, /name|person|contact|email/i);

  let seen = null;
  const client = { beta: { messages: { create: async (req) => { seen = req; return { stop_reason: "end_turn", model: "claude-opus-5-5", content: [{ type: "text", text: JSON.stringify({ draft: plan.draft, messages: { engage: "a", share: "b", ask: "c" } }) }] }; } } } };
  const res = await strategy(client, body);
  assert.equal(res.status, 200);
  assert.deepEqual(res.data.messages, { engage: "a", share: "b", ask: "c" });
  assert.deepEqual(seen.output_config.format.schema, LONG_SCHEMA);
  assert.match(seen.system, /never a named person/);
  const bad = { beta: { messages: { create: async () => ({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ draft: plan.draft }) }] }) } } };
  assert.equal((await strategy(bad, body)).status, 502);
});

test("a plan with no known team and the person's own words reads as whole sentences", () => {
  const own = buildMission({ own: { work: "Build data tools that clinic staff trust." }, answers: { hard_year: ["keep_everyone"] }, today: TODAY });
  for (const months of [1, 3, 6, 12]) {
    const plan = longPlan({ mission: own, company: duolingo, search: { months }, today: TODAY });
    assert.ok(validPlan(plan), JSON.stringify(validPlan.errors));
    assert.equal(plan.search_months, months);
    assert.equal(plan.target.team, "");
    const text = fullMarkdown(plan);
    assert.doesNotMatch(text, /the the |the team you want team|the {2}team|undefined|applies Build|practice at Build|who do Build|building Proof of work|Given Proof of work/i);
    assert.doesNotMatch(text, /the Hiring manager/);
    assert.match(text, /the work you described \("Build data tools that clinic staff trust"\) on a problem/);
    assert.match(text, /evidence for \d+ of 14 signals/);
    for (const t of plan.touchpoints) if (t.draft_message) assert.doesNotMatch(t.draft_message, /the team you want to join/, "a message to a person holds a placeholder, not a note to self");
  }
  const labels = researchList(duolingo, { role: "Hiring manager", team: "" }).map((r) => r.label);
  assert.ok(labels.includes("Duolingo's own posts about its work"));
  assert.ok(labels.includes("Talks by Duolingo staff"));
});
