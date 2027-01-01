// Lodelock database store. Reads and writes company records in Cloudflare D1.
// `db` is a D1 database, or anything with the same prepare().bind().all()/first()/run() and batch() calls
// (the tests use node:sqlite through test/helpers/d1.mjs).
//
// A company record keeps the 0.1 YAML shape (schema/company.schema.json). putCompany() splits it into
// rows, and getCompany() joins the rows back into the same record.

import { tierOf, depthOf } from "../../web/evidence.js";

export { tierOf, depthOf };

const TOP = ["id", "name", "legal_name", "country", "headquarters", "founded", "founders", "website",
  "mission_statement", "in_incorruptible", "identifiers", "last_reviewed", "review", "signals"];
const EXTRA = ["headquarters", "founded", "founders", "mission_statement", "in_incorruptible"];
const SIGNAL = ["value", "tags", "product", "inside", "status", "stale_since", "summary", "sources", "counter", "events", "searched", "open_questions"];
// Signal fields with no column of their own. They live in signals.detail as JSON.
const DETAIL = ["product", "inside", "counter"];
const SOURCE = ["url", "title", "publisher", "speaker", "published", "accessed", "kind", "quote", "derived_from"];

const js = (v) => (v === undefined || v === null ? null : JSON.stringify(v));
const pj = (v) => (v === null || v === undefined ? undefined : JSON.parse(v));
const nn = (v) => (v === undefined ? null : v);
const ordered = (obj, keys) => Object.fromEntries(keys.filter((k) => obj[k] !== undefined && obj[k] !== null).map((k) => [k, obj[k]]));

const evidenceStatus = (signalStatus) => (signalStatus === "verified" ? "verified" : signalStatus === "extracted" ? "extracted" : "claimed");

// The statements that write one company record. Pure: it reads nothing, so it also builds seed SQL files.
// The record's own review field wins. A record without one is reviewed.
export function companyStatements(doc, { writer, at, reason = null, before = null, review = doc.review ?? "reviewed" }) {
  const id = doc.id;
  const extra = ordered(doc, EXTRA);
  const out = [
    { sql: "DELETE FROM signals WHERE company_id = ?", params: [id] },
    // Record rows have ids "<company>:<signal>:<n>". Other rows, such as submissions and enrichment
    // candidates for a reviewed signal, are not part of the record, so a record write keeps them.
    { sql: "DELETE FROM evidence WHERE company_id = ? AND substr(id, 1, ?) = ?", params: [id, id.length + 1, `${id}:`] },
    {
      sql: `INSERT INTO companies (id, name, legal_name, country, website, size_band, review, depth, identifiers, extra, last_reviewed, created_at, reviewed_at)
            VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET name = excluded.name, legal_name = excluded.legal_name, country = excluded.country,
              website = excluded.website, review = excluded.review, depth = excluded.depth, identifiers = excluded.identifiers,
              extra = excluded.extra, last_reviewed = excluded.last_reviewed, reviewed_at = excluded.reviewed_at`,
      params: [id, doc.name, nn(doc.legal_name), doc.country, nn(doc.website), review, depthOf(doc), js(doc.identifiers),
        Object.keys(extra).length ? JSON.stringify(extra) : null, nn(doc.last_reviewed), at, review === "reviewed" ? at : null],
    },
  ];
  Object.entries(doc.signals ?? {}).forEach(([key, s], ord) => {
    out.push({
      sql: `INSERT INTO signals (company_id, signal, ord, value, tags, status, tier, summary, stale_since, searched, open_questions, events, detail)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [id, key, ord, nn(s.value), js(s.tags), s.status, tierOf(s), nn(s.summary), nn(s.stale_since), js(s.searched), js(s.open_questions), js(s.events),
        DETAIL.some((k) => s[k] !== undefined) ? JSON.stringify(ordered(s, DETAIL)) : null],
    });
    (s.sources ?? []).forEach((src, i) => {
      out.push({
        sql: `INSERT INTO evidence (id, company_id, signal, ord, kind, url, title, publisher, speaker, published, accessed, quote, derived_from, added_by, status)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        params: [`${id}:${key}:${i}`, id, key, i, src.kind, nn(src.url), src.title, src.publisher, nn(src.speaker), nn(src.published), src.accessed, nn(src.quote), js(src.derived_from), writer, evidenceStatus(s.status)],
      });
    });
  });
  out.push({
    sql: "INSERT INTO changes (at, writer, table_name, row_key, before, after, reason) VALUES (?, ?, 'companies', ?, ?, ?, ?)",
    params: [at, writer, id, js(before), JSON.stringify(doc), reason],
  });
  return out;
}

