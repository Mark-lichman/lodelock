// POST /api/lodelock/v1/intake: companies, job boards and open roles from a sender such as verified-job-scout.
// Nothing about the person arrives here: the schema has no field for a profile, a score or an application.
// The fetch function is passed in, so tests run without the network. See docs/database.md#intake.
import validateIntake from "./db/validate-intake.js";
import validateCompany from "./db/validate-company.js";
import { putCompany } from "./db/store.js";
import { readOwnPages, pbcSignal } from "./own-pages.js";

export const LIMITS = { keyedPerHour: 60, anonPerHour: 20, newPerDay: 50 };
const USER_AGENT = "lodelock-intake (+https://github.com/Mark-lichman/lodelock)";

// Job boards, aggregators, staffing agencies and test boards. Matched against the company name, board and website.
export const BLOCKLIST = /\b(jobgether|signalfire|embedding vc|pear-vc|leverdemo|lever implementation|staffing|recruit(ing|ment) agency|talent network|job board)\b|(^|\.)(builtin|virtualvocations|ziprecruiter|glassdoor|indeed|remoterocketship|theladders|zippia|swooped|jobleads|dynamitejobs|linkedin|simplyhired|jooble|adzuna|wellfound|otta|hired)\./i;
// A board host is not the company's website.
const ATS_HOSTS = /(^|\.)(greenhouse\.io|ashbyhq\.com|lever\.co|workable\.com|myworkdayjobs\.com|smartrecruiters\.com|rippling\.com|teamtailor\.com|paylocity\.com|icims\.com)$/i;

export { FUNCTIONS, LEVELS, classifyFunction, classifyLevel } from "../web/roles.js";
import { classifyFunction, classifyLevel } from "../web/roles.js";

const SUFFIX = /\b(the|inc|incorporated|llc|ltd|limited|corp|corporation|co|company|gmbh|plc|sa|ag|bv|pbc)\b/g;
export const normName = (n) => String(n).toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9 ]+/g, " ").replace(SUFFIX, " ").replace(/\s+/g, " ").trim();
export const slugify = (n) => normName(n).replace(/ /g, "-").replace(/[^a-z0-9-]/g, "").slice(0, 60).replace(/-+$/, "") || "company";
export const hostOf = (u) => { try { return new URL(u).host.toLowerCase().replace(/^www\./, ""); } catch { return ""; } };
const isWeb = (u) => /^https?:\/\//i.test(String(u ?? ""));

const json = async (fetchFn, url) => {
  const r = await fetchFn(url, { headers: { "User-Agent": USER_AGENT, Accept: "application/json" } });
  if (r.status === 404 || r.status === 410) return { gone: true };
  if (!r.ok) throw new Error(`http ${r.status}`);
  return { data: await r.json() };
};
const enc = encodeURIComponent;

// The job ids a board lists right now, read from its own public API, the same calls the scout makes.
// Returns { ids } (a Set, maybe empty), { gone: true }, { unsupported: true } or { error: true }.
export async function liveJobIds(ats, board, fetchFn) {
  const ids = (list) => ({ ids: new Set(list.map((x) => String(x).toLowerCase()).filter(Boolean)) });
  try {
    if (ats === "greenhouse") {
      const r = await json(fetchFn, `https://boards-api.greenhouse.io/v1/boards/${enc(board)}/jobs`);
      return r.gone ? r : ids((r.data?.jobs ?? []).map((j) => j.id));
    }
    if (ats === "ashby") {
      const r = await json(fetchFn, `https://api.ashbyhq.com/posting-api/job-board/${enc(board)}`);
      return r.gone ? r : ids((r.data?.jobs ?? []).filter((j) => j.isListed !== false).map((j) => (j.jobUrl ? j.jobUrl.replace(/\/+$/, "").split("/").pop() : j.id)));
    }
    if (ats === "lever") {
      const r = await json(fetchFn, `https://api.lever.co/v0/postings/${enc(board)}?mode=json`);
      if (r.gone || !Array.isArray(r.data)) return { gone: true };
      return ids(r.data.map((j) => j.id));
    }
    if (ats === "workable") {
      const r = await json(fetchFn, `https://apply.workable.com/api/v1/widget/accounts/${enc(board)}`);
      return r.gone ? r : ids((r.data?.jobs ?? []).map((j) => j.shortcode));
    }
    if (ats === "smartrecruiters") {
      const all = [];
      for (let off = 0; off < 1000; off += 100) {
        const r = await json(fetchFn, `https://api.smartrecruiters.com/v1/companies/${enc(board)}/postings?limit=100&offset=${off}`);
        if (r.gone) return r;
        const page = r.data?.content ?? [];
        all.push(...page.map((j) => j.id));
        if (!page.length || off + 100 >= Math.min(r.data?.totalFound ?? 0, 1000)) break;
      }
      return ids(all);
    }
    return { unsupported: true };
  } catch {
    return { error: true };
  }
}

