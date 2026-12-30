import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parse } from "yaml";
import { edgarLeads, checkEdgar, cikUrl } from "../scripts/update/edgar.mjs";
import { readBLabPage, checkBLab, blabUrl } from "../scripts/update/blab.mjs";
import { warnLeads, checkWarn, nameMatches, SOURCES } from "../scripts/update/warn.mjs";
import { staleChanges, applyStale, newestAccess } from "../scripts/update/stale.mjs";
import { runUpdate, renderReport, loadCompanies } from "../scripts/update.mjs";
import { loadValidator } from "../scripts/validate.mjs";
import { matchCompany } from "../web/match.js";

const today = new Date("2026-12-24T12:00:00Z");

// A trimmed copy of the shape data.sec.gov returns.
const submissions = {
  name: "ACME INC",
  filings: { recent: {
    form: ["4", "8-K", "10-K", "8-K", "DEF 14A", "SC 13D", "8-K"],
    filingDate: ["2027-01-20", "2027-01-15", "2027-01-10", "2027-01-05", "2027-01-02", "2027-01-03", "2026-12-01"],
    accessionNumber: ["0001-27-000007", "0001-27-000006", "0001-27-000005", "0001-27-000004", "0001-27-000003", "0001-27-000002", "0001-26-000001"],
    primaryDocument: ["f4.xml", "a.htm", "k.htm", "b.htm", "p.htm", "d.htm", "old.htm"],
    items: ["", "2.05,9.01", "", "7.01,9.01", "", "", "2.05"],
  } },
};

// A fake fetch that serves canned responses by URL.
function fakeFetch(routes) {
  const calls = [];
  const fn = async (url, opts) => {
    calls.push({ url, opts });
    const hit = Object.entries(routes).find(([k]) => url.startsWith(k));
    if (!hit) return { ok: false, status: 404, json: async () => ({}), text: async () => "" };
    const body = hit[1];
    return { ok: true, status: 200, json: async () => body, text: async () => body };
  };
  fn.calls = calls;
  return fn;
}

const acme = (extra = {}) => ({ id: "acme", name: "Acme", country: "US", last_reviewed: "2026-12-24", signals: {}, ...extra });

test("EDGAR: only filings after the last review, with the signals they bear on", () => {
  const leads = edgarLeads(submissions, "1234", "2026-12-24");
  assert.deepEqual(leads.map((l) => l.title), [
    "8-K item 2.05: costs of exit or disposal, often a layoff",
    "10-K filed",
    "SC 13D filed",
    "DEF 14A filed",
  ]);
  assert.deepEqual(leads[0].signals, ["layoffs"]);
  assert.equal(leads[1].url, "https://www.sec.gov/Archives/edgar/data/1234/000127000005/k.htm");
});

test("EDGAR: skips without a User-Agent and sends it when set", async () => {
  const c = acme({ identifiers: { sec_cik: "1234" } });
  const fetch = fakeFetch({ [cikUrl("1234")]: submissions });
  assert.match((await checkEdgar(c, { fetch })).notes[0], /SEC_USER_AGENT/);
  assert.equal(fetch.calls.length, 0);
  const r = await checkEdgar(c, { fetch, userAgent: "Lodelock test contact@example.org" });
  assert.equal(r.leads.length, 4);
  assert.equal(fetch.calls[0].url, "https://data.sec.gov/submissions/CIK0000001234.json");
  assert.equal(fetch.calls[0].opts.headers["User-Agent"], "Lodelock test contact@example.org");
});

const blabHtml = `<html><script>var x = "Certified Since";</script><body><h1>Acme</h1>
  <p>Certified Since</p><p>December 2011</p><p>Industry</p>
  <p>Based on the B Impact assessment, Acme earned an overall score of 166.0.</p></body></html>`;

