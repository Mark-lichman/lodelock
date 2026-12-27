// The story bank (phase 1 of docs/plan-interview-strategy.md): the field check, picking by tag, and the citation
// in every draft note. The stories here are made up.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { buildMission, readSitMap, DEMO_SIT } from "../web/mission.js";
import { emptyProfile, checkProfile } from "../web/profile.js";
import { buildRegistry } from "../scripts/build-registry.mjs";
import { longPlan, applyAi, sourceText, fullMarkdown, LADDERS } from "../web/attention.js";
import { strategyRequest, LONG_SCHEMA } from "../web/strategy.js";
import { planPrompt, PLAN_STEP } from "../web/ai.js";
import { checkStories, storyHint, pickStories, tagHit, companyText, storySentence, cites, STORY_MAX } from "../web/stories.js";
import { addApplied } from "../web/tracker.js";
import { whatWorks } from "../web/channels.js";

const TODAY = new Date("2026-12-25T12:00:00Z");
const registry = JSON.parse(buildRegistry());
const duolingo = registry.companies.find((c) => c.id === "duolingo");
const mission = buildMission({ map: readSitMap(DEMO_SIT), chosen: [0], answers: { hard_year: ["keep_everyone"] }, today: TODAY });
const ajv = new Ajv2020({ strict: true, allErrors: true });
addFormats(ajv);
const validPlan = ajv.compile(JSON.parse(readFileSync(new URL("../schema/plan.schema.json", import.meta.url), "utf8")));
const validProfile = ajv.compile(JSON.parse(readFileSync(new URL("../schema/profile.schema.json", import.meta.url), "utf8")));

const story = (title, tags, extra = {}) => ({
  title, proves: `I can ship ${title.toLowerCase()}`, customer: "Night school students", decision: "Chose a weekly release over a big launch",
  number: "Weekly users went from 400 to 2,100", result: "The team kept the plan for a year", tags, ...extra,
});
const BANK = [
  story("Billing rebuild", ["payments", "billing"]),
  story("Growth experiments", ["growth", "experimentation"]),
  story("Lesson engine", ["learning", "mobile"]),
  story("Clinic scheduling", ["healthcare", "scheduling"]),
];
const role = (id, title) => ({ id: `greenhouse:duolingo:${id}`, company_id: "duolingo", title, function: "engineering", level: "lead", location: "Pittsburgh, PA", remote: null, url: `https://x.example/${id}`, first_seen: "2026-12-01", last_seen: "2026-12-24", closed_at: null });
const ROLES = [role(1, "Senior Engineering Manager, Growth"), role(2, "Engineering Manager, Growth - Monetization"), role(3, "Engineering Manager, Learning")];

function profile(months = 6, stories = BANK) {
  const p = emptyProfile(TODAY);
  p.want = { titles: ["Engineering Manager"], functions: ["engineering"], levels: ["senior", "lead"], remote: "ok" };
  p.skills = [{ name: "Python", level: "expert" }];
  p.experience = { years: 12, recent_titles: ["Senior Engineering Manager"] };
  p.search.months = months;
  if (stories) p.stories = stories;
  return p;
}

test("the profile check asks every story for a customer, a decision, a real number and a result", () => {
  assert.deepEqual(checkStories(BANK), []);
  assert.deepEqual(checkProfile(profile()), []);
  assert.ok(validProfile(profile()), JSON.stringify(validProfile.errors));
  const thin = checkStories([{ title: "Launch", proves: "x", customer: "", decision: "x", number: "a lot", result: "x", tags: [] }]);
  const paths = thin.map((e) => e.path);
  assert.ok(paths.includes("stories[0].customer"));
  assert.ok(paths.includes("stories[0].number"), "a number with no figure fails");
  assert.ok(paths.includes("stories[0].tags"));
  assert.match(thin.find((e) => e.path === "stories[0].number").message, /real figure/);
  assert.ok(checkStories([BANK[0], { ...BANK[1], title: "billing  REBUILD" }]).some((e) => /share the title/.test(e.message)));
  assert.ok(checkStories(Array(STORY_MAX + 1).fill(BANK[0])).length);
  assert.ok(checkStories([{ ...BANK[0], extra: 1 }]).some((e) => e.path === "stories[0].extra"));
  // The JSON schema agrees on the figure.
  assert.equal(validProfile(profile(6, [{ ...BANK[0], number: "a lot" }])), false);
  // A profile without stories is still valid: the bank is optional.
  assert.deepEqual(checkProfile(profile(6, null)), []);
});

