// Growth signals: name matching, the SEC and USAspending parsers, the card lines, and the API routes. No network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { makeD1 } from "./helpers/d1.mjs";
import { putCompany } from "../worker/db/store.js";
import { handleApi } from "../worker/api.js";
import { normName, nameMatch, formDFilings, formDAmount, formDEvent, contractEvents, contractRequest, MIN_CONTRACT } from "../scripts/growth/sources.mjs";
import { growthEventError, growthIndex, soonSigns, pace, money } from "../web/growth.js";

const TODAY = new Date("2026-12-26T12:00:00Z");

test("names match after legal endings go, and a one-word name is only a name match", () => {
  assert.equal(normName("Pair Team, Inc."), "pair team");
  assert.equal(normName("ANTHROPIC, PBC"), "anthropic");
  assert.equal(normName("The Acme Company, LLC"), "acme");
  assert.equal(normName("Ben & Jerry's Homemade, Inc."), "ben and jerry s homemade");
  assert.equal(normName("Acme Corp d/b/a Acme Health"), "acme");
  assert.equal(nameMatch("Pair Team", "PAIR TEAM INC"), "exact");
  assert.equal(nameMatch("Anthropic", "Anthropic, PBC"), "name_only");
  assert.equal(nameMatch("Pair Team", "Pair Team Fund I LP"), null);
  assert.equal(nameMatch("Trellis", "Trellis Company"), "name_only");
  assert.equal(nameMatch("", "Inc"), null);
});

const search = { hits: { hits: [
  { _id: "0001234567-26-000001:primary_doc.xml", _source: { form: "D", adsh: "0001234567-26-000001", ciks: ["0001234567"], file_date: "2026-11-02", display_names: ["Pair Team, Inc.  (CIK 0001234567)"] } },
  { _id: "0001234567-26-000001:primary_doc.xml", _source: { form: "D", ciks: ["0001234567"], file_date: "2026-11-02", display_names: ["Pair Team, Inc.  (CIK 0001234567)"] } },
  { _id: "0001234567-26-000002:primary_doc.xml", _source: { form: "D/A", adsh: "0001234567-26-000002", ciks: ["0001234567"], file_date: "2026-12-01", display_names: ["Pair Team, Inc.  (CIK 0001234567)"] } },
  { _id: "0009999999-26-000003:primary_doc.xml", _source: { form: "D", adsh: "0009999999-26-000003", ciks: ["0009999999"], file_date: "2026-10-01", display_names: ["Pair Team Ventures Fund I, LP  (CIK 0009999999)", "Pair Team, Inc.  (CIK 0001234567)"] } },
] } };

test("Form D filings keep the company's own filings once, and drop amendments and other issuers", () => {
  const f = formDFilings(search, "Pair Team");
  assert.deepEqual(f.map((x) => x.adsh), ["0001234567-26-000001"]);
  assert.equal(f[0].issuer, "Pair Team, Inc.");
  assert.equal(formDAmount("<offeringSalesAmounts><totalOfferingAmount>50000000</totalOfferingAmount><totalAmountSold>40000000</totalAmountSold></offeringSalesAmounts>"), 40_000_000);
  assert.equal(formDAmount("<totalAmountSold>0</totalAmountSold>"), null);
  assert.equal(formDAmount(""), null);
  const e = formDEvent(f[0], 40_000_000);
  assert.equal(e.id, "sec:0001234567-26-000001");
  assert.equal(e.url, "https://www.sec.gov/Archives/edgar/data/1234567/000123456726000001/0001234567-26-000001-index.htm");
  assert.equal(growthEventError(e), "");
  assert.equal(formDFilings(null, "Pair Team").length, 0);
});

