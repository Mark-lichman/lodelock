// Live roles: the board check that closes roles a board no longer lists, and the posting text for the keyword check.
// Both read the company's own job board through its public API, the same calls verified-job-scout makes.
// The fetch function is passed in, so tests run without the network. See docs/fit.md.
import { liveJobIds } from "./intake.js";

const USER_AGENT = "lodelock-roles (+https://github.com/Mark-lichman/lodelock)";
export const BOARD_MAX_AGE_MS = 3600_000;
export const POSTING_MAX_AGE_MS = 6 * 3600_000;
const MAX_TEXT = 20_000;
const enc = encodeURIComponent;

// A role id is "<ats>:<board>:<job id>". The job id may hold more colons.
export function parseRoleId(id) {
  const m = /^([a-z]+):([^:]+):(.+)$/.exec(String(id));
  return m ? { ats: m[1], board: m[2], job: m[3] } : null;
}

// Read every open role's board, and close the roles the board no longer lists.
// company limits the check to one company. Boards checked within maxAgeMs are skipped.
// Returns [{ ats, board, state: "ok" | "gone" | "error" | "unsupported", closed }].
export async function checkBoards(db, { company = null, fetchFn, now = new Date(), maxAgeMs = BOARD_MAX_AGE_MS, limit = 20 }) {
  const cutoff = new Date(now.getTime() - maxAgeMs).toISOString();
  const where = ["(checked_at IS NULL OR checked_at < ?)"];
  const params = [cutoff];
  if (company) { where.push("company_id = ?"); params.push(company); }
  const boards = (await db.prepare(`SELECT company_id, ats, board FROM boards WHERE ${where.join(" AND ")} ORDER BY checked_at IS NOT NULL, checked_at LIMIT ?`)
    .bind(...params, limit).all()).results;
  const today = now.toISOString().slice(0, 10);
  const out = [];
  for (const b of boards) {
    const live = await liveJobIds(b.ats, b.board, fetchFn);
    const prefix = `${b.ats}:${b.board.toLowerCase()}:`;
    const open = (await db.prepare("SELECT id FROM roles WHERE substr(id, 1, ?) = ? AND closed_at IS NULL").bind(prefix.length, prefix).all()).results;
    const stmts = [];
    let state = "ok";
    if (live.gone) state = "gone";
    else if (live.unsupported) state = "unsupported";
    else if (live.error) state = "error";
    if (state === "ok" || state === "gone") {
      for (const { id } of open) {
        if (state === "gone" || !live.ids.has(id.slice(prefix.length))) stmts.push(db.prepare("UPDATE roles SET closed_at = ? WHERE id = ?").bind(today, id));
      }
    }
    // A board that did not answer is tried again on the next check, not on every page view.
    stmts.push(db.prepare(`UPDATE boards SET checked_at = ?${state === "ok" ? ", last_ok = ?" : ""} WHERE ats = ? AND board = ?`)
      .bind(...(state === "ok" ? [now.toISOString(), today] : [now.toISOString()]), b.ats, b.board));
    for (let i = 0; i < stmts.length; i += 100) await db.batch(stmts.slice(i, i + 100));
    out.push({ ats: b.ats, board: b.board, state, closed: stmts.length - 1 });
  }
  return out;
}

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "-", mdash: "-", rsquo: "'", lsquo: "'", rdquo: '"', ldquo: '"', hellip: "...", bull: "*" };
const decode = (s) => String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
  if (e[0] === "#") { const n = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : " "; }
  return ENTITIES[e.toLowerCase()] ?? m;
});

