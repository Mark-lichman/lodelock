// Phase 1: the public database. The store, the API, the seed and dump scripts, on node:sqlite.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { makeD1 } from "./helpers/d1.mjs";
import { putCompany, getCompany, getCompanies, dumpAll, depthOf, setStale, listCompanies } from "../worker/db/store.js";
import { handleApi } from "../worker/api.js";
import { buildRegistry, loadDocs } from "../scripts/build-registry.mjs";
import { buildValidator } from "../scripts/build-validator.mjs";
import { seedSql, docsFromDump } from "../scripts/import-registry.mjs";
import { planWrites, toYaml } from "../scripts/pull-dump.mjs";
import { writeStaleToApi } from "../scripts/update.mjs";

const AT = "2026-12-25T00:00:00.000Z";
const docs = loadDocs();
const registryDir = fileURLToPath(new URL("../registry/", import.meta.url));

async function loaded() {
  const db = makeD1();
  for (const d of docs) await putCompany(db, d, { writer: "import", at: AT });
  return db;
}

const hash = (k) => createHash("sha256").update(k).digest("hex");
const MAINT = "maintainer-key-0123456789abcdef";
const FETCH = "fetcher-key-0123456789abcdef0000";
const envFor = (db) => ({ DB: db, LODELOCK_KEYS: JSON.stringify({ [hash(MAINT)]: "maintainer:tester", [hash(FETCH)]: "fetcher:weekly" }) });
const call = (env, path, init = {}) => handleApi(new Request(`https://lodelock.test/api/lodelock/v1/${path}`, init), env);

test("every registry file round-trips through the database unchanged", async () => {
  const db = await loaded();
  for (const d of docs) assert.deepStrictEqual(await getCompany(db, d.id), d, d.id);
});

test("the match page gets the same registry.json from the database as from the YAML files", async () => {
  const db = await loaded();
  assert.equal(buildRegistry(await dumpAll(db)), buildRegistry(docs));
  assert.equal(buildRegistry(docs).replace(/\r\n/g, "\n"), readFileSync(new URL("../web/registry.json", import.meta.url), "utf8").replace(/\r\n/g, "\n"));
});

test("a fresh database rebuilds from the dump", async () => {
  const db = await loaded();
  const dump = { format: "lodelock-dump/1", companies: await dumpAll(db) };
  const fresh = makeD1();
  fresh.raw.exec(seedSql(docsFromDump(JSON.stringify(dump)), { at: AT }));
  assert.deepStrictEqual(await dumpAll(fresh), dump.companies);
});

test("the dump and a read of many records send a few queries, not queries per company", async () => {
  const db = await loaded();
  let queries = 0;
  const counted = { ...db, prepare: (sql) => { queries++; return db.prepare(sql); } };
  const ids = docs.map((d) => d.id);
  const expected = await Promise.all([...ids].sort().map((id) => getCompany(db, id)));
  assert.deepStrictEqual(await dumpAll(counted), expected);
  assert.equal(queries, 3);
  queries = 0;
  const some = [ids[2], ids[0], "no-such-company"];
  assert.deepStrictEqual(await getCompanies(counted, some), expected.filter((c) => some.includes(c.id)));
  assert.equal(queries, 3);
  queries = 0;
  // At least 200 ids, in groups of at most 90 with three queries each. Unknown ids are left out.
  const many = [...ids, ...Array.from({ length: Math.max(0, 200 - ids.length) }, (_, i) => `missing-${i}`)];
  assert.deepStrictEqual(await getCompanies(counted, many), expected);
  assert.equal(queries, 3 * Math.ceil(many.length / 90));
  assert.deepStrictEqual(await getCompanies(counted, []), []);
});

test("the dump leaves out hidden companies and rows added outside a record write", async () => {
  const db = await loaded();
  const [first, second] = docs;
  db.raw.prepare("UPDATE companies SET review = 'hidden' WHERE id = ?").run(first.id);
  const key = Object.keys(second.signals)[0];
  db.raw.prepare(`INSERT INTO evidence (id, company_id, signal, ord, kind, url, title, publisher, accessed, added_by, status)
    VALUES ('submission-1', ?, ?, 0, 'secondary', 'https://example.com', 'x', 'x', '2026-12-30', 'tester', 'claimed')`).run(second.id, key);
  const dump = await dumpAll(db);
  assert.equal(dump.some((c) => c.id === first.id), false);
  assert.deepStrictEqual(dump.find((c) => c.id === second.id), second);
});

