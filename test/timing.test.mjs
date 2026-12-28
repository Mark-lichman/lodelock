// Timing and the hiring manager (phase 2 of docs/plan-interview-strategy.md): role age, "New this week",
// the manager's title from the posting, and the ask-first step. The board, the roles and the postings are made up.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { makeD1 } from "./helpers/d1.mjs";
import { putCompany, listRoles } from "../worker/db/store.js";
import { getPosting } from "../worker/roles.js";
import { ageDays, isNew, ageText, reportsTo, managerStep, managerFallback, managerSearchUrl, recordAsk, askedOn, openAlertHtml, NEW_DAYS } from "../web/timing.js";
import { rolesSection } from "../web/company.js";
import { emptyProfile } from "../web/profile.js";
import { addApplied, openRoleAlert } from "../web/tracker.js";
import { longPlan, fullMarkdown } from "../web/attention.js";
import { buildMission, readSitMap, DEMO_SIT } from "../web/mission.js";
import { buildRegistry } from "../scripts/build-registry.mjs";

const NOW = new Date("2026-12-25T10:00:00Z");
const ajv = new Ajv2020({ strict: true, allErrors: true });
addFormats(ajv);
const validPlan = ajv.compile(JSON.parse(readFileSync(new URL("../schema/plan.schema.json", import.meta.url), "utf8")));

const POSTING = "<p>Acme is hiring a Senior Product Manager for the claims team. This role reports to the VP of Product, and works closely with design.</p><ul><li>SQL</li></ul>";
function fakeBoard(seen = []) {
  return async (url) => {
    seen.push(url);
    const one = /greenhouse\.io\/v1\/boards\/acme\/jobs\/(\d+)$/.exec(url);
    if (one) return Response.json({ id: Number(one[1]), content: POSTING.replace(/</g, "&lt;").replace(/>/g, "&gt;") });
    return new Response("nope", { status: 404 });
  };
}
async function seed() {
  const db = makeD1();
  await putCompany(db, { id: "acme", name: "Acme", country: "US", website: "https://acme.example", last_reviewed: "2026-12-01", signals: {} }, { writer: "import", at: NOW.toISOString() });
  const row = (id, title, fn, level, firstSeen) => db.prepare(`INSERT INTO roles (id, company_id, title, function, level, location, remote, pay_min, pay_max, url, first_seen, last_seen, closed_at)
    VALUES (?, 'acme', ?, ?, ?, 'New York', NULL, NULL, NULL, ?, ?, '2026-12-24', NULL)`).bind(`greenhouse:acme:${id}`, title, fn, level, `https://boards.greenhouse.io/acme/jobs/${id}`, firstSeen);
  await db.batch([
    db.prepare("INSERT INTO boards (company_id, ats, board, last_ok) VALUES ('acme', 'greenhouse', 'acme', '2026-12-20')"),
    row(103, "Senior Product Manager, Claims", "product", "senior", "2026-12-23"),
    row(104, "Product Manager, Billing", "product", "mid", "2026-11-01"),
  ]);
  return db;
}
function profile() {
  const p = emptyProfile(NOW);
  p.want = { titles: ["Product Manager", "Senior Product Manager"], functions: ["product"], levels: ["mid", "senior"], remote: "ok" };
  p.experience = { years: 10, recent_titles: ["Senior Product Manager"] };
  return p;
}

test("a role's age counts whole days from first_seen, and the first 7 days are new", () => {
  assert.equal(ageDays({ first_seen: "2026-12-23" }, NOW), 2);
  assert.equal(ageDays({ first_seen: "2026-12-25" }, NOW), 0);
  assert.equal(ageDays({ first_seen: null }, NOW), null);
  assert.equal(ageDays({ first_seen: "soon" }, NOW), null);
  assert.ok(isNew({ first_seen: "2026-12-18" }, NOW), `${NEW_DAYS} days is still new`);
  assert.ok(!isNew({ first_seen: "2026-12-17" }, NOW));
  assert.equal(ageText({ first_seen: "2026-12-23" }, NOW), "New this week, posted 2 days ago");
  assert.equal(ageText({ first_seen: "2026-12-24" }, NOW), "New this week, posted 1 day ago");
  assert.equal(ageText({ first_seen: "2026-12-25" }, NOW), "New this week, posted today");
  assert.equal(ageText({ first_seen: "2026-11-25" }, NOW), "posted 30 days ago");
  assert.equal(ageText({}, NOW), "");
});

