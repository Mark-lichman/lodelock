// Phase 7: the tracker. Touchpoints, calendar file, applied list and the tracker file. No network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { buildMission, readSitMap, DEMO_SIT } from "../web/mission.js";
import { emptyProfile } from "../web/profile.js";
import { buildRegistry } from "../scripts/build-registry.mjs";
import { longPlan, asksSpaced } from "../web/attention.js";
import { trackerRows, markDone, skip, undo, pushWeek, setNotes, addApplied, appliedCsv, toIcs, trackerFile, readTracker, openRoleAlert, TRACKER_FORMAT } from "../web/tracker.js";

const TODAY = new Date("2026-12-25T12:00:00Z");
const registry = JSON.parse(buildRegistry());
const mission = buildMission({ map: readSitMap(DEMO_SIT), chosen: [0], answers: { hard_year: ["keep_everyone"] }, today: TODAY });
const ajv = new Ajv2020({ strict: true, allErrors: true });
addFormats(ajv);
const validPlan = ajv.compile(JSON.parse(readFileSync(new URL("../schema/plan.schema.json", import.meta.url), "utf8")));

function planFor(id, months = 6) {
  const p = emptyProfile(TODAY);
  p.want = { titles: ["Engineering Manager"], functions: ["engineering"], levels: ["lead"], remote: "ok" };
  p.search.months = months;
  return longPlan({ mission, company: registry.companies.find((c) => c.id === id), profile: p, today: TODAY });
}

test("a step marked done moves the next one up, and the row shows when it is due", () => {
  let plan = planFor("patagonia", 3);
  const plans = { patagonia: plan };
  let [row] = trackerRows(plans, TODAY);
  assert.equal(row.next.id, "t1");
  assert.equal(row.when, "later", "the first window starts tomorrow");
  plan = markDone(plan, "t1", { on: new Date("2026-12-30T00:00:00Z"), note: "Read four posts on supply chain repair." });
  [row] = trackerRows({ patagonia: plan }, new Date("2026-12-30T00:00:00Z"));
  assert.equal(row.next.id, "t2");
  assert.equal(row.done[0].done_on, "2026-12-30");
  assert.equal(row.done[0].note, "Read four posts on supply chain repair.");
  assert.ok(validPlan(plan), JSON.stringify(validPlan.errors));
  // Late once the window has passed.
  [row] = trackerRows({ patagonia: plan }, new Date("2027-03-01T00:00:00Z"));
  assert.equal(row.when, "late");
  // Skip and undo.
  plan = skip(plan, "t2");
  assert.equal(trackerRows({ patagonia: plan }, TODAY)[0].next.id, "t3");
  plan = undo(plan, "t2");
  assert.equal(trackerRows({ patagonia: plan }, TODAY)[0].next.id, "t2");
  plan = undo(plan, "t1");
  assert.equal(plan.touchpoints[0].done_on, undefined);
});

test("push a week moves the step and every later step still to do, so asks stay 90 days apart", () => {
  let plan = planFor("patagonia", 12);
  plan = markDone(plan, "t1", { on: TODAY });
  const before = plan.touchpoints.map((t) => t.window.start);
  plan = pushWeek(plan, "t3");
  const after = plan.touchpoints.map((t) => t.window.start);
  assert.equal(after[0], before[0], "a done step stays");
  assert.equal(after[1], before[1], "an earlier step stays");
  for (let i = 2; i < after.length; i++) assert.equal((new Date(after[i]) - new Date(before[i])) / 86400_000, 7);
  assert.ok(asksSpaced(plan.touchpoints));
  assert.ok(validPlan(plan), JSON.stringify(validPlan.errors));
});

