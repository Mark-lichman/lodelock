// Tactics 5 and 6 of docs/plan-interview-strategy.md: lead with a narrative, and send a small piece of work.
// The narratives, stories and applications are made up.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { buildMission, readSitMap, DEMO_SIT } from "../web/mission.js";
import { emptyProfile, checkProfile } from "../web/profile.js";
import { buildRegistry } from "../scripts/build-registry.mjs";
import { longPlan, fullMarkdown, artifactIdea } from "../web/attention.js";
import { checkNarratives, pickNarrative } from "../web/stories.js";
import { strategyRequest } from "../web/strategy.js";
import { planPrompt } from "../web/ai.js";
import { addApplied } from "../web/tracker.js";
import { whatWorks } from "../web/channels.js";

const TODAY = new Date("2026-12-28T12:00:00Z");
const registry = JSON.parse(buildRegistry());
const duolingo = registry.companies.find((c) => c.id === "duolingo");
const mission = buildMission({ map: readSitMap(DEMO_SIT), chosen: [0], answers: {}, today: TODAY });
const ajv = new Ajv2020({ strict: true, allErrors: true });
addFormats(ajv);
const validPlan = ajv.compile(JSON.parse(readFileSync(new URL("../schema/plan.schema.json", import.meta.url), "utf8")));
const validProfile = ajv.compile(JSON.parse(readFileSync(new URL("../schema/profile.schema.json", import.meta.url), "utf8")));

const NARRATIVES = [
  { label: "Payments platform lead", pitch: "I rebuild money flows that break at scale.", tags: ["payments"] },
  { label: "Learning product leader", pitch: "I ship tools that help people learn every day.", resume_version: "Learning v3", tags: ["learning", "mobile"] },
];
const ROLES = [{ id: "r1", title: "Engineering Manager, Learning", function: "engineering", closed_at: null }];
function profile(months = 3) {
  const p = emptyProfile(TODAY);
  p.want = { titles: ["Engineering Manager"], functions: ["engineering"], levels: ["lead"], remote: "ok" };
  p.search.months = months;
  p.narratives = NARRATIVES;
  p.stories = [{ title: "Lesson engine", proves: "I ship learning tools", customer: "Adult learners", decision: "Chose short lessons", number: "Lessons finished rose from 30% to 55%", result: "Became the main product", tags: ["learning"] }];
  return p;
}

test("the profile check asks each narrative for a label, a pitch and tags, at most three", () => {
  assert.deepEqual(checkNarratives(NARRATIVES), []);
  assert.deepEqual(checkProfile(profile()), []);
  assert.ok(validProfile(profile()), JSON.stringify(validProfile.errors));
  const paths = checkNarratives([{ label: "", pitch: "x", tags: [], extra: 1 }]).map((e) => e.path);
  assert.deepEqual(paths.sort(), ["narratives[0].extra", "narratives[0].label", "narratives[0].tags"]);
  assert.ok(checkNarratives(Array(4).fill(NARRATIVES[0])).length);
});

