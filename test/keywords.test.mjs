// Phase 5: the keyword check runs in the browser through web/keywords.js. No network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { keywordMatch, KEYWORD_LIB } from "../web/keywords.js";
import { keywordHtml } from "../web/company.js";

const resume = readFileSync(new URL("./fixtures/resume.txt", import.meta.url), "utf8");
const POSTING = `Senior Software Engineer, Data Platform. You will design and build data pipelines in Python and Go
that run on Kubernetes in AWS. You own services end to end, from design review to on-call. We use PostgreSQL, Kafka
and Terraform every day. You have 5 or more years of experience building backend systems, you write clear design
documents, and you mentor other engineers. Experience with Snowflake or dbt is a plus. Strong communication matters,
because the team works across four time zones.`;
const TODAY = new Date("2026-12-25T00:00:00Z");

test("the same resume and posting give the same keyword match", () => {
  const a = keywordMatch(resume, POSTING, { today: TODAY });
  const b = keywordMatch(resume, POSTING, { today: TODAY });
  assert.equal(a.basis, true);
  assert.deepEqual(a, b);
  assert.ok(a.score >= 0 && a.score <= 100);
  assert.ok(a.matched.includes("kafka") && a.matched.includes("python"), `matched: ${a.matched}`);
  assert.ok(a.missing.length > 0, "the posting names keywords the resume lacks");
  for (const k of a.missing) assert.ok(new RegExp(k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i").test(POSTING), `${k} is named in the posting`);
  assert.equal(a.lib.version, "2.0.0");
  assert.equal(a.score, Math.round((a.matched.length / (a.matched.length + a.missing.length)) * 100));
  assert.ok(a.overall >= 0 && a.overall <= 100);
  assert.ok(a.notes.every((n) => !/email|contact/i.test(n)), "contact notes are left out");
});

test("web addresses and fragments are not keywords", () => {
  const posting = `${POSTING} Read more at careers.acme.com and acme.io. We run multi-week+ projects and experimentation/analysis. C++ is a plus.`;
  const r = keywordMatch(resume, posting, { today: TODAY });
  for (const t of [...r.matched, ...r.missing]) assert.doesNotMatch(t, /\.(com|io)$|\/|\+$(?<!c\+\+)/, t);
});

test("a role with an empty or short posting shows no basis for a match", () => {
  for (const posting of ["", "   ", "Senior Engineer. Apply now."]) {
    const r = keywordMatch(resume, posting, { today: TODAY });
    assert.equal(r.basis, false);
    assert.match(r.reason, /No basis for a match/);
    assert.match(keywordHtml(r), /No basis for a match/);
  }
  assert.match(keywordMatch("", POSTING).reason, /resume/);
});

test("the keyword check makes no network call", () => {
  const real = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls++; throw new Error("no network in the keyword check"); };
  try { keywordMatch(resume, POSTING, { today: TODAY }); } finally { globalThis.fetch = real; }
  assert.equal(calls, 0);
  const src = readFileSync(new URL("../web/vendor/ats-checker/index.mjs", import.meta.url), "utf8") + readFileSync(new URL("../web/vendor/ats-checker/chunk-JAFFS7YZ.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(src, /\bfetch\(|XMLHttpRequest|WebSocket|sendBeacon/);
});

test("the page calls it a keyword match, not an ATS score, and offers to add missing keywords", () => {
  const html = keywordHtml(keywordMatch(resume, POSTING, { today: TODAY }));
  assert.match(html, /Keyword match: \d+%/);
  assert.match(html, /overall score: \d+ of 100/);
  assert.match(html, /not an ATS score/);
  assert.match(html, /Add to my skills/);
});

test("the vendored library matches its pinned hashes", () => {
  const readme = readFileSync(new URL("../web/vendor/ats-checker/README.md", import.meta.url), "utf8");
  for (const f of ["index.mjs", "chunk-JAFFS7YZ.mjs"]) {
    const sha = createHash("sha256").update(readFileSync(new URL(`../web/vendor/ats-checker/${f}`, import.meta.url))).digest("hex");
    assert.ok(readme.includes(`\`${f}\` | \`${sha}\``), `${f} hash ${sha} is in the vendor README`);
  }
  assert.equal(KEYWORD_LIB.license, "MIT");
  assert.match(readme, /MIT License/);
});