async function websiteAnswers(url, fetchFn) {
  try {
    const r = await fetchFn(url, { method: "GET", redirect: "follow", headers: { "User-Agent": USER_AGENT, Accept: "text/html" } });
    return r.status < 400;
  } catch { return false; }
}

// A website for a company the sender gave none for: try <board>.com, .io, .ai and .org, and keep the
// first whose page title names the company. A maintainer checks it on review.
export async function guessWebsite(name, board, fetchFn) {
  const slug = String(board).toLowerCase().replace(/[^a-z0-9-]/g, "");
  const want = normName(name).replace(/ /g, "");
  if (slug.length < 3 || want.length < 3) return null;
  for (const tld of ["com", "io", "ai", "org"]) {
    const url = `https://${slug}.${tld}`;
    try {
      const r = await fetchFn(url, { redirect: "follow", headers: { "User-Agent": USER_AGENT, Accept: "text/html" } });
      if (!r.ok) continue;
      const html = (await r.text()).slice(0, 50_000);
      const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "";
      const site = /<meta[^>]+property=["']og:site_name["'][^>]+content=["']([^"']+)/i.exec(html)?.[1] ?? "";
      if (normName(`${title} ${site}`).replace(/ /g, "").includes(want)) return new URL(r.url || url).origin;
    } catch { /* try the next one */ }
  }
  return null;
}

const clip = (v, n) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, n) : v);

// One role row for the database, or null if its link is not a web link.
export function roleRow(ats, board, role, companyId, today) {
  if (!isWeb(role.url)) return null;
  const title = clip(role.title, 200);
  const posted = typeof role.posted === "string" && role.posted <= today ? role.posted : today;
  return {
    id: `${ats}:${board.toLowerCase()}:${String(role.job_id).toLowerCase()}`,
    company_id: companyId, title, function: classifyFunction(title), level: classifyLevel(title),
    location: clip(role.location, 200) ?? null, remote: typeof role.remote === "boolean" ? (role.remote ? 1 : 0) : null,
    pay_min: role.pay_min ?? null, pay_max: role.pay_max ?? null, url: role.url, first_seen: posted, last_seen: today,
  };
}

// The open roles of one board. Role ids start with "<ats>:<board>:", so a key range on the primary key
// reads only this board's roles. A substr() match made SQLite read every role, which used up D1's daily reads.
export async function openRolesOfBoard(db, ats, board) {
  const prefix = `${ats}:${board.toLowerCase()}:`;
  const end = `${prefix.slice(0, -1)};`; // ";" sorts right after ":"
  return (await db.prepare("SELECT id FROM roles WHERE id >= ? AND id < ? AND closed_at IS NULL").bind(prefix, end).all()).results;
}