test("the plan leads with the narrative whose tags match the company, and the first one when none match", () => {
  const n = pickNarrative(NARRATIVES, { company: duolingo, roles: ROLES });
  assert.deepEqual(n, { label: "Learning product leader", pitch: "I ship tools that help people learn every day.", resume_version: "Learning v3", matched: ["learning"] });
  assert.equal(pickNarrative(NARRATIVES, { company: duolingo, roles: [] }).label, "Payments platform lead");
  assert.equal(pickNarrative([], { company: duolingo }), null);
  const plan = longPlan({ mission, company: duolingo, profile: profile(), roles: ROLES, today: TODAY });
  assert.equal(plan.narrative.label, "Learning product leader");
  assert.ok(validPlan(plan), JSON.stringify(validPlan.errors));
  assert.match(fullMarkdown(plan), /## Lead with\n\n\*\*Learning product leader\.\*\* I ship tools that help people learn every day\. Resume: Learning v3\./);
  const body = strategyRequest(mission, duolingo, "", { profile: profile(), target: plan.target, roles: ROLES, months: 3, stories: plan.stories, narrative: plan.narrative });
  assert.match(planPrompt(body), /Lead with: Learning product leader\. I ship tools/);
});

test("a short plan sends a one-page idea in its share step, and a long plan keeps the project", () => {
  for (const months of [1, 3]) {
    const plan = longPlan({ mission, company: duolingo, profile: profile(months), roles: ROLES, today: TODAY });
    assert.equal(plan.artifact.kind, "one_page", `${months}`);
    assert.match(plan.artifact.title, /^One-page idea for Duolingo's .* team$/);
    assert.match(plan.artifact.outline[3], /^Why you: Lesson engine, where lessons finished rose from 30% to 55%\.$/);
    const share = plan.touchpoints.find((t) => t.kind === "share");
    assert.match(share.action, /a one-page idea \(or a 2 minute video\)/);
    assert.match(share.draft_message, /I wrote a one-page idea on it: <link>\. One example: Lesson engine/);
    assert.ok(validPlan(plan), JSON.stringify(validPlan.errors));
  }
  for (const months of [6, 12]) {
    const plan = longPlan({ mission, company: duolingo, profile: profile(months), roles: ROLES, today: TODAY });
    assert.equal(plan.artifact, undefined, `${months}`);
    assert.match(plan.touchpoints.find((t) => t.kind === "share").action, /the write-up of/);
  }
  assert.match(artifactIdea({ company: "Acme", target: null }).outline[3], /^Why you: one past result/);
});

test("the tracker records the resume version and the piece of work, and the panel groups by both", () => {
  const plan = longPlan({ mission, company: duolingo, profile: profile(), roles: ROLES, today: TODAY });
  const next = addApplied(plan, { title: "EM, Learning", on: TODAY, resume_version: "Learning v3", artifact: "one_page" });
  assert.equal(next.applied[0].artifact, "one_page");
  assert.equal(addApplied(plan, { title: "x", on: TODAY, artifact: "poem" }).applied[0].artifact, undefined);
  assert.ok(validPlan(next), JSON.stringify(validPlan.errors));
  const row = (company, extra) => ({ date: "2026-12-01", company, title: "PM", status: "applied", ...extra });
  const w = whatWorks([row("A", { resume_version: "Learning v3", artifact: "one_page", status: "interview" }), row("B", { resume_version: "General v1" }), row("C", {})]);
  assert.deepEqual(w.resume.map((g) => [g.label, g.apps, g.interviews]), [["Learning v3", 1, 1], ["General v1", 1, 0], ["Not recorded", 1, 0]]);
  assert.deepEqual(w.artifact.map((g) => [g.label, g.apps]), [["One-page idea", 1], ["None", 2]]);
  assert.deepEqual(whatWorks([row("A", {})]).artifact, []);
});

test("the profile check takes the size of the top title's company, a whole number", () => {
  const p = profile();
  p.experience.top_title_size = 12;
  assert.deepEqual(checkProfile(p), []);
  assert.ok(validProfile(p), JSON.stringify(validProfile.errors));
  p.experience.top_title_size = 0.5;
  assert.deepEqual(checkProfile(p).map((e) => e.path), ["experience.top_title_size"]);
});

// Phase 0 of docs/plan-launch-jointlc.md: a plan made from one role aims at that role.
test("a picked role sets the target and leads the narrative pick, and a closed or unknown role is ignored", () => {
  const roles = [
    { id: "p1", title: "Payments Engineering Manager", function: "engineering", closed_at: null },
    ...ROLES,
  ];
  const plan = longPlan({ mission, company: duolingo, profile: profile(), roles, roleId: "p1", today: TODAY });
  assert.equal(plan.target.picked_id, "p1");
  assert.equal(plan.target.role, "Payments Engineering Manager");
  assert.equal(plan.target.role_ids[0], "p1");
  assert.match(plan.target.why, /^You picked this role on the match page\./);
  assert.equal(plan.narrative.label, "Payments platform lead");
  assert.deepEqual(plan.narrative.matched, ["payments"]);
  assert.ok(validPlan(plan), JSON.stringify(validPlan.errors));
  // The posting text counts as the role's own words.
  const plain = [{ id: "x1", title: "Staff Engineer", function: "engineering", closed_at: null }, ...ROLES];
  const t = { picked_id: "x1" };
  assert.equal(pickNarrative(NARRATIVES, { company: duolingo, roles: plain, target: t, posting: "You will own our payments stack." }).label, "Payments platform lead");
  for (const roleId of ["gone", "closed"]) {
    const rs = [{ id: "closed", title: "Payments Lead", function: "engineering", closed_at: "2026-12-01" }, ...ROLES];
    const p = longPlan({ mission, company: duolingo, profile: profile(), roles: rs, roleId, today: TODAY });
    assert.equal(p.target.picked_id, undefined, roleId);
    assert.equal(p.narrative.label, "Learning product leader", roleId);
  }
});

test("the match page links each role to a plan for it, and the plan page reads only that role's posting", () => {
  const match = readFileSync(new URL("../web/match.html", import.meta.url), "utf8");
  assert.match(match, /plan\.html\?company=\$\{encodeURIComponent\(m\.id\)\}&role=\$\{encodeURIComponent\(r\.id\)\}">Plan for this role</);
  const page = readFileSync(new URL("../web/plan.html", import.meta.url), "utf8");
  assert.match(page, /const roleId = params\.get\("role"\)/);
  assert.match(page, /const pool = picked \? \[picked\] :/);
  assert.match(page, /longPlan\(\{[^}]*roleId/);
});