test("the manager's title comes from the posting's reports-to line, never a person's name", () => {
  const cases = [
    ["This role reports to the VP of Product, and works closely with design.", "VP of Product"],
    ["You will report directly to our Head of Engineering.", "Head of Engineering"],
    ["Reports To: Director, Clinical Operations\nLocation: Remote", "Director, Clinical Operations"],
    ["Reporting to the Chief Technology Officer, you will lead the platform team.", "Chief Technology Officer"],
    ["You'll report to Jane Doe, our CTO.", "CTO"],
    ["You'll report to Jane Doe.", null],
    ["The engineering manager reports to the VP Engineering on the Growth team.", "VP Engineering"],
    ["We value kindness and report bugs to the team.", null],
    ["No manager named here.", null],
    ["", null],
    ["This role reports to one of our Engineering Managers and base compensation may land between $170,000 and $220,000.", "Engineering Manager"],
    ["The consultant will report to the Manager, Professional Services", "Manager, Professional Services"],
    ["This role reports to the Senior Manager, Professional Services, who also leads the project managers.", "Senior Manager, Professional Services"],
    ["This role reports to the Chief Product Officer and base compensation for this role may land between $200,000-$250,000", "Chief Product Officer"],
    ["Reporting to the VP, Care Innovation, the Principal Product Manager, Network & Care Quality will shape how we deliver care.", "VP, Care Innovation"],
  ];
  for (const [text, want] of cases) assert.equal(reportsTo(text), want, text);
});

test("a role from a test board shows its age, its manager's title and the ask-first step", async () => {
  const db = await seed();
  const seen = [];
  const posting = await getPosting(db, "greenhouse:acme:103", { fetchFn: fakeBoard(seen), now: NOW });
  assert.equal(posting.status, 200);
  assert.equal(reportsTo(posting.data.text), "VP of Product");
  assert.deepEqual(seen, ["https://boards-api.greenhouse.io/v1/boards/acme/jobs/103"], "only the role's own posting is read");
  const roles = await listRoles(db, { company: "acme", open: true });
  const html = rolesSection({ roles, history: [] }, profile(), { id: "acme", today: NOW });
  const item = html.slice(html.indexOf('data-role="greenhouse:acme:103"'), html.indexOf('data-role="greenhouse:acme:104"'));
  assert.match(item, /<span class="new">New this week, posted 2 days ago<\/span>/);
  assert.match(item, /<b>Ask first:<\/b> ask someone you know at the company for a referral, then apply/);
  assert.match(item, /href="plan.html\?company=acme"/);
  assert.match(item, /class="btn ghost mgr-btn" data-role="greenhouse:acme:103"/);
  // The older role shows its age as plain text, with no new mark.
  const older = html.slice(html.indexOf('data-role="greenhouse:acme:104"'));
  assert.match(older, /posted 54 days ago/);
  assert.doesNotMatch(older.slice(0, older.indexOf("</li>")), /class="new"/);
});