// Insert or refresh roles, and close the open roles of this board that the list no longer has.
async function mergeRoles(db, ats, board, companyId, rows, { close, today }) {
  const stmts = rows.map((r) => db.prepare(`INSERT INTO roles (id, company_id, title, function, level, location, remote, pay_min, pay_max, url, first_seen, last_seen, closed_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
      ON CONFLICT(id) DO UPDATE SET title = excluded.title, function = excluded.function, level = excluded.level,
        location = excluded.location, remote = COALESCE(excluded.remote, roles.remote), pay_min = COALESCE(excluded.pay_min, roles.pay_min),
        pay_max = COALESCE(excluded.pay_max, roles.pay_max), url = excluded.url, last_seen = excluded.last_seen, closed_at = NULL`)
    .bind(r.id, r.company_id, r.title, r.function, r.level, r.location, r.remote, r.pay_min, r.pay_max, r.url, r.first_seen, r.last_seen));
  let closed = 0;
  if (close) {
    const open = await openRolesOfBoard(db, ats, board);
    const seen = new Set(rows.map((r) => r.id));
    for (const { id } of open) if (!seen.has(id)) { stmts.push(db.prepare("UPDATE roles SET closed_at = ? WHERE id = ?").bind(today, id)); closed++; }
  }
  stmts.push(db.prepare("UPDATE boards SET last_ok = ? WHERE ats = ? AND board = ?").bind(today, ats, board));
  for (let i = 0; i < stmts.length; i += 100) await db.batch(stmts.slice(i, i + 100));
  return { open: rows.length, closed };
}

// The companies the duplicate check compares against. A request reads the table once, not twice per item,
// because D1 bills each row read. The match runs in JavaScript (hostOf, normName), so no index helps.
export async function companyIndex(db) {
  const index = { byHost: new Map(), byName: new Map() };
  for (const r of (await db.prepare("SELECT id, name, website FROM companies").all()).results) addToIndex(index, r);
  return index;
}

// The first company with a host or a name keeps it, as the table order did before.
function addToIndex(index, { id, name, website }) {
  const host = hostOf(website);
  if (host && !index.byHost.has(host)) index.byHost.set(host, id);
  const key = normName(name);
  if (key.length >= 3 && !index.byName.has(key)) index.byName.set(key, id);
}

function findDuplicate(index, company) {
  const host = hostOf(company.website);
  if (host && index.byHost.has(host)) return { id: index.byHost.get(host), why: "same website" };
  const want = normName(company.name);
  if (want.length >= 3 && index.byName.has(want)) return { id: index.byName.get(want), why: "same name" };
  return null;
}

async function freeId(db, name) {
  const base = slugify(name);
  for (let n = 1; n < 100; n++) {
    const id = n === 1 ? base : `${base}-${n}`;
    if (!(await db.prepare("SELECT 1 AS x FROM companies WHERE id = ?").bind(id).first())) return id;
  }
  return `${base}-${crypto.randomUUID().slice(0, 8)}`;
}

const hourAgo = (now) => new Date(now.getTime() - 3600_000).toISOString();

// --- A person asks Lodelock to score a company (docs/plan-launch-jointlc.md, phase 2) ---

export const REQUESTS_PER_DAY = 5;
const BOARD_LINKS = [
  ["greenhouse", /^(?:boards|job-boards)\.greenhouse\.io$/i],
  ["ashby", /^jobs\.ashbyhq\.com$/i],
  ["lever", /^jobs\.lever\.co$/i],
  ["workable", /^apply\.workable\.com$/i],
  ["smartrecruiters", /^(?:jobs|careers)\.smartrecruiters\.com$/i],
];

// A job board link -> { ats, board }, or null for a host Lodelock cannot read.
export function boardFromLink(link) {
  let u;
  try { u = new URL(link); } catch { return null; }
  const hit = BOARD_LINKS.find(([, re]) => re.test(u.host));
  const board = u.pathname.split("/").filter(Boolean)[0];
  if (!hit || !board || !/^[\w.-]{1,120}$/.test(board)) return null;
  return { ats: hit[0], board: decodeURIComponent(board) };
}