test("depth: filings make a company full, company words only make it partial", async () => {
  assert.equal(depthOf(docs.find((d) => d.id === "patagonia")), "full");
  const onlyCompany = { id: "x", signals: { b_corp: { value: "v", status: "claimed", sources: [{ kind: "company" }] } } };
  assert.equal(depthOf(onlyCompany), "partial");
  assert.equal(depthOf({ id: "y", signals: { b_corp: { value: "v", status: "unknown", searched: ["a"] } } }), "none");
  assert.equal(depthOf({ id: "z", signals: { layoffs: { status: "claimed", events: [{ sources: [{ kind: "secondary" }] }] } } }), "light");
});

test("the change log grows on every write and refuses edits", async () => {
  const db = await loaded();
  const count = async () => (await db.prepare("SELECT COUNT(*) AS n FROM changes").first()).n;
  assert.equal(await count(), docs.length);
  // A company from a fresh intake has no signals yet, so take the first record with one.
  const fresh = (d) => Object.keys(d.signals).find((k) => !d.signals[k].stale_since);
  const doc = docs.find(fresh);
  const key = fresh(doc);
  assert.deepEqual(await setStale(db, doc.id, key, "2026-12-25", { writer: "fetcher:weekly", at: AT }), { status: 200, changed: true });
  assert.equal((await getCompany(db, doc.id)).signals[key].stale_since, "2026-12-25");
  assert.deepEqual(await setStale(db, doc.id, key, "2026-12-25", { writer: "fetcher:weekly", at: AT }), { status: 200, changed: false });
  await setStale(db, doc.id, key, null, { writer: "fetcher:weekly", at: AT });
  assert.deepStrictEqual(await getCompany(db, doc.id), doc);
  assert.equal(await count(), docs.length + 2);
  assert.throws(() => db.raw.exec("UPDATE changes SET writer = 'x'"), /append-only/);
  assert.throws(() => db.raw.exec("DELETE FROM changes"), /append-only/);
});

test("a record write keeps evidence a machine found but nobody reviewed", async () => {
  const db = await loaded();
  db.raw.exec(`INSERT INTO evidence (id, company_id, signal, ord, kind, url, accessed, quote, added_by, status)
    VALUES ('e1', 'patagonia', 'founder_mission', 0, 'leader', 'https://example.org', '2026-12-25', 'q', 'enrich', 'extracted')`);
  await putCompany(db, docs.find((d) => d.id === "patagonia"), { writer: "maintainer:tester", at: AT });
  assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM evidence WHERE id = 'e1'").first()).n, 1);
  assert.deepStrictEqual(await getCompany(db, "patagonia"), docs.find((d) => d.id === "patagonia"));
});

test("hidden companies leave the list, the record and the dump", async () => {
  const db = await loaded();
  db.raw.exec("UPDATE companies SET review = 'hidden' WHERE id = 'etsy'");
  assert.equal(await getCompany(db, "etsy"), null);
  assert.ok(!(await listCompanies(db)).some((c) => c.id === "etsy"));
  assert.equal((await dumpAll(db)).length, docs.length - 1);
});

test("API reads: list with filters, one company, 404, dump, open CORS", async () => {
  const env = envFor(await loaded());
  const list = await call(env, "companies?signal=b_corp&tag=certified");
  assert.equal(list.status, 200);
  assert.equal(list.headers.get("Access-Control-Allow-Origin"), "*");
  const ids = (await list.json()).companies.map((c) => c.id);
  assert.ok(ids.includes("patagonia") && ids.every((id) => docs.find((d) => d.id === id).signals.b_corp.tags.includes("certified")));
  const one = await (await call(env, "companies/patagonia")).json();
  assert.equal(one.review, "reviewed");
  assert.equal(one.depth, "full");
  assert.deepStrictEqual(one.company, docs.find((d) => d.id === "patagonia"));
  assert.equal((await call(env, "companies/nope")).status, 404);
  assert.equal((await call(env, "nope")).status, 404);
  const dump = await (await call(env, "dump")).json();
  assert.equal(dump.format, "lodelock-dump/1");
  assert.equal(dump.companies.length, docs.length);
  assert.deepEqual((await (await call(env, "companies/patagonia/roles")).json()).roles, []);
  assert.equal((await (await call(env, "changes")).json()).changes.length, Math.min(500, docs.length), "at most 500 changes a page");
  assert.equal((await call({}, "companies")).status, 503);
  assert.equal(await handleApi(new Request("https://lodelock.test/other"), env), null);
});