test("the manager step gives a title, a search link and a note that cites a story, never a name", () => {
  const story = { title: "Claims rebuild", customer: "Two county clinics", number: "Denials fell from 12% to 4%" };
  const step = managerStep({ company: "Acme", role: { id: "greenhouse:acme:103", title: "Senior Product Manager, Claims" }, title: "VP of Product", story, today: NOW });
  assert.equal(step.title, "VP of Product");
  assert.equal(step.search_url, managerSearchUrl("Acme", "VP of Product"));
  assert.match(step.search_url, /^https:\/\/www\.linkedin\.com\/search\/results\/people\/\?keywords=Acme%20VP%20of%20Product$/);
  assert.match(step.draft_message, /^I saw the Senior Product Manager, Claims role, which reports to the VP of Product\. It matches work I did\. One example: Claims rebuild/);
  assert.equal(step.story, "Claims rebuild");
  assert.equal(step.found_on, "2026-12-25");
  const none = managerStep({ company: "Acme", role: { title: "PM" }, title: "Head of Product", today: NOW });
  assert.match(none.draft_message, /<one specific piece of your work>/);
  assert.equal(none.story, undefined);
  assert.deepEqual(managerFallback("Acme", { role: "Product lead" }), { title: "Product lead", search_url: managerSearchUrl("Acme", "Product lead"), guessed: true });
});

test("the plan file keeps the manager step and the referral asks, and the Markdown shows the manager", () => {
  const registry = JSON.parse(buildRegistry());
  const company = registry.companies[0];
  const mission = buildMission({ map: readSitMap(DEMO_SIT), chosen: [0], answers: {}, today: NOW });
  let plan = longPlan({ mission, company, today: NOW });
  plan.manager = managerStep({ company: company.name, role: { id: "r1", title: "Product Manager" }, title: "VP of Product", today: NOW });
  plan = recordAsk(plan, { title: "Product Manager", url: "https://x.example/1" }, NOW);
  assert.ok(validPlan(plan), JSON.stringify(validPlan.errors));
  plan.manager = managerFallback(company.name, plan.target);
  assert.ok(validPlan(plan), JSON.stringify(validPlan.errors));
  assert.match(fullMarkdown(plan), /### The hiring manager\n\nNo posting names a manager yet\. Search for the /);
});

test("ask first: the tracker alert lists the newest role first, records the ask, and the application keeps its date", async () => {
  const db = await seed();
  const roles = await listRoles(db, { company: "acme", open: true });
  const plan = { on_open: { action: "Ask for a referral.", why: "x", draft_message: "The team just posted <role title>." }, target: { role_ids: [] }, touchpoints: [] };
  const hits = openRoleAlert(plan, roles, profile());
  assert.equal(hits[0].title, "Senior Product Manager, Claims", "the new role leads");
  const html = openAlertHtml(plan, hits, NOW);
  assert.match(html, /Ask for a referral first, then apply/);
  assert.match(html, /New this week, posted 2 days ago/);
  assert.match(html, /<b>Ask first\.<\/b>.*data-act="asked" data-title="Senior Product Manager, Claims"/);
  assert.ok(html.indexOf("Ask first") < html.indexOf(">apply</a>"), "the ask comes before the apply link");
  const asked = recordAsk(plan, { title: "Senior Product Manager, Claims", url: "javascript:alert(1)" }, NOW);
  assert.equal(askedOn(asked, "senior product manager claims"), "2026-12-25");
  assert.equal(asked.referrals[0].url, undefined, "only web links are kept");
  assert.match(openAlertHtml(asked, hits, NOW), /Asked for a referral on 2026-12-25\..*Apply<\/a> now, and name the person who referred you/s);
  assert.equal(recordAsk(asked, { title: "Senior Product Manager, Claims" }, NOW).referrals.length, 1, "one entry per role");
  const applied = addApplied(asked, { title: "Senior Product Manager, Claims", on: new Date("2026-12-27T12:00:00Z"), channel: "referral", manager_contacted: true });
  assert.equal(applied.applied[0].referral_asked_at, "2026-12-25");
  assert.equal(applied.applied[0].manager_contacted_at, "2026-12-27");
  const cold = addApplied(asked, { title: "Product Manager, Billing", on: NOW });
  assert.equal(cold.applied[0].referral_asked_at, undefined);
  assert.equal(cold.applied[0].manager_contacted_at, undefined);
});
