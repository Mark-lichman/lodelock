// Follow-up and the stage check (phase 3 of docs/plan-interview-strategy.md). The plans, roles and raises are made up.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { businessDays, followUps, markMessage, stageNote, pastTop, largestRaise, FOLLOW_DAYS, BIG_RAISE } from "../web/followup.js";
import { addApplied, markDone } from "../web/tracker.js";
import { whatWorks } from "../web/channels.js";
import { longPlan } from "../web/attention.js";
import { buildMission, readSitMap, DEMO_SIT } from "../web/mission.js";
import { buildRegistry } from "../scripts/build-registry.mjs";

const ajv = new Ajv2020({ strict: true, allErrors: true });
addFormats(ajv);
const validPlan = ajv.compile(JSON.parse(readFileSync(new URL("../schema/plan.schema.json", import.meta.url), "utf8")));
const D = (s) => new Date(`${s}T12:00:00Z`);
const registry = JSON.parse(buildRegistry());
const mission = buildMission({ map: readSitMap(DEMO_SIT), chosen: [0], answers: {}, today: D("2027-01-04") });
const basePlan = () => longPlan({ mission, company: registry.companies[0], today: D("2027-01-04") });

test("business days skip weekends", () => {
  assert.equal(businessDays("2027-01-01", D("2027-01-08")), 5, "Friday to Friday");
  assert.equal(businessDays("2027-01-08", D("2027-01-11")), 1, "Friday to Monday");
  assert.equal(businessDays("2027-01-09", D("2027-01-10")), 0, "a weekend");
  assert.equal(businessDays("2027-01-04", D("2027-01-04")), 0);
  assert.equal(businessDays("not a date", D("2027-01-04")), null);
});

test("a test tracker row with no reply shows one follow-up, and never a second", () => {
  let plan = addApplied(basePlan(), { title: "Product Manager, Claims", on: D("2027-01-04"), channel: "cold" });
  assert.deepEqual(followUps(plan, D("2027-01-08")), [], "four business days: not yet");
  const due = followUps(plan, D("2027-01-11"));
  assert.equal(due.length, 1);
  assert.equal(due[0].kind, "application");
  assert.equal(due[0].days, FOLLOW_DAYS);
  assert.match(due[0].action, /Follow up once, outside the application form: write to the hiring manager or the person you know there/);
  assert.doesNotMatch(due[0].draft_message, /\d/, "no date or number for the fact check to trip on");
  plan = markMessage(plan, { kind: "application", ref: "0", what: "followed" }, D("2027-01-11"));
  assert.equal(plan.applied[0].followed_up_at, "2027-01-11");
  assert.ok(validPlan(plan), JSON.stringify(validPlan.errors));
  for (const day of ["2027-01-18", "2027-02-01", "2027-06-01"]) assert.deepEqual(followUps(plan, D(day)), [], `never a second, ${day}`);
  // Marking again keeps the first date.
  assert.equal(markMessage(plan, { kind: "application", ref: 0, what: "followed" }, D("2027-02-01")).applied[0].followed_up_at, "2027-01-11");
});

test("a reply, or a settled status, ends the follow-up", () => {
  const plan = addApplied(basePlan(), { title: "PM", on: D("2027-01-04") });
  const replied = markMessage(plan, { kind: "application", ref: 0, what: "replied" }, D("2027-01-06"));
  assert.equal(replied.applied[0].first_reply_at, "2027-01-06");
  assert.deepEqual(followUps(replied, D("2027-01-20")), []);
  const rejected = addApplied(basePlan(), { title: "PM", on: D("2027-01-04"), status: "rejected" });
  assert.deepEqual(followUps(rejected, D("2027-01-20")), []);
});

test("the hiring manager note and the talk, share and ask notes get one follow-up each", () => {
  let plan = addApplied(basePlan(), { title: "PM", on: D("2027-01-04"), manager_contacted: true });
  plan = markMessage(plan, { kind: "application", ref: 0, what: "replied" }, D("2027-01-05"));
  const talk = plan.touchpoints.find((t) => t.kind === "talk");
  const engage = plan.touchpoints.find((t) => t.kind === "engage");
  plan = markDone(plan, talk.id, { on: D("2027-01-04") });
  plan = markDone(plan, engage.id, { on: D("2027-01-04") });
  const due = followUps(plan, D("2027-01-11"));
  assert.deepEqual(due.map((f) => [f.kind, f.ref]), [["manager", 0], ["touchpoint", talk.id]], "a public reply (engage) gets none");
  assert.match(due[0].action, /second channel: if you wrote on LinkedIn, use email/);
  plan = markMessage(plan, { kind: "manager", ref: 0, what: "followed" }, D("2027-01-11"));
  plan = markMessage(plan, { kind: "touchpoint", ref: talk.id, what: "replied" }, D("2027-01-11"));
  assert.deepEqual(followUps(plan, D("2027-02-11")), []);
  assert.equal(plan.applied[0].manager_followed_up_at, "2027-01-11");
  assert.equal(plan.touchpoints.find((t) => t.id === talk.id).replied_on, "2027-01-11");
  assert.ok(validPlan(plan), JSON.stringify(validPlan.errors));
  assert.equal(markMessage(plan, { kind: "application", ref: 9, what: "replied" }), plan, "an unknown row changes nothing");
});

