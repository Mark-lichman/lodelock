// Phase 3: scout intake, roles history and the enrichment queue. No network, no Claude.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { makeD1 } from "./helpers/d1.mjs";
import { putCompany, getCompany, listRoles } from "../worker/db/store.js";
import { handleApi, runQueue } from "../worker/api.js";
import { classifyFunction, classifyLevel, normName, slugify, liveJobIds, guessWebsite, LIMITS } from "../worker/intake.js";
import { buildValidator } from "../scripts/build-validator.mjs";

const NOW = new Date("2026-12-26T10:00:00Z");
const hash = (k) => createHash("sha256").update(k).digest("hex");
const SCOUT = "scout-key-0123456789abcdef00000";
const MAINT = "maintainer-key-0123456789abcdef";
const envFor = (db) => ({ DB: db, LODELOCK_KEYS: JSON.stringify({ [hash(SCOUT)]: "scout:verified-job-scout", [hash(MAINT)]: "maintainer:tester" }) });

// A fake web: two Greenhouse boards and two company websites.
const BOARDS = {
  tidewater: { jobs: [{ id: 101 }, { id: 102 }] },
  emptyco: { jobs: [] },
  jobgether: { jobs: [{ id: 1 }] },
  "acme-2": { jobs: [{ id: 7 }] },
};
function fakeFetch(seen = []) {
  return async (url) => {
    seen.push(url);
    const gh = /boards-api\.greenhouse\.io\/v1\/boards\/([^/]+)\/jobs/.exec(url);
    if (gh) {
      const b = BOARDS[decodeURIComponent(gh[1])];
      return b ? Response.json(b) : new Response("{}", { status: 404 });
    }
    if (url.startsWith("https://tidewater.example") || url.startsWith("https://acme.example")) return new Response("<html>ok</html>", { status: 200, headers: { "Content-Type": "text/html" } });
    return new Response("nope", { status: 404 });
  };
}

const role = (id, title, extra = {}) => ({ job_id: String(id), title, url: `https://boards.greenhouse.io/tidewater/jobs/${id}`, ...extra });
const body = (items) => ({ format: "lodelock-intake/1", sent_at: "2026-12-26T09:59:00Z", client: "verified-job-scout 0.9", items });
const tidewater = (roles, extra = {}) => ({ company: { name: "Tidewater Labs", website: "https://tidewater.example" }, board: { ats: "greenhouse", board: "tidewater" }, roles, complete: true, ...extra });

const post = (env, data, key, deps = { fetch: fakeFetch() }) => handleApi(new Request("https://lodelock.test/api/lodelock/v1/intake", {
  method: "POST", headers: { "Content-Type": "application/json", "CF-Connecting-IP": "203.0.113.9", ...(key ? { Authorization: `Bearer ${key}` } : {}) }, body: JSON.stringify(data),
}), env, deps);

test("titles map to a function and a level", () => {
  assert.equal(classifyFunction("Senior Software Engineer, Payments"), "engineering");
  assert.equal(classifyFunction("Staff Product Designer"), "design");
  assert.equal(classifyFunction("Director of Product Management"), "product");
  assert.equal(classifyFunction("Data Scientist II"), "data");
  assert.equal(classifyFunction("Research Engineer, Alignment"), "research");
  assert.equal(classifyFunction("Office Manager"), "other");
  assert.equal(classifyLevel("Senior Software Engineer"), "senior");
  assert.equal(classifyLevel("Staff Product Designer"), "staff");
  assert.equal(classifyLevel("Product Manager"), "mid");
  assert.equal(classifyLevel("Engineering Manager, Platform"), "lead");
  assert.equal(classifyLevel("VP, Engineering"), "exec");
  assert.equal(classifyLevel("Head of Design"), "director");
  assert.equal(classifyLevel("Software Engineering Intern"), "junior");
});

