// Phase 0 draft formats: each example passes its schema, and the plan example keeps the design rules.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";

const read = (p) => JSON.parse(readFileSync(new URL(`../docs/design/formats/${p}`, import.meta.url), "utf8"));
const ajv = new Ajv2020({ allErrors: true, strict: true });
addFormats(ajv);

for (const name of ["profile", "intake", "plan"]) {
  test(`${name} example passes its draft schema`, () => {
    const validate = ajv.compile(read(`${name}.schema.json`));
    assert.ok(validate(read(`${name}.example.json`)), JSON.stringify(validate.errors));
  });
}

test("plan example: touchpoint windows run in order, with at most one ask per 90 days", () => {
  const plan = read("plan.example.json");
  const days = (d) => Date.parse(d) / 86400000;
  let last = -Infinity;
  for (const t of plan.touchpoints) {
    assert.ok(days(t.window.start) <= days(t.window.end), t.id);
    assert.ok(days(t.window.start) >= last, t.id);
    last = days(t.window.start);
  }
  const asks = plan.touchpoints.filter((t) => t.kind === "ask").map((t) => days(t.window.start));
  for (let i = 1; i < asks.length; i++) assert.ok(asks[i] - asks[i - 1] >= 90);
});

test("plan example: touchpoint count fits its search length", () => {
  const plan = read("plan.example.json");
  const range = { 1: [3, 3], 3: [4, 4], 6: [5, 6], 12: [6, 8] }[plan.search_months];
  assert.ok(plan.touchpoints.length >= range[0] && plan.touchpoints.length <= range[1]);
});

test("intake schema has no field for a person", () => {
  const text = JSON.stringify(read("intake.schema.json").properties.items);
  for (const word of ["email", "profile", "applied", "score"]) assert.ok(!text.includes(`"${word}"`), word);
});
