// Phase 5: hiring fit, search length and the "work like yours" warning. No network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { roleFit, companyHiring, hiringLine, searchFactor, searchDefaults, needsYou, soonForYou, bestFitOrder, loweredCount, yourRoles, workLikeYours, workLikeYoursText, yearAgo } from "../web/fit.js";
import { matchCompany, matchAll } from "../web/match.js";
import { SIGNALS } from "../web/mission.js";
import { emptyProfile } from "../web/profile.js";
import { rolesSection, historyTable } from "../web/company.js";

const TODAY = new Date("2026-12-25T12:00:00Z");

function profile(want = {}, extra = {}) {
  const p = emptyProfile(TODAY);
  p.want = { titles: ["Staff Engineer", "Senior Software Engineer"], functions: ["engineering"], levels: ["senior", "staff"], remote: "ok", locations: ["New York"], ...want };
  p.skills = [{ name: "Kafka", level: "strong" }, { name: "Go", level: "expert" }];
  return { ...p, ...extra };
}
const role = (id, title, extra = {}) => ({ id: `greenhouse:acme:${id}`, company_id: "acme", title, function: "engineering", level: "senior", location: "New York, NY", remote: null, pay_min: null, pay_max: null, url: `https://boards.greenhouse.io/acme/jobs/${id}`, first_seen: "2026-12-01", last_seen: "2026-12-24", closed_at: null, ...extra });

test("a role fits on title, place and pay, the same rules as job scout", () => {
  const p = profile();
  assert.equal(roleFit(role(1, "Senior Software Engineer, Payments"), p).state, "fits");
  assert.equal(roleFit(role(2, "Staff Engineer", { location: "Remote, US" }), p).state, "fits", "remote passes when remote is ok");
  assert.equal(roleFit(role(3, "Senior Software Engineer", { location: "London" }), p).state, "no");
  assert.equal(roleFit(role(4, "Senior Software Engineer", { pay_min: 120000, pay_max: 150000 }), { ...p, want: { ...p.want, pay_floor: 180000 } }).why, "Pays below your floor");
  assert.equal(roleFit(role(5, "Senior Software Engineer", { pay_min: 170000, pay_max: 210000 }), { ...p, want: { ...p.want, pay_floor: 180000 } }).state, "fits", "a range that reaches the floor passes");
  assert.equal(roleFit(role(6, "Senior Software Engineer"), { ...p, want: { ...p.want, exclude_titles: ["Software"] } }).state, "no");
  const near = roleFit(role(7, "Senior Backend Developer"), p);
  assert.equal(near.state, "near", "your kind of work at your level, with a title outside your list");
  assert.equal(roleFit(role(8, "Junior Backend Developer", { level: "junior" }), p).state, "no");
  assert.deepEqual(roleFit(role(9, "Senior Software Engineer, Kafka Platform"), p).skills, ["Kafka"]);
  // Remote only: only remote roles pass, wherever they are.
  const remote = profile({ remote: "only", locations: [] });
  assert.equal(roleFit(role(10, "Staff Engineer", { location: "Remote" }), remote).state, "fits");
  assert.equal(roleFit(role(11, "Staff Engineer", { location: "Austin, TX", remote: true }), remote).state, "fits");
  assert.equal(roleFit(role(12, "Staff Engineer", { location: "Austin, TX" }), remote).state, "no");
  // No remote: a remote role passes only in a place you picked.
  const office = profile({ remote: "no" });
  assert.equal(roleFit(role(13, "Staff Engineer", { location: "Remote" }), office).state, "no");
});