test("the hint asks for four to eight stories without blocking the save", () => {
  assert.match(storyHint([]), /four to eight/);
  assert.match(storyHint(BANK.slice(0, 1)), /Add 3 more/);
  assert.equal(storyHint(BANK), null);
});

test("tags match whole words in the company's evidence and open roles", () => {
  const text = companyText({ company: duolingo, roles: ROLES });
  assert.ok(tagHit("growth", text));
  assert.ok(tagHit("Learning", text));
  assert.ok(!tagHit("grow", text), "a part of a word does not match");
  assert.ok(!tagHit("healthcare", text));
  assert.ok(tagHit("clinic", " two clinics "), "a plural matches");
  assert.ok(!tagHit("", text));
});

test("a plan for a test company names the two best-matched stories, best match first", () => {
  const picked = pickStories(BANK, { company: duolingo, roles: ROLES });
  assert.deepEqual(picked.map((s) => s.title), ["Growth experiments", "Lesson engine"]);
  assert.deepEqual(picked[0].matched, ["growth"]);
  // Two tags beat one.
  const two = pickStories([...BANK, story("Growth and learning", ["growth", "learning"])], { company: duolingo, roles: ROLES });
  assert.equal(two[0].title, "Growth and learning");
  assert.equal(two.length, 3, "at most three");
  // With no match, the first two stories fill in, so a plan still names two.
  const none = pickStories([BANK[0], BANK[3]], { company: duolingo, roles: [] });
  assert.deepEqual(none.map((s) => [s.title, s.matched.length]), [["Billing rebuild", 0], ["Clinic scheduling", 0]]);
  assert.deepEqual(pickStories([], { company: duolingo }), []);
  assert.deepEqual(pickStories(undefined, { company: duolingo }), []);
});

test("every draft note in the plan cites one of its stories, at every search length", () => {
  for (const months of Object.keys(LADDERS).map(Number)) {
    const plan = longPlan({ mission, company: duolingo, profile: profile(months), roles: ROLES, today: TODAY });
    assert.ok(validPlan(plan), `${months}: ${JSON.stringify(validPlan.errors)}`);
    assert.deepEqual(plan.stories.map((s) => s.title), ["Growth experiments", "Lesson engine"]);
    const notes = [...plan.touchpoints.filter((t) => t.draft_message), plan.on_open];
    assert.ok(notes.length >= 3);
    for (const n of notes) {
      const s = plan.stories.find((x) => x.title === n.story);
      assert.ok(s, `${months} ${n.kind ?? "on_open"}: no story`);
      assert.ok(cites(n.draft_message, s), `${months}: "${n.draft_message}" does not cite ${s.title}`);
      assert.ok(n.draft_message.includes(storySentence(s)), "the fact check keeps the story's own number");
      assert.doesNotMatch(n.draft_message, /<your past team>|<one specific piece of your work>/);
    }
    // The notes take the stories in turn, so both are used.
    assert.deepEqual(new Set(plan.touchpoints.map((t) => t.story).filter(Boolean)), new Set(["Growth experiments", "Lesson engine"]));
    assert.equal(plan.on_open.story, "Growth experiments", "the referral note leads with the best match");
  }
});

test("a plan without stories keeps the placeholders and names none", () => {
  const plan = longPlan({ mission, company: duolingo, profile: profile(3, null), roles: ROLES, today: TODAY });
  assert.equal(plan.stories, undefined);
  assert.ok(plan.touchpoints.every((t) => !t.story));
  assert.match(plan.touchpoints.find((t) => t.kind === "talk").draft_message, /<your past team>/);
  assert.ok(validPlan(plan));
});