test("names compare without legal suffixes", () => {
  assert.equal(normName("Tidewater Labs, Inc."), normName("tidewater labs"));
  assert.equal(slugify("Ben & Jerry's Homemade, Inc."), "ben-and-jerry-s-homemade");
});

test("the intake schema has no field for a person, and its validator is up to date", () => {
  const schema = JSON.parse(readFileSync(new URL("../schema/intake.schema.json", import.meta.url), "utf8"));
  assert.doesNotMatch(JSON.stringify(schema.properties.items), /profile|resume|email|applied|score|phone/i);
  assert.equal(readFileSync(new URL("../worker/db/validate-intake.js", import.meta.url), "utf8").replace(/\r\n/g, "\n"), buildValidator("intake"));
});

test("a scout run adds a new company with its roles, queued for enrichment", async () => {
  const db = makeD1();
  const res = await post(envFor(db), body([tidewater([role(101, "Senior Data Engineer", { remote: true, posted: "2026-12-20" }), role(102, "Product Designer")])]), SCOUT);
  assert.equal(res.status, 200);
  const out = await res.json();
  assert.equal(out.accepted, 1);
  assert.equal(out.results[0].company_id, "tidewater-labs");
  const doc = await getCompany(db, "tidewater-labs");
  assert.deepEqual({ ...doc }, { id: "tidewater-labs", name: "Tidewater Labs", country: "XX", website: "https://tidewater.example", last_reviewed: doc.last_reviewed, review: "unreviewed", signals: {} });
  const meta = await db.prepare("SELECT review, depth, enrich_state FROM companies WHERE id = ?").bind("tidewater-labs").first();
  assert.deepEqual(meta, { review: "unreviewed", depth: "none", enrich_state: "queued" });
  const roles = await listRoles(db, { company: "tidewater-labs" });
  assert.equal(roles.length, 2);
  const de = roles.find((r) => r.title === "Senior Data Engineer");
  assert.equal(de.id, "greenhouse:tidewater:101");
  assert.equal(de.function, "data");
  assert.equal(de.level, "senior");
  assert.equal(de.remote, true);
  assert.equal(de.first_seen, "2026-12-20");
  const log = await db.prepare("SELECT state, sender, payload FROM intake").all();
  assert.equal(log.results[0].sender, "scout:verified-job-scout");
  assert.doesNotMatch(log.results[0].payload, /Senior Data Engineer/, "the intake log keeps counts, not every role");
});

test("the next run refreshes roles, closes a missing one, and reopens it when it returns", async () => {
  const db = makeD1();
  const env = envFor(db);
  await post(env, body([tidewater([role(101, "Senior Data Engineer"), role(102, "Product Designer")])]), SCOUT);
  const second = await (await post(env, body([tidewater([role(101, "Senior Data Engineer")])]), SCOUT)).json();
  assert.equal(second.results[0].state, "merged");
  assert.deepEqual(second.results[0].roles, { open: 1, closed: 1 });
  const closed = (await listRoles(db, { company: "tidewater-labs" })).find((r) => r.id.endsWith(":102"));
  assert.ok(closed.closed_at);
  assert.equal((await listRoles(db, { company: "tidewater-labs", open: true })).length, 1);
  // An incomplete list (a searched board) never closes roles.
  await post(env, body([tidewater([], { complete: false })]), SCOUT);
  assert.equal((await listRoles(db, { company: "tidewater-labs", open: true })).length, 1);
  await post(env, body([tidewater([role(101, "Senior Data Engineer"), role(102, "Product Designer")])]), SCOUT);
  const back = (await listRoles(db, { company: "tidewater-labs" })).find((r) => r.id.endsWith(":102"));
  assert.equal(back.closed_at, null);
});