const run = (db, stmts) => db.batch(stmts.map((s) => db.prepare(s.sql).bind(...s.params)));

// Write one company record and log the change. Returns { created }.
export async function putCompany(db, doc, { writer, reason = null, at = new Date().toISOString(), review } = {}) {
  if (!writer) throw new Error("putCompany needs a writer");
  const before = await getCompany(db, doc.id);
  const meta = before ? await db.prepare("SELECT review FROM companies WHERE id = ?").bind(doc.id).first() : null;
  await run(db, companyStatements(doc, { writer, at, reason, before, review: review ?? doc.review ?? meta?.review ?? "reviewed" }));
  return { created: !before };
}

// Join one company's rows back into its record, or null if the id is unknown or hidden.
export async function getCompany(db, id, { includeHidden = false } = {}) {
  const c = await db.prepare("SELECT * FROM companies WHERE id = ?").bind(id).first();
  if (!c || (c.review === "hidden" && !includeHidden)) return null;
  const sigs = (await db.prepare("SELECT * FROM signals WHERE company_id = ? ORDER BY ord").bind(id).all()).results;
  // Record rows only: rows added outside a record write (submissions, enrichment of a reviewed signal) are not in it.
  const ev = (await db.prepare("SELECT * FROM evidence WHERE company_id = ? AND substr(id, 1, ?) = ? ORDER BY signal, ord").bind(id, id.length + 1, `${id}:`).all()).results;
  return assemble(c, sigs, ev);
}

// Pure: one company's rows joined into its record. sigs in ord order, ev in signal and ord order.
function assemble(c, sigs, ev) {
  const signals = {};
  for (const s of sigs) {
    const sources = ev.filter((e) => e.signal === s.signal).map((e) => ordered({ ...e, derived_from: pj(e.derived_from) }, SOURCE));
    signals[s.signal] = ordered({
      ...pj(s.detail),
      value: s.value ?? undefined, tags: pj(s.tags), status: s.status, stale_since: s.stale_since ?? undefined,
      summary: s.summary ?? undefined, sources: sources.length ? sources : undefined, events: pj(s.events),
      searched: pj(s.searched), open_questions: pj(s.open_questions),
    }, SIGNAL);
  }
  return ordered({
    id: c.id, name: c.name, legal_name: c.legal_name ?? undefined, country: c.country, website: c.website ?? undefined,
    identifiers: pj(c.identifiers), last_reviewed: c.last_reviewed ?? undefined, ...pj(c.extra),
    review: c.review === "unreviewed" ? "unreviewed" : undefined, signals,
  }, TOP);
}

// The review state stored for one company: unreviewed, reviewed or hidden.
export async function reviewOf(db, id) {
  return (await db.prepare("SELECT review FROM companies WHERE id = ?").bind(id).first())?.review ?? null;
}

// Review state and depth for one company, for API responses.
export async function getMeta(db, id) {
  return db.prepare("SELECT review, depth, created_at, reviewed_at FROM companies WHERE id = ?").bind(id).first();
}

// A short list for search: no evidence, only each signal's status, value, tags and stale date.
export async function listCompanies(db, { depth, review, signal, tag } = {}) {
  const where = ["c.review != 'hidden'"];
  const params = [];
  if (depth) { where.push("c.depth = ?"); params.push(depth); }
  if (review) { where.push("c.review = ?"); params.push(review); }
  const rows = (await db.prepare(`SELECT c.id, c.name, c.country, c.website, c.review, c.depth, c.last_reviewed,
      s.signal, s.status, s.value, s.tags, s.stale_since
      FROM companies c LEFT JOIN signals s ON s.company_id = c.id WHERE ${where.join(" AND ")} ORDER BY c.id, s.ord`).bind(...params).all()).results;
  const byId = new Map();
  for (const r of rows) {
    if (!byId.has(r.id)) byId.set(r.id, ordered({ id: r.id, name: r.name, country: r.country, website: r.website ?? undefined,
      review: r.review, depth: r.depth, last_reviewed: r.last_reviewed ?? undefined, signals: {} }, ["id", "name", "country", "website", "review", "depth", "last_reviewed", "signals"]));
    if (r.signal) byId.get(r.id).signals[r.signal] = ordered({ status: r.status, value: r.value ?? undefined, tags: pj(r.tags), stale_since: r.stale_since ?? undefined }, ["value", "tags", "status", "stale_since"]);
  }
  let list = [...byId.values()];
  if (signal) list = list.filter((c) => c.signals[signal]);
  if (tag) list = list.filter((c) => Object.values(signal ? { s: c.signals[signal] } : c.signals).some((s) => s?.tags?.includes(tag)));
  return list;
}

