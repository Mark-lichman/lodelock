// Phase 5: the live board check, the posting route and the roles history. No network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeD1 } from "./helpers/d1.mjs";
import { putCompany, listRoles, roleHistory } from "../worker/db/store.js";
import { handleApi } from "../worker/api.js";
import { checkBoards, getPosting, htmlToText, parseRoleId, fetchPosting } from "../worker/roles.js";

const NOW = new Date("2026-12-25T10:00:00Z");
const BODY = "<p>We build data pipelines in Python and Go.</p><ul><li>Kafka</li><li>PostgreSQL</li></ul>";

// A fake job board: the Greenhouse list and one posting call.
function fakeWeb({ live = ["101"], gone = false, down = false } = {}, seen = []) {
  return async (url) => {
    seen.push(url);
    if (down) return new Response("busy", { status: 503 });
    const one = /greenhouse\.io\/v1\/boards\/acme\/jobs\/(\d+)$/.exec(url);
    if (one) return live.includes(one[1]) && !gone ? Response.json({ id: Number(one[1]), content: BODY.replace(/</g, "&lt;").replace(/>/g, "&gt;") }) : new Response("{}", { status: 404 });
    if (/greenhouse\.io\/v1\/boards\/acme\/jobs$/.test(url)) return gone ? new Response("{}", { status: 404 }) : Response.json({ jobs: live.map((id) => ({ id: Number(id) })) });
    return new Response("nope", { status: 404 });
  };
}

async function seed() {
  const db = makeD1();
  await putCompany(db, { id: "acme", name: "Acme", country: "US", website: "https://acme.example", last_reviewed: "2026-12-01", signals: {} }, { writer: "import", at: NOW.toISOString() });
  const row = (id, title, fn, level, firstSeen, lastSeen, closed = null) => db.prepare(`INSERT INTO roles (id, company_id, title, function, level, location, remote, pay_min, pay_max, url, first_seen, last_seen, closed_at)
    VALUES (?, 'acme', ?, ?, ?, 'New York', NULL, NULL, NULL, ?, ?, ?, ?)`).bind(`greenhouse:acme:${id}`, title, fn, level, `https://boards.greenhouse.io/acme/jobs/${id}`, firstSeen, lastSeen, closed);
  await db.batch([
    db.prepare("INSERT INTO boards (company_id, ats, board, last_ok) VALUES ('acme', 'greenhouse', 'acme', '2026-12-20')"),
    row(101, "Senior Software Engineer", "engineering", "senior", "2026-12-01", "2026-12-24"),
    row(102, "Staff Engineer", "engineering", "staff", "2026-11-15", "2026-12-24"),
    row(90, "Senior Software Engineer", "engineering", "senior", "2026-03-01", "2026-05-01", "2026-05-02"),
    row(10, "Designer", "design", "mid", "2024-01-01", "2024-06-01", "2024-06-02"),
  ]);
  return db;
}
const get = (db, path, deps = {}) => handleApi(new Request(`https://lodelock.test/api/lodelock/v1/${path}`), { DB: db }, deps);

test("the live check closes a role the board dropped, so it no longer shows as open", async () => {
  const db = await seed();
  assert.equal((await listRoles(db, { company: "acme", open: true })).length, 2);
  const res = await checkBoards(db, { fetchFn: fakeWeb({ live: ["101"] }), now: NOW });
  assert.deepEqual(res, [{ ats: "greenhouse", board: "acme", state: "ok", closed: 1 }]);
  const open = await listRoles(db, { company: "acme", open: true });
  assert.deepEqual(open.map((r) => r.id), ["greenhouse:acme:101"]);
  assert.equal(open[0].checked_at, NOW.toISOString());
  // A board read within the hour is not read again.
  const seen = [];
  assert.deepEqual(await checkBoards(db, { fetchFn: fakeWeb({}, seen), now: new Date(NOW.getTime() + 600_000) }), []);
  assert.equal(seen.length, 0);
});

test("a board that is gone closes its roles, and a board that does not answer closes none", async () => {
  const db = await seed();
  assert.equal((await checkBoards(db, { fetchFn: fakeWeb({ down: true }), now: NOW }))[0].state, "error");
  assert.equal((await listRoles(db, { open: true })).length, 2);
  const later = new Date(NOW.getTime() + 2 * 3600_000);
  assert.equal((await checkBoards(db, { fetchFn: fakeWeb({ gone: true }), now: later }))[0].closed, 2);
  assert.equal((await listRoles(db, { open: true })).length, 0);
});

