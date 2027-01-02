// Growth signals: name matching, the SEC and USAspending parsers, the card lines, and the API routes. No network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { makeD1 } from "./helpers/d1.mjs";
import { putCompany, hiringMomentum } from "../worker/db/store.js";
import { handleApi } from "../worker/api.js";
import { normName, nameMatch, formDFilings, formDAmount, formDEvent, contractEvents, contractRequest, MIN_CONTRACT } from "../scripts/growth/sources.mjs";
import { growthEventError, growthIndex, soonSigns, pace, money, layoffCaution, soonRank } from "../web/growth.js";
import { postingDates, watchStart, paceSigns, signLift } from "../scripts/growth/lift.mjs";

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
  const role = (id, first, title = `Engineer ${id}`, closed = day(0)) => db.prepare(`INSERT INTO roles (id, company_id, title, function, level, location, remote, pay_min, pay_max, url, first_seen, last_seen, closed_at)
    VALUES (?, 'acme', ?, 'engineering', 'senior', NULL, NULL, NULL, NULL, 'https://x.example', ?, ?, ?)`).bind(`gh:acme:${id}`, title, first, first, closed);
  await db.batch([
    role(1, day(2)), role(2, day(10)), role(3, day(20)), role(4, day(60)), role(5, day(200)),
    role(6, day(5), "Engineer 4"),                      // a repost of role 4 within 60 days: not new
    role(7, day(100), "Evergreen", null),              // open 100 days: left out
  ]);
  await db.prepare("UPDATE roles SET closed_at = NULL WHERE id IN ('gh:acme:1', 'gh:acme:2', 'gh:acme:3', 'gh:acme:6')").run();
  const watch = async () => db.prepare("UPDATE roles SET closed_at = ? WHERE id = 'gh:acme:5'").bind(day(100)).run();
  const env = envFor(db);
  // The kept copy lasts a day, so each read here starts without one.
  const growth = async () => { db.raw.exec("DELETE FROM shared_reads"); return (await call(env, "growth")).json(); };
  const event = { id: "sec:0001234567-26-000001", kind: "raise", date: day(30), amount: 40_000_000, title: "Form D filed by Acme Health, Inc.", url: "https://www.sec.gov/x", source: "SEC Form D", match: "exact" };
  const put = (key, body, id = "acme") => call(env, `companies/${id}/growth`, { method: "PUT", headers: { Authorization: `Bearer ${key}` }, body: JSON.stringify(body) });

  assert.equal((await put(SCOUT, { events: [event], reason: "test" })).status, 403);
  assert.equal((await put(MAINT, { events: [event] })).status, 400, "a reason is needed");
  assert.equal((await put(MAINT, { events: [{ ...event, kind: "layoff" }], reason: "test" })).status, 400);
  assert.equal((await put(MAINT, { events: [event], reason: "test" }, "nope")).status, 404);
  const ok = await put(MAINT, { events: [event, event], reason: "test" });
  assert.equal(ok.status, 200);

  const data = await growth();
  assert.equal(data.growth.length, 1, "the same id is saved once");
  assert.equal(data.growth[0].company_id, "acme");
  assert.deepEqual(data.momentum, [{ company_id: "acme", last30: 3, prior90: 1, watched: 0 }]);
  assert.equal(soonSigns(growthIndex(data).get("acme"))[0].kind, "raise", "no pace sign before the board was watched 90 days");
  await watch();
  const later = await growth();
  assert.equal(later.momentum[0].watched, 1);
  assert.equal(soonSigns(growthIndex(later).get("acme"))[0].kind, "pace");

  // A maintainer's doubt stays when a script saves the same event again without one, and null clears it.
  const doubtOf = async () => (await growth()).growth[0].doubt;
  assert.equal((await put(MAINT, { events: [{ ...event, doubt: "" }], reason: "test" })).status, 400);
  await put(MAINT, { events: [{ ...event, doubt: "A different Acme filed it." }], reason: "test" });
  assert.equal(await doubtOf(), "A different Acme filed it.");
  await put(MAINT, { events: [event], reason: "script rerun" });
  assert.equal(await doubtOf(), "A different Acme filed it.");
  await put(MAINT, { events: [{ ...event, doubt: null }], reason: "test" });
  assert.equal(await doubtOf(), null);
});

test("a doubted signal shows as a weak sign and does not raise the order", () => {
  const base = { company_id: "lan", date: "2026-12-01", url: "https://www.sec.gov/z", source: "SEC Form D", match: "name_only" };
  const g = growthIndex({ growth: [
    { ...base, kind: "raise", amount: 500_000, title: "Form D filed by Lantern LLC", doubt: "A fund named Lantern filed it." },
    { ...base, kind: "contract", amount: 300_000, title: "VA: Care", doubt: "Another Lantern." },
  ] }).get("lan");
  const signs = soonSigns(g, TODAY);
  assert.equal(signs.length, 2);
  assert.ok(signs.every((s) => s.weak));
  assert.equal(signs.find((s) => s.kind === "raise").text, "Weak sign: Raised $500K on 2026-12-01 (SEC Form D). Doubt: A fund named Lantern filed it");
  assert.equal(soonRank(signs), 0);
  assert.equal(soonRank([...signs, { kind: "raise" }]), 2, "a strong sign still counts beside a weak one");
});

