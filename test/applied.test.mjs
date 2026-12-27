// Job scout's applied list in the browser: both file formats, status words, and name matching.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readScoutApplied, scoutStatus, appliedIndex, appliedAt, appliedLine, nameKeys } from "../web/applied.js";

const TXT = `# Roles already applied to.
# Format: date applied | Company | Title | status | how found

2026-09-14 | Cambiar (Oluko Learning) | Head of Product | INTERVIEWED 2026-09-25, REJECTED 2026-10-09 | not scout
2026-10-02 | Acme Health, Inc. | Director, Product | pending | scout
2026-11-02 | Acme Health | VP Product | Active | scout
2026-11-05 | Zeta | PM | NOT SUBMITTED (no confirmation email) | scout
not a row
`;

test("applied.txt: rows, comments skipped, status words read", () => {
  const rows = readScoutApplied(TXT);
  assert.equal(rows.length, 4);
  assert.deepEqual(rows.map((r) => r.status), ["rejected", "applied", "applied", "skipped"]);
  assert.equal(rows[0].title, "Head of Product");
});

test("applied.csv from the tracker export reads too", () => {
  const rows = readScoutApplied('date,company,title,url,status\r\n2026-12-01,"Acme, Inc.",PM,https://x.com/j,interview\r\n');
  assert.deepEqual(rows, [{ date: "2026-12-01", company: "Acme, Inc.", title: "PM", url: "https://x.com/j", status: "interview", channel: "unknown", interviewed: true }]);
});

test("status words: offer and rejection settle it, skipped and not submitted are skipped", () => {
  assert.equal(scoutStatus("Offer 2026-11-01"), "offer");
  assert.equal(scoutStatus("SKIPPED by Mark"), "skipped");
  assert.equal(scoutStatus("Rejected"), "rejected");
  assert.equal(scoutStatus("submitted per Mark"), "applied");
});

test("a company matches by its name, a legal suffix, or the name in brackets", () => {
  assert.deepEqual(nameKeys("Cambiar (Oluko Learning)"), ["cambiar", "oluko learning"]);
  const idx = appliedIndex(readScoutApplied(TXT), { p: { company: { name: "Plan Co" }, applied: [{ date: "2026-12-20", title: "PM", url: "", status: "applied" }] } });
  assert.equal(appliedAt(idx, "Acme Health").length, 2);
  assert.equal(appliedAt(idx, "Oluko Learning").length, 1);
  assert.equal(appliedLine(appliedAt(idx, "Acme Health")), "You applied to 2 roles here, newest 2026-11-02 (applied).");
  assert.equal(appliedLine(appliedAt(idx, "Zeta")), "", "a skipped role is not an application");
  assert.equal(appliedAt(idx, "Plan").length, 1, "a plan's own applications count");
  assert.equal(appliedAt(idx, "Nobody").length, 0);
});