test("a sender with no key gets only roles the board lists now, and closes nothing", async () => {
  const db = makeD1();
  const env = envFor(db);
  const out = await (await post(env, body([tidewater([role(101, "Senior Data Engineer"), role(999, "Fake role")])]))).json();
  assert.equal(out.accepted, 1);
  const roles = await listRoles(db, { company: "tidewater-labs" });
  assert.deepEqual(roles.map((r) => r.id), ["greenhouse:tidewater:101"], "role 999 is not on the live board");
  await post(env, body([tidewater([])]));
  assert.equal((await listRoles(db, { company: "tidewater-labs", open: true })).length, 1, "no key, no closing");
  const sender = (await db.prepare("SELECT sender FROM intake LIMIT 1").first()).sender;
  assert.match(sender, /^ip:[0-9a-f]{16}$/, "the IP is stored only as a hash");
  const workday = { company: { name: "Big Health" }, board: { ats: "workday", board: "big.wd5.myworkdayjobs.com Careers" }, roles: [] };
  assert.equal((await (await post(env, body([workday]))).json()).results[0].reason, "a workday board needs a sender key");
});

test("intake checks reject bad items, with a reason each", async () => {
  const db = makeD1();
  const env = envFor(db);
  const items = [
    { company: { name: "Empty Co" }, board: { ats: "greenhouse", board: "emptyco" }, roles: [] },
    { company: { name: "Gone Co" }, board: { ats: "greenhouse", board: "goneco" }, roles: [] },
    { company: { name: "Jobgether" }, board: { ats: "greenhouse", board: "jobgether" }, roles: [] },
    { company: { name: "Acme", website: "https://down.example" }, board: { ats: "greenhouse", board: "acme-2" }, roles: [] },
  ];
  const out = await (await post(env, body(items), SCOUT)).json();
  assert.deepEqual(out.results.map((r) => r.reason), ["the board lists no jobs", "the board is gone", "a job board, aggregator or staffing agency", "the website did not answer"]);
  assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM companies").first()).n, 0);
  assert.equal((await post(env, { format: "lodelock-intake/1", items: [] }, SCOUT)).status, 400);
  assert.equal((await post(env, body([{ ...items[0], company: { name: "x", email: "a@b.c" } }]), SCOUT)).status, 400, "no extra fields");
});

test("a board for a known company merges into it, by website or by name", async () => {
  const db = makeD1();
  await putCompany(db, { id: "acme", name: "Acme, Inc.", country: "US", website: "https://www.acme.example", last_reviewed: "2026-12-01", signals: {} }, { writer: "import", at: NOW.toISOString() });
  const out = await (await post(envFor(db), body([{ company: { name: "Acme Robotics", website: "https://acme.example/careers" }, board: { ats: "greenhouse", board: "acme-2" }, roles: [{ job_id: "7", title: "Firmware Engineer", url: "https://acme.example/jobs/7" }] }]), SCOUT)).json();
  assert.deepEqual([out.results[0].state, out.results[0].reason, out.results[0].company_id], ["merged", "same website", "acme"]);
  assert.equal((await listRoles(db, { company: "acme" })).length, 1);
  assert.equal((await db.prepare("SELECT review FROM companies WHERE id = 'acme'").first()).review, "reviewed", "a reviewed company stays reviewed");
});

test("new companies are rate limited per sender", async () => {
  const db = makeD1();
  const items = Array.from({ length: LIMITS.anonPerHour + 2 }, (_, i) => ({ company: { name: `Co ${i} Health` }, board: { ats: "greenhouse", board: "tidewater" }, roles: [] }));
  // Each item names the same board, so after the first they merge. Give each its own board instead.
  for (let i = 0; i < items.length; i++) { BOARDS[`co${i}`] = { jobs: [{ id: 1 }] }; items[i].board.board = `co${i}`; }
  const out = await (await post(envFor(db), body(items))).json();
  assert.equal(out.accepted, LIMITS.anonPerHour);
  assert.equal(out.rejected, 2);
  assert.match(out.results.at(-1).reason, /^rate limit/);
});