// What a request answers. state: accepted, known, rejected or limit. code names the reason for the page.
const answer = (status, data) => ({ status, data });

// body: { name, website, board_url? }. sender: "ip:<hash>". Runs the website check, the duplicate check and the
// free benefit corporation check at once. Enrichment waits in the queue that the cron runs.
export async function handleRequest(db, body, { sender, fetchFn, now = new Date() }) {
  const name = clip(body?.name, 120);
  const website = typeof body?.website === "string" ? body.website.trim() : "";
  const boardUrl = typeof body?.board_url === "string" ? body.board_url.trim() : "";
  if (!name) return answer(400, { error: "Give the company name.", code: "name" });
  if (!isWeb(website) || website.length > 200 || !hostOf(website)) return answer(400, { error: "Give the company's website, starting with https://.", code: "website" });
  if (ATS_HOSTS.test(hostOf(website)) || boardFromLink(website)) return answer(400, { error: "Give the company's own website. The job board link goes in the box below it.", code: "website" });
  const board = boardUrl ? boardFromLink(boardUrl) : null;
  if (boardUrl && !board) return answer(400, { error: "Lodelock reads Greenhouse, Ashby, Lever, Workable and SmartRecruiters boards. Leave the box empty for any other board.", code: "board" });

  const today = now.toISOString().slice(0, 10);
  const at = now.toISOString();
  const origin = new URL(website).origin;
  const company = { name, website: origin };
  const log = (state, reason, companyId = null) => db.prepare("INSERT INTO intake (id, received_at, source, payload, state, reason, company_id, sender) VALUES (?, ?, 'request', ?, ?, ?, ?, ?)")
    .bind(crypto.randomUUID(), at, JSON.stringify({ company, board }), state, reason, companyId, sender).run();

  if (BLOCKLIST.test(name) || BLOCKLIST.test(hostOf(origin)) || (board && BLOCKLIST.test(board.board))) {
    await log("rejected", "a job board, aggregator or staffing agency");
    return answer(422, { state: "rejected", code: "not_employer", error: "Lodelock scores employers only. This looks like a job board or a staffing agency." });
  }
  const known = board && await db.prepare("SELECT company_id FROM boards WHERE ats = ? AND lower(board) = lower(?)").bind(board.ats, board.board).first();
  const dup = known ? { id: known.company_id } : findDuplicate(await companyIndex(db), company);
  if (dup) {
    const row = await db.prepare("SELECT name, review FROM companies WHERE id = ?").bind(dup.id).first();
    if (row && row.review !== "hidden") {
      await log("merged", "already in the registry", dup.id);
      return answer(200, { state: "known", company_id: dup.id, name: row.name, review: row.review });
    }
  }

  const mine = await db.prepare("SELECT COUNT(*) AS n FROM intake WHERE sender = ? AND source = 'request' AND state = 'accepted' AND received_at >= ?").bind(sender, `${today}T00:00:00`).first();
  if ((mine?.n ?? 0) >= REQUESTS_PER_DAY) return answer(429, { state: "limit", code: "limit", error: `You reached today's limit of ${REQUESTS_PER_DAY} requests. Try again tomorrow.` });
  const day = await db.prepare("SELECT COUNT(*) AS n FROM intake WHERE state = 'accepted' AND received_at >= ?").bind(`${today}T00:00:00`).first();
  if ((day?.n ?? 0) >= LIMITS.newPerDay) return answer(429, { state: "limit", code: "site_limit", error: "Lodelock took all the new companies it can check today. Try again tomorrow." });

  if (!(await websiteAnswers(origin, fetchFn))) {
    await log("rejected", "the website did not answer");
    return answer(422, { state: "rejected", code: "no_answer", error: "That website did not answer. Check the address." });
  }
  if (board) {
    const live = await liveJobIds(board.ats, board.board, fetchFn);
    if (live.gone || live.error) {
      await log("rejected", "the board did not answer");
      return answer(422, { state: "rejected", code: "board_gone", error: "That job board did not answer. Check the link, or leave the box empty." });
    }
  }

  const id = await freeId(db, name);
  let doc = { id, name, country: "XX", website: origin, last_reviewed: today, review: "unreviewed", signals: {} };
  const pages = await readOwnPages(origin, fetchFn, { userAgent: USER_AGENT });
  const pbc = pbcSignal(doc, pages, today);
  if (pbc && validateCompany({ ...doc, signals: { legal_purpose: pbc } })) doc = { ...doc, signals: { legal_purpose: pbc } };
  await putCompany(db, doc, { writer: "request", at, reason: "a person asked Lodelock to score it", review: "unreviewed" });
  await db.batch([
    db.prepare("UPDATE companies SET enrich_state = 'queued' WHERE id = ?").bind(id),
    ...(board ? [db.prepare("INSERT OR IGNORE INTO boards (company_id, ats, board, last_ok) VALUES (?, ?, ?, ?)").bind(id, board.ats, board.board, today)] : []),
  ]);
  await log("accepted", "new company, queued for enrichment", id);
  const ahead = await db.prepare("SELECT COUNT(*) AS n FROM companies WHERE enrich_state = 'queued' AND review != 'hidden' AND (created_at < ? OR (created_at = ? AND id <= ?))").bind(at, at, id).first();
  return answer(201, { state: "accepted", company_id: id, name, queue: ahead?.n ?? 1, checks: { website: true, pages: pages.length, legal_purpose: !!pbc } });
}