test("the Markdown lists the stories and the story each step cites", () => {
  const md = fullMarkdown(longPlan({ mission, company: duolingo, profile: profile(3), roles: ROLES, today: TODAY }));
  assert.match(md, /## Stories to tell\n\n- \*\*Growth experiments\.\*\* .* Fits: growth\./);
  assert.match(md, /Story: Lesson engine/);
});

test("the AI request carries the picked stories, and the prompt shows them before the call", () => {
  const plan = longPlan({ mission, company: duolingo, profile: profile(3), roles: ROLES, today: TODAY });
  const body = strategyRequest(mission, duolingo, "", { profile: profile(3), target: plan.target, roles: ROLES, months: 3, stories: plan.stories });
  assert.deepEqual(body.long.stories.map((s) => s.title), ["Growth experiments", "Lesson engine"]);
  assert.deepEqual(Object.keys(body.long.stories[0]), ["title", "proves", "customer", "decision", "number", "result"]);
  const text = planPrompt(body);
  assert.match(text, /Their stories:\n1\. Growth experiments\. Proves: .* Number: Weekly users went from 400 to 2,100/);
  // Only the picked stories leave the browser, never the rest of the bank.
  assert.doesNotMatch(text, /Billing rebuild|Clinic scheduling/);
  assert.match(planPrompt(strategyRequest(mission, duolingo, "", { profile: profile(3, null), target: plan.target, roles: ROLES, months: 3 })), /Their stories: \(none given\)/);
  assert.ok(LONG_SCHEMA.required.includes("bridges"));
  assert.match(PLAN_STEP.build(body).params.system, /exact title/);
});

test("the AI plan adds bridges, and a note that cites no story gets its own story back", () => {
  const plan = longPlan({ mission, company: duolingo, profile: profile(3), roles: ROLES, today: TODAY });
  const draft = plan.draft;
  const ai = {
    draft,
    messages: {
      talk: "Would you have 20 minutes to tell me how the Growth team works? Lesson engine taught me how small tests add up.",
      engage: "Your post on <topic> made me think about retention.",
      share: "Here is the write-up: <link>.",
      ask: "Would you be open to a short talk about the Growth team's next year?",
    },
    bridges: [
      { title: "Growth experiments", bridge: "The Growth team runs the same kind of weekly tests." },
      { title: "Made up", bridge: "Ignored." },
    ],
  };
  const sources = sourceText({ profile: profile(3), mission, company: duolingo, roles: ROLES, target: plan.target });
  const next = applyAi(plan, ai, sources);
  assert.ok(validPlan(next), JSON.stringify(validPlan.errors));
  assert.equal(next.stories[0].bridge, "The Growth team runs the same kind of weekly tests.");
  assert.equal(next.stories[1].bridge, undefined);
  const talk = next.touchpoints.find((t) => t.kind === "talk");
  assert.equal(talk.story, "Lesson engine", "the story the AI cited is the one recorded");
  for (const t of next.touchpoints.filter((x) => x.draft_message)) {
    const s = next.stories.find((x) => x.title === t.story);
    assert.ok(s && cites(t.draft_message, s), `${t.kind}: ${t.draft_message}`);
  }
});

test("the tracker records the story an application led with, and the panel counts by story", () => {
  const plan = longPlan({ mission, company: duolingo, profile: profile(3), roles: ROLES, today: TODAY });
  const next = addApplied(plan, { title: "Engineering Manager, Growth", on: TODAY, story_used: "Growth experiments" });
  assert.equal(next.applied[0].story_used, "Growth experiments");
  assert.equal(addApplied(plan, { title: "x", on: TODAY }).applied[0].story_used, undefined);
  assert.ok(validPlan(next), JSON.stringify(validPlan.errors));
  const row = (company, story_used, status = "applied") => ({ date: "2026-12-01", company, title: "Engineering Manager", status, ...(story_used ? { story_used } : {}) });
  const w = whatWorks([row("A", "Growth experiments", "interview"), row("B", "Growth experiments"), row("C", "")]);
  assert.deepEqual(w.story.map((g) => [g.label, g.apps, g.interviews]), [["Growth experiments", 2, 1], ["No story recorded", 1, 0]]);
  assert.deepEqual(whatWorks([row("A", ""), row("B", "")]).story, [], "hidden until one application records a story");
});