test("B Lab: reads the certification date and score", () => {
  assert.deepEqual(readBLabPage(blabHtml), { certifiedSince: "December 2011", score: 166 });
  assert.deepEqual(readBLabPage("<p>Something else</p>"), { certifiedSince: null, score: null });
});

test("B Lab: a missing page is a lead only for a certified company", async () => {
  const certified = acme({ identifiers: { b_lab_slug: "acme" }, signals: { b_corp: { tags: ["certified"] } } });
  const gone = fakeFetch({});
  assert.match((await checkBLab(certified, { fetch: gone })).leads[0].title, /gone/);
  assert.equal(gone.calls[0].url, blabUrl("acme"));
  const ok = fakeFetch({ [blabUrl("acme")]: blabHtml });
  assert.deepEqual((await checkBLab(certified, { fetch: ok })).leads, []);
  const notTagged = acme({ identifiers: { b_lab_slug: "acme" }, signals: { b_corp: { tags: ["none"] } } });
  assert.match((await checkBLab(notTagged, { fetch: ok })).leads[0].title, /does not/);
  const noSlug = acme({ signals: { b_corp: { tags: ["certified"] } } });
  assert.match((await checkBLab(noSlug, { fetch: ok })).notes[0], /no b_lab_slug/);
});

test("WARN: whole-word names, only after the last review", () => {
  assert.ok(nameMatches("REI", "REI Co-op Distribution Center"));
  assert.ok(!nameMatches("REI", "Reinhart Foodservice"));
  assert.ok(nameMatches("H-E-B", "H-E-B Grocery Company"));
  const rows = SOURCES.TX.rows([
    { notice_date: "2027-02-01T00:00:00.000", job_site_name: "Acme Corp (Austin)", city_name: "Austin", total_layoff_number: "120" },
    { notice_date: "2026-11-01T00:00:00.000", job_site_name: "Acme Corp", city_name: "Dallas", total_layoff_number: "50" },
    { notice_date: "2027-02-02T00:00:00.000", job_site_name: "Acmeville Tools", city_name: "Waco" },
  ]);
  const leads = warnLeads([acme()], rows, "TX").get("acme");
  assert.equal(leads.length, 1);
  assert.equal(leads[0].title, "WARN notice: Acme Corp (Austin), Austin, TX, 120 people");
});

test("WARN: one query for all companies, and an empty name list opts out", async () => {
  const fetch = fakeFetch({ "https://data.texas.gov/": [] });
  await checkWarn([acme(), acme({ id: "b", name: "Beta", identifiers: { warn_names: [] } }), acme({ id: "c", name: "O'Neil" })], { fetch });
  assert.equal(fetch.calls.length, 1);
  const where = decodeURIComponent(fetch.calls[0].url.split("$where=")[1]);
  assert.match(where, /ACME/);
  assert.doesNotMatch(where, /BETA/);
  assert.match(where, /O''NEIL/, "quotes are escaped");
});

const yamlText = [
  "id: acme", "name: Acme", "country: US", "last_reviewed: 2025-01-01", "signals:",
  "  ownership:", "    value: family", "    tags: [family]", "    status: claimed", "    sources:",
  "      - url: https://example.com/a", "        title: A", "        publisher: P", "        accessed: 2025-06-01", "        kind: secondary",
  "  b_corp:", "    value: certified", "    tags: [certified]", "    status: claimed", "    stale_since: 2026-01-01", "    sources:",
  "      - url: https://example.com/b", "        title: B", "        publisher: P", "        accessed: 2026-12-01", "        kind: secondary",
  "",
].join("\n");