// A Worker request on the free plan sends at most 50 queries, so a read of many records never sends queries
// per company. IDS_PER_QUERY keeps each IN list under D1's limit of 100 bound values.
const IDS_PER_QUERY = 90;

// Records for many companies in three queries per 90 ids, sorted by id. Leaves out hidden and unknown ids.
// With no ids, every company that is not hidden, in three queries.
export async function getCompanies(db, ids) {
  if (ids && ids.length > IDS_PER_QUERY) {
    const out = [];
    for (let i = 0; i < ids.length; i += IDS_PER_QUERY) out.push(...await getCompanies(db, ids.slice(i, i + IDS_PER_QUERY)));
    return out.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  }
  if (ids && !ids.length) return [];
  const inList = ids ? `IN (${ids.map(() => "?").join(", ")})` : "";
  const params = ids ?? [];
  const rows = async (sql) => (await db.prepare(sql).bind(...params).all()).results;
  const cs = await rows(`SELECT * FROM companies WHERE ${ids ? `id ${inList} AND ` : ""}review != 'hidden' ORDER BY id`);
  const sigs = await rows(`SELECT * FROM signals${ids ? ` WHERE company_id ${inList}` : ""} ORDER BY company_id, ord`);
  // Record rows only, as in getCompany.
  const ev = await rows(`SELECT * FROM evidence WHERE ${ids ? `company_id ${inList} AND ` : ""}substr(id, 1, length(company_id) + 1) = company_id || ':'
    ORDER BY company_id, signal, ord`);
  const group = (list) => {
    const m = new Map();
    for (const r of list) (m.get(r.company_id) ?? m.set(r.company_id, []).get(r.company_id)).push(r);
    return m;
  };
  const sigsBy = group(sigs);
  const evBy = group(ev);
  return cs.map((c) => assemble(c, sigsBy.get(c.id) ?? [], evBy.get(c.id) ?? []));
}

// Every company record that is not hidden, sorted by id. The nightly dump publishes this.
export async function dumpAll(db) {
  return getCompanies(db);
}

// Set or clear one signal's stale date. Used by the weekly fetchers.
export async function setStale(db, id, key, staleSince, { writer, reason = null, at } = {}) {
  const doc = await getCompany(db, id, { includeHidden: true });
  if (!doc) return { status: 404 };
  const s = doc.signals[key];
  if (!s) return { status: 404 };
  if ((s.stale_since ?? null) === (staleSince ?? null)) return { status: 200, changed: false };
  const next = structuredClone(doc);
  if (staleSince) next.signals[key] = ordered({ ...s, stale_since: staleSince }, SIGNAL);
  else delete next.signals[key].stale_since;
  await putCompany(db, next, { writer, reason, at });
  return { status: 200, changed: true };
}