test("the calendar file has one all-day event per step still to do, escaped and folded", () => {
  let plan = planFor("patagonia", 6);
  plan = markDone(plan, "t1", { on: TODAY });
  const ics = toIcs({ patagonia: plan, duolingo: planFor("duolingo", 1) }, { today: TODAY });
  assert.ok(ics.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n"));
  assert.ok(ics.endsWith("END:VCALENDAR\r\n"));
  assert.equal((ics.match(/BEGIN:VEVENT/g) ?? []).length, 8 + 4);
  assert.doesNotMatch(ics, /UID:patagonia-t1-/, "a done step is not in the calendar");
  const t2 = plan.touchpoints[1];
  assert.match(ics, new RegExp(`DTSTART;VALUE=DATE:${t2.window.start.replace(/-/g, "")}`));
  const endPlusOne = new Date(new Date(`${t2.window.end}T00:00:00Z`).getTime() + 86400_000).toISOString().slice(0, 10).replace(/-/g, "");
  assert.match(ics, new RegExp(`DTEND;VALUE=DATE:${endPlusOne}`), "an all-day end date is the day after");
  for (const line of ics.split("\r\n")) assert.ok(new TextEncoder().encode(line).length <= 75, `folded: ${line}`);
  const unfolded = ics.replace(/\r\n /g, "");
  assert.match(unfolded, /SUMMARY:Engage: Patagonia/);
  assert.match(unfolded, /DESCRIPTION:.*\\nWhy: /, "newlines are escaped");
  assert.doesNotMatch(unfolded.split("\r\n").filter((l) => l.startsWith("DESCRIPTION:")).join(""), /[^\\][,;]/, "commas and semicolons are escaped");
  const one = toIcs({ patagonia: plan, duolingo: planFor("duolingo", 1) }, { today: TODAY, ids: ["duolingo"] });
  assert.equal((one.match(/BEGIN:VEVENT/g) ?? []).length, 4);
});

test("the referral step is due when an open role fits, and never for a closed one", () => {
  const plan = planFor("patagonia", 3);
  const p = emptyProfile(TODAY);
  p.want = { titles: ["Engineering Manager"], functions: ["engineering"], levels: ["lead"], remote: "ok" };
  const roles = [
    { id: "a", title: "Engineering Manager, Platform", function: "engineering", level: "lead" },
    { id: "b", title: "Engineering Manager, Data", function: "engineering", level: "lead", closed_at: "2026-12-01" },
    { id: "c", title: "Store Associate", function: "other", level: "ic" },
  ];
  assert.deepEqual(openRoleAlert(plan, roles, p).map((r) => r.id), ["a"]);
  assert.deepEqual(openRoleAlert({ ...plan, target: { ...plan.target, role_ids: ["c"] } }, roles, null).map((r) => r.id), ["c"], "without a profile, the target's roles count");
  const { on_open, ...old } = plan;
  assert.deepEqual(openRoleAlert(old, roles, p), [], "an old plan has no referral step");
});

test("the applied list exports in job scout's applied.csv format", () => {
  let a = planFor("patagonia");
  a = addApplied(a, { title: "Engineering Manager, Supply Chain", url: "https://boards.greenhouse.io/patagonia/jobs/1", on: new Date("2027-01-05T00:00:00Z") });
  a = addApplied(a, { title: 'Staff Engineer, "Worn Wear"', status: "interview", on: new Date("2027-01-02T00:00:00Z") });
  a = addApplied(a, { title: "  ", on: TODAY });
  let b = planFor("duolingo");
  b = addApplied(b, { title: "Engineering Manager, Growth", url: "javascript:alert(1)", status: "nonsense", on: new Date("2027-01-03T00:00:00Z") });
  assert.equal(a.applied.length, 2, "an empty title is not recorded");
  assert.ok(validPlan(a) && validPlan(b), JSON.stringify(validPlan.errors));
  const csv = appliedCsv({ patagonia: a, duolingo: b });
  assert.equal(csv, [
    "date,company,title,url,status",
    '2027-01-02,Patagonia,"Staff Engineer, ""Worn Wear""",,interview',
    "2027-01-03,Duolingo,\"Engineering Manager, Growth\",,applied",
    "2027-01-05,Patagonia,\"Engineering Manager, Supply Chain\",https://boards.greenhouse.io/patagonia/jobs/1,applied",
  ].join("\r\n") + "\r\n");
});

test("notes stay with the plan, and the tracker file round-trips and keeps the newer copy", () => {
  let plan = setNotes(planFor("patagonia"), "Met two people from the repair team at a meetup.");
  assert.equal(plan.notes, "Met two people from the repair team at a meetup.");
  assert.equal(setNotes(plan, "  ").notes, undefined);
  plan = markDone(plan, "t1", { on: TODAY });
  const file = trackerFile({ patagonia: plan, junk: { format: "lodelock-plan/1" } }, TODAY);
  assert.equal(file.format, TRACKER_FORMAT);
  assert.deepEqual(Object.keys(file.plans), ["patagonia"]);
  const back = readTracker(JSON.parse(JSON.stringify(file)), {});
  assert.deepEqual(back.plans.patagonia, plan);
  // A copy with less progress does not overwrite this browser's copy.
  const older = readTracker(trackerFile({ patagonia: planFor("patagonia") }, TODAY), { patagonia: plan });
  assert.equal(older.plans.patagonia.touchpoints[0].state, "done");
  assert.match(readTracker({ format: "other" }).error, /not a Lodelock tracker file/);
  assert.match(readTracker({ format: TRACKER_FORMAT, plans: {} }).error, /no plans/);
});