test("contracts keep the company's own awards of at least the minimum since the date", () => {
  const answer = { results: [
    { "Recipient Name": "ANTHROPIC, PBC", "Award Amount": 4842000, "Start Date": "2026-10-26", "Awarding Agency": "Department of Health and Human Services", Description: "ANTHROPIC SI ENTERPRISE WIDE CHAT BRIDGE", generated_internal_id: "CONT_AWD_7571TE27C00002_7571_-NONE-_-NONE-" },
    { "Recipient Name": "THE HERSHEY COMPANY", "Award Amount": 370000, "Start Date": "2026-07-01", "Awarding Agency": "Department of Defense", Description: "8512214123!CANDY,PAN COATED", generated_internal_id: "CONT_AWD_H" },
    { "Recipient Name": "ANTHROPIC, PBC", "Award Amount": MIN_CONTRACT - 1, "Start Date": "2026-10-09", generated_internal_id: "CONT_AWD_SMALL" },
    { "Recipient Name": "ANTHROPIC, PBC", "Award Amount": 900000, "Start Date": "2025-01-01", generated_internal_id: "CONT_AWD_OLD" },
    { "Recipient Name": "ANTHROPIC RESEARCH GROUP LLC", "Award Amount": 900000, "Start Date": "2026-11-01", generated_internal_id: "CONT_AWD_OTHER" },
  ] };
  const ev = contractEvents(answer, "Anthropic", "2026-06-01");
  assert.equal(ev.length, 1);
  assert.equal(ev[0].title, "Department of Health and Human Services: Anthropic si enterprise wide chat bridge");
  assert.equal(ev[0].match, "name_only");
  assert.equal(ev[0].url, "https://www.usaspending.gov/award/CONT_AWD_7571TE27C00002_7571_-NONE-_-NONE-");
  assert.equal(growthEventError(ev[0]), "");
  assert.equal(contractEvents(answer, "Hershey", "2026-06-01")[0].title, "Department of Defense: Candy,pan coated");
  assert.deepEqual(contractRequest("Anthropic", "2026-06-01", TODAY).filters.time_period, [{ start_date: "2026-06-01", end_date: "2026-12-26" }]);
});

test("the card lists recent raises and contracts, and a faster pace of new roles", () => {
  assert.deepEqual(pace({ last30: 12, prior90: 12, watched: 1 }), { last30: 12, perMonth: 4, up: true });
  assert.equal(pace({ last30: 12, prior90: 12, watched: 0 }).up, false, "a board read only recently shows mostly new roles");
  assert.equal(pace({ last30: 2, prior90: 0, watched: 1 }).up, false);
  assert.equal(pace({ last30: 6, prior90: 30, watched: 1 }).up, false);
  assert.equal(money(4_842_000), "$4.8M");
  assert.equal(money(585_000), "$585K");
  const g = growthIndex({
    growth: [
      { company_id: "pair", kind: "raise", date: "2026-11-02", amount: 40_000_000, title: "Form D filed by Pair Team, Inc.", url: "https://www.sec.gov/x", source: "SEC Form D", match: "exact" },
      { company_id: "pair", kind: "contract", date: "2026-10-26", amount: 4_842_000, title: "HHS: Chat bridge", url: "https://www.usaspending.gov/award/A", source: "USAspending.gov", match: "exact" },
      { company_id: "pair", kind: "contract", date: "2026-10-09", amount: 200_000, title: "Smithsonian: Licenses", url: "https://www.usaspending.gov/award/B", source: "USAspending.gov", match: "exact" },
      { company_id: "old", kind: "raise", date: "2026-01-02", amount: 5_000_000, title: "Form D", url: "https://www.sec.gov/y", source: "SEC Form D", match: "name_only" },
    ],
    momentum: [{ company_id: "pair", last30: 12, prior90: 12, watched: 1 }, { company_id: "quiet", last30: 1, prior90: 9, watched: 1 }],
  });
  const signs = soonSigns(g.get("pair"), TODAY);
  assert.deepEqual(signs.map((s) => s.kind), ["pace", "raise", "contract"]);
  assert.equal(signs[1].text, "Raised $40M on 2026-11-02 (SEC Form D)");
  assert.equal(signs[2].text, "Won 2 contracts worth $5M since 2026-06-29, the largest $4.8M: HHS: Chat bridge (USAspending.gov)");
  assert.equal(signs[0].text, "Posted 12 new roles in the last 30 days, against about 4 a month before");
  assert.deepEqual(soonSigns(g.get("old"), TODAY), [], "a raise older than 180 days is not a sign");
  assert.deepEqual(soonSigns(g.get("quiet"), TODAY), []);
  assert.deepEqual(soonSigns(undefined, TODAY), []);
});

