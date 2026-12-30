// D1 bills every row a query reads. The scout intake and the hourly board check must not read whole tables.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { makeD1 } from "./helpers/d1.mjs";
import { handleApi } from "../worker/api.js";
import { openRolesOfBoard } from "../worker/intake.js";
import { checkBoards } from "../worker/roles.js";

const NOW = new Date("2026-12-26T10:00:00Z");
const SCOUT = "scout-key-0123456789abcdef00000";
const hash = (k) => createHash("sha256").update(k).digest("hex");

// The D1 stand-in, with a list of every SQL text the code prepares.
function recordingD1() {
  const db = makeD1();
  const sql = new Set();
  const prepare = db.prepare;
  db.prepare = (s) => { sql.add(s); return prepare(s); };
  return { db, sql };
}

// The tables that grow with each scout run. A full scan of one of them costs thousands of reads.
const BIG = /SCAN (roles|intake|boards)\b/;
function scans(db, sql) {
  const out = [];
  for (const s of sql) {
    if (!/^\s*(SELECT|UPDATE|DELETE)/i.test(s)) continue;
    const n = (s.match(/\?/g) ?? []).length;
    const plan = db.raw.prepare(`EXPLAIN QUERY PLAN ${s}`).all(...Array(n).fill("x")).map((r) => r.detail).join(" | ");
    if (BIG.test(plan)) out.push(`${plan}  <-  ${s.replace(/\s+/g, " ").slice(0, 120)}`);
  }
  return out;
}

const web = async (url) => {
  if (/boards-api\.greenhouse\.io\/v1\/boards\/tidewater\/jobs/.test(url)) return Response.json({ jobs: [{ id: 101 }] });
  if (url.startsWith("https://tidewater.example")) return new Response("<html>ok</html>", { status: 200, headers: { "Content-Type": "text/html" } });
  return new Response("nope", { status: 404 });
};

test("the scout intake reads no whole table of roles, intake rows or boards", async () => {
  const { db, sql } = recordingD1();
  const env = { DB: db, LODELOCK_KEYS: JSON.stringify({ [hash(SCOUT)]: "scout:verified-job-scout" }) };
  const item = (roles) => ({ company: { name: "Tidewater Labs", website: "https://tidewater.example" }, board: { ats: "greenhouse", board: "tidewater" },
    roles, complete: true });
  const role = (id) => ({ job_id: String(id), title: "Engineer", url: `https://boards.greenhouse.io/tidewater/jobs/${id}` });
  const send = (roles) => handleApi(new Request("https://lodelock.test/api/lodelock/v1/intake", {
    method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${SCOUT}` },
    body: JSON.stringify({ format: "lodelock-intake/1", sent_at: "2026-12-26T09:59:00Z", client: "test", items: [item(roles)] }),
  }), env, { fetch: web, now: NOW });
  assert.equal((await send([role(101), role(102)])).status, 200);
  // The second send knows the board and closes role 102, so it runs the known-board and close queries too.
  assert.equal((await send([role(101)])).status, 200);
  assert.deepEqual(scans(db, sql), []);
});

test("the hourly board check reads no whole table", async () => {
  const { db, sql } = recordingD1();
  db.raw.exec(`INSERT INTO companies (id, name, country, review, depth, created_at) VALUES ('tidewater', 'Tidewater Labs', 'US', 'unreviewed', 'none', '2026-12-01');
    INSERT INTO boards (company_id, ats, board) VALUES ('tidewater', 'greenhouse', 'tidewater');
    INSERT INTO roles (id, company_id, title, function, url, first_seen, last_seen) VALUES
      ('greenhouse:tidewater:101', 'tidewater', 'Engineer', 'engineering', 'https://x.test', '2026-12-01', '2026-12-01'),
      ('greenhouse:tidewater:102', 'tidewater', 'Engineer', 'engineering', 'https://x.test', '2026-12-01', '2026-12-01');`);
  const out = await checkBoards(db, { fetchFn: web, now: NOW });
  assert.equal(out.length, 1);
  // The board lists only 101, so the check closes 102.
  assert.equal(db.raw.prepare("SELECT closed_at FROM roles WHERE id = 'greenhouse:tidewater:102'").get().closed_at, "2026-12-26");
  assert.deepEqual(scans(db, sql), []);
});

test("a board's open roles leave out other boards whose names start the same way", async () => {
  const db = makeD1();
  db.raw.prepare("INSERT INTO companies (id, name, country, review, depth, created_at) VALUES ('acme', 'Acme', 'US', 'unreviewed', 'none', '2026-12-01')").run();
  const add = (id, closed = null) => db.raw.prepare(`INSERT INTO roles (id, company_id, title, function, url, first_seen, last_seen, closed_at)
    VALUES (?, 'acme', 'Engineer', 'engineering', 'https://x.test', '2026-12-01', '2026-12-01', ?)`).run(id, closed);
  add("greenhouse:acme:1");
  add("greenhouse:acme:2", "2026-12-02");
  add("greenhouse:acme-2:3");
  add("greenhouse:acmex:4");
  add("greenhouse:acme;:5");
  add("lever:acme:6");
  assert.deepEqual((await openRolesOfBoard(db, "greenhouse", "Acme")).map((r) => r.id), ["greenhouse:acme:1"]);
});