// Evidence rows outside the record: enrichment candidates ("cand:") and public submissions ("sub:").
// They wait for a maintainer, who copies a good one into the record and rejects the rest.
// rows: [{ signal, kind, url, title, publisher, speaker, quote, tags, roles_touched }]
export async function addCandidates(db, companyId, rows, { writer, prefix = "cand", at = new Date().toISOString(), reason = null } = {}) {
  if (!writer) throw new Error("addCandidates needs a writer");
  const accessed = at.slice(0, 10);
  const stmts = [];
  const ids = [];
  for (const r of rows) {
    const id = `${prefix}:${companyId}:${crypto.randomUUID()}`;
    ids.push(id);
    stmts.push({
      sql: `INSERT INTO evidence (id, company_id, signal, ord, tags, kind, url, title, publisher, speaker, published, accessed, quote, derived_from, roles_touched, added_by, status)
            VALUES (?, ?, ?, 0, ?, ?, ?, ?, ?, ?, NULL, ?, ?, NULL, ?, ?, 'extracted')`,
      params: [id, companyId, r.signal, js(r.tags), r.kind, nn(r.url), nn(r.title), nn(r.publisher), nn(r.speaker), accessed, nn(r.quote), js(r.roles_touched), writer],
    });
  }
  if (!stmts.length) return { ids };
  stmts.push({
    sql: "INSERT INTO changes (at, writer, table_name, row_key, before, after, reason) VALUES (?, ?, 'evidence', ?, NULL, ?, ?)",
    params: [at, writer, companyId, JSON.stringify(rows.map((r, i) => ({ id: ids[i], ...r }))), reason],
  });
  await run(db, stmts);
  return { ids };
}

// The candidate and submitted rows for one company that are not rejected, newest first.
export async function listCandidates(db, companyId) {
  const rows = (await db.prepare(`SELECT id, signal, tags, kind, url, title, publisher, speaker, accessed, quote, roles_touched, added_by, status
      FROM evidence WHERE company_id = ? AND substr(id, 1, ?) != ? AND status != 'rejected' ORDER BY accessed DESC, id`)
    .bind(companyId, companyId.length + 1, `${companyId}:`).all()).results;
  return rows.map((r) => ordered({ ...r, tags: pj(r.tags), roles_touched: pj(r.roles_touched) },
    ["id", "signal", "tags", "kind", "url", "title", "publisher", "speaker", "accessed", "quote", "roles_touched", "added_by", "status"]));
}

// How many open public submissions one company has. The submit route caps it.
export async function countSubmissions(db, companyId) {
  const r = await db.prepare("SELECT COUNT(*) AS n FROM evidence WHERE company_id = ? AND substr(id, 1, 4) = 'sub:' AND status = 'extracted'").bind(companyId).first();
  return r?.n ?? 0;
}

export async function listChanges(db, after = 0, limit = 500) {
  return (await db.prepare("SELECT seq, at, writer, table_name, row_key, reason FROM changes WHERE seq > ? ORDER BY seq LIMIT ?").bind(after, limit).all()).results;
}

export async function getChange(db, seq) {
  const r = await db.prepare("SELECT * FROM changes WHERE seq = ?").bind(seq).first();
  return r && { ...r, before: pj(r.before) ?? null, after: pj(r.after) ?? null };
}

// Every job board with its company, for checks that compare a board with the company record.
// Growth signals since a date (YYYY-MM-DD), newest first. See docs/fit.md#likely-to-hire-soon.
export async function listGrowth(db, { since, company } = {}) {
  const where = ["date >= ?"];
  const params = [since];
  if (company) { where.push("company_id = ?"); params.push(company); }
  return (await db.prepare(`SELECT id, company_id, kind, date, amount, title, url, source, match, doubt FROM growth
    WHERE ${where.join(" AND ")} ORDER BY date DESC, id`).bind(...params).all()).results;
}

// Adds or replaces a company's growth signals. Each event: { id, kind, date, amount, title, url, source, match, doubt? }.
// An event without a doubt field keeps the doubt already saved, so a script rerun does not clear a maintainer's flag.
// doubt: null clears it.
export async function putGrowth(db, companyId, events, { writer, at = new Date().toISOString() }) {
  const stmts = events.map((e) => db.prepare(`INSERT INTO growth (id, company_id, kind, date, amount, title, url, source, match, doubt, added_at, added_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET company_id = excluded.company_id, kind = excluded.kind, date = excluded.date,
      amount = excluded.amount, title = excluded.title, url = excluded.url, source = excluded.source, match = excluded.match,
      doubt = CASE WHEN ? THEN growth.doubt ELSE excluded.doubt END, added_at = excluded.added_at, added_by = excluded.added_by`)
    .bind(e.id, companyId, e.kind, e.date, e.amount ?? null, e.title, e.url, e.source, e.match, e.doubt ?? null, at, writer, "doubt" in e ? 0 : 1));
  if (stmts.length) await db.batch(stmts);
  return { written: stmts.length };
}

