// Free governance checks: B Corp directory, benefit corporation word match, WARN notices. No network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { zipSync, strToU8 } from "fflate";
import validateCompany from "../worker/db/validate-company.js";
import { readXlsx, xlsxDate } from "../scripts/free/xlsx.mjs";
import { bcorpSlugs, bcorpGuesses, bcorpSignal, bcorpListed, pbcSignal, caRows, txRows, blnRows, parseCsv, warnSignal, warnName, mergeWarn } from "../scripts/free/checks.mjs";
import { withSignals } from "../scripts/free-checks.mjs";

const TODAY = "2026-12-26";
const base = { id: "acme-health", name: "Acme Health", country: "US", website: "https://acmehealth.com", last_reviewed: TODAY, review: "unreviewed", signals: {} };
const valid = (signals) => { const c = { ...base, signals }; assert.ok(validateCompany(c), JSON.stringify(validateCompany.errors)); };

test("B Corp: sitemap slugs, guesses from name and host, and a page that must name the company", () => {
  const slugs = bcorpSlugs(`<loc>https://www.bcorporation.net//en-us/find-a-b-corp/company/acme-health-inc</loc><loc>https://x/find-a-b-corp/company/other</loc>`);
  assert.deepEqual([...slugs], ["acme-health-inc", "other"]);
  assert.deepEqual(bcorpGuesses(base, slugs), ["acme-health-inc"]);
  assert.deepEqual(bcorpGuesses({ name: "Tomorrow Health", website: "https://home.tomorrowhealth.com" }, bcorpSlugs("find-a-b-corp/company/home-ltd")), [], "a subdomain is not the company");
  const page = `<title>Acme Health - Certified B Corporation - B Lab</title><p>Based on the B Impact assessment, Acme Health earned an overall score of 92.4.</p>`;
  const s = bcorpSignal(base, "https://www.bcorporation.net/en-us/find-a-b-corp/company/acme-health-inc/", page, TODAY);
  assert.equal(s.status, "verified");
  assert.deepEqual(s.tags, ["certified"]);
  assert.match(s.summary, /92\.4/);
  valid({ b_corp: s });
  assert.equal(bcorpSignal(base, "u", `<title>Acme Foods - Certified B Corporation - B Lab</title>`, TODAY), null, "another company");
  assert.equal(bcorpSignal(base, "u", `<title>Acme Health - B Lab</title>`, TODAY), null, "not certified");
});

test("B Corp: a name match alone, when page reads are blocked, is claimed and asks a reviewer", () => {
  const s = bcorpListed(base, "acme-health-inc", TODAY);
  assert.equal(s.status, "claimed");
  assert.equal(s.sources[0].url, "https://www.bcorporation.net/en-us/find-a-b-corp/company/acme-health-inc/");
  assert.equal(s.open_questions.length, 1);
  valid({ b_corp: s });
});

test("benefit corporation: only the company's own words, never a denial", () => {
  const pages = [
    { url: "https://acmehealth.com/blog", title: "Blog", text: "Other startups like Foo are a public benefit corporation too, says a report." },
    { url: "https://acmehealth.com/about", title: "About us", text: "Hello. Acme Health is a Delaware public benefit corporation. We care." },
  ];
  const s = pbcSignal(base, pages, TODAY);
  assert.equal(s.status, "extracted");
  assert.equal(s.sources[0].url, "https://acmehealth.com/about");
  assert.equal(s.sources[0].quote, "Acme Health is a Delaware public benefit corporation.");
  valid({ legal_purpose: s });
  assert.equal(pbcSignal(base, [{ url: "u", title: "t", text: "We are not a benefit corporation." }], TODAY), null);
  assert.equal(pbcSignal(base, [{ url: "u", title: "t", text: "Read about benefit corporations in the news." }], TODAY), null);
});