test("a role listed for a whole country, with no city, is open to a remote-OK profile", () => {
  const p = profile();
  // Workable lists Faro's roles as "United States" and leaves the remote flag empty.
  assert.equal(roleFit(role(20, "Staff Engineer", { location: "United States" }), p).state, "fits");
  assert.equal(roleFit(role(21, "Staff Engineer", { location: "USA" }), p).state, "fits");
  assert.equal(roleFit(role(22, "Staff Engineer", { location: "Chicago; United States" }), p).state, "fits", "one country-only part is enough");
  assert.equal(roleFit(role(23, "Staff Engineer", { location: "San Diego, United States" }), p).state, "no", "a city is not the whole country");
  assert.equal(roleFit(role(24, "Staff Engineer", { location: "United States", remote: false }), p).state, "no", "the board says on site");
  assert.equal(roleFit(role(25, "Staff Engineer", { location: "United States" }), profile({ remote: "only", locations: [] })).state, "no", "remote only needs the word remote");
  assert.equal(roleFit(role(26, "Staff Engineer", { location: "United States" }), profile({ remote: "no" })).state, "no");
});

test("hiring fit counts open roles that fit and similar roles this year", () => {
  const p = profile();
  const open = [role(1, "Senior Software Engineer"), role(2, "Senior Backend Developer"), role(3, "Account Executive", { function: "other", level: "mid" })];
  const history = [{ function: "engineering", level: "senior", n: 4 }, { function: "engineering", level: "staff", n: 1 }, { function: "other", level: "mid", n: 9 }];
  const h = companyHiring(open, history, p);
  assert.equal(h.open, 3);
  assert.deepEqual(h.fits.map((r) => r.id), ["greenhouse:acme:1"]);
  assert.deepEqual(h.near.map((r) => r.id), ["greenhouse:acme:2"]);
  assert.equal(h.similar, 5);
  assert.equal(hiringLine(h), "1 open role fits, 5 similar roles this year");
  const none = companyHiring([], history, p);
  assert.equal(hiringLine(none), "No open role now, 5 similar roles this year");
  assert.ok(h.rank > none.rank);
  assert.equal(yearAgo(TODAY), "2025-12-25");
});

test("the company page lists fitting roles, keeps a company with no open role, and says when hiring data is offline", () => {
  const p = profile();
  const html = rolesSection({ roles: [role(1, "Senior Software Engineer")], history: [{ function: "engineering", level: "senior", n: 3 }] }, p);
  assert.match(html, /Open roles that fit/);
  assert.match(html, /href="https:\/\/boards\.greenhouse\.io\/acme\/jobs\/1"/);
  assert.match(html, /Check my resume against this role/);
  assert.match(html, /never sent/);
  const empty = rolesSection({ roles: [], history: [] }, p);
  assert.match(empty, /No open role now/);
  assert.match(empty, /No roles seen in the last 12 months/);
  assert.match(rolesSection({ offline: true }, p), /Hiring data is offline/);
  assert.match(rolesSection({ roles: [role(1, "Senior Software Engineer")], history: [] }, null), /Add a profile/);
  assert.match(historyTable([{ function: "engineering", level: "senior", n: 3 }, { function: "design", level: "staff", n: 1 }]), /<th scope="row">engineering<\/th><td>3<\/td><td><\/td>/);
});

// A mission that weighs only the given signals.
function missionOf(weights, stances) {
  return { format: "lodelock-mission/1", weights: { ...Object.fromEntries(SIGNALS.map((k) => [k, 0])), ...weights }, stances, dealbreakers: [] };
}
const company = {
  id: "acme", name: "Acme", country: "US", last_reviewed: "2026-12-01",
  signals: {
    layoffs: { status: "verified", events: [], sources: [{ kind: "primary", title: "WARN search", publisher: "State", accessed: "2026-12-01" }] },
    b_corp: { status: "verified", tags: ["former"], sources: [{ kind: "primary", title: "B Lab", publisher: "B Lab", accessed: "2026-12-01" }] },
  },
};

