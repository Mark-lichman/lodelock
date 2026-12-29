// Launch plan phase 2: request a company, the watch list and the lodelock-scored event. No network, no Claude.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { makeD1 } from "./helpers/d1.mjs";
import { putCompany, getCompany } from "../worker/db/store.js";
import { handleApi } from "../worker/api.js";
import { boardFromLink, REQUESTS_PER_DAY } from "../worker/intake.js";
import { accountCookie } from "../worker/pass.js";
import { scoredEvent } from "../worker/watch.js";
import { requestMessage } from "../web/request.js";

const ORIGIN = "https://lodelock.test";
const MAINT = "maintainer-key-0123456789abcdef";
const hash = (k) => createHash("sha256").update(k).digest("hex");
const SECRET = "test-secret-0123456789";

function setup({ hook = "https://crm.test/scored" } = {}) {
  const db = makeD1();
  const env = { DB: db, LODELOCK_KEYS: JSON.stringify({ [hash(MAINT)]: "maintainer:tester" }), ANTHROPIC_API_KEY: "k", ACCOUNT_SECRET: SECRET,
    PASS_PAGE_URL: "https://crm.test/pass", SIGNIN_WEBHOOK_URL: "off", GHL_TOKEN: "off", SCORED_WEBHOOK_URL: hook };
  const calls = [];
  const fetchFn = async (url, opts = {}) => {
    calls.push({ url, opts });
    if (url === "https://crm.test/scored") return new Response("{}", { status: 200 });
    if (url.startsWith("https://fieldwork.example/about")) {
      return new Response("<title>About Fieldwork</title><p>Fieldwork Labs is a public benefit corporation. We share profits.</p>", { status: 200, headers: { "Content-Type": "text/html" } });
    }
    if (url.startsWith("https://fieldwork.example") || url.startsWith("https://quarry.example")) return new Response("<title>Home</title><p>Hello.</p>", { status: 200, headers: { "Content-Type": "text/html" } });
    if (url === "https://api.ashbyhq.com/posting-api/job-board/quarry") return Response.json({ jobs: [{ id: "a1", jobUrl: "https://jobs.ashbyhq.com/quarry/a1" }] });
    return new Response("nope", { status: 404 });
  };
  const ask = (data, { cookie, ip = "203.0.113.9" } = {}) => handleApi(new Request(`${ORIGIN}/api/lodelock/v1/intake/request`, {
    method: "POST", headers: { "Content-Type": "application/json", "CF-Connecting-IP": ip, ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(data),
  }), env, { fetch: fetchFn });
  const put = (company) => handleApi(new Request(`${ORIGIN}/api/lodelock/v1/companies/${company.id}`, {
    method: "PUT", headers: { "Content-Type": "application/json", Authorization: `Bearer ${MAINT}` }, body: JSON.stringify({ company, reason: "review" }),
  }), env, { fetch: fetchFn });
  return { db, env, calls, ask, put };
}

async function member(db, email) {
  const id = createHash("sha256").update(email).digest("hex").slice(0, 24);
  await db.prepare("INSERT INTO accounts (id, email, created_at) VALUES (?, ?, ?)").bind(id, email, "2026-12-28T00:00:00Z").run();
  return `lodelock_account=${await accountCookie(SECRET, id)}`;
}

test("board links map to the boards Lodelock reads", () => {
  assert.deepEqual(boardFromLink("https://jobs.ashbyhq.com/quarry"), { ats: "ashby", board: "quarry" });
  assert.deepEqual(boardFromLink("https://job-boards.greenhouse.io/tidewater/jobs/12"), { ats: "greenhouse", board: "tidewater" });
  assert.deepEqual(boardFromLink("https://jobs.lever.co/acme"), { ats: "lever", board: "acme" });
  assert.equal(boardFromLink("https://careers.example.com/jobs"), null);
  assert.equal(boardFromLink("not a link"), null);
});

test("a request adds an unreviewed company, runs the free checks and queues enrichment", async () => {
  const s = setup();
  const res = await s.ask({ name: "Fieldwork Labs", website: "https://fieldwork.example/" });
  assert.equal(res.status, 201);
  const out = await res.json();
  assert.equal(out.state, "accepted");
  assert.equal(out.company_id, "fieldwork-labs");
  assert.equal(out.queue, 1);
  assert.equal(out.checks.legal_purpose, true);
  const doc = await getCompany(s.db, "fieldwork-labs");
  assert.equal(doc.website, "https://fieldwork.example");
  assert.equal(doc.signals.legal_purpose.status, "extracted");
  const row = await s.db.prepare("SELECT review, enrich_state FROM companies WHERE id = ?").bind("fieldwork-labs").first();
  assert.deepEqual({ ...row }, { review: "unreviewed", enrich_state: "queued" });
  const log = await s.db.prepare("SELECT source, state, sender FROM intake").first();
  assert.equal(log.source, "request");
  assert.match(log.sender, /^ip:[0-9a-f]{16}$/);
  // The intake log holds the company and the board, never an email.
  assert.doesNotMatch((await s.db.prepare("SELECT payload FROM intake").first()).payload, /@/);
});

test("a request with a job board link adds the board, and a second request finds the company", async () => {
  const s = setup();
  const first = await (await s.ask({ name: "Quarry Health", website: "https://quarry.example", board_url: "https://jobs.ashbyhq.com/quarry" })).json();
  assert.equal(first.state, "accepted");
  assert.ok(await s.db.prepare("SELECT 1 AS x FROM boards WHERE ats = 'ashby' AND board = 'quarry'").first());
  const again = await s.ask({ name: "Quarry", website: "https://www.quarry.example/careers" });
  assert.equal(again.status, 200);
  const out = await again.json();
  assert.equal(out.state, "known");
  assert.equal(out.company_id, "quarry-health");
  assert.match(requestMessage(200, out).html, /Lodelock already has Quarry Health\. A maintainer has not reviewed it yet\./);
});

test("a request refuses a job board, a dead website, a board host as the website and a sixth request in a day", async () => {
  const s = setup();
  const board = await s.ask({ name: "Acme Staffing", website: "https://acmestaffing.example" });
  assert.equal(board.status, 422);
  assert.equal((await board.json()).code, "not_employer");
  const dead = await s.ask({ name: "Gone Co", website: "https://gone.example" });
  assert.equal((await dead.json()).code, "no_answer");
  const ats = await s.ask({ name: "Quarry Health", website: "https://jobs.ashbyhq.com/quarry" });
  assert.equal(ats.status, 400);
  const other = await s.ask({ name: "Quarry Health", website: "https://quarry.example", board_url: "https://careers.example.com/x" });
  assert.equal((await other.json()).code, "board");
  for (let i = 0; i < REQUESTS_PER_DAY; i++) await s.db.prepare("INSERT INTO intake (id, received_at, source, payload, state, sender) VALUES (?, ?, 'request', '{}', 'accepted', ?)")
    .bind(`x${i}`, new Date().toISOString(), (await s.db.prepare("SELECT sender FROM intake LIMIT 1").first()).sender).run();
  const limit = await s.ask({ name: "Fieldwork Labs", website: "https://fieldwork.example" });
  assert.equal(limit.status, 429);
  assert.equal(requestMessage(429, await limit.json()).html, "You reached today&#39;s limit of 5 requests. Try again tomorrow.");
});

test("only a signed-in member can watch, and approval posts one lodelock-scored event per watcher", async () => {
  const s = setup();
  const anon = await (await s.ask({ name: "Fieldwork Labs", website: "https://fieldwork.example", notify: true })).json();
  assert.equal(anon.watching, false);
  assert.match(anon.watch_note, /Sign in/);
  const cookie = await member(s.db, "member@example.com");
  const known = await (await s.ask({ name: "Fieldwork Labs", website: "https://fieldwork.example", notify: true }, { cookie })).json();
  assert.equal(known.state, "known");
  assert.equal(known.watching, true);

  // A fix that keeps the company unreviewed sends nothing.
  const doc = await getCompany(s.db, "fieldwork-labs");
  await s.put({ ...doc, review: "unreviewed" });
  assert.equal(s.calls.filter((c) => c.url === "https://crm.test/scored").length, 0);

  const res = await s.put({ ...doc, review: "reviewed" });
  assert.equal(res.status, 200);
  assert.deepEqual((await res.json()).notified, { sent: 1, failed: 0, waiting: 0 });
  const posts = s.calls.filter((c) => c.url === "https://crm.test/scored");
  assert.equal(posts.length, 1);
  assert.deepEqual(JSON.parse(posts[0].opts.body), scoredEvent("member@example.com", { name: "Fieldwork Labs" }, `${ORIGIN}/lodelock/company.html?id=fieldwork-labs`));
  // The next save of a reviewed company sends no second email.
  await s.put({ ...doc, review: "reviewed" });
  assert.equal(s.calls.filter((c) => c.url === "https://crm.test/scored").length, 1);
});

test("a reviewed company takes no watch, and with no webhook the watches wait", async () => {
  const s = setup({ hook: null });
  await putCompany(s.db, { id: "done-co", name: "Done Co", country: "US", website: "https://fieldwork.example", last_reviewed: "2026-12-01", review: "reviewed", signals: {} }, { writer: "maintainer:tester" });
  const cookie = await member(s.db, "member@example.com");
  const out = await (await s.ask({ name: "Done Co", website: "https://fieldwork.example", notify: true }, { cookie })).json();
  assert.equal(out.state, "known");
  assert.equal(out.watching, false);
  assert.equal(requestMessage(200, out).html, 'Lodelock already has Done Co. <a href="company.html?id=done-co">See its page</a>');

  const added = await (await s.ask({ name: "Quarry Health", website: "https://quarry.example", notify: true }, { cookie })).json();
  assert.equal(added.watching, true);
  const doc = await getCompany(s.db, "quarry-health");
  const res = await (await s.put({ ...doc, review: "reviewed" })).json();
  assert.deepEqual(res.notified, { sent: 0, failed: 0, waiting: 1 });
});

test("the scored event names the company and its page, nothing about the person's search", () => {
  const e = scoredEvent("a@example.com", { name: "Fieldwork Labs" }, "https://jointlc.org/lodelock/company.html?id=fieldwork-labs");
  assert.deepEqual(Object.keys(e).sort(), ["company", "email", "event", "link", "tags"]);
  assert.equal(e.event, "lodelock-scored");
});

test("the match and company pages carry the request form", () => {
  const match = readFileSync(new URL("../web/match.html", import.meta.url), "utf8");
  assert.match(match, /Don't see a company\? Ask us to score it/);
  assert.match(match, /import \{ requestForm \} from "\.\/request\.js"/);
  const company = readFileSync(new URL("../web/company.html", import.meta.url), "utf8");
  assert.match(company, /id="requestBox"/);
  assert.match(company, /requestForm\(\$\("requestForm"\)\)/);
  const accepted = requestMessage(201, { state: "accepted", name: "Quarry <b>", queue: 4, company_id: "quarry", checks: {}, watching: true });
  assert.equal(accepted.html, 'Thanks. Quarry &lt;b&gt; is in the queue, number 4. The free checks are done. We will email you when it is scored. <a href="company.html?id=quarry">See its page</a>');
});