test("WARN: California and Texas rows, exact name match, and no signal without a notice", () => {
  const src = { url: "https://edd.ca.gov/x.xlsx", title: "WARN report", publisher: "California Employment Development Department" };
  const ca = caRows([
    ["WARN REPORT"],
    ["County/Parish", "Notice\r\nDate", "Processed\r\nDate", "Effective \r\nDate", "Company", "Layoff/\r\nClosure", "No. Of\r\nEmployees", "Address"],
    ["San Mateo County", "46199", "46204", "46232", "Acme Health, Inc. - Mission Bay", "Layoff Permanent", "103", "1 Main St  San Mateo CA"],
    ["Alameda County", "46199", "46204", "46232", "Acme Healthcare Partners", "Layoff Permanent", "9", "2 Main St"],
  ], src);
  const tx = txRows([["NOTICE_DATE", "JOB_SITE_NAME", "COUNTY_NAME", "WDA_NAME", "TOTAL_LAYOFF_NUMBER", "LayOff_Date", "WFDD_RECEIVED_DATE", "CITY_NAME"],
    ["46367", "Acme Health LLC-Austin", "Travis", "Capital", "60", "46380", "46370", "Austin"]], { ...src, publisher: "Texas Workforce Commission" });
  assert.equal(warnName("Acme Health, Inc. - Mission Bay"), "acme health");
  const s = warnSignal(base, [...ca, ...tx], TODAY, ["CA", "TX"]);
  assert.equal(s.events.length, 2, "the look-alike name does not match");
  assert.equal(s.events[0].count, 103);
  assert.equal(s.events[0].date, xlsxDate("46232"));
  assert.match(s.events[1].summary, /Austin, Texas/);
  valid({ layoffs: s });
  assert.equal(warnSignal({ ...base, name: "Nobody Co" }, ca, TODAY, []), null);
  assert.equal(s.status, "verified");
  assert.match(s.summary, /^2 WARN notices name Acme Health\./);
});

test("WARN: a one-word name match is claimed, with a question for a reviewer", () => {
  const rows = txRows([["NOTICE_DATE", "JOB_SITE_NAME", "TOTAL_LAYOFF_NUMBER", "LayOff_Date", "CITY_NAME"],
    ["45000", "Trellis Company", "105", "45020", "Round Rock"]], { url: "https://twc/x.xlsx", title: "WARN", publisher: "Texas Workforce Commission" });
  const s = warnSignal({ ...base, id: "trellis", name: "Trellis" }, rows, TODAY, ["TX"]);
  assert.equal(s.status, "claimed");
  assert.equal(s.events[0].status, "claimed");
  assert.match(s.summary, /^1 WARN notice names Trellis\./);
  assert.equal(s.open_questions.length, 1);
  valid({ layoffs: s });
});

test("WARN: a notice with a layoff date in the future waits until that date", () => {
  const src = { url: "https://github.com/biglocalnews/x.csv", title: "WARN", publisher: "Big Local News, Stanford University" };
  const rows = blnRows([
    ["postal_code", "company", "location", "notice_date", "effective_date", "jobs", "is_closure", "is_amendment"],
    ["NJ", "Acme Health", "Plainsboro", "", TODAY, "108", "", "False"],
    ["NJ", "Acme Health", "Plainsboro", "", "2027-02-17", "215", "", "False"],
  ], src);
  assert.deepEqual(warnSignal(base, rows, TODAY, ["BLN"]).events.map((e) => e.count), [108]);
  assert.equal(warnSignal(base, rows.slice(1), TODAY, ["BLN"]), null, "only a future notice: no signal");
  assert.equal(warnSignal(base, rows, "2027-02-17", ["BLN"]).events.length, 2, "added on the date");
});

