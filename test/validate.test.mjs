import { test } from "node:test";
import assert from "node:assert/strict";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { loadValidator, checkRules, validateDir } from "../scripts/validate.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const today = new Date("2026-12-24");

const source = (kind) => ({
  url: "https://example.com/a",
  title: "A",
  publisher: "Example",
  accessed: "2026-12-01",
  kind,
});

const base = () => ({
  id: "acme",
  name: "Acme",
  country: "US",
  last_reviewed: "2026-12-01",
  signals: {},
});

test("the registry passes", () => {
  // The real date: new registry files carry today's date.
  const results = validateDir(join(here, "..", "registry"), new Date());
  assert.ok(results.length > 0);
  for (const r of results) assert.deepEqual(r.errors, [], r.file);
});

test("a claimed signal without sources fails the schema", () => {
  const c = base();
  c.signals.ownership = { value: "family", status: "claimed" };
  assert.equal(loadValidator()(c), false);
});

test("an unknown signal must say where someone looked", () => {
  const validate = loadValidator();
  const c = base();
  c.signals.legal_purpose = { value: "not found", status: "unknown" };
  assert.equal(validate(c), false);
  c.signals.legal_purpose.searched = ["state registry"];
  assert.equal(validate(c), true);
});

test("an unlisted signal name fails the schema", () => {
  const c = base();
  c.signals.vibes = { value: "good", status: "claimed", sources: [source("secondary")] };
  assert.equal(loadValidator()(c), false);
});

test("verified needs a primary, company or leader source", () => {
  const c = base();
  c.signals.ownership = { value: "family", status: "verified", sources: [source("secondary")] };
  assert.equal(loadValidator()(c), true);
  assert.match(checkRules(c, "acme", today).errors.join(), /no primary, company or leader source/);
  c.signals.ownership.sources.push(source("primary"));
  assert.deepEqual(checkRules(c, "acme", today).errors, []);
});

test("the id must match the file name", () => {
  assert.match(checkRules(base(), "other", today).errors.join(), /does not match/);
});

test("a future date fails", () => {
  const c = base();
  c.last_reviewed = "2027-01-02";
  assert.match(checkRules(c, "acme", today).errors.join(), /in the future/);
});

test("an old review warns but does not fail", () => {
  const c = base();
  c.last_reviewed = "2025-06-01";
  const r = checkRules(c, "acme", today);
  assert.deepEqual(r.errors, []);
  assert.match(r.warnings.join(), /review it again/);
});

test("the bad fixture folder fails", () => {
  const results = validateDir(join(here, "fixtures", "bad"), today);
  assert.ok(results.every((r) => r.errors.length > 0));
});

test("a claimed layoffs signal with no events needs sources", () => {
  const validate = loadValidator();
  const c = base();
  c.signals.layoffs = { status: "claimed", events: [] };
  assert.equal(validate(c), false);
  c.signals.layoffs.sources = [source("company")];
  assert.equal(validate(c), true);
});

test("a tag outside the signal's list fails the schema", () => {
  const validate = loadValidator();
  const c = base();
  c.signals.ownership = { value: "family", tags: ["family"], status: "claimed", sources: [source("secondary")] };
  assert.equal(validate(c), true);
  c.signals.ownership.tags = ["benefit_corp"];
  assert.equal(validate(c), false);
});
