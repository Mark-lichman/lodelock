// Lodelock public database API: /api/lodelock/v1/*. See docs/database.md.
// Reads are public. Writes need a key: env.LODELOCK_KEYS is a JSON object that maps the SHA-256 hex of each key
// to its writer, for example {"9f86...": "maintainer:Mark-lichman", "2c26...": "fetcher:weekly"}.
import validateCompany from "./db/validate-company.js";
import { getCompany, getMeta, listCompanies, dumpAll, putCompany, setStale, listChanges, getChange, listRoles, ROLES_PAGE_MAX,
  roleCursor, addCandidates, listCandidates, countSubmissions, roleHistory, listBoards, listGrowth, putGrowth, hiringMomentum,
  savePages, getPages, countKeyCandidates, logUsage, listUsage } from "./db/store.js";
import { sharedRead, isNextPage } from "./db/shared.js";
import { growthEventError } from "../web/growth.js";
import { enrich, signalsFrom, fetchPages, checkCandidates } from "./enrich.js";
import { ENRICH_MAX_CANDIDATES } from "../web/ai.js";
import { usageError, summarize, passCaps } from "../web/costs.js";
import { handleIntake, handleRequest } from "./intake.js";
import { accountOf } from "./pass.js";
import { addWatch, notifyScored } from "./watch.js";
import { checkBoards, getPosting } from "./roles.js";
import { SIGNALS } from "../web/mission.js";
import { VIA } from "../web/upstream.js";
import { slimRegistry } from "../web/registry.js";

export const API_PREFIX = "/api/lodelock/v1/";
const MAX_BODY = 256_000;
const MAX_INTAKE = 2_000_000;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const dateParam = (v) => (v && DATE.test(v) ? v : null);
const yearBefore = (d) => { const x = new Date(d); x.setUTCFullYear(x.getUTCFullYear() - 1); return x.toISOString().slice(0, 10); };

const sendText = (text, status = 200, extra = {}) => new Response(text, {
  status,
  headers: { "Content-Type": "application/json; charset=utf-8", ...extra },
});
const send = (data, status = 200, extra = {}) => sendText(JSON.stringify(data), status, extra);
// Reads carry an open CORS header, so other sites and tools can use the public data.
const read = (data, status = 200) => send(data, status, { "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=60" });

// GET /registry reads every record, so the Worker keeps its answer at the edge for an hour. That bounds the database
// reads and the CPU time, whatever the traffic. A review shows on the match page within that hour.
const REGISTRY_SECONDS = 3600;
// The match page also reads every open role, the role counts and the growth signals. Those change slowly, and a company
// page reads its own board live, so the edge keeps the role list for three hours, and the counts and signals for a day.
const ROLES_SECONDS = 3 * 3600;
const COUNTS_SECONDS = 24 * 3600;
// path: the route and the query it answers, with only the parameters the route knows. An unknown one cannot skip the cache.
// shared(): the database to keep one copy in for every location, or null. Requests that arrive together then share one read.
// It runs only when the edge has no answer. Give a database only for the match page's own reads: anyone can send another
// date or cursor, and each would store a large copy.
// next(data): the path of the page after this one.
async function cached(url, path, seconds, make, { shared = () => null, next = () => null } = {}) {
  const cache = globalThis.caches?.default;
  const key = new Request(new URL(`${API_PREFIX}${path}`, url.origin));
  const hit = cache ? await cache.match(key).catch(() => null) : null;
  if (hit) return hit;
  const answer = async () => { const data = await make(); return { text: JSON.stringify(data), next: next(data) }; };
  const db = await shared();
  const out = db ? await sharedRead(db, path, seconds, answer) : { ...(await answer()), seconds };
  const res = sendText(out.text, 200, { "Access-Control-Allow-Origin": "*", "Cache-Control": `public, max-age=${out.seconds}` });
  if (cache) await cache.put(key, res.clone()).catch(() => {});
  return res;
}