test("the company roles route checks the live board first, and returns the 12-month history", async () => {
  const db = await seed();
  const r = await get(db, "companies/acme/roles?open=1&live=1", { fetch: fakeWeb({ live: ["102"] }) });
  assert.equal(r.status, 200);
  const data = await r.json();
  assert.deepEqual(data.roles.map((x) => x.id), ["greenhouse:acme:102"]);
  assert.equal(data.checked[0].closed, 1);
  // The history counts roles seen in the last 12 months, open or closed, and drops the 2024 designer.
  assert.deepEqual(data.history.map((h) => [h.function, h.level, h.n]), [["engineering", "senior", 2], ["engineering", "staff", 1]]);
});

test("the roles history route counts by company, function and level", async () => {
  const db = await seed();
  const all = await (await get(db, "roles/history?since=2024-01-01")).json();
  assert.equal(all.history.reduce((n, h) => n + h.n, 0), 4);
  assert.deepEqual(await roleHistory(db, { since: "2026-06-01" }), [{ company_id: "acme", function: "engineering", level: "senior", n: 1 }, { company_id: "acme", function: "engineering", level: "staff", n: 1 }]);
  const open = await (await get(db, "roles?open=1&limit=5000")).json();
  assert.equal(open.roles.length, 2);
  assert.equal(open.next, null, "one page holds them all");
});

test("the roles route pages with offset, so no open role is cut off", async () => {
  const db = await seed();
  const first = await (await get(db, "roles?open=1&limit=1")).json();
  assert.equal(first.roles.length, 1);
  assert.equal(first.next, 1);
  const second = await (await get(db, "roles?open=1&limit=1&offset=1")).json();
  assert.equal(second.roles.length, 1);
  assert.notEqual(second.roles[0].id, first.roles[0].id);
  const third = await (await get(db, `roles?open=1&limit=1&offset=${second.next}`)).json();
  assert.deepEqual([third.roles.length, third.next], [0, null]);
  const capped = await (await get(db, "roles?open=1&limit=99999")).json();
  assert.equal(capped.roles.length, 2, "a limit over the page size is held to it");
});

test("the roles route pages with after, and roles of one day stay in order", async () => {
  const db = await seed();
  const role = (n, day) => db.prepare(`INSERT INTO roles (id, company_id, title, function, level, url, first_seen, last_seen) VALUES (?, 'acme', 'Engineer', 'engineering', 'mid', 'https://x.example', ?, ?)`).bind(`greenhouse:acme:9${n}`, day, day);
  await db.batch([1, 2, 3, 4, 5, 6, 7].map((n) => role(n, n < 6 ? "2026-12-11" : "2026-12-12")));
  const all = (await listRoles(db, { open: true })).map((r) => r.id);
  const walked = [];
  let after = "";
  while (after != null) {
    const page = await (await get(db, `roles?open=1&limit=2&after=${encodeURIComponent(after)}`)).json();
    walked.push(...page.roles.map((r) => r.id));
    after = page.after;
  }
  assert.deepEqual(walked, all);
});

test("the edge keeps the match page's role list for three hours, and the role counts and growth signals for a day", async () => {
  const db = await seed();
  const kept = new Map();
  const before = globalThis.caches;
  globalThis.caches = { default: { match: async (k) => kept.get(k.url)?.clone(), put: async (k, r) => void kept.set(k.url, r) } };
  try {
    for (const [path, age] of [["roles?open=1&limit=5000", 10800], ["roles/history?since=2026-01-01", 86400], ["growth", 86400]]) {
      const first = await get(db, path);
      assert.equal(first.headers.get("Cache-Control"), `public, max-age=${age}`);
      const body = await first.text();
      await db.prepare("DELETE FROM roles").run();
      assert.equal(await (await get(db, path)).text(), body, `${path} comes from the edge`);
      assert.equal(await (await get(db, `${path}${path.includes("?") ? "&" : "?"}x=1`)).text(), body, "an unknown parameter does not skip the edge");
    }
    await get(db, "roles?open=1&limit=5000&function=design");
    await get(db, "companies/acme/roles?open=1");
    assert.equal(kept.size, 3, "a filtered list and a company's own roles are not kept");
  } finally { globalThis.caches = before; }
});

