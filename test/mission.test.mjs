import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { QUESTIONS, SIGNALS, readSitMap, toggle, isAnswered, scoreAnswers, buildMission, describe, DEMO_SIT } from "../web/mission.js";

const here = dirname(fileURLToPath(import.meta.url));
const ajv = new Ajv2020({ allErrors: true, strict: true });
addFormats(ajv);
const validMission = ajv.compile(JSON.parse(readFileSync(join(here, "..", "schema", "mission.schema.json"), "utf8")));
const registrySchema = JSON.parse(readFileSync(join(here, "..", "schema", "company.schema.json"), "utf8"));
const today = new Date("2026-12-24T12:00:00Z");

const allAnswered = () => Object.fromEntries(QUESTIONS.map((q) => [q.id, [q.options[0].id]]));

test("SIGNALS matches the registry schema", () => {
  assert.deepEqual(SIGNALS, Object.keys(registrySchema.properties.signals.properties));
});

test("every option weight and stance names a real signal", () => {
  for (const q of QUESTIONS) for (const o of q.options) {
    for (const k of Object.keys({ ...o.weights, ...o.stances })) assert.ok(SIGNALS.includes(k), `${q.id}.${o.id}: ${k}`);
    for (const w of Object.values(o.weights ?? {})) assert.ok(w >= 0 && w <= 3);
  }
});

test("question and option ids are unique", () => {
  assert.equal(new Set(QUESTIONS.map((q) => q.id)).size, QUESTIONS.length);
  for (const q of QUESTIONS) assert.equal(new Set(q.options.map((o) => o.id)).size, q.options.length, q.id);
});

test("readSitMap reads the /sit/ state and rejects junk", () => {
  const m = readSitMap(JSON.stringify(DEMO_SIT));
  assert.equal(m.roles.length, 3);
  assert.equal(m.roles[0].title, "Fractional data lead for clinics");
  assert.deepEqual(Object.keys(m.roles[0]), ["title", "buyer", "problem", "offer", "circles"]);
  assert.equal(readSitMap(null), null);
  assert.equal(readSitMap("not json"), null);
  assert.equal(readSitMap(JSON.stringify({ answers: {} })), null);
  assert.equal(readSitMap(JSON.stringify({ read: { roles: [{ title: " " }] } })), null);
});

test("readSitMap drops unknown circles and clips long text", () => {
  const m = readSitMap({ read: { persona: "p", roles: [{ title: "x".repeat(500), circles: ["love", "money"] }] } });
  assert.equal(m.roles[0].title.length, 120);
  assert.deepEqual(m.roles[0].circles, ["love"]);
});

test("toggle: one-answer questions replace, exclusive options clear the rest", () => {
  const one = QUESTIONS.find((q) => q.id === "hard_year");
  assert.deepEqual(toggle(one, ["keep_everyone"], "small_fair_cuts"), ["small_fair_cuts"]);
  const many = QUESTIONS.find((q) => q.id === "dealbreakers");
  let p = toggle(many, [], "big_layoff_3y");
  p = toggle(many, p, "activist_on_board");
  assert.deepEqual(p, ["big_layoff_3y", "activist_on_board"]);
  assert.deepEqual(toggle(many, p, "none"), ["none"]);
  assert.deepEqual(toggle(many, ["none"], "big_layoff_3y"), ["big_layoff_3y"]);
  assert.deepEqual(toggle(many, p, "big_layoff_3y"), ["activist_on_board"]);
});

test("isAnswered needs a known option", () => {
  const q = QUESTIONS[0];
  assert.equal(isAnswered(q, []), false);
  assert.equal(isAnswered(q, ["nope"]), false);
  assert.equal(isAnswered(q, [q.options[0].id]), true);
});

test("scoreAnswers sets weights, stances, owners and dealbreakers", () => {
  const s = scoreAnswers({
    hard_year: ["keep_everyone"],
    mission_lock: ["law"],
    owners_trust: ["foundation", "employees"],
    owners_avoid: ["venture", "employees"],
    dealbreakers: ["big_layoff_3y"],
  });
  assert.equal(s.weights.layoffs, 3);
  assert.equal(s.stances.layoffs, "avoid");
  assert.equal(s.weights.legal_purpose, 3);
  assert.equal(s.weights.ownership, 3);
  assert.equal(s.weights.capital_allocation, 1, "unasked signals default to 1");
  assert.deepEqual(s.ownership, { prefer: ["foundation", "employees"], avoid: ["venture"] }, "trust wins over wary");
  assert.deepEqual(s.dealbreakers, ["big_layoff_3y"]);
  assert.deepEqual(scoreAnswers({ dealbreakers: ["none"] }).dealbreakers, []);
});

test("a mission built from the /sit/ map passes the schema", () => {
  const m = buildMission({ map: readSitMap(DEMO_SIT), chosen: [2, 0, 9], answers: allAnswered(), today });
  assert.equal(validMission(m), true, JSON.stringify(validMission.errors));
  assert.equal(m.source, "sit");
  assert.equal(m.created, "2026-12-24");
  assert.deepEqual(m.roles.map((r) => r.title), ["Plain-language docs for health APIs", "Fractional data lead for clinics"]);
});

test("a mission from own words passes the schema and keeps only real answers", () => {
  const m = buildMission({ own: { work: "  build tools  ", people: "", extra: "x" }, answers: { hard_year: ["nope"], profits: ["reinvest"] }, today });
  assert.equal(validMission(m), true, JSON.stringify(validMission.errors));
  assert.equal(m.source, "own");
  assert.equal(m.persona, null);
  assert.deepEqual(m.own_words, { work: "build tools" });
  assert.deepEqual(Object.keys(m.answers), ["profits"]);
});

test("describe gives one line per answered question", () => {
  const m = buildMission({ answers: { hard_year: ["keep_everyone"], dealbreakers: ["big_layoff_3y", "activist_on_board"] }, today });
  assert.deepEqual(describe(m), [
    { question: QUESTIONS[0].prompt, answer: "Keep everyone and take the hit" },
    { question: "Rule a company out if it...", answer: "Cut 10% or more of its staff in the last 3 years, Has an activist investor on its board" },
  ]);
});
