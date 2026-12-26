// Phase 4: the profile. Local read, contact stripping, the schema check, job scout import and export, the AI read route.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import {
  stripContact, localRead, workSpans, checkProfile, emptyProfile, fromScoutProfileMd, toScoutProfileMd, toScoutConfig,
  titleRule, aiReadRequest, cleanRead, applyRead, READ_SCHEMA,
} from "../web/profile.js";
import { readProfile } from "../worker/profile.js";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const schema = JSON.parse(read("../schema/profile.schema.json"));
const ajv = new Ajv2020({ allErrors: true, strict: true });
addFormats(ajv);
const validate = ajv.compile(schema);
const example = JSON.parse(read("../docs/design/formats/profile.example.json"));
const resume = read("./fixtures/resume.txt");
const scoutMd = read("./fixtures/scout-profile.example.md");
const today = new Date("2026-12-26T12:00:00Z");

test("contact lines and the name line never leave the browser", () => {
  const { text, removed } = stripContact(resume);
  assert.equal(removed.length, 4);
  for (const bit of ["Jordan Rivera", "@example.com", "555", "linkedin.com", "123 Main Street", "80202"]) assert.ok(!text.includes(bit), bit);
  assert.match(text, /Staff Software Engineer, Gridline Energy/);
  assert.equal(aiReadRequest(resume).resume, text);
});

test("a date range is not a phone number", () => {
  assert.deepEqual(stripContact("Name Here\nEngineer, Acme    2015 - 2020\nBuilt things for a long time with care.").removed, ["Name Here"]);
});

test("the local read finds skills, years, titles and fields", () => {
  const r = localRead(resume, today);
  const names = r.skills.map((s) => s.name);
  for (const s of ["Python", "PostgreSQL", "Kafka", "Kubernetes", "FHIR", "HIPAA"]) assert.ok(names.includes(s), s);
  assert.equal(r.skills[0].name, "Python");
  assert.equal(r.experience.years, 11.5, "Jun 2015 to Dec 2026, with the overlaps merged");
  assert.deepEqual(r.experience.recent_titles, ["Staff Software Engineer", "Senior Software Engineer", "Software Engineer"]);
  assert.ok(r.experience.domains.includes("health"));
  assert.match(r.summary, /^Backend engineer/);
});

test("work spans merge overlaps and stop at today", () => {
  assert.deepEqual(workSpans("2019 - 2021\nJan 2021 - Present", today), [[2019 * 12, 2026 * 12 + 11]]);
  assert.deepEqual(workSpans("2030 - 2031", today), [], "a future job is ignored");
});

test("the browser check agrees with the schema", () => {
  assert.ok(validate(example));
  assert.deepEqual(checkProfile(example), []);
  const cases = [
    (p) => { p.want.titles = []; },
    (p) => { p.want.functions = ["sales"]; },
    (p) => { p.search.months = 2; },
    (p) => { p.skills[0].level = "guru"; },
    (p) => { p.email = "a@b.c"; },
    (p) => { p.want.remote = "maybe"; },
    (p) => { p.strengths = ["a", "b", "c", "d", "e", "f"]; },
    (p) => { p.experience.recent_titles.push("x", "y", "z", "w"); },
    (p) => { p.want.pay_floor = 1.5; },
    (p) => { p.created = "yesterday"; },
  ];
  for (const change of cases) {
    const p = structuredClone(example);
    change(p);
    assert.equal(validate(p), false, String(change));
    assert.ok(checkProfile(p).length, String(change));
  }
  assert.ok(validate(emptyProfile(today)) === false && checkProfile(emptyProfile(today)).some((e) => e.path === "want.titles"), "an empty profile needs titles");
});

test("a profile round-trips through job scout's profile.md", () => {
  const back = fromScoutProfileMd(toScoutProfileMd(example), today);
  assert.deepEqual({ ...back, created: example.created, read_by: example.read_by }, example);
  assert.ok(validate(back), JSON.stringify(validate.errors));
});

test("job scout's own example profile imports without losing text", () => {
  const p = fromScoutProfileMd(scoutMd, today);
  assert.ok(validate(p), JSON.stringify(validate.errors));
  assert.equal(p.read_by, "scout_import");
  assert.deepEqual(p.want.titles, ["Senior Product Manager", "Group PM", "Director of Product", "Head of Product"]);
  assert.ok(p.want.functions.includes("product"));
  assert.equal(p.want.remote, "ok");
  assert.equal(p.rules.length, 3);
  assert.equal(p.strengths.length, 3);
  assert.match(p.summary, /Product leader, 12 years/);
  assert.match(p.summary, /Other B2B SaaS only if the role is a strong fit/, "an unmapped line goes into the summary");
  assert.match(p.summary, /50 miles of Oakland/);
  assert.match(p.summary, /inside a larger health company/);
});