async function sha256Hex(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// The writer for the request's key, such as "maintainer:Mark-lichman", or null.
export async function writerFor(req, env) {
  const m = /^Bearer (\S{20,200})$/.exec(req.headers.get("Authorization") || "");
  if (!m || !env.LODELOCK_KEYS) return null;
  let keys;
  try { keys = JSON.parse(env.LODELOCK_KEYS); } catch { return null; }
  const writer = keys[await sha256Hex(m[1])];
  return typeof writer === "string" && /^(maintainer|fetcher|scout|enrich):[\w.-]+$/.test(writer) ? writer : null;
}

async function body(req, max = MAX_BODY) {
  if (Number(req.headers.get("Content-Length") || 0) > max) return { error: send({ error: "Request too large." }, 413) };
  const text = await req.text();
  if (text.length > max) return { error: send({ error: "Request too large." }, 413) };
  try { return { data: JSON.parse(text) }; } catch { return { error: send({ error: "Send JSON." }, 400) }; }
}

const MAX_OPEN_SUBMISSIONS = 20;
const today = () => new Date().toISOString().slice(0, 10);
const hostOf = (u) => { try { return new URL(u).host.replace(/^www\./, ""); } catch { return ""; } };

// Read the pages of one company, add new signals as extracted and keep the other quotes as candidates.
// Returns { status, error } or { status: 200, pages, added, candidates, dropped }.
export async function runEnrichment(db, doc, { writer, client, fetchFn, account = null }) {
  const res = await enrich(doc, { fetchFn, client, onUsage: (row, ok) => logUsage(db, row, { payer: "site", account, ok }) });
  if (res.status !== 200) return res;
  const out = await applyCandidates(db, doc, res.candidates, { writer });
  return { status: 200, pages: res.pages, ...out, dropped: res.dropped };
}

// Checked candidates -> new extracted signals for the signals the record lacks, and candidate rows for the rest.
// Used by the site's enrichment and by POST /companies/<id>/candidates from a person's own key.
async function applyCandidates(db, doc, candidates, { writer, prefix = "cand", reason = "enrichment" }) {
  const added = signalsFrom(doc, candidates, { accessed: today() });
  let addedKeys = Object.keys(added);
  if (addedKeys.length) {
    const next = { ...doc, signals: { ...doc.signals, ...added } };
    if (validateCompany(next)) await putCompany(db, next, { writer, reason: "enrichment: new signals from the company's own pages" });
    else addedKeys = [];
  }
  // Candidates for a signal the record already had wait for a maintainer.
  const rest = candidates.filter((c) => !addedKeys.includes(c.signal));
  await addCandidates(db, doc.id, rest.map((c) => ({
    signal: c.signal, kind: c.kind, url: c.url, title: c.title, publisher: doc.name, speaker: c.speaker, quote: c.quote,
    tags: c.tags, roles_touched: c.place ? { place: c.place, helps: c.roles_helped, replaces: c.roles_replaced } : undefined,
  })), { writer, prefix, reason });
  return { added: addedKeys, candidates: rest.length };
}

// Pages stay usable for the quote check for one day after the Worker reads them.
const PAGE_LIFE_MS = 24 * 3600 * 1000;
const MAX_KEY_CANDIDATES = 20;
// GET /usage summarizes this many days of AI calls by default, and at most this many rows.
const USAGE_DAYS = 90;
const USAGE_ROWS = 5000;

// The enrichment queue: companies that intake marked 'queued', oldest first. The cron trigger runs it.
export async function runQueue(db, { client, fetchFn, limit = 5, now = new Date() }) {
  const rows = (await db.prepare("SELECT id FROM companies WHERE enrich_state = 'queued' AND review != 'hidden' ORDER BY created_at LIMIT ?").bind(limit).all()).results;
  const out = [];
  for (const { id } of rows) {
    const doc = await getCompany(db, id, { includeHidden: true });
    let res;
    try { res = doc ? await runEnrichment(db, doc, { writer: "enrich:queue", client, fetchFn }) : { status: 404 }; } catch { res = { status: 500 }; }
    // A busy AI service leaves the company queued for the next run. Anything else ends its turn.
    const state = res.status === 200 ? "done" : res.status === 503 ? "queued" : "failed";
    await db.prepare("UPDATE companies SET enrich_state = ?, enriched_at = ? WHERE id = ?").bind(state, now.toISOString(), id).run();
    out.push({ id, state, ...(res.added ? { added: res.added } : {}) });
  }
  return out;
}

const reasonOf = (r) => (typeof r === "string" && r.trim() ? r.trim().slice(0, 500) : null);

// deps.client() returns a Claude client and deps.fetch reads web pages. Both are only for enrichment.
export async function handleApi(req, env, deps = {}) {
  const url = new URL(req.url);
  if (!url.pathname.startsWith(API_PREFIX)) return null;
  const parts = url.pathname.slice(API_PREFIX.length).split("/").filter(Boolean).map(decodeURIComponent);
  if (!env.DB) return send({ error: "The database is not set up on this server." }, 503);
  const db = env.DB;
  const q = url.searchParams;

  if (req.method === "GET") {
    const ip = req.headers.get("CF-Connecting-IP") || "local";
    if (env.READ_LIMIT && !(await env.READ_LIMIT.limit({ key: ip })).success) return send({ error: "Too many requests. Wait a minute." }, 429);

    if (parts[0] === "companies" && parts.length === 1) {
      return read({ companies: await listCompanies(db, { depth: q.get("depth"), review: q.get("review"), signal: q.get("signal"), tag: q.get("tag") }) });
    }
    if (parts[0] === "companies" && parts.length === 2) {
      const company = await getCompany(db, parts[1]);
      if (!company) return read({ error: "No such company." }, 404);
      return read({ ...(await getMeta(db, parts[1])), company, candidates: await listCandidates(db, parts[1]) });
    }
    if (parts[0] === "companies" && parts[2] === "roles" && parts.length === 3) {
      if (!(await getCompany(db, parts[1]))) return read({ error: "No such company." }, 404);
      // live=1: read the company's boards first, so a role the board dropped does not show as open.
      // A board read within the last hour is not read again.
      let checked = [];
      if (q.get("live") === "1" && deps.fetch) checked = await checkBoards(db, { company: parts[1], fetchFn: deps.fetch, limit: 5 });
      const open = q.get("open") === "1";
      return read({
        roles: await listRoles(db, { company: parts[1], open, since: dateParam(q.get("since")) }),
        history: await roleHistory(db, { company: parts[1], since: dateParam(q.get("since")) ?? yearBefore(new Date()) }),
        checked,
      });
    }
    // GET /companies/<id>/pages: the text of the company's own pages, read within robots.txt and kept for a day.
    // A person's browser sends these pages to Claude on their own key. See docs/plan-open-access.md, phase 2.
    if (parts[0] === "companies" && parts[2] === "pages" && parts.length === 3) {
      const doc = await getCompany(db, parts[1]);
      if (!doc) return read({ error: "No such company." }, 404);
      if (!doc.website) return read({ error: "The company has no website to read." }, 400);
      let pages = await getPages(db, doc.id, { since: new Date(Date.now() - PAGE_LIFE_MS).toISOString() });
      if (!pages.length) {
        if (!deps.fetch) return read({ error: "Page reads are not set up on this server." }, 503);
        const at = new Date().toISOString();
        pages = (await fetchPages(doc.website, deps.fetch)).map((p) => ({ ...p, read_at: at }));
        if (!pages.length) return send({ error: "No pages could be read. The site may block robots or be down." }, 422, { "Access-Control-Allow-Origin": "*" });
        await savePages(db, doc.id, pages, { at });
      }
      return send({ company: { id: doc.id, name: doc.name, website: doc.website }, pages: pages.map(({ url, title, text }) => ({ url, title, text })), read_at: pages[0].read_at },
        200, { "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store" });
    }
    if (parts[0] === "roles" && parts.length === 1) {
      // Pages of at most ROLES_PAGE_MAX rows. next is the offset of the following page, or null after the last one.
      const limit = Math.min(ROLES_PAGE_MAX, Number.parseInt(q.get("limit") || "1000", 10) || 1000);
      const offset = Math.max(0, Number.parseInt(q.get("offset") || "0", 10) || 0);
      const f = { fn: q.get("function"), level: q.get("level"), open: q.get("open") === "1", since: dateParam(q.get("since")), limit, offset, after: q.get("after") };
      const page = async () => {
        const roles = await listRoles(db, f);
        const more = roles.length === limit;
        return { roles, next: more ? offset + limit : null, after: more ? roleCursor(roles[roles.length - 1]) : null };
      };
      // The match page's own read: open roles, no filter.
      if (f.open && !f.fn && !f.level && !f.since && !offset && limit === ROLES_PAGE_MAX) {
        const path = (after) => `roles?open=1&limit=${limit}&after=${encodeURIComponent(after ?? "")}`;
        const shared = async () => (!f.after || await isNextPage(db, path(f.after)) ? db : null);
        return cached(url, path(f.after), ROLES_SECONDS, page, { shared, next: (d) => (d.after ? path(d.after) : null) });
      }
      return read(await page());
    }
    // GET /usage?days=N: what each AI step costs, from the token counts of the last N days (default 90), and the pass caps
    // those costs allow. Counts only: the rows hold no text, key or address.
    if (parts[0] === "usage" && parts.length === 1) {
      const days = Math.max(1, Math.min(365, Number.parseInt(q.get("days") || String(USAGE_DAYS), 10) || USAGE_DAYS));
      const rows = await listUsage(db, { since: new Date(Date.now() - days * 86400_000).toISOString(), limit: USAGE_ROWS });
      const by = (payer) => summarize(rows.filter((r) => r.payer === payer));
      const all = summarize(rows);
      return read({ days, calls: rows.length, steps: all, site: by("site"), key: by("key"), pass: passCaps(all) });
    }
    // GET /boards: every job board and its company. Boards are public pages, so this needs no key.
    if (parts[0] === "boards" && parts.length === 1) return read({ boards: await listBoards(db) });
    // GET /growth?since=YYYY-MM-DD: fund raises and contracts since the date (default 12 months), and the pace of
    // new roles by company. See docs/fit.md#likely-to-hire-soon.
    if (parts[0] === "growth" && parts.length === 1) {
      const since = dateParam(q.get("since")) ?? yearBefore(new Date());
      return cached(url, `growth?since=${since}`, COUNTS_SECONDS, async () => ({ growth: await listGrowth(db, { since }), momentum: await hiringMomentum(db) }), { shared: () => (since === yearBefore(new Date()) ? db : null) });
    }
    // GET /roles/history?since=YYYY-MM-DD: counts by company, function and level. Defaults to the last 12 months.
    if (parts[0] === "roles" && parts[1] === "history" && parts.length === 2) {
      const since = dateParam(q.get("since")) ?? yearBefore(new Date());
      return cached(url, `roles/history?since=${since}`, COUNTS_SECONDS, async () => ({ history: await roleHistory(db, { since }) }), { shared: () => (since === yearBefore(new Date()) ? db : null) });
    }
    // GET /roles/<id>/posting: the posting text from the company's job board, for the keyword check in the browser.
    if (parts[0] === "roles" && parts[2] === "posting" && parts.length === 3) {
      if (!deps.fetch) return read({ error: "Postings are not set up on this server." }, 503);
      const { status, data } = await getPosting(db, parts[1], { fetchFn: deps.fetch });
      return send(data, status, { "Access-Control-Allow-Origin": "*", "Cache-Control": status === 200 ? "public, max-age=3600" : "no-store" });
    }
    if (parts[0] === "changes" && parts.length === 1) {
      const after = Math.max(0, Number.parseInt(q.get("after") || "0", 10) || 0);
      return read({ changes: await listChanges(db, after, 500) });
    }
    if (parts[0] === "changes" && parts.length === 2) {
      const change = await getChange(db, Number.parseInt(parts[1], 10) || 0);
      return change ? read({ change }) : read({ error: "No such change." }, 404);
    }
    // GET /registry: every company for the match page, with no quotes or summaries. See web/registry.js.
    if (parts[0] === "registry" && parts.length === 1) return cached(url, "registry", REGISTRY_SECONDS, async () => slimRegistry(await dumpAll(db)), { shared: () => db });
    if (parts[0] === "dump" && parts.length === 1) {
      return read({ format: "lodelock-dump/1", license: "CC-BY-4.0", generated: new Date().toISOString(), companies: await dumpAll(db) });
    }
    return read({ error: "No such route." }, 404);
  }

  // POST /evidence: anyone submits a link and a quote. It waits as an unreviewed row for a maintainer.
  if (req.method === "POST" && parts[0] === "evidence" && parts.length === 1) {
    const ip = req.headers.get("CF-Connecting-IP") || "local";
    if (env.SUBMIT_LIMIT && !(await env.SUBMIT_LIMIT.limit({ key: ip })).success) return read({ error: "Too many submissions. Wait a minute." }, 429);
    const b = await body(req);
    if (b.error) return b.error;
    const { company: id, signal, url: link, quote, note, via = "web" } = b.data ?? {};
    if (!SIGNALS.includes(signal)) return read({ error: "Pick a signal from the list." }, 400);
    if (!VIA.includes(via)) return read({ error: `Set via to one of: ${VIA.join(", ")}.` }, 400);
    if (typeof link !== "string" || !/^https:\/\/[^\s]{4,2000}$/.test(link) || !hostOf(link)) return read({ error: "Give an https link." }, 400);
    if (typeof quote !== "string" || quote.trim().length < 10 || quote.length > 1000) return read({ error: "Give the exact words, 10 to 1000 characters." }, 400);
    const company = typeof id === "string" ? await getCompany(db, id) : null;
    if (!company) return read({ error: "No such company." }, 404);
    if ((await countSubmissions(db, id)) >= MAX_OPEN_SUBMISSIONS) return read({ error: "This company has many submissions waiting. Try again after a review." }, 429);
    // The company's own site counts as its own words. Any other site counts as press.
    const own = company.website && (hostOf(link) === hostOf(company.website) || hostOf(link).endsWith(`.${hostOf(company.website)}`));
    const { ids } = await addCandidates(db, id, [{
      signal, kind: own ? "company" : "secondary", url: link, title: "Submitted link", publisher: hostOf(link), quote: quote.trim(),
    }], { writer: `submission:${via}`, prefix: "sub", reason: reasonOf(note) });
    return read({ ok: true, id: ids[0], review: "unreviewed" }, 201);
  }

  // POST /usage: the token counts of one call a person ran on their own key, sent by web/anthropic.js reportUsage.
  // Counts only. The Worker stores no address with the row.
  if (req.method === "POST" && parts[0] === "usage" && parts.length === 1) {
    const ip = req.headers.get("CF-Connecting-IP") || "local";
    if (env.SUBMIT_LIMIT && !(await env.SUBMIT_LIMIT.limit({ key: ip })).success) return read({ error: "Too many submissions. Wait a minute." }, 429);
    const b = await body(req, 2000);
    if (b.error) return b.error;
    const problem = usageError(b.data);
    if (problem) return read({ error: problem }, 400);
    await logUsage(db, b.data, { payer: "key" });
    return read({ ok: true }, 201);
  }

  // POST /companies/<id>/candidates: candidates that a person's own key found in the pages from GET .../pages.
  // No key is needed: the Worker keeps only quotes it finds word for word in the pages it read in the last day.
  if (req.method === "POST" && parts[0] === "companies" && parts[2] === "candidates" && parts.length === 3) {
    const ip = req.headers.get("CF-Connecting-IP") || "local";
    if (env.SUBMIT_LIMIT && !(await env.SUBMIT_LIMIT.limit({ key: ip })).success) return read({ error: "Too many submissions. Wait a minute." }, 429);
    const b = await body(req);
    if (b.error) return b.error;
    const list = b.data?.candidates;
    if (!Array.isArray(list) || list.length > ENRICH_MAX_CANDIDATES) return read({ error: `Send 0 to ${ENRICH_MAX_CANDIDATES} candidates.` }, 400);
    const doc = await getCompany(db, parts[1]);
    if (!doc) return read({ error: "No such company." }, 404);
    const pages = await getPages(db, doc.id, { since: new Date(Date.now() - PAGE_LIFE_MS).toISOString() });
    if (!pages.length) return read({ error: "Read the company's pages first. Page reads last one day." }, 409);
    const { kept, dropped } = checkCandidates(list, pages);
    if (kept.length && (await countKeyCandidates(db, doc.id)) >= MAX_KEY_CANDIDATES) {
      return read({ error: "This company has many candidates waiting. Try again after a review." }, 429);
    }
    const writer = `key:${(await sha256Hex(`lodelock-key:${ip}`)).slice(0, 16)}`;
    const out = kept.length ? await applyCandidates(db, doc, kept, { writer, prefix: "key", reason: "enrichment on a person's own key" }) : { added: [], candidates: 0 };
    return read({ ok: true, ...out, dropped }, 200);
  }

  // POST /companies/<id>/enrich: read the company's pages and add candidate evidence. Maintainer or enrich key.
  if (req.method === "POST" && parts[0] === "companies" && parts[2] === "enrich" && parts.length === 3) {
    const writer = await writerFor(req, env);
    if (!writer || !/^(maintainer|enrich):/.test(writer)) return send({ error: "A maintainer or enrich key is needed." }, 401);
    if (!deps.client || !deps.fetch) return send({ error: "Enrichment is not set up on this server." }, 503);
    const doc = await getCompany(db, parts[1], { includeHidden: true });
    if (!doc) return send({ error: "No such company." }, 404);
    const res = await runEnrichment(db, doc, { writer, client: deps.client(), fetchFn: deps.fetch });
    if (res.status !== 200) return send({ error: res.error }, res.status);
    await db.prepare("UPDATE companies SET enrich_state = 'done', enriched_at = ? WHERE id = ?").bind(new Date().toISOString(), doc.id).run();
    const { status, ...rest } = res;
    return send({ ok: true, ...rest });
  }

  // POST /intake/request: a person asks Lodelock to score a company: { name, website, board_url?, notify? }.
  // notify adds a watch for a signed-in member, so the CRM emails them when a maintainer marks the company reviewed.
  if (req.method === "POST" && parts[0] === "intake" && parts[1] === "request" && parts.length === 2) {
    const ip = req.headers.get("CF-Connecting-IP") || "local";
    const sender = `ip:${(await sha256Hex(`lodelock-intake:${ip}`)).slice(0, 16)}`;
    if (env.INTAKE_LIMIT && !(await env.INTAKE_LIMIT.limit({ key: sender })).success) return send({ error: "Too many requests. Wait a minute." }, 429);
    if (!deps.fetch) return send({ error: "Requests are not set up on this server." }, 503);
    const b = await body(req, 2000);
    if (b.error) return b.error;
    const { status, data } = await handleRequest(db, b.data, { sender, fetchFn: deps.fetch });
    if (b.data?.notify === true && data.company_id) {
      const account = await accountOf(req, env);
      data.watching = account ? await addWatch(db, account, data.company_id) : false;
      if (!account) data.watch_note = "Sign in to get an email when it is scored.";
    }
    return send(data, status, { "Cache-Control": "no-store" });
  }

  // POST /intake: companies, boards and roles from a sender such as verified-job-scout. A scout key raises the limits.
  if (req.method === "POST" && parts[0] === "intake" && parts.length === 1) {
    const writer = await writerFor(req, env);
    const keyed = !!writer && /^(scout|maintainer):/.test(writer);
    const ip = req.headers.get("CF-Connecting-IP") || "local";
    const sender = keyed ? writer : `ip:${(await sha256Hex(`lodelock-intake:${ip}`)).slice(0, 16)}`;
    if (env.INTAKE_LIMIT && !(await env.INTAKE_LIMIT.limit({ key: sender })).success) return read({ error: "Too many requests. Wait a minute." }, 429);
    if (!deps.fetch) return send({ error: "Intake is not set up on this server." }, 503);
    const b = await body(req, MAX_INTAKE);
    if (b.error) return b.error;
    const { status, data } = await handleIntake(db, b.data, { sender, keyed, fetchFn: deps.fetch });
    return read(data, status);
  }

  if (req.method === "PUT" || req.method === "PATCH") {
    const writer = await writerFor(req, env);
    if (!writer) return send({ error: "A write key is needed." }, 401);
    const b = await body(req);
    if (b.error) return b.error;

    // PUT /companies/<id>: a maintainer replaces the whole company record.
    if (req.method === "PUT" && parts[0] === "companies" && parts.length === 2) {
      if (!writer.startsWith("maintainer:")) return send({ error: "Only a maintainer key can replace a company." }, 403);
      const { company, reason } = b.data ?? {};
      if (!reasonOf(reason)) return send({ error: "Give a reason, such as an issue link." }, 400);
      if (!company || company.id !== parts[1]) return send({ error: "The company id must match the path." }, 400);
      if (!validateCompany(company)) return send({ error: "The company fails the schema.", details: validateCompany.errors.slice(0, 20) }, 422);
      const { created } = await putCompany(db, company, { writer, reason: reasonOf(reason) });
      // A reviewed company tells each member who asked to hear about it. A failed post is tried again on the next PUT.
      const notified = company.review === "reviewed" ? await notifyScored(env, company, { origin: url.origin, fetchFn: deps.fetch }) : undefined;
      return send({ ok: true, created, ...(notified?.sent || notified?.failed || notified?.waiting ? { notified } : {}) }, created ? 201 : 200);
    }

    // PUT /companies/<id>/growth: a maintainer or fetcher adds growth signals from public records.
    if (req.method === "PUT" && parts[0] === "companies" && parts[2] === "growth" && parts.length === 3) {
      if (!/^(maintainer|fetcher):/.test(writer)) return send({ error: "Only a maintainer or fetcher key can add growth signals." }, 403);
      const { events, reason } = b.data ?? {};
      if (!reasonOf(reason)) return send({ error: "Give a reason, such as the script that found them." }, 400);
      if (!Array.isArray(events) || !events.length || events.length > 50) return send({ error: "Give 1 to 50 events." }, 400);
      const bad = events.map(growthEventError).find(Boolean);
      if (bad) return send({ error: bad }, 400);
      if (!(await getCompany(db, parts[1], { includeHidden: true }))) return send({ error: "No such company." }, 404);
      return send({ ok: true, ...(await putGrowth(db, parts[1], events, { writer })) });
    }

    // PATCH /companies/<id>/signals/<key>: set or clear stale_since.
    if (req.method === "PATCH" && parts[0] === "companies" && parts[2] === "signals" && parts.length === 4) {
      const { stale_since: staleSince, reason } = b.data ?? {};
      if (!(staleSince === null || (typeof staleSince === "string" && DATE.test(staleSince)))) {
        return send({ error: "stale_since must be a date (YYYY-MM-DD) or null." }, 400);
      }
      const res = await setStale(db, parts[1], parts[3], staleSince, { writer, reason: reasonOf(reason) ?? "stale check" });
      return res.status === 404 ? send({ error: "No such company or signal." }, 404) : send({ ok: true, changed: res.changed });
    }
    return send({ error: "No such route." }, 404);
  }

  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, POST", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Max-Age": "86400" } });
  }
  return send({ error: "Method not allowed." }, 405);
}
