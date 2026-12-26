// Lodelock database store. Reads and writes company records in Cloudflare D1.
// `db` is a D1 database, or anything with the same prepare().bind().all()/first()/run() and batch() calls
// (the tests use node:sqlite through test/helpers/d1.mjs).
//
// A company record keeps the 0.1 YAML shape (schema/company.schema.json). putCompany() splits it into
// rows, and getCompany() joins the rows back into the same record.

const TOP = ["id", "name", "legal_name", "country", "headquarters", "founded", "founders", "website",
  "mission_statement", "in_incorruptible", "identifiers", "last_reviewed", "signals"];
const EXTRA = ["headquarters", "founded", "founders", "mission_statement", "in_incorruptible"];
const SIGNAL = ["value", "tags", "status", "stale_since", "summary", "sources", "events", "searched", "open_questions"];
const SOURCE = ["url", "title", "publisher", "published", "accessed", "kind", "quote"];
const KIND_RANK = { primary: 4, company: 3, leader: 2, secondary: 1, inferred: 0 };

const js = (v) => (v === undefined || v === null ? null : JSON.stringify(v));
const pj = (v) => (v === null || v === undefined ? undefined : JSON.parse(v));
const nn = (v) => (v === undefined ? null : v);
const ordered = (obj, keys) => Object.fromEntries(keys.filter((k) => obj[k] !== undefined && obj[k] !== null).map((k) => [k, obj[k]]));

// Every source a signal rests on, including the sources of each layoff event.
function allSources(signal) {
  return [...(signal.sources ?? []), ...(signal.events ?? []).flatMap((e) => e.sources ?? [])];
}

// The best evidence kind behind one signal, or null if it has no sources.
export function tierOf(signal) {
  let best = null;
  for (const s of allSources(signal)) if (best === null || KIND_RANK[s.kind] > KIND_RANK[best]) best = s.kind;
  return best;
}

// Evidence depth for a whole company, by the rules in docs/design/database.md.
export function depthOf(doc) {
  const tiers = Object.values(doc.signals ?? {}).map(tierOf).filter(Boolean);
  if (tiers.includes("primary")) return "full";
  if (tiers.includes("company")) return "partial";
  return tiers.length ? "light" : "none";
}

const evidenceStatus = (signalStatus) => (signalStatus === "verified" ? "verified" : signalStatus === "extracted" ? "extracted" : "claimed");

// The statements that write one company record. Pure: it reads nothing, so it also builds seed SQL files.
export function companyStatements(doc, { writer, at, reason = null, before = null, review = "reviewed" }) {
  const id = doc.id;
  const extra = ordered(doc, EXTRA);
  const out = [
    { sql: "DELETE FROM signals WHERE company_id = ?", params: [id] },
    // Rows a machine found and nobody reviewed are not part of the record, so a record write keeps them.
    { sql: "DELETE FROM evidence WHERE company_id = ? AND status != 'extracted'", params: [id] },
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
      sql: `INSERT INTO signals (company_id, signal, ord, value, tags, status, tier, summary, stale_since, searched, open_questions, events)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [id, key, ord, nn(s.value), js(s.tags), s.status, tierOf(s), nn(s.summary), nn(s.stale_since), js(s.searched), js(s.open_questions), js(s.events)],
    });
    (s.sources ?? []).forEach((src, i) => {
      out.push({
        sql: `INSERT INTO evidence (id, company_id, signal, ord, kind, url, title, publisher, published, accessed, quote, added_by, status)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        params: [`${id}:${key}:${i}`, id, key, i, src.kind, src.url, src.title, src.publisher, nn(src.published), src.accessed, nn(src.quote), writer, evidenceStatus(s.status)],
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
  await run(db, companyStatements(doc, { writer, at, reason, before, review: review ?? meta?.review ?? "reviewed" }));
  return { created: !before };
}

// Join one company's rows back into its record, or null if the id is unknown or hidden.
export async function getCompany(db, id, { includeHidden = false } = {}) {
  const c = await db.prepare("SELECT * FROM companies WHERE id = ?").bind(id).first();
  if (!c || (c.review === "hidden" && !includeHidden)) return null;
  const sigs = (await db.prepare("SELECT * FROM signals WHERE company_id = ? ORDER BY ord").bind(id).all()).results;
  const ev = (await db.prepare("SELECT * FROM evidence WHERE company_id = ? AND status IN ('verified', 'claimed') ORDER BY signal, ord").bind(id).all()).results;
  const signals = {};
  for (const s of sigs) {
    const sources = ev.filter((e) => e.signal === s.signal).map((e) => ordered(e, SOURCE));
    signals[s.signal] = ordered({
      value: s.value ?? undefined, tags: pj(s.tags), status: s.status, stale_since: s.stale_since ?? undefined,
      summary: s.summary ?? undefined, sources: sources.length ? sources : undefined, events: pj(s.events),
      searched: pj(s.searched), open_questions: pj(s.open_questions),
    }, SIGNAL);
  }
  return ordered({
    id: c.id, name: c.name, legal_name: c.legal_name ?? undefined, country: c.country, website: c.website ?? undefined,
    identifiers: pj(c.identifiers), last_reviewed: c.last_reviewed ?? undefined, ...pj(c.extra), signals,
  }, TOP);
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

// Every company record that is not hidden, sorted by id. The nightly dump publishes this.
export async function dumpAll(db) {
  const ids = (await db.prepare("SELECT id FROM companies WHERE review != 'hidden' ORDER BY id").all()).results.map((r) => r.id);
  const companies = [];
  for (const id of ids) companies.push(await getCompany(db, id));
  return companies;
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

export async function listChanges(db, after = 0, limit = 500) {
  return (await db.prepare("SELECT seq, at, writer, table_name, row_key, reason FROM changes WHERE seq > ? ORDER BY seq LIMIT ?").bind(after, limit).all()).results;
}

export async function getChange(db, seq) {
  const r = await db.prepare("SELECT * FROM changes WHERE seq = ?").bind(seq).first();
  return r && { ...r, before: pj(r.before) ?? null, after: pj(r.after) ?? null };
}

export async function listRoles(db, { company, fn, level, open, since } = {}) {
  const where = [];
  const params = [];
  if (company) { where.push("company_id = ?"); params.push(company); }
  if (fn) { where.push("function = ?"); params.push(fn); }
  if (level) { where.push("level = ?"); params.push(level); }
  if (open) where.push("closed_at IS NULL");
  if (since) { where.push("last_seen >= ?"); params.push(since); }
  const sql = `SELECT * FROM roles ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY first_seen DESC LIMIT 1000`;
  return (await db.prepare(sql).bind(...params).all()).results.map((r) => ({ ...r, remote: r.remote === null ? null : r.remote === 1 }));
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