test("a short search counts mission weights of 1 and 2 for less, and never weight 3", () => {
  const m = missionOf({ layoffs: 3, b_corp: 1 }, { layoffs: "avoid", b_corp: "want" });
  assert.equal(matchCompany(company, m, TODAY).score, 50);
  const short = matchCompany(company, m, TODAY, { factor: searchFactor(1) });
  assert.equal(short.score, 71, "b_corp, weight 1, counts at half");
  assert.equal(short.fullScore, 50, "the card also shows the score at full weights");
  assert.equal(matchCompany(company, m, TODAY, { factor: searchFactor(3) }).score, 60);
  // Only weight 3 signals: nothing drops.
  const strict = missionOf({ layoffs: 3, b_corp: 3 }, { layoffs: "avoid", b_corp: "want" });
  assert.equal(matchCompany(company, strict, TODAY, { factor: 0.5 }).score, matchCompany(company, strict, TODAY).score);
  // Dealbreakers never drop.
  const deal = { ...m, dealbreakers: ["too_little_public"] };
  const silent = Object.fromEntries(["legal_purpose", "ownership", "mission_guardian", "founder_control", "governance_fortress", "mission_drive"].map((k) => [k, { status: "unknown" }]));
  const quiet = { ...company, signals: { ...silent, ...company.signals } };
  assert.equal(matchAll(deal, { companies: [quiet] }, TODAY, { factor: 0.5 }).ruledOut.length, 1);
  assert.equal(loweredCount(m, 1), 1);
  assert.equal(loweredCount(m, 6), 0);
  assert.deepEqual([1, 3, 6, 12].map(searchFactor), [0.5, 0.75, 1, 1]);
  assert.deepEqual(searchDefaults(1), { sort: "hiring", openOnly: false });
  assert.deepEqual(searchDefaults(3), { sort: "best", openOnly: false });
  assert.deepEqual(searchDefaults(12), { sort: "best", openOnly: false });
});

test("best fit puts mission fit plus hiring for your work first, with or without an open role", () => {
  const h = (fits, similar) => ({ fits: Array(fits).fill({}), near: [], similar, rank: fits * 1000 + similar });
  const list = [
    { name: "High governance, no hiring", score: 30, hiring: h(0, 0) },
    { name: "Both, past hiring only", score: 10, hiring: h(0, 4) },
    { name: "Both, open role", score: 5, hiring: h(1, 0) },
    { name: "Hiring, poor mission", score: -5, hiring: h(2, 9) },
  ];
  assert.equal(needsYou(h(0, 0)), false);
  assert.equal(needsYou(h(0, 1)), true);
  assert.equal(needsYou(null), false);
  // Likely to hire for roles that fit soon: a sign that is not weak, and a need for your work.
  assert.equal(soonForYou({ soon: [{ kind: "raise" }], hiring: h(0, 1) }), true);
  assert.equal(soonForYou({ soon: [{ kind: "raise" }], hiring: h(0, 0) }), false, "no roles like yours");
  assert.equal(soonForYou({ soon: [{ kind: "raise", weak: true }], hiring: h(1, 0) }), false, "a weak sign only");
  assert.equal(soonForYou({ soon: [], hiring: h(1, 0) }), false);
  assert.deepEqual([...list].sort(bestFitOrder).map((m) => m.name), [
    "Both, past hiring only", "Both, open role", "High governance, no hiring", "Hiring, poor mission",
  ]);
});

test("work like yours warns when a replaced role matches the person's work, and leaves the score alone", () => {
  const replacer = { ...company, signals: { ...company.signals, automation_stance: {
    status: "claimed",
    inside: { tags: ["ai_first_policy"], replaces: ["software_engineering", "customer_support"] },
    product: { tags: ["replaces_roles"], replaces: ["writing"] },
    sources: [{ kind: "secondary", title: "Press", publisher: "Press", accessed: "2026-12-01" }],
  } } };
  const eng = profile();
  assert.ok(yourRoles(eng).has("software_engineering"));
  const hits = workLikeYours(replacer, eng);
  assert.deepEqual(hits.map((h) => [h.role, h.place]), [["software_engineering", "inside"]]);
  assert.match(workLikeYoursText(hits), /replaces its own staff in software engineering/);
  const writer = profile({ titles: ["Technical Writer"], functions: ["other"] });
  assert.deepEqual(workLikeYours(replacer, writer).map((h) => [h.role, h.place]), [["writing", "product"]]);
  assert.deepEqual(workLikeYours(replacer, profile({ titles: ["Product Designer"], functions: ["design"] })), []);
  assert.deepEqual(workLikeYours(company, eng), [], "no automation evidence, no warning");
});