test("WARN notices join a layoff history the record has, once", () => {
  const src = { url: "https://twc/x.xlsx", title: "WARN", publisher: "Texas Workforce Commission" };
  const rows = txRows([["NOTICE_DATE", "JOB_SITE_NAME", "TOTAL_LAYOFF_NUMBER", "LayOff_Date", "CITY_NAME"],
    ["46367", "Acme Health LLC-Austin", "60", "46380", "Austin"]], src);
  const w = warnSignal(base, rows, TODAY, ["TX"]);
  const press = { date: "2025-03-01", count: 20, summary: "Press report.", status: "claimed", sources: [{ url: "https://news.example/a", title: "News", publisher: "News", accessed: TODAY, kind: "secondary" }] };
  const old = { status: "claimed", summary: "One layoff in the press.", events: [press], searched: ["press"] };
  const merged = mergeWarn(old, w);
  assert.deepEqual(merged.events.map((e) => e.date), ["2025-03-01", xlsxDate("46380")]);
  assert.equal(merged.status, "claimed", "the record keeps its own status");
  assert.equal(merged.summary, "One layoff in the press. 1 WARN notice added from state records, matched by the exact company name.");
  assert.deepEqual(merged.searched, ["press", "TX"]);
  valid({ layoffs: merged });
  assert.equal(mergeWarn(merged, w), null, "a notice already there is not added again");
  assert.equal(mergeWarn(old, null), null);
  const { company, added } = withSignals({ ...base, signals: { layoffs: old } }, {}, { layoffs: merged });
  assert.deepEqual(added, ["layoffs"]);
  assert.equal(company.signals.layoffs.events.length, 2);
});

test("a free check never replaces a signal the record has", () => {
  const had = { ...base, signals: { b_corp: { status: "verified", value: "x", tags: ["former"], sources: [] } } };
  const { company, added } = withSignals(had, { b_corp: { status: "verified" }, legal_purpose: null, layoffs: { status: "verified" } });
  assert.deepEqual(added, ["layoffs"]);
  assert.deepEqual(company.signals.b_corp.tags, ["former"]);
});

test("the xlsx reader: shared strings, numbers and a named sheet", () => {
  const zip = zipSync({
    "xl/workbook.xml": strToU8(`<workbook><sheets><sheet name="Intro" r:id="rId1"/><sheet name="Data " r:id="rId2"/></sheets></workbook>`),
    "xl/_rels/workbook.xml.rels": strToU8(`<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="worksheets/sheet2.xml"/></Relationships>`),
    "xl/sharedStrings.xml": strToU8(`<sst><si><t>Company</t></si><si><t>A &amp; B</t></si></sst>`),
    "xl/worksheets/sheet1.xml": strToU8(`<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>hi</t></is></c></row></sheetData></worksheet>`),
    "xl/worksheets/sheet2.xml": strToU8(`<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c></row><row r="2"><c r="A2" t="s"><v>1</v></c><c r="C2"><v>46232</v></c></row></sheetData></worksheet>`),
  });
  assert.deepEqual(readXlsx(zip), [["hi"]]);
  assert.deepEqual(readXlsx(zip, { sheet: "Data" }), [["Company"], ["A & B", "", "46232"]]);
  assert.equal(xlsxDate("46232"), "2026-07-29");
});

test("WARN: the Big Local News file, with quoted fields, amendments left out and the states read elsewhere skipped", () => {
  const csv = [
    "hash_id,postal_code,company,location,notice_date,effective_date,jobs,is_temporary,is_closure,is_amendment",
    'a1,NJ,"Acme Health, Inc.",Newark,2026-10-01,2026-12-01,64,,True,False',
    'a2,NJ,"Acme Health, Inc.",Newark,2026-10-05,2026-12-01,64,,,True',
    'a3,CA,Acme Health,San Jose,2026-09-01,,10,,,False',
    'a4,WA,"Acme ""Labs""\nSeattle",Seattle,2026-08-01,,,,,False',
    "",
  ].join("\r\n");
  const rows = parseCsv(csv);
  assert.equal(rows.length, 5);
  assert.equal(rows[4][2], 'Acme "Labs"\nSeattle');
  const src = { url: "https://github.com/biglocalnews/x.csv", title: "WARN notices from state records", publisher: "Big Local News, Stanford University" };
  const out = blnRows(rows, src, ["CA", "TX"]);
  assert.deepEqual(out.map((r) => r.place), ["Newark, NJ", "Seattle, WA"]);
  assert.equal(out[0].key, "acme health");
  assert.equal(out[0].date, "2026-12-01");
  assert.equal(out[0].type, "Closure");
  assert.equal(out[0].source.title, "WARN notices from state records (NJ)");
  assert.equal(out[1].date, "2026-08-01", "no effective date: the notice date");
  const s = warnSignal(base, out, TODAY, ["BLN"]);
  assert.equal(s.events.length, 1);
  valid({ layoffs: s });
});