// Roles first seen in the last 30 days, and in the 90 days before, by company. The pace of new roles.
// first_seen is the posting date, so a board read for the first time shows only roles still open, and those skew
// new. watched is 1 only if a role of the company closed 90 days ago or more: proof the board was read back then.
// Postings that never lead to a hire are left out (docs/fit.md#likely-to-hire-soon):
// - a repost: the same title and place again within 60 days counts once;
// - an evergreen role: open more than 60 days, closed or not.
export async function hiringMomentum(db, { today = new Date() } = {}) {
  const day = (n) => new Date(today.getTime() - n * 86400000).toISOString().slice(0, 10);
  // before: the last earlier day the same role was seen. A window finds it in one pass over the roles. A subquery per
  // role read all the company's roles each time, and D1 counts each row read. 120 days back covers the 60 days before
  // the last 30.
  return (await db.prepare(`SELECT r.company_id,
      COUNT(DISTINCT CASE WHEN r.first_seen >= ? AND (r.before IS NULL OR julianday(r.first_seen) - julianday(r.before) > 60) THEN r.role END) AS last30,
      COUNT(DISTINCT CASE WHEN r.first_seen < ? THEN r.role END) AS prior90,
      EXISTS (SELECT 1 FROM roles c WHERE c.company_id = r.company_id AND c.closed_at <= ?) AS watched
    FROM (SELECT company_id, first_seen, closed_at, role,
        MAX(first_seen) OVER (PARTITION BY company_id, role ORDER BY first_seen RANGE BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW EXCLUDE GROUP) AS before
      FROM (SELECT company_id, first_seen, closed_at, lower(title) || '|' || coalesce(lower(location), '') AS role FROM roles WHERE first_seen >= ?)) r
    WHERE julianday(coalesce(r.closed_at, ?)) - julianday(r.first_seen) <= 60
    GROUP BY r.company_id ORDER BY r.company_id`).bind(day(30), day(30), day(90), day(120), day(0)).all()).results;
}

export async function listBoards(db) {
  return (await db.prepare("SELECT company_id, ats, board, last_ok FROM boards ORDER BY company_id, ats, board").all()).results;
}

// The most roles one listRoles call returns. A caller that needs more pages through with after (cheap) or offset.
export const ROLES_PAGE_MAX = 5000;

// The place after one role in the list: "<first_seen>|<id>". after takes it and returns the roles that follow.
export const roleCursor = (r) => `${r.first_seen}|${r.id}`;
const cursorOf = (v) => { const m = /^(\d{4}-\d{2}-\d{2})\|(.+)$/.exec(String(v ?? "")); return m ? { day: m[1], id: m[2] } : null; };

// Roles, newest first. Each row carries checked_at: when the Worker last read its board's live list.
// Across companies it walks the first_seen index from the cursor, so a page reads about as many rows as it returns.
// An offset makes SQLite read every row before it, and D1 counts each row read.
export async function listRoles(db, { company, fn, level, open, since, limit = 1000, offset = 0, after = null } = {}) {
  const where = [];
  const params = [];
  if (company) { where.push("r.company_id = ?"); params.push(company); }
  if (fn) { where.push("r.function = ?"); params.push(fn); }
  if (level) { where.push("r.level = ?"); params.push(level); }
  if (open) where.push("r.closed_at IS NULL");
  if (since) { where.push("r.last_seen >= ?"); params.push(since); }
  const from = cursorOf(after);
  if (from) { where.push("r.first_seen <= ? AND (r.first_seen < ? OR r.id > ?)"); params.push(from.day, from.day, from.id); }
  const sql = `SELECT r.* FROM roles r ${company ? "" : "INDEXED BY roles_first_seen"}
    ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY r.first_seen DESC, r.id LIMIT ? OFFSET ?`;
  const cap = Math.max(1, Math.min(ROLES_PAGE_MAX, limit));
  const skip = Math.max(0, Math.floor(Number(offset) || 0));
  const rows = (await db.prepare(sql).bind(...params, cap, skip).all()).results;
  const boards = rows.length ? (await db.prepare(`SELECT company_id, ats, board, checked_at FROM boards${company ? " WHERE company_id = ?" : ""}`).bind(...(company ? [company] : [])).all()).results : [];
  const checked = new Map(boards.map((b) => [`${b.company_id} ${b.ats}:${b.board.toLowerCase()}`, b.checked_at]));
  return rows.map((r) => ({ ...r, remote: r.remote === null ? null : r.remote === 1, checked_at: checked.get(`${r.company_id} ${r.id.split(":", 2).join(":")}`) ?? null }));
}

