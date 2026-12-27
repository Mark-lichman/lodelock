// The channel record: how each application reached the company, and the "What works for you" panel.
import { test } from "node:test";
import assert from "node:assert/strict";
import { scoutChannel, reachedInterview, mergeRoles, whatWorks, rateText, MIN_GROUP } from "../web/channels.js";
import { readScoutApplied } from "../web/applied.js";
import { addApplied } from "../web/tracker.js";

test("job scout's how-found words name the channel, and a person wins over a board", () => {
  assert.equal(scoutChannel("scout"), "cold");
  assert.equal(scoutChannel("sheet"), "cold");
  assert.equal(scoutChannel("LinkedIn Easy Apply"), "cold");
  assert.equal(scoutChannel("IPM Inner Circle"), "cold");
  assert.equal(scoutChannel("Paraform"), "recruiter");
  assert.equal(scoutChannel("Gmail (inbound Ashby outreach)"), "inbound");
  assert.equal(scoutChannel("scout", "INTERVIEW 2026-10-30 (Paraform, recruiter J)"), "recruiter", "the status text counts too");
  assert.equal(scoutChannel("referred by a former manager"), "referral");
  assert.equal(scoutChannel("Gmail (inbound Ashby outreach)", "INTERVIEW: recruiter screen 2026-11-20"), "inbound", "a recruiter screen is an interview step, not the channel");
  assert.equal(scoutChannel("scout", "REJECTED after recruiter screen"), "cold");
  assert.equal(scoutChannel("Gmail backfill"), "unknown", "a record of where it was logged is not a channel");
  assert.equal(scoutChannel("not scout"), "unknown");
  assert.equal(scoutChannel("Mark"), "unknown");
});

test("a role that interviewed and then got a rejection still reached an interview", () => {
  assert.equal(reachedInterview("INTERVIEWED 2026-09-25, REJECTED 2026-10-09"), true);
  assert.equal(reachedInterview("REJECTED 2026-11-12 (after recruiter screen)"), true);
  assert.equal(reachedInterview("SKIPPED (Mark interviewing for Payor Agents)"), false);
  assert.equal(reachedInterview("Rejected"), false);
  assert.equal(reachedInterview("pending"), false);
});

const LOG = `2026-10-01 | Acme Health | Director, Product | pending | scout
2026-10-20 | Acme Health | Director, Product | Rejected | Gmail backfill
2026-10-02 | Beta | Senior Product Manager | INTERVIEW recruiter screen 2026-10-26 | Paraform
2026-10-03 | Gamma, Inc. | Head of Product | Active | not scout
2026-10-04 | Delta | Staff PM | SKIPPED by Mark | scout
`;

test("job scout's status lines for one role merge into one application", () => {
  const roles = mergeRoles(readScoutApplied(LOG));
  assert.equal(roles.length, 4);
  const acme = roles.find((r) => r.company === "Acme Health");
  assert.deepEqual([acme.channel, acme.status, acme.interviewed], ["cold", "rejected", false], "the first known channel and the newest status");
  assert.equal(roles.find((r) => r.company === "Delta").skipped, true);
  const fixed = mergeRoles(readScoutApplied(LOG), { "gamma|head of product": "referral" });
  assert.equal(fixed.find((r) => r.company === "Gamma, Inc.").channel, "referral", "a channel set by hand wins");
});

test("the panel counts applications and interviews by channel, level and age, and holds back small groups", () => {
  const w = whatWorks(readScoutApplied(LOG));
  assert.deepEqual([w.roles, w.companies, w.interviews], [3, 3, 1], "the skipped role is not an application");
  assert.deepEqual(w.channel.map((g) => [g.key, g.apps, g.interviews, g.rate]), [["cold", 1, 0, null], ["recruiter", 1, 1, null], ["unknown", 1, 0, null]]);
  assert.equal(w.unknown.length, 1);
  assert.equal(rateText(w.channel[1]), "1 of 1, too few to compare");
  const many = Array.from({ length: MIN_GROUP }, (_, i) => `2026-11-${String(i + 1).padStart(2, "0")} | Co${i} | Senior PM | ${i < 3 ? "INTERVIEW" : "Rejected"} | scout`).join("\n");
  const big = whatWorks(readScoutApplied(many));
  assert.equal(big.channel[0].rate, 0.3);
  assert.equal(rateText(big.channel[0]), "3 of 10 (30%)");
  assert.deepEqual(big.level.map((g) => g.key), ["senior"]);
  assert.deepEqual(big.age.map((g) => g.key), ["unknown"]);
});

test("a recorded application keeps its channel, the role's age and the resume version, and refuses bad values", () => {
  let p = { applied: [] };
  p = addApplied(p, { title: "Director, Product", channel: "referral", days_posted: "3", resume_version: "Healthcare lead v2", on: new Date("2027-01-05T00:00:00Z") });
  p = addApplied(p, { title: "PM", channel: "friend", days_posted: "-4", on: new Date("2027-01-06T00:00:00Z") });
  assert.deepEqual(p.applied[0], { date: "2027-01-05", title: "Director, Product", url: "", status: "applied", channel: "referral", days_posted: 3, resume_version: "Healthcare lead v2" });
  assert.deepEqual(p.applied[1], { date: "2027-01-06", title: "PM", url: "", status: "applied", channel: "unknown" });
  const w = whatWorks(p.applied.map((a) => ({ ...a, company: "Plan Co" })));
  assert.deepEqual(w.age.map((g) => g.key), ["week", "unknown"]);
});