// sender: "scout:<name>" for a keyed sender, or "ip:<hash>". keyed: the sender showed a valid key.
export async function handleIntake(db, body, { sender, keyed, fetchFn, now = new Date() }) {
  if (!validateIntake(body)) return { status: 400, data: { error: "The request fails the intake schema.", details: validateIntake.errors.slice(0, 20) } };
  const today = now.toISOString().slice(0, 10);
  const at = now.toISOString();
  const writer = keyed ? sender : "intake";
  const results = [];
  const log = [];
  // Read once per request, on the first item that needs them. The intake log rows land at the end
  // of the request, so the counts add this request's accepted items as `pending`.
  let index = null;
  let counts = null;
  const getCounts = async () => counts ??= {
    recent: (await db.prepare("SELECT COUNT(*) AS n FROM intake WHERE sender = ? AND state = 'accepted' AND received_at > ?").bind(sender, hourAgo(now)).first())?.n ?? 0,
    day: (await db.prepare("SELECT COUNT(*) AS n FROM intake WHERE state = 'accepted' AND received_at >= ?").bind(`${today}T00:00:00`).first())?.n ?? 0,
  };

  for (const item of body.items) {
    const ats = item.board.ats;
    const board = clip(item.board.board, 200);
    const company = { name: clip(item.company.name, 120), website: item.company.website, country: item.company.country };
    const out = { company: company.name, board: `${ats} ${board}` };
    const done = (state, reason, companyId = null, extra = {}) => {
      Object.assign(out, { state, reason, ...(companyId ? { company_id: companyId } : {}), ...extra });
      results.push(out);
      log.push(db.prepare("INSERT INTO intake (id, received_at, source, payload, state, reason, company_id, sender) VALUES (?, ?, 'scout', ?, ?, ?, ?, ?)")
        .bind(crypto.randomUUID(), at, JSON.stringify({ company, board: { ats, board }, roles: item.roles.length, complete: !!item.complete, client: clip(body.client, 80) ?? null }), state, reason, companyId, sender));
    };

    const known = await db.prepare("SELECT company_id FROM boards WHERE ats = ? AND lower(board) = lower(?)").bind(ats, board).first();
    // A sender with no key gets only the roles the board itself lists now, and cannot close any.
    let live = null;
    if (!keyed || !known) {
      live = await liveJobIds(ats, board, fetchFn);
      if (live.unsupported && !keyed) { done("rejected", `a ${ats} board needs a sender key`); continue; }
      if (live.gone) { done("rejected", "the board is gone"); continue; }
      if (live.error) { done("rejected", "the board did not answer"); continue; }
      if (live.ids && !live.ids.size && !known) { done("rejected", "the board lists no jobs"); continue; }
    }
    const pick = (companyId) => item.roles
      .filter((r) => !live?.ids || live.ids.has(String(r.job_id).toLowerCase()))
      .map((r) => roleRow(ats, board, r, companyId, today)).filter(Boolean);
    const close = keyed && item.complete === true;

    if (known) {
      const roles = await mergeRoles(db, ats, board, known.company_id, pick(known.company_id), { close, today });
      done("merged", "known board", known.company_id, { roles });
      continue;
    }

    if (BLOCKLIST.test(company.name) || BLOCKLIST.test(board) || (company.website && BLOCKLIST.test(hostOf(company.website)))) {
      done("rejected", "a job board, aggregator or staffing agency"); continue;
    }
    if (company.website && (!isWeb(company.website) || ATS_HOSTS.test(hostOf(company.website)))) { company.website = undefined; }
    if (company.website && !(await websiteAnswers(company.website, fetchFn))) { done("rejected", "the website did not answer"); continue; }
    let guessed = false;
    if (!company.website) {
      const g = await guessWebsite(company.name, board, fetchFn);
      if (g && !BLOCKLIST.test(hostOf(g)) && !ATS_HOSTS.test(hostOf(g))) { company.website = g; guessed = true; }
    }

    index ??= await companyIndex(db);
    const dup = findDuplicate(index, company);
    if (dup) {
      await db.prepare("INSERT OR IGNORE INTO boards (company_id, ats, board, last_ok) VALUES (?, ?, ?, ?)").bind(dup.id, ats, board, today).run();
      const roles = await mergeRoles(db, ats, board, dup.id, pick(dup.id), { close, today });
      done("merged", dup.why, dup.id, { roles });
      continue;
    }

    const limit = keyed ? LIMITS.keyedPerHour : LIMITS.anonPerHour;
    const { recent, day } = await getCounts();
    const pending = results.filter((r) => r.state === "accepted").length;
    if (recent + pending >= limit) { done("rejected", `rate limit: ${limit} new companies an hour`); continue; }
    if (day + pending >= LIMITS.newPerDay) { done("rejected", `daily cap: ${LIMITS.newPerDay} new companies a day`); continue; }

    const id = await freeId(db, company.name);
    const origin = company.website ? new URL(company.website).origin : undefined;
    // XX is the ISO code for "unknown": a maintainer sets the country on review.
    const doc = { id, name: company.name, country: company.country ?? "XX", ...(origin ? { website: origin } : {}), last_reviewed: today, review: "unreviewed", signals: {} };
    await putCompany(db, doc, { writer, at, reason: `intake from ${ats} ${board}`, review: "unreviewed" });
    addToIndex(index, { id, name: company.name, website: origin });
    await db.batch([
      db.prepare("UPDATE companies SET enrich_state = ? WHERE id = ?").bind(origin ? "queued" : null, id),
      db.prepare("INSERT OR IGNORE INTO boards (company_id, ats, board, last_ok) VALUES (?, ?, ?, ?)").bind(id, ats, board, today),
    ]);
    const roles = await mergeRoles(db, ats, board, id, pick(id), { close, today });
    done("accepted", origin ? `new company, queued for enrichment${guessed ? ", website guessed from the board name" : ""}` : "new company, no website to enrich", id, { roles });
  }

  for (let i = 0; i < log.length; i += 100) await db.batch(log.slice(i, i + 100));
  const count = (s) => results.filter((r) => r.state === s).length;
  return { status: 200, data: { accepted: count("accepted"), merged: count("merged"), rejected: count("rejected"), results } };
}