test("the panel counts replies next to interviews", () => {
  const row = (company, status, extra = {}) => ({ date: "2027-01-04", company, title: "PM", status, channel: "cold", ...extra });
  const w = whatWorks([row("A", "applied", { first_reply_at: "2027-01-06" }), row("B", "rejected"), row("C", "interview"), row("D", "applied")]);
  assert.equal(w.replies, 3);
  assert.equal(w.interviews, 1);
  assert.deepEqual(w.channel.map((g) => [g.key, g.apps, g.replies, g.interviews]), [["cold", 4, 3, 1]]);
});

const profile = (titles) => ({ experience: { years: 10, recent_titles: titles } });
const raise = (amount, date = "2026-10-01") => ({ kind: "raise", amount, date, source: "SEC Form D" });

test("the stage check notes a big step up, and a senior role at a company with a big raise", () => {
  assert.equal(pastTop(profile(["Senior Product Manager", "Product Manager"])), "senior");
  assert.equal(pastTop(profile([])), null);
  assert.equal(largestRaise([raise(10_000_000), raise(80_000_000), { ...raise(900_000_000), doubt: "fund" }]).amount, 80_000_000);
  // One level up is a normal move. Staff and lead are one step.
  assert.equal(stageNote({ title: "Senior Product Manager", level: "senior" }, profile(["Product Manager"])), null);
  assert.equal(stageNote({ title: "Group Product Manager", level: "lead" }, profile(["Principal Product Manager"])), null);
  // Two levels up.
  const two = stageNote({ title: "Principal Product Manager", level: "staff" }, profile(["Product Manager"]));
  assert.match(two.text, /^This staff or principal role is above your recent titles \(mid level\)\. Ask about the scope before you apply, or lead with a role one level down\.$/);
  // A first director title.
  assert.ok(stageNote({ title: "Head of Product", level: "director" }, profile(["Principal Product Manager"])).above);
  // The Heidi case: the person held the title, and the company raised a lot.
  const big = stageNote({ title: "Head of Product", level: "director" }, profile(["Head of Product"]), [raise(BIG_RAISE + 15_000_000)]);
  assert.equal(big.above, false);
  assert.equal(big.big, true);
  assert.match(big.text, /The company raised \$65M on 2026-10-01\. A company that size often hires someone who held the title at a similar size\. If you held the title at a smaller company, ask about the scope first/);
  assert.equal(stageNote({ title: "Head of Product", level: "director" }, profile(["Head of Product"]), [raise(20_000_000)]), null, "a small raise");
  assert.equal(stageNote({ title: "Senior PM", level: "senior" }, profile(["Senior PM"]), [raise(500_000_000)]), null, "only director and VP roles");
  // No titles: no step-up note.
  assert.equal(stageNote({ title: "VP Product", level: "exec" }, profile([])), null);
});

test("a top title held at a small company counts one or two levels down", () => {
  const cpo = (size) => ({ experience: { years: 20, recent_titles: ["Chief Product Officer", "Head of Product"], ...(size ? { top_title_size: size } : {}) } });
  assert.equal(pastTop(cpo()), "exec");
  assert.equal(pastTop(cpo(500)), "exec");
  assert.equal(pastTop(cpo(150)), "director");
  assert.equal(pastTop(cpo(12)), "lead");
  assert.equal(pastTop({ experience: { years: 9, recent_titles: ["Principal Product Manager"], top_title_size: 8 } }), "mid");
  // Without the size, a chief product officer sees no note on a head of product role. With 12 people, the note names the size.
  assert.equal(stageNote({ title: "Head of Product", level: "director" }, cpo()), null);
  const note = stageNote({ title: "Head of Product", level: "director" }, cpo(12));
  assert.equal(note.above, true);
  assert.match(note.text, /^This director or head of role is above the level your top title reads as \(lead or manager\), because you held it at a company of 12 people\. Ask about the scope/);
  // A senior or principal role stays quiet: it is one step or less.
  assert.equal(stageNote({ title: "Principal Product Manager", level: "staff" }, cpo(12)), null);
  assert.equal(stageNote({ title: "Head of Product", level: "director" }, cpo(150)), null);
  assert.ok(stageNote({ title: "VP of Product", level: "exec" }, cpo(150)).above);
});
