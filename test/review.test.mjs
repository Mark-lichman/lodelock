// Phase 8: the review backlog script, run against the API in process. No network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { makeD1 } from "./helpers/d1.mjs";
import { putCompany, reviewOf } from "../worker/db/store.js";
import { handleApi } from "../worker/api.js";
import { run, approved, backlogLines } from "../scripts/review.mjs";

const KEY = "maintainer-key-0123456789abcdef";
const API = "https://lodelock.test/api/lodelock/v1/";

async function setup() {
  const db = makeD1();
  const at = "2026-12-20T00:00:00Z";
  await putCompany(db, { id: "figma", name: "Figma", country: "XX", website: "https://www.figma.com", last_reviewed: "2026-12-20", review: "unreviewed", signals: {} }, { writer: "scout:test", at, review: "unreviewed" });
  await putCompany(db, { id: "gitlab", name: "GitLab", country: "US", website: "https://about.gitlab.com", last_reviewed: "2026-12-20", review: "unreviewed", signals: {} }, { writer: "scout:test", at, review: "unreviewed" });
  const env = { DB: db, LODELOCK_KEYS: JSON.stringify({ [createHash("sha256").update(KEY).digest("hex")]: "maintainer:tester" }) };
  const fetchFn = (url, init) => handleApi(new Request(url, init), env, {});
  return { db, fetchFn };
}

test("list shows each unreviewed company with its depth, website and evidence", async () => {
  const { fetchFn } = await setup();
  const out = [];
  assert.equal(await run(["list"], { api: API, fetchFn, log: (s) => out.push(s) }), 2);
  assert.match(out[0], /^figma\s+XX\s+none\s+https:\/\/www\.figma\.com\s+no evidence yet/m);
  assert.deepEqual(backlogLines([]), []);
});

test("approve marks a company reviewed, and a company with no country stays unreviewed", async () => {
  const { db, fetchFn } = await setup();
  const log = () => {};
  assert.equal(await run(["approve", "gitlab", "--reason=checked the website and the board"], { api: API, key: KEY, fetchFn, log }), true);
  assert.equal(await reviewOf(db, "gitlab"), "reviewed");
  assert.equal(await run(["approve", "gitlab", "--reason=again"], { api: API, key: KEY, fetchFn, log }), false, "already reviewed");
  // Figma still has the unknown country XX: a maintainer sets the country first.
  await assert.rejects(run(["approve", "figma", "--reason=x"], { api: API, key: KEY, fetchFn, log }), /no country yet/);
  assert.equal(await reviewOf(db, "figma"), "unreviewed");
  await assert.rejects(run(["approve", "figma"], { api: API, key: KEY, fetchFn, log }), /reason/);
  await assert.rejects(run(["approve", "figma", "--reason=x"], { api: API, key: "", fetchFn, log }), /MAINTAINER_KEY/);
  await assert.rejects(run(["list"], { api: "https://x.test/", fetchFn, log }), /LODELOCK_API/);
  assert.deepEqual(approved({ id: "a", review: "unreviewed", last_reviewed: "2026-01-01" }, "2026-12-26"), { id: "a", review: "reviewed", last_reviewed: "2026-12-26" });
});