test("the config export sets job scout's search, pay and discovery parts", () => {
  const toml = toScoutConfig(example);
  assert.match(toml, /^profile = "profile\.md"$/m);
  assert.match(toml, /^\[search\]$/m);
  assert.match(toml, /title_include = \["\\\\bstaff\\\\s\+engineer\\\\b", /);
  assert.match(toml, /title_exclude = \["\\\\bsales\\\\s\+engineer\\\\b", "\\\\bintern\\\\b"\]/);
  assert.match(toml, /^location_include = \["Denver", "Boulder"\]$/m);
  assert.match(toml, /^remote_ok = true$/m);
  assert.match(toml, /^max_age_days = 14$/m);
  assert.match(toml, /^\[pay\]\nfloor = 150000$/m);
  assert.match(toml, /queries = \["Staff Engineer climate", "Staff Engineer health"/);
  assert.equal(new RegExp(titleRule("C++ Engineer"), "i").test("Senior C++  Engineer"), true);
  const remoteOnly = toScoutConfig({ ...example, want: { ...example.want, remote: "only" }, search: { ...example.search, months: 1 } });
  assert.match(remoteOnly, /location_include = \["\\\\bremote\\\\b"\]/);
  assert.match(remoteOnly, /max_age_days = 7/);
});

test("a read merges into the profile and keeps what the person wrote", () => {
  const p = { ...example, summary: "Mine." };
  const merged = applyRead(p, localRead(resume, today), "local");
  assert.equal(merged.summary, "Mine.");
  assert.equal(merged.read_by, "local");
  assert.deepEqual(merged.want, example.want);
  assert.ok(validate(merged), JSON.stringify(validate.errors));
});

// --- The AI read route ---

const fakeClient = (out, stop = "end_turn") => ({ beta: { messages: { create: async (req) => {
  fakeClient.last = req;
  return { stop_reason: stop, model: req.model, content: [{ type: "text", text: JSON.stringify(out) }] };
} } } });
const goodRead = { summary: "Backend engineer with 11 years on data platforms.", skills: [{ name: "Python", level: "expert", years: 9 }, { name: "python", level: "strong", years: 2 }, { name: "Kafka", level: "guru", years: 1 }],
  experience: { years: 11.5, recent_titles: ["Staff Software Engineer"], domains: ["health", "energy"] } };

test("the AI read sends no contact lines and returns a clean read", async () => {
  const res = await readProfile(fakeClient(goodRead), { resume });
  assert.equal(res.status, 200);
  const sent = fakeClient.last.messages[0].content;
  for (const bit of ["Jordan Rivera", "@example.com", "555", "linkedin", "Main Street"]) assert.ok(!sent.includes(bit), bit);
  assert.equal(fakeClient.last.model, "claude-opus-5-5");
  assert.equal(fakeClient.last.fallbacks, "default");
  assert.equal(fakeClient.last.output_config.format.schema, READ_SCHEMA);
  assert.deepEqual(res.data.read.skills, [{ name: "Python", level: "expert", years: 9 }], "duplicate and bad levels are dropped");
  const p = applyRead(example, res.data.read, "ai");
  assert.ok(validate(p), JSON.stringify(validate.errors));
});

test("the AI read handles short input, a decline and a broken answer", async () => {
  assert.equal((await readProfile(fakeClient(goodRead), { resume: "too short" })).status, 400);
  assert.equal((await readProfile(fakeClient(goodRead, "refusal"), { resume })).status, 422);
  assert.equal((await readProfile(fakeClient({ nope: 1 }), { resume })).status, 502);
  assert.equal(cleanRead({ summary: "s", skills: [], experience: { years: "ten", recent_titles: [] } }), null);
});

test("the wait question: one answer for every page, the profile's first", async () => {
  const { TIME_QUESTION, SEARCH_MONTHS, searchMonths, timeLabel } = await import("../web/profile.js");
  assert.deepEqual(TIME_QUESTION.options.map((o) => o.months), SEARCH_MONTHS);
  assert.equal(searchMonths({ search: { months: 3 } }, { months: 12 }), 3);
  assert.equal(searchMonths(null, { months: 12 }), 12);
  assert.equal(searchMonths({ search: { months: 5 } }, { months: 7 }), null, "unknown values do not count");
  assert.equal(searchMonths(null, null), null);
  assert.match(timeLabel(1), /within a month/);
  assert.equal(timeLabel(2), null);
});
