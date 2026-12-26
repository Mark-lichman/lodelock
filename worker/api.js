// Lodelock public database API: /api/lodelock/v1/*. See docs/database.md.
// Reads are public. Writes need a key: env.LODELOCK_KEYS is a JSON object that maps the SHA-256 hex of each key
// to its writer, for example {"9f86...": "maintainer:Mark-lichman", "2c26...": "fetcher:weekly"}.
import validateCompany from "./db/validate-company.js";
import { getCompany, getMeta, listCompanies, dumpAll, putCompany, setStale, listChanges, getChange, listRoles } from "./db/store.js";

export const API_PREFIX = "/api/lodelock/v1/";
const MAX_BODY = 256_000;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const send = (data, status = 200, extra = {}) => new Response(JSON.stringify(data), {
  status,
  headers: { "Content-Type": "application/json; charset=utf-8", ...extra },
});
// Reads carry an open CORS header, so other sites and tools can use the public data.
const read = (data, status = 200) => send(data, status, { "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=60" });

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

async function body(req) {
  if (Number(req.headers.get("Content-Length") || 0) > MAX_BODY) return { error: send({ error: "Request too large." }, 413) };
  const text = await req.text();
  if (text.length > MAX_BODY) return { error: send({ error: "Request too large." }, 413) };
  try { return { data: JSON.parse(text) }; } catch { return { error: send({ error: "Send JSON." }, 400) }; }
}

const reasonOf = (r) => (typeof r === "string" && r.trim() ? r.trim().slice(0, 500) : null);

export async function handleApi(req, env) {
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
      return company ? read({ ...(await getMeta(db, parts[1])), company }) : read({ error: "No such company." }, 404);
    }
    if (parts[0] === "companies" && parts[2] === "roles" && parts.length === 3) {
      if (!(await getCompany(db, parts[1]))) return read({ error: "No such company." }, 404);
      return read({ roles: await listRoles(db, { company: parts[1], open: q.get("open") === "1", since: q.get("since") }) });
    }
    if (parts[0] === "roles" && parts.length === 1) {
      return read({ roles: await listRoles(db, { fn: q.get("function"), level: q.get("level"), open: q.get("open") === "1", since: q.get("since") }) });
    }
    if (parts[0] === "changes" && parts.length === 1) {
      const after = Math.max(0, Number.parseInt(q.get("after") || "0", 10) || 0);
      return read({ changes: await listChanges(db, after, 500) });
    }
    if (parts[0] === "changes" && parts.length === 2) {
      const change = await getChange(db, Number.parseInt(parts[1], 10) || 0);
      return change ? read({ change }) : read({ error: "No such change." }, 404);
    }
    if (parts[0] === "dump" && parts.length === 1) {
      return read({ format: "lodelock-dump/1", license: "CC-BY-4.0", generated: new Date().toISOString(), companies: await dumpAll(db) });
    }
    return read({ error: "No such route." }, 404);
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
      return send({ ok: true, created }, created ? 201 : 200);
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
    return new Response(null, { status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET", "Access-Control-Max-Age": "86400" } });
  }
  return send({ error: "Method not allowed." }, 405);
}