// Plain text from posting HTML. Greenhouse escapes its HTML once more, so entities are decoded first.
export function htmlToText(html) {
  let s = String(html ?? "");
  if (/&lt;\/?[a-z]/i.test(s)) s = decode(s);
  s = s.replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<li[^>]*>/gi, "\n- ")
    .replace(/<\/?(p|div|br|ul|ol|h[1-6]|section|tr)[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ");
  return decode(s).replace(/[ \t\f\v\r]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, MAX_TEXT);
}

async function json(fetchFn, url) {
  const r = await fetchFn(url, { headers: { "User-Agent": USER_AGENT, Accept: "application/json" } });
  if (r.status === 404 || r.status === 410) return { gone: true };
  if (!r.ok) throw new Error(`http ${r.status}`);
  return { data: await r.json() };
}

const lower = (v) => String(v ?? "").toLowerCase();
const tail = (u) => lower(String(u ?? "").replace(/\/+$/, "").split("/").pop());

// The posting text of one role from its board. Returns { text }, { gone: true }, { unsupported: true } or { error: true }.
export async function fetchPosting(ats, board, job, fetchFn) {
  try {
    if (ats === "greenhouse") {
      const r = await json(fetchFn, `https://boards-api.greenhouse.io/v1/boards/${enc(board)}/jobs/${enc(job)}`);
      return r.gone ? r : { text: htmlToText(r.data?.content) };
    }
    if (ats === "lever") {
      const r = await json(fetchFn, `https://api.lever.co/v0/postings/${enc(board)}/${enc(job)}`);
      if (r.gone) return r;
      const d = r.data ?? {};
      const lists = (d.lists ?? []).map((l) => `${l.text ?? ""}\n${htmlToText(l.content)}`).join("\n\n");
      return { text: [d.descriptionPlain ?? htmlToText(d.description), lists, d.additionalPlain ?? htmlToText(d.additional)].filter(Boolean).join("\n\n").slice(0, MAX_TEXT) };
    }
    if (ats === "ashby") {
      const r = await json(fetchFn, `https://api.ashbyhq.com/posting-api/job-board/${enc(board)}`);
      if (r.gone) return r;
      const j = (r.data?.jobs ?? []).find((x) => lower(x.id) === job || tail(x.jobUrl) === job);
      return j ? { text: (j.descriptionPlain ?? htmlToText(j.descriptionHtml)).slice(0, MAX_TEXT) } : { gone: true };
    }
    if (ats === "workable") {
      const r = await json(fetchFn, `https://apply.workable.com/api/v1/widget/accounts/${enc(board)}?details=true`);
      if (r.gone) return r;
      const j = (r.data?.jobs ?? []).find((x) => lower(x.shortcode) === job);
      return j ? { text: htmlToText(j.description) } : { gone: true };
    }
    if (ats === "smartrecruiters") {
      const r = await json(fetchFn, `https://api.smartrecruiters.com/v1/companies/${enc(board)}/postings/${enc(job)}`);
      if (r.gone) return r;
      const s = r.data?.jobAd?.sections ?? {};
      return { text: ["jobDescription", "qualifications", "additionalInformation", "companyDescription"].map((k) => htmlToText(s[k]?.text)).filter(Boolean).join("\n\n").slice(0, MAX_TEXT) };
    }
    return { unsupported: true };
  } catch {
    return { error: true };
  }
}

// GET /v1/roles/<id>/posting. Returns { status, data }. The text is cached for 6 hours.
// A posting the board no longer has closes the role.
export async function getPosting(db, roleId, { fetchFn, now = new Date() }) {
  const role = await db.prepare("SELECT id, title, url, closed_at FROM roles WHERE id = ?").bind(roleId).first();
  if (!role) return { status: 404, data: { error: "No such role." } };
  const head = { role_id: role.id, title: role.title, url: role.url };
  const cached = await db.prepare("SELECT status, text, fetched_at FROM postings WHERE role_id = ?").bind(roleId).first();
  const fresh = cached && cached.fetched_at > new Date(now.getTime() - POSTING_MAX_AGE_MS).toISOString();
  let row = fresh ? cached : null;
  if (!row) {
    const id = parseRoleId(roleId);
    const res = id ? await fetchPosting(id.ats, id.board, id.job, fetchFn) : { unsupported: true };
    if (res.unsupported) return { status: 501, data: { ...head, error: "This job board has no posting API. Open the posting and paste its text." } };
    if (res.error) return { status: 502, data: { ...head, error: "The job board did not answer. Try again later." } };
    row = { status: res.gone ? "gone" : res.text ? "ok" : "empty", text: res.gone ? null : res.text || null, fetched_at: now.toISOString() };
    const stmts = [db.prepare(`INSERT INTO postings (role_id, status, text, fetched_at) VALUES (?, ?, ?, ?)
        ON CONFLICT(role_id) DO UPDATE SET status = excluded.status, text = excluded.text, fetched_at = excluded.fetched_at`)
      .bind(roleId, row.status, row.text, row.fetched_at)];
    if (res.gone && !role.closed_at) stmts.push(db.prepare("UPDATE roles SET closed_at = ? WHERE id = ?").bind(now.toISOString().slice(0, 10), roleId));
    await db.batch(stmts);
  }
  if (row.status === "gone") return { status: 410, data: { ...head, error: "The board no longer lists this role." } };
  return { status: 200, data: { ...head, status: row.status, text: row.text ?? "", fetched_at: row.fetched_at } };
}
