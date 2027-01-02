// The match page's large answers: requests that arrive together share one database read. No network, and no edge cache,
// so each request stands for a different Cloudflare location.
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeD1 } from "./helpers/d1.mjs";
import { putCompany } from "../worker/db/store.js";
import { handleApi } from "../worker/api.js";
import { sharedRead, splitText, isNextPage } from "../worker/db/shared.js";

const get = (db, path) => handleApi(new Request(`https://lodelock.test/api/lodelock/v1/${path}`), { DB: db }, {});
const count = (db, table) => db.raw.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;
const tick = () => new Promise((r) => setTimeout(r, 1));

// A database that counts the queries whose text matches.
function counting(db, pattern) {
  const seen = { n: 0 };
  return [{ ...db, prepare: (sql) => { if (pattern.test(sql)) seen.n++; return db.prepare(sql); } }, seen];
}

async function seed(roles = 3) {
  const db = makeD1();
  await putCompany(db, { id: "acme", name: "Acme", country: "US", website: "https://acme.example", last_reviewed: "2026-12-01", signals: {} }, { writer: "import" });
  const day = new Date(Date.now() - 5 * 86400_000).toISOString().slice(0, 10);
  const add = db.raw.prepare("INSERT INTO roles (id, company_id, title, function, level, url, first_seen, last_seen) VALUES (?, 'acme', 'Engineer', 'engineering', 'mid', 'https://x.example', ?, ?)");
  db.raw.exec("BEGIN");
  for (let i = 0; i < roles; i++) add.run(`greenhouse:acme:${String(i).padStart(6, "0")}`, day, day);
  db.raw.exec("COMMIT");
  return db;
}

test("20 loads at once share one read of each large answer", async () => {
  const since = new Date(); since.setUTCFullYear(since.getUTCFullYear() - 1);
  for (const [path, query] of [["growth", /AS last30/], ["roles?open=1&limit=5000", /^SELECT r\.\*/], ["registry", /FROM companies/],
    [`roles/history?since=${since.toISOString().slice(0, 10)}`, /COUNT\(\*\) AS n FROM roles/]]) {
    const plain = await seed();
    const [one, alone] = counting(plain, query);
    const want = await (await get(one, path)).text();
    assert.ok(alone.n > 0, `${path}: the pattern finds its query`);
    plain.raw.exec("DELETE FROM shared_reads");
    const [db, seen] = counting(plain, query);
    const texts = await Promise.all(Array.from({ length: 20 }, async () => (await get(db, path)).text()));
    assert.equal(seen.n, alone.n, `${path}: 20 loads cost one read`);
    assert.ok(texts.every((t) => t === want), `${path}: every load gets the same answer`);
    assert.equal(count(plain, "shared_locks"), 0, `${path}: no lock stays`);
  }
});

test("a later page is shared only when a kept page names it, so a made-up cursor or date stores nothing", async () => {
  const db = await seed(5001);
  await get(db, "roles?open=1&limit=5000&after=2026-01-01%7Cmade-up");
  await get(db, "growth?since=2020-01-01");
  await get(db, "roles/history?since=2020-01-01");
  assert.equal(count(db, "shared_reads"), 0);
  const first = await (await get(db, "roles?open=1&limit=5000")).json();
  assert.ok(first.after);
  const path = `roles?open=1&limit=5000&after=${encodeURIComponent(first.after)}`;
  assert.equal(await isNextPage(db, path), true);
  const [counted, seen] = counting(db, /^SELECT r\.\*/);
  const pages = await Promise.all([1, 2, 3].map(async () => (await get(counted, path)).json()));
  assert.equal(seen.n, 1);
  assert.ok(pages.every((p) => p.roles.length === 1 && p.after === null));
});

test("a copy keeps its first end time, and an old copy is made again", async () => {
  const db = makeD1();
  let n = 0;
  const make = async () => ({ text: `v${++n}` });
  assert.deepEqual(await sharedRead(db, "p", 100, make), { text: "v1", seconds: 100 });
  db.raw.exec(`UPDATE shared_reads SET expires_at = ${Date.now() + 40_500}`);
  const again = await sharedRead(db, "p", 100, make);
  assert.equal(again.text, "v1");
  assert.ok(again.seconds <= 40 && again.seconds >= 38, "a late reader does not extend the copy");
  db.raw.exec("UPDATE shared_reads SET expires_at = 1");
  assert.equal((await sharedRead(db, "p", 100, make)).text, "v2");
  assert.equal(count(db, "shared_reads"), 1, "the old copy is gone");
});

test("a failed read frees the lock, and a request that stopped halfway does not block the next one", async () => {
  const db = makeD1();
  await assert.rejects(sharedRead(db, "p", 100, async () => { throw new Error("down"); }), /down/);
  assert.equal(count(db, "shared_locks"), 0);
  db.raw.exec("INSERT INTO shared_locks VALUES ('p', 'dead', 1)");
  assert.equal((await sharedRead(db, "p", 100, async () => ({ text: "ok" }))).text, "ok");
});

test("a request that waits too long, or a database without the tables, still gets an answer", async () => {
  const db = makeD1();
  db.raw.exec(`INSERT INTO shared_locks VALUES ('p', 'busy', ${Date.now() + 60_000})`);
  let waits = 0;
  assert.equal((await sharedRead(db, "p", 100, async () => ({ text: "own" }), { wait: async () => { waits++; await tick(); } })).text, "own");
  assert.equal(waits, 15);
  assert.equal(count(db, "shared_reads"), 0, "only the request with the lock stores a copy");
  const log = console.error; console.error = () => {};
  try {
    db.raw.exec("DROP TABLE shared_reads; DROP TABLE shared_locks");
    assert.equal((await sharedRead(db, "p", 100, async () => ({ text: "own" }))).text, "own");
  } finally { console.error = log; }
});

test("a long answer splits into parts and joins back the same", async () => {
  const text = "a😀é".repeat(5);
  for (const size of [1, 2, 3, 4]) {
    const parts = splitText(text, size);
    assert.equal(parts.join(""), text);
    if (size > 1) assert.ok(parts.every((p) => p.isWellFormed()), `size ${size}`);
  }
  const db = makeD1(), long = "x".repeat(1_000_000);
  await sharedRead(db, "p", 100, async () => ({ text: long }));
  assert.equal(count(db, "shared_reads"), 3);
  assert.equal((await sharedRead(db, "p", 100, async () => { throw new Error("not made again"); })).text, long);
});