test("an event with a bad field is refused", () => {
  const ok = { id: "sec:0001234567-26-000001", kind: "raise", date: "2026-11-02", amount: null, title: "Form D", url: "https://www.sec.gov/x", source: "SEC Form D", match: "exact" };
  assert.equal(growthEventError(ok), "");
  assert.match(growthEventError({ ...ok, kind: "layoff" }), /kind/);
  assert.match(growthEventError({ ...ok, url: "http://x.example/y" }), /https/);
  assert.match(growthEventError({ ...ok, amount: -5 }), /amount/);
  assert.match(growthEventError({ ...ok, match: "fuzzy" }), /match/);
  assert.match(growthEventError({ ...ok, id: "no id" }), /id/);
});

const hash = (k) => createHash("sha256").update(k).digest("hex");
const MAINT = "maintainer-key-0123456789abcdef";
const SCOUT = "scout-key-0123456789abcdef00000";
const envFor = (db) => ({ DB: db, LODELOCK_KEYS: JSON.stringify({ [hash(MAINT)]: "maintainer:tester", [hash(SCOUT)]: "scout:feed" }) });
const call = (env, path, init) => handleApi(new Request(`https://lodelock.test/api/lodelock/v1/${path}`, init), env, {});

test("a maintainer saves growth signals, and GET /growth lists them with the pace of new roles", async () => {
  const db = makeD1();
  await putCompany(db, { id: "acme", name: "Acme Health", country: "US", website: "https://acme.example", last_reviewed: "2026-12-01", signals: {} }, { writer: "import" });
  const day = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
  const role = (id, first) => db.prepare(`INSERT INTO roles (id, company_id, title, function, level, location, remote, pay_min, pay_max, url, first_seen, last_seen, closed_at)
    VALUES (?, 'acme', 'Engineer', 'engineering', 'senior', NULL, NULL, NULL, NULL, 'https://x.example', ?, ?, NULL)`).bind(`gh:acme:${id}`, first, first);
  await db.batch([role(1, day(2)), role(2, day(10)), role(3, day(20)), role(4, day(60)), role(5, day(200))]);
  const watch = async () => db.prepare("UPDATE roles SET closed_at = ? WHERE id = 'gh:acme:5'").bind(day(100)).run();
  const env = envFor(db);
  const event = { id: "sec:0001234567-26-000001", kind: "raise", date: day(30), amount: 40_000_000, title: "Form D filed by Acme Health, Inc.", url: "https://www.sec.gov/x", source: "SEC Form D", match: "exact" };
  const put = (key, body, id = "acme") => call(env, `companies/${id}/growth`, { method: "PUT", headers: { Authorization: `Bearer ${key}` }, body: JSON.stringify(body) });

  assert.equal((await put(SCOUT, { events: [event], reason: "test" })).status, 403);
  assert.equal((await put(MAINT, { events: [event] })).status, 400, "a reason is needed");
  assert.equal((await put(MAINT, { events: [{ ...event, kind: "layoff" }], reason: "test" })).status, 400);
  assert.equal((await put(MAINT, { events: [event], reason: "test" }, "nope")).status, 404);
  const ok = await put(MAINT, { events: [event, event], reason: "test" });
  assert.equal(ok.status, 200);

  const data = await (await call(env, "growth")).json();
  assert.equal(data.growth.length, 1, "the same id is saved once");
  assert.equal(data.growth[0].company_id, "acme");
  assert.deepEqual(data.momentum, [{ company_id: "acme", last30: 3, prior90: 1, watched: 0 }]);
  assert.equal(soonSigns(growthIndex(data).get("acme"))[0].kind, "raise", "no pace sign before the board was watched 90 days");
  await watch();
  const later = await (await call(env, "growth")).json();
  assert.equal(later.momentum[0].watched, 1);
  assert.equal(soonSigns(growthIndex(later).get("acme"))[0].kind, "pace");
});