test("the board check reads the same public APIs as the scout", async () => {
  const seen = [];
  assert.equal((await liveJobIds("greenhouse", "tidewater", fakeFetch(seen))).ids.size, 2);
  assert.equal(seen[0], "https://boards-api.greenhouse.io/v1/boards/tidewater/jobs");
  assert.ok((await liveJobIds("workday", "x", fakeFetch())).unsupported);
  assert.ok((await liveJobIds("greenhouse", "x", async () => { throw new Error("down"); })).error);
});

// --- Enrichment queue ---

const SITE = {
  "https://tidewater.example/": "<html><head><title>Tidewater</title></head><body><p>We give town planners flood maps in minutes, and planners still make every call.</p></body></html>",
};
const siteFetch = async (url) => {
  if (url.endsWith("/robots.txt")) return new Response("", { status: 404 });
  const html = SITE[url];
  const res = html ? new Response(html, { status: 200, headers: { "Content-Type": "text/html" } }) : new Response("nf", { status: 404, headers: { "Content-Type": "text/html" } });
  Object.defineProperty(res, "url", { value: url });
  return res;
};
const claude = (candidates, stop = "end_turn") => ({ beta: { messages: { create: async (req) => ({ stop_reason: stop, model: req.model, content: [{ type: "text", text: JSON.stringify({ candidates }) }] }) } } });

test("the queue enriches a new company, which then shows as light or partial evidence", async () => {
  const db = makeD1();
  await post(envFor(db), body([tidewater([role(101, "Senior Data Engineer")])]), SCOUT);
  const quote = "We give town planners flood maps in minutes, and planners still make every call.";
  const done = await runQueue(db, {
    client: claude([{ signal: "automation_stance", tags: ["augments_workers", "human_in_loop"], kind: "company", speaker: "", place: "product", roles_helped: ["other"], roles_replaced: [], quote, url: "https://tidewater.example/" }]),
    fetchFn: siteFetch, now: NOW,
  });
  assert.deepEqual(done, [{ id: "tidewater-labs", state: "done", added: ["automation_stance"] }]);
  const meta = await db.prepare("SELECT depth, enrich_state FROM companies WHERE id = 'tidewater-labs'").first();
  assert.deepEqual(meta, { depth: "partial", enrich_state: "done" });
  assert.equal((await getCompany(db, "tidewater-labs")).signals.automation_stance.sources[0].quote, quote);
  assert.deepEqual(await runQueue(db, { client: claude([]), fetchFn: siteFetch }), [], "nothing left in the queue");
});

test("a busy AI service leaves the company queued, and a decline ends its turn", async () => {
  const db = makeD1();
  await post(envFor(db), body([tidewater([role(101, "Senior Data Engineer")])]), SCOUT);
  const busy = { beta: { messages: { create: async () => { throw Object.assign(new Error("busy"), { status: 429 }); } } } };
  assert.equal((await runQueue(db, { client: busy, fetchFn: siteFetch }))[0].state, "queued");
  assert.equal((await runQueue(db, { client: claude([], "refusal"), fetchFn: siteFetch }))[0].state, "failed");
});

test("a missing website is guessed from the board name only when the page names the company", async () => {
  const pages = {
    "https://gitlab.com": "<html><head><title>GitLab: The DevSecOps Platform</title></head></html>",
    "https://tidewater.com": "<html><head><title>Tidewater Boats for sale</title></head></html>",
  };
  const f = async (url) => {
    const html = pages[url];
    const r = html ? new Response(html, { status: 200, headers: { "Content-Type": "text/html" } }) : new Response("", { status: 404 });
    Object.defineProperty(r, "url", { value: url });
    return r;
  };
  assert.equal(await guessWebsite("GitLab", "gitlab", f), "https://gitlab.com");
  assert.equal(await guessWebsite("Tidewater Labs", "tidewater", f), null, "the title must name the company");
});