test("API writes: keys, roles, schema, reason", async () => {
  const db = await loaded();
  const env = envFor(db);
  const etsy = docs.find((d) => d.id === "etsy");
  const put = (key, payload) => call(env, "companies/etsy", { method: "PUT", headers: key ? { Authorization: `Bearer ${key}` } : {}, body: JSON.stringify(payload) });
  assert.equal((await put(null, { company: etsy, reason: "r" })).status, 401);
  assert.equal((await put("wrong-key-0123456789abcdef", { company: etsy, reason: "r" })).status, 401);
  assert.equal((await put(FETCH, { company: etsy, reason: "r" })).status, 403);
  assert.equal((await put(MAINT, { company: etsy })).status, 400);
  assert.equal((await put(MAINT, { company: { ...etsy, id: "other" }, reason: "r" })).status, 400);
  assert.equal((await put(MAINT, { company: { id: "etsy" }, reason: "r" })).status, 422);
  const edited = { ...etsy, last_reviewed: "2026-12-25" };
  const ok = await put(MAINT, { company: edited, reason: "https://github.com/Mark-lichman/lodelock/issues/1" });
  assert.equal(ok.status, 200);
  assert.deepStrictEqual(await getCompany(db, "etsy"), edited);
  const last = (await (await call(env, `changes?after=${docs.length}`)).json()).changes;
  assert.deepEqual(last.map((c) => [c.writer, c.row_key, c.reason]), [["maintainer:tester", "etsy", "https://github.com/Mark-lichman/lodelock/issues/1"]]);
  const change = (await (await call(env, `changes/${last[0].seq}`)).json()).change;
  assert.equal(change.before.last_reviewed, etsy.last_reviewed);
  assert.equal(change.after.last_reviewed, "2026-12-25");

  const patch = (body) => call(env, "companies/etsy/signals/layoffs", { method: "PATCH", headers: { Authorization: `Bearer ${FETCH}` }, body: JSON.stringify(body) });
  assert.equal((await patch({ stale_since: "soon" })).status, 400);
  assert.equal((await call(env, "companies/etsy/signals/nope", { method: "PATCH", headers: { Authorization: `Bearer ${FETCH}` }, body: '{"stale_since":null}' })).status, 404);
  assert.deepEqual(await (await patch({ stale_since: "2026-12-25" })).json(), { ok: true, changed: true });
  const big = await call(env, "companies/etsy", { method: "PUT", headers: { Authorization: `Bearer ${MAINT}` }, body: "x".repeat(300_000) });
  assert.equal(big.status, 413);
});

test("the weekly update sends stale marks through the API", async () => {
  const db = await loaded();
  const env = envFor(db);
  const fetch = (url, init) => handleApi(new Request(url, init), env);
  const results = [{ company: { id: "etsy" }, stale: [{ key: "layoffs", action: "mark", date: "2026-12-25", newest: "2025-01-01" }] }];
  assert.equal(await writeStaleToApi(results, "https://lodelock.test/api/lodelock/v1", FETCH, { fetch }), 1);
  assert.equal((await getCompany(db, "etsy")).signals.layoffs.stale_since, "2026-12-25");
  assert.equal(await writeStaleToApi(results, "https://lodelock.test/api/lodelock/v1/", FETCH, { fetch }), 0);
});

test("the nightly dump writes only changed files, and its YAML reads back the same", async () => {
  for (const d of docs) assert.deepStrictEqual(parse(toYaml(d)), d, d.id);
  assert.deepEqual(planWrites(docs, registryDir), { write: [], remove: [] });
  const changed = docs.map((d) => (d.id === "etsy" ? { ...d, last_reviewed: "2026-12-25" } : d)).filter((d) => d.id !== "rolex");
  const plan = planWrites(changed, registryDir);
  assert.deepEqual(plan.write.map((w) => w.file), ["etsy.yaml"]);
  assert.deepEqual(plan.remove, ["rolex.yaml"]);
  assert.throws(() => planWrites(docs.slice(0, 5), registryDir), /stopping/);
  assert.throws(() => planWrites([{ ...docs[0], id: "../x" }], registryDir), /schema|bad id/);
});

test("the Worker's schema check is up to date", () => {
  const file = readFileSync(new URL("../worker/db/validate-company.js", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  assert.equal(file, buildValidator());
});