test("the posting route reads the board, caches the text for 6 hours, and sends nothing but the role id", async () => {
  const db = await seed();
  const seen = [];
  const fetchFn = fakeWeb({ live: ["101"] }, seen);
  const first = await getPosting(db, "greenhouse:acme:101", { fetchFn, now: NOW });
  assert.equal(first.status, 200);
  assert.match(first.data.text, /data pipelines in Python and Go/);
  assert.match(first.data.text, /- Kafka/);
  assert.doesNotMatch(first.data.text, /[<>]/);
  assert.deepEqual(seen, ["https://boards-api.greenhouse.io/v1/boards/acme/jobs/101"]);
  await getPosting(db, "greenhouse:acme:101", { fetchFn, now: new Date(NOW.getTime() + 5 * 3600_000) });
  assert.equal(seen.length, 1, "cached");
  await getPosting(db, "greenhouse:acme:101", { fetchFn, now: new Date(NOW.getTime() + 7 * 3600_000) });
  assert.equal(seen.length, 2, "read again after 6 hours");
  // Through the API, with an encoded role id.
  const r = await get(db, `roles/${encodeURIComponent("greenhouse:acme:101")}/posting`, { fetch: fetchFn });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).role_id, "greenhouse:acme:101");
});

test("a posting the board dropped closes the role, and unknown or unsupported roles say so", async () => {
  const db = await seed();
  const gone = await getPosting(db, "greenhouse:acme:102", { fetchFn: fakeWeb({ live: ["101"] }), now: NOW });
  assert.equal(gone.status, 410);
  assert.deepEqual((await listRoles(db, { open: true })).map((r) => r.id), ["greenhouse:acme:101"]);
  assert.equal((await getPosting(db, "greenhouse:acme:999", { fetchFn: fakeWeb(), now: NOW })).status, 404);
  await db.prepare("INSERT INTO roles (id, company_id, title, function, level, url, first_seen, last_seen) VALUES ('workday:acme:1', 'acme', 'Engineer', 'engineering', 'mid', 'https://acme.example/jobs/1', '2026-12-01', '2026-12-24')").run();
  assert.equal((await getPosting(db, "workday:acme:1", { fetchFn: fakeWeb(), now: NOW })).status, 501);
  assert.equal((await getPosting(db, "greenhouse:acme:101", { fetchFn: fakeWeb({ down: true }), now: NOW })).status, 502);
});

test("posting text comes out plain from each board's format", async () => {
  assert.deepEqual(parseRoleId("lever:acme:abc-123"), { ats: "lever", board: "acme", job: "abc-123" });
  assert.equal(htmlToText("&lt;p&gt;Go &amp;amp; Rust&lt;/p&gt;"), "Go & Rust");
  assert.equal(htmlToText("<script>x()</script><h2>About</h2><p>We&#39;re small.</p>"), "About\n\nWe're small.");
  const fake = (data) => async () => Response.json(data);
  assert.match((await fetchPosting("lever", "acme", "abc", fake({ descriptionPlain: "Build things.", lists: [{ text: "You have", content: "<li>Go</li>" }], additionalPlain: "Remote ok." }))).text, /Build things\.\n\nYou have\n- Go\n\nRemote ok\./);
  assert.equal((await fetchPosting("ashby", "acme", "u-1", fake({ jobs: [{ id: "u-1", descriptionPlain: "Ashby text" }] }))).text, "Ashby text");
  assert.equal((await fetchPosting("ashby", "acme", "u-2", fake({ jobs: [{ id: "u-1", descriptionPlain: "Ashby text" }] }))).gone, true);
  assert.equal((await fetchPosting("workable", "acme", "ab12cd", fake({ jobs: [{ shortcode: "AB12CD", description: "<p>Workable text</p>" }] }))).text, "Workable text");
  assert.match((await fetchPosting("smartrecruiters", "acme", "7", fake({ jobAd: { sections: { jobDescription: { text: "<p>SR job</p>" }, qualifications: { text: "<p>SR quals</p>" } } } }))).text, /SR job\n\nSR quals/);
});

test("the boards route lists every board with its company", async () => {
  const db = await seed();
  const data = await (await get(db, "boards")).json();
  assert.ok(data.boards.length >= 1);
  assert.deepEqual(Object.keys(data.boards[0]).sort(), ["ats", "board", "company_id", "last_ok"]);
  assert.equal(data.boards[0].company_id, "acme");
});
