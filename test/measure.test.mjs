// Measure (phase 4 of docs/plan-interview-strategy.md): the old log against the new steps, and a verdict per tactic.
// The applications are made up.
import { test } from "node:test";
import assert from "node:assert/strict";
import { measure, verdict, startDate, allRows, share, TACTICS, MIN_NEW } from "../web/measure.js";

const app = (n, date, extra = {}) => ({ date, company: `Co ${n}`, title: "Product Manager", status: "applied", channel: "cold", ...extra });
// n applications on one date. Each one whose index is below `hits` reached an interview.
const many = (prefix, count, date, hits, extra = {}) => Array.from({ length: count }, (_, i) => app(`${prefix}${i}`, date, { ...extra, ...(i < hits ? { status: "interview" } : {}) }));

test("a verdict needs 10 applications on each side, and interviews decide before replies", () => {
  const g = (apps, interviews, replies = interviews) => ({ apps, interviews, replies });
  assert.equal(verdict(g(9, 5), g(20, 0)), "too_few");
  assert.equal(verdict(g(10, 3), g(20, 2)), "keep");
  assert.equal(verdict(g(10, 0), g(20, 2)), "optional");
  assert.equal(verdict(g(10, 0, 4), g(20, 0, 2)), "keep", "a tie on interviews goes to replies");
  assert.equal(verdict(g(10, 0, 0), g(20, 0, 0)), "optional", "no gain at all");
});

test("the new steps start on the first plan's date, unless the person sets one", () => {
  const plans = { a: { created: "2027-01-10" }, b: { created: "2027-01-03" }, c: {} };
  assert.equal(startDate(plans), "2027-01-03");
  assert.equal(startDate(plans, "2027-02-01"), "2027-02-01");
  assert.equal(startDate(plans, "soon"), "2027-01-03");
  assert.equal(startDate({}), null);
});

test("every application in the browser counts once: the scout log and each plan's own", () => {
  const rows = allRows([app(1, "2027-01-01")], { x: { company: { name: "Acme" }, applied: [{ date: "2027-01-05", title: "PM", status: "applied" }] } });
  assert.deepEqual(rows.map((r) => r.company), ["Co 1", "Acme"]);
});

test("before 30 applications under the new steps, nothing is marked optional", () => {
  const scoutRows = [...many("old", 40, "2026-11-01", 1), ...many("new", 29, "2027-01-05", 0, { referral_asked_at: "2027-01-04" })];
  const m = measure({ scoutRows, plans: { a: { created: "2027-01-01" } } });
  assert.equal(m.since, "2027-01-01");
  assert.deepEqual(m.old, { apps: 40, replies: 1, interviews: 1 });
  assert.equal(m.now.apps, 29);
  assert.equal(m.ready, false);
  assert.equal(m.left, 1);
  assert.equal(m.optional.size, 0);
});

test("after 30, a tactic that brings more interviews is kept and one that brings none is optional", () => {
  const scoutRows = [
    ...many("old", 300, "2026-06-01", 4),
    // Under the new steps: 12 referral asks (4 interviews), 12 with a story (0 interviews), 12 cold (0 interviews).
    ...many("ref", 12, "2027-01-10", 4, { referral_asked_at: "2027-01-08" }),
    ...many("story", 12, "2027-01-10", 0, { story_used: "Lesson engine" }),
    ...many("cold", 12, "2027-01-10", 0),
  ];
  const m = measure({ scoutRows, plans: { a: { created: "2027-01-01" } } });
  assert.equal(m.ready, true);
  assert.equal(m.now.apps, 36);
  assert.equal(MIN_NEW, 30);
  const by = Object.fromEntries(m.tactics.map((t) => [t.id, t]));
  assert.deepEqual([by.referral.with.apps, by.referral.with.interviews, by.referral.without.apps], [12, 4, 24]);
  assert.equal(by.referral.verdict, "keep");
  assert.equal(by.story.verdict, "optional");
  assert.equal(by.first_week.verdict, "too_few", "the role's age was never recorded, so neither side has a group");
  assert.equal(by.manager.verdict, "too_few");
  assert.deepEqual([...m.optional], ["story"]);
  assert.deepEqual(TACTICS.map((t) => t.id), ["referral", "manager", "first_week", "story", "follow_up", "artifact"]);
});

test("the plan's own applications carry their tactic dates through the merge", () => {
  const plan = { created: "2027-01-01", company: { name: "Acme" }, applied: [
    { date: "2027-01-05", title: "PM", status: "applied", channel: "cold", referral_asked_at: "2027-01-04", manager_contacted_at: "2027-01-05", followed_up_at: "2027-01-12" },
  ] };
  const m = measure({ plans: { acme: plan } });
  const by = Object.fromEntries(m.tactics.map((t) => [t.id, t]));
  assert.equal(by.referral.with.apps, 1);
  assert.equal(by.manager.with.apps, 1);
  assert.equal(by.follow_up.with.apps, 1);
  assert.equal(by.story.without.apps, 1);
});

test("shares show a rate only for a group of 10 or more", () => {
  assert.equal(share(3, 40), "3 of 40 (8%)");
  assert.equal(share(1, 4), "1 of 4");
  assert.equal(share(0, 0), "none");
});

test("applied.txt tactic tags reach the measure step, and bad tags are ignored", async () => {
  const { readScoutApplied, scoutTactics } = await import("../web/applied.js");
  assert.deepEqual(scoutTactics("Exa scout [asked: 2026-12-28] [manager: 2026-12-29] [story: Verification launch] [resume: AI v2] [work: one_page] [posted: 3]"),
    { referral_asked_at: "2026-12-28", manager_contacted_at: "2026-12-29", story_used: "Verification launch", resume_version: "AI v2", artifact: "one_page", days_posted: 3 });
  assert.deepEqual(scoutTactics("[asked: soon] [work: poem] [posted: -2] [mood: good]"), {});
  const text = [
    "2026-12-28 | Acme Health | Director of Product | pending | scout [asked: 2026-12-27] [story: Verification launch] [posted: 2] | https://example.com/1",
    "2027-01-05 | Acme Health | Director of Product | pending | follow-up [followed: 2027-01-05]",
    "2027-01-07 | Acme Health | Director of Product | interview | [replied: 2027-01-07]",
  ].join("\n");
  const rows = readScoutApplied(text);
  assert.equal(rows[0].url, "");
  assert.equal(rows[0].referral_asked_at, "2026-12-27");
  const m = measure({ scoutRows: rows, saved: "2026-12-28" });
  assert.equal(m.now.apps, 1);
  const t = Object.fromEntries(m.tactics.map((x) => [x.id, x.with.apps]));
  assert.deepEqual([t.referral, t.story, t.first_week, t.follow_up, t.manager], [1, 1, 1, 1, 0]);
});