test("a recent layoff is a caution, and the order puts the pace first and a caution lower", () => {
  const layoffs = { events: [
    { date: "2026-12-01", count: 40, summary: "WARN notice for Acme Health, San Jose, filed 2026-11-20.", status: "verified", sources: [{ url: "https://edd.ca.gov/warn.xlsx" }] },
    { date: "2026-08-01", status: "verified", sources: [{ url: "https://x.example/old" }] },
    { date: "2026-12-10", entity: "Acme Foundation", status: "verified", sources: [{ url: "https://x.example/f" }] },
  ] };
  const c = layoffCaution(layoffs, TODAY);
  assert.equal(c.length, 1, "older than 90 days, or at another entity, is no caution");
  assert.equal(c[0].text, "Layoff on 2026-12-01 of 40 people: WARN notice for Acme Health, San Jose, filed 2026-11-20");
  assert.deepEqual(layoffCaution(undefined, TODAY), []);
  const s = (...kinds) => kinds.map((kind) => ({ kind }));
  const ranks = [soonRank(s("pace")), soonRank(s("raise", "contract")), soonRank(s("raise")), soonRank(s("raise"), c), soonRank([])];
  assert.deepEqual(ranks, [6, 4, 2, 1, 0]);
});

test("a raise counts for 90 days and a contract for 180", () => {
  const ev = (kind, date) => ({ company_id: "a", kind, date, amount: 1_000_000, title: "T", url: "https://x.example", source: "S", match: "exact" });
  const g = growthIndex({ growth: [ev("raise", "2026-09-10"), ev("contract", "2026-09-10")] });
  assert.deepEqual(soonSigns(g.get("a"), TODAY).map((x) => x.kind), ["contract"]);
});

test("the sign check compares hiring after each sign with companies that had none", () => {
  const roles = [];
  const add = (id, n, from, closed = null) => { for (let i = 0; i < n; i++) roles.push({ company_id: id, title: `R${i}`, location: null, first_seen: from, last_seen: "2026-12-26", closed_at: closed }); };
  add("busy", 5, "2026-05-10");
  roles.push({ company_id: "busy", title: "Old", location: null, first_seen: "2026-01-01", last_seen: "2026-02-01", closed_at: "2026-02-01" });
  add("quiet", 1, "2026-05-10");
  add("quiet2", 0, "2026-05-10");
  roles.push({ company_id: "busy", title: "R0", location: null, first_seen: "2026-05-20", last_seen: "2026-12-26", closed_at: null });
  assert.equal(watchStart(roles), "2026-02-01");
  const dates = postingDates(roles);
  assert.equal(dates.get("busy").length, 6, "a repost of R0 counts once");
  const signs = [{ company_id: "busy", kind: "raise", date: "2026-05-01" }, { company_id: "quiet", kind: "raise", date: "2026-01-15" }];
  const { results } = signLift(signs, dates, { start: "2026-02-01", today: "2026-12-26" });
  assert.deepEqual(results, [{ kind: "raise", n: 1, hired: 1, precision: 1, base: 0, lift: null, enough: false }]);
  const pace = paceSigns(dates, "2026-02-01", "2026-07-01");
  assert.deepEqual(pace, [{ company_id: "busy", kind: "pace", date: "2026-06-01" }]);
});

test("the pace of new roles equals a plain count of the rule, for many companies", async () => {
  const db = makeD1();
  const today = new Date("2026-12-31T00:00:00Z");
  const day = (n) => new Date(today.getTime() - n * 86400000).toISOString().slice(0, 10);
  let seed = 7;
  const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n;
  const rows = [];
  for (const id of ["a", "b", "c"]) await putCompany(db, { id, name: id, country: "US", last_reviewed: "2026-12-01", signals: {} }, { writer: "import" });
  for (let i = 0; i < 400; i++) { const first = rnd(160); rows.push({ id: `gh:x:${i}`, c: "abc"[rnd(3)], title: ["Engineer", "ENGINEER", "Designer", "Analyst"][rnd(4)], loc: [null, "Paris", "paris"][rnd(3)], first, closed: rnd(2) ? null : rnd(first + 1) }); }
  await db.batch(rows.map((r) => db.prepare("INSERT INTO roles (id, company_id, title, function, level, location, url, first_seen, last_seen, closed_at) VALUES (?, ?, ?, 'other', 'mid', ?, 'https://x.example', ?, ?, ?)").bind(r.id, r.c, r.title, r.loc, day(r.first), day(r.first), r.closed === null ? null : day(r.closed))));
  const key = (r) => `${r.title}|${r.loc ?? ""}`.toLowerCase();
  const want = ["a", "b", "c"].map((c) => {
    const mine = rows.filter((r) => r.c === c);
    const fresh = mine.filter((r) => r.first <= 120 && r.first - (r.closed ?? 0) <= 60);
    const repost = (r) => mine.some((p) => key(p) === key(r) && p.first > r.first && p.first - r.first <= 60);
    return { company_id: c, last30: new Set(fresh.filter((r) => r.first <= 30 && !repost(r)).map(key)).size, prior90: new Set(fresh.filter((r) => r.first > 30).map(key)).size, watched: mine.some((r) => r.closed >= 90) ? 1 : 0 };
  });
  assert.deepEqual(await hiringMomentum(db, { today }), want);
});