test("stale: marks old signals, clears rechecked ones, keeps the rest of the file", () => {
  const c = parse(yamlText);
  assert.equal(newestAccess(c.signals.ownership), "2025-06-01");
  const changes = staleChanges(c, today);
  assert.deepEqual(changes.map((x) => [x.key, x.action]), [["ownership", "mark"], ["b_corp", "clear"]]);
  const out = applyStale(yamlText, changes);
  const after = parse(out);
  assert.equal(after.signals.ownership.stale_since, "2026-12-24");
  assert.equal(after.signals.b_corp.stale_since, undefined);
  assert.equal(out.split("\n").length, yamlText.split("\n").length, "one line added, one removed");
  assert.deepEqual(staleChanges(after, today), [], "running twice changes nothing");
  const v = loadValidator();
  assert.equal(v(after), true, JSON.stringify(v.errors));
});

test("stale: keeps CRLF line endings", () => {
  const crlf = yamlText.replace(/\n/g, "\r\n");
  assert.ok(applyStale(crlf, staleChanges(parse(crlf), today)).includes("\r\n    stale_since: 2026-12-24\r\n"));
});

test("a stale signal counts half in the match", () => {
  const mission = { weights: { ownership: 3 }, ownership: { prefer: ["family"], avoid: [] }, stances: {} };
  const fresh = { ...acme(), signals: { ownership: { status: "verified", tags: ["family"], sources: [] } } };
  const stale = { ...acme(), signals: { ownership: { status: "verified", tags: ["family"], stale_since: "2026-12-01", sources: [] } } };
  const a = matchCompany(fresh, mission, today).rows.find((r) => r.key === "ownership").confidence;
  const b = matchCompany(stale, mission, today).rows.find((r) => r.key === "ownership").confidence;
  assert.equal(b, a / 2);
});

test("runUpdate and the report, end to end on a temp registry", async () => {
  const dir = mkdtempSync(join(tmpdir(), "lodelock-"));
  try {
    writeFileSync(join(dir, "acme.yaml"), yamlText.replace("name: Acme", "name: Acme\nidentifiers:\n  sec_cik: \"1234\""));
    const entries = loadCompanies(dir);
    const fetch = fakeFetch({
      [cikUrl("1234")]: submissions,
      "https://data.texas.gov/": [{ notice_date: "2026-03-01T00:00:00.000", job_site_name: "Acme Corp", city_name: "Austin", total_layoff_number: "40" }],
    });
    const results = await runUpdate(entries, { fetch, userAgent: "test x@example.org", today, delayMs: 0 });
    const r = results[0];
    assert.equal(r.leads.filter((l) => l.source === "edgar").length, 5, "the 2026-12-01 8-K counts: it is after 2025-01-01");
    assert.equal(r.leads.filter((l) => l.source === "warn").length, 1);
    assert.equal(r.stale.length, 2);
    const report = renderReport(results, today);
    assert.match(report, /^# Evidence update, 2026-12-24/);
    assert.match(report, /## Acme/);
    assert.match(report, /WARN notice: Acme Corp, Austin, TX, 40 people/);
    assert.match(report, /`ownership` is stale/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a failing source becomes a note, not a crash", async () => {
  const boom = async () => { throw new Error("network down"); };
  const results = await runUpdate([{ company: acme({ identifiers: { sec_cik: "1" } }) }], { fetch: boom, userAgent: "x", today, delayMs: 0 });
  assert.ok(results[0].notes.some((n) => /EDGAR failed: network down/.test(n)));
  assert.ok(results[0].notes.some((n) => /WARN failed/.test(n)));
});

test("the registry identifiers pass the schema", () => {
  const v = loadValidator();
  for (const e of loadCompanies()) assert.equal(v(e.company), true, `${e.company.id}: ${JSON.stringify(v.errors)}`);
  const ciks = loadCompanies().filter((e) => e.company.identifiers?.sec_cik).length;
  assert.ok(ciks >= 12, `expected at least 12 companies with an SEC number, got ${ciks}`);
});

test("the weekly workflow never uses a third-party action", () => {
  const wf = readFileSync(new URL("../.github/workflows/weekly-update.yml", import.meta.url), "utf8");
  for (const [, action] of wf.matchAll(/uses:\s*(\S+)/g)) assert.match(action, /^actions\//, action);
});