// Roles seen since a date, counted by company, function and level. The fit page reads it as the hiring history.
export async function roleHistory(db, { since, company } = {}) {
  const where = ["last_seen >= ?"];
  const params = [since];
  if (company) { where.push("company_id = ?"); params.push(company); }
  return (await db.prepare(`SELECT company_id, function, level, COUNT(*) AS n FROM roles WHERE ${where.join(" AND ")}
    GROUP BY company_id, function, level ORDER BY company_id, function, level`).bind(...params).all()).results;
}

// Seed SQL for `wrangler d1 execute --file`: the statements, with values written inline.
export function toSql(stmts) {
  const lit = (v) => (v === null ? "NULL" : typeof v === "number" ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
  return stmts.map((s) => {
    let i = 0;
    // Collapse the SQL's own whitespace first, so newlines inside values stay as they are.
    return s.sql.replace(/\s+/g, " ").trim().replace(/\?/g, () => lit(s.params[i++])) + ";";
  }).join("\n") + "\n";
}

// Pages read from a company's own site, kept for a day so the quote check uses the same text the browser sent to Claude.
export async function savePages(db, companyId, pages, { at = new Date().toISOString() } = {}) {
  await run(db, [
    { sql: "DELETE FROM page_reads WHERE company_id = ?", params: [companyId] },
    ...pages.map((p) => ({ sql: "INSERT INTO page_reads (company_id, url, title, text, read_at) VALUES (?, ?, ?, ?, ?)", params: [companyId, p.url, p.title, p.text, at] })),
  ]);
}

// The pages read since `since` (an ISO time), in the order they were saved.
export async function getPages(db, companyId, { since }) {
  const rows = (await db.prepare("SELECT url, title, text, read_at FROM page_reads WHERE company_id = ? AND read_at >= ? ORDER BY rowid").bind(companyId, since).all()).results;
  return rows;
}

// Open candidates that people's own keys added for one company ("key:" rows not yet reviewed).
export async function countKeyCandidates(db, companyId) {
  const r = await db.prepare("SELECT COUNT(*) AS n FROM evidence WHERE company_id = ? AND substr(id, 1, 4) = 'key:' AND status = 'extracted'").bind(companyId).first();
  return r?.n ?? 0;
}

// One AI call's token counts (web/costs.js usageOf). No text, no key, no address.
// account: the pass holder's account id, so the call counts against the pass. ok false: the step rejected the reply.
export async function logUsage(db, row, { payer, account = null, ok = true, at = new Date().toISOString() }) {
  await db.prepare("INSERT INTO ai_usage (at, step, payer, model, input, output, cache_read, cache_write, account_id, ok) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(at, row.step, payer, row.model, row.input ?? 0, row.output ?? 0, row.cache_read ?? 0, row.cache_write ?? 0, account, ok ? 1 : 0).run();
}

// Calls that count against a pass: one account's used calls since an ISO time, per step.
export async function passUsed(db, account, since) {
  const rows = (await db.prepare("SELECT step, COUNT(*) AS n FROM ai_usage WHERE account_id = ? AND ok = 1 AND at >= ? GROUP BY step").bind(account, since).all()).results;
  return Object.fromEntries(rows.map((r) => [r.step, r.n]));
}

// One account's calls, newest first: date and step only, for the account page.
export async function accountUsage(db, account, limit = 100) {
  return (await db.prepare("SELECT at, step, ok FROM ai_usage WHERE account_id = ? ORDER BY id DESC LIMIT ?").bind(account, limit).all()).results;
}

// Usage rows since `since` (an ISO time), newest first, at most `limit`.
export async function listUsage(db, { since, limit = 5000 }) {
  return (await db.prepare("SELECT at, step, payer, model, input, output, cache_read, cache_write FROM ai_usage WHERE at >= ? ORDER BY id DESC LIMIT ?")
    .bind(since, limit).all()).results;
}
