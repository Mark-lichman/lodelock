// Free governance checks: no AI call, so no fee. Each check fills a signal a record does not have yet.
//   b_corp         the B Lab directory lists the company as a Certified B Corporation (a primary record)
//   legal_purpose  the company's own pages say it is a benefit corporation (a word match, status extracted)
//   layoffs        state WARN notices (layoff notices that state law requires) name the company
// The functions here are pure, so tests run without the network. scripts/free-checks.mjs runs them.
import { pageText, normalize, disallowed, PATHS } from "../../worker/enrich.js";
import { normName, slugify, hostOf } from "../../worker/intake.js";
import { xlsxDate } from "./xlsx.mjs";

export const USER_AGENT = "lodelock-free-checks (+https://github.com/Mark-lichman/lodelock)";
export const BCORP_BASE = "https://www.bcorporation.net/en-us/find-a-b-corp/company/";
const SLUG_ENDINGS = ["", "-inc", "-pbc", "-llc", "-co", "-corp", "-company", "-ltd", "-inc-pbc"];

// ---------- B Corp ----------

// Company slugs in the B Lab sitemap.
export function bcorpSlugs(sitemapXml) {
  const slugs = new Set();
  for (const m of String(sitemapXml).matchAll(/find-a-b-corp\/company\/([a-z0-9-]+)/g)) slugs.add(m[1]);
  return slugs;
}

// The directory slugs that could be this company, from its name and its website host.
export function bcorpGuesses(company, slugs) {
  const bases = new Set([slugify(company.name)]);
  // The label before the top-level domain, so home.tomorrowhealth.com gives "tomorrowhealth", never "home".
  const labels = hostOf(company.website ?? "").split(".");
  const host = labels.length >= 2 ? labels[labels.length - 2] : "";
  if (host && host.length > 2) bases.add(host);
  const out = [];
  for (const b of bases) for (const e of SLUG_ENDINGS) if (slugs.has(b + e) && !out.includes(b + e)) out.push(b + e);
  return out;
}

// A b_corp signal from a directory page, or null. The page must say "Certified B Corporation" in its title
// and name the company, so a look-alike slug never counts.
export function bcorpSignal(company, url, html, today) {
  const title = (/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "").replace(/\s+/g, " ").trim();
  const m = /^(.*?)\s+-\s+Certified B Corporation/i.exec(title);
  if (!m || normName(m[1]) !== normName(company.name)) return null;
  const text = pageText(html).replace(/\s+/g, " ");
  const quote = /Based on the B Impact assessment, [^.]{1,160}? earned an overall score of [\d.]+\./.exec(text)?.[0];
  const score = quote && /score of ([\d.]+)/.exec(quote)[1];
  return {
    value: "certified B Corp", tags: ["certified"], status: "verified",
    summary: `Listed in the B Lab directory as a Certified B Corporation${score ? `, with an overall B Impact Score of ${score}` : ""}. Found by a free directory check.`,
    sources: [{ url, title: `${m[1]}, Certified B Corporation`, publisher: "B Lab", accessed: today, kind: "primary", ...(quote ? { quote } : {}) }],
  };
}

// A b_corp signal from a directory slug alone, for when B Lab blocks automated page reads.
// Nobody has read the page, so the status is claimed and a reviewer opens the link to confirm it.
export function bcorpListed(company, slug, today) {
  const url = `${BCORP_BASE}${slug}/`;
  return {
    value: "listed in the B Corp directory", tags: ["certified"], status: "claimed",
    summary: "The B Lab directory has a page at this company's name. A free name match found it, so open the page to confirm the name and the certification.",
    sources: [{ url, title: `B Lab directory page for ${company.name}`, publisher: "B Lab", accessed: today, kind: "primary" }],
    open_questions: ["Open the B Lab page and confirm it names this company and says Certified B Corporation."],
  };
}

// ---------- benefit corporation, from the company's own words ----------

export const PBC_PATHS = [...PATHS, "/about-us", "/company", "/legal", "/terms"];
const PBC = /\b(public benefit corporation|benefit corporation|PBC)\b/;
// The sentence must speak for the company: "we", "our" or the company's name.
const SELF = (name) => new RegExp(`\\b(we|our|we're|us)\\b|${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "i");

// A legal_purpose signal from the company's pages, or null. pages: [{ url, title, text }].
export function pbcSignal(company, pages, today) {
  for (const p of pages) {
    for (const s of p.text.replace(/\s+/g, " ").split(/(?<=[.!?])\s+/)) {
      if (s.length > 400 || !PBC.test(s) || !SELF(company.name).test(s)) continue;
      if (/\b(not|isn't|never)\b[^.]{0,30}benefit corporation/i.test(s)) continue;
      if (!normalize(p.text).includes(normalize(s))) continue;
      return {
        value: "says it is a benefit corporation", tags: ["benefit_corp"], status: "extracted",
        summary: "The company's own site says it is a benefit corporation. A free word match found it, so confirm it in the state's business records.",
        sources: [{ url: p.url, title: p.title.slice(0, 300), publisher: company.name, accessed: today, kind: "company", quote: s.trim() }],
        open_questions: ["Check the charter or the state business search to confirm the benefit corporation status."],
      };
    }
  }
  return null;
}

// ---------- WARN notices ----------

// A WARN row names a site, often "Company - Site" or "Company-Site". The company part, normalized.
// Texas often writes "Company LLC-Site" with no spaces, so a dash right after a legal suffix also ends the name.
export const warnName = (raw) => normName(String(raw).replace(/\r?\n/g, " ").replace(/\b(llc|inc|corp|ltd|lp|co)\.?-.*$/i, "$1").split(/\s+-\s*|\s*-\s+/)[0]);

// California EDD "Detailed WARN Report" rows: county, notice, processed, effective, company, type, count, address.
export function caRows(rows, source) {
  const head = rows.findIndex((r) => r.some((c) => /^Company$/i.test(c)));
  if (head < 0) return [];
  const h = rows[head].map((c) => c.replace(/\s+/g, " ").trim().toLowerCase());
  const at = (n) => h.findIndex((c) => c.startsWith(n));
  const [ci, ni, ei, ki, ti, ai] = [at("company"), at("notice"), at("effective"), at("no. of"), at("layoff"), at("address")];
  return rows.slice(head + 1).filter((r) => r[ci]).map((r) => ({
    name: r[ci], key: warnName(r[ci]), notice: xlsxDate(r[ni]), date: xlsxDate(r[ei]) ?? xlsxDate(r[ni]), count: Number(r[ki]) || null,
    place: (r[ai] || "").replace(/\s+/g, " ").trim(), type: (r[ti] || "").replace(/\s+/g, " ").trim(), source,
  }));
}

// Texas TWC rows: NOTICE_DATE, JOB_SITE_NAME, COUNTY_NAME, WDA_NAME, TOTAL_LAYOFF_NUMBER, LayOff_Date, ..., CITY_NAME.
export function txRows(rows, source) {
  const h = rows[0] ?? [];
  const at = (n) => h.findIndex((c) => c.toUpperCase() === n);
  const [ni, si, ki, li, ci] = [at("NOTICE_DATE"), at("JOB_SITE_NAME"), at("TOTAL_LAYOFF_NUMBER"), at("LAYOFF_DATE"), at("CITY_NAME")];
  if (si < 0) return [];
  return rows.slice(1).filter((r) => r[si]).map((r) => ({
    name: r[si].replace(/\s+/g, " ").trim(), key: warnName(r[si]), notice: xlsxDate(r[ni]), date: xlsxDate(r[li]) ?? xlsxDate(r[ni]),
    count: Number(r[ki]) || null, place: `${r[ci] || ""}, Texas`.replace(/^, /, ""), type: "", source,
  }));
}

// A CSV file as rows of strings. Handles quoted fields with commas, quotes and line breaks.
export function parseCsv(text) {
  const rows = [];
  let row = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c !== ""));
}

// Big Local News's consolidated WARN file: one row per notice from about 40 states, gathered from each state's
// own WARN records. Columns: hash_id, postal_code, company, location, notice_date, effective_date, jobs,
// is_temporary, is_closure, is_amendment. Amendments are left out, so one notice counts once.
// skip: postal codes read from the state's own file instead.
export function blnRows(rows, source, skip = []) {
  const h = rows[0] ?? [];
  const at = (n) => h.indexOf(n);
  const [si, ci, li, ni, ei, ki, xi, ai] = ["postal_code", "company", "location", "notice_date", "effective_date", "jobs", "is_closure", "is_amendment"].map(at);
  if (ci < 0 || si < 0) return [];
  const day = (s) => (/^\d{4}-\d{2}-\d{2}/.test(s ?? "") ? s.slice(0, 10) : null);
  return rows.slice(1).filter((r) => r[ci] && /^[A-Z]{2}$/.test(r[si]) && !skip.includes(r[si]) && !/^true$/i.test(r[ai] ?? "")).map((r) => ({
    name: r[ci].replace(/\s+/g, " ").trim(), key: warnName(r[ci]), notice: day(r[ni]), date: day(r[ei]) ?? day(r[ni]),
    count: Number.parseInt(r[ki], 10) || null, place: [r[li], r[si]].filter(Boolean).join(", ").replace(/\s+/g, " ").trim(),
    type: /^true$/i.test(r[xi] ?? "") ? "Closure" : "", source: { ...source, title: `${source.title} (${r[si]})` },
  }));
}

// A layoffs signal from the WARN rows that name this company exactly, or null.
// Only a company with at least one notice gets a signal: no notice in two states is not proof of no layoffs.
export function warnSignal(company, rows, today, searched) {
  const key = normName(company.name);
  if (key.length < 3) return null;
  const hits = rows.filter((r) => r.key === key && r.date);
  if (!hits.length) return null;
  // A one-word name such as "Trellis" often belongs to another company, so its match stays claimed until a reviewer checks it.
  const oneWord = !key.includes(" ");
  const status = oneWord ? "claimed" : "verified";
  const events = hits.sort((a, b) => a.date.localeCompare(b.date)).map((r) => ({
    date: r.date, ...(r.count ? { count: r.count } : {}),
    summary: `WARN notice${r.type ? ` (${r.type.toLowerCase()})` : ""} for ${r.name}${r.place ? `, ${r.place}` : ""}${r.notice ? `, filed ${r.notice}` : ""}.`.slice(0, 600),
    status, sources: [{ ...r.source, accessed: today, kind: "primary" }],
  }));
  const n = events.length;
  return {
    status,
    summary: `${n} WARN ${n > 1 ? "notices name" : "notice names"} ${company.name}. Matched by the exact company name, so check that each notice is this company.`,
    events, searched,
    ...(oneWord ? { open_questions: ["The company name is one word, so the notice is likely another company with that name. Check the place and the date."] } : {}),
  };
}

// Adds WARN events to a layoffs signal the record already has, so the company page's layoff history lists them.
// An event with the same date and source as one already there is left out. Returns the new signal, or null if
// no event is new. The signal keeps its own status and summary, and gains one sentence on the notices added.
export function mergeWarn(old, warn) {
  if (!old || !warn?.events?.length) return null;
  const events = old.events ?? [];
  const seen = new Set(events.map((e) => `${e.date} ${e.sources?.[0]?.url ?? ""} ${e.summary ?? ""}`));
  const fresh = warn.events.filter((e) => !seen.has(`${e.date} ${e.sources[0].url} ${e.summary}`)
    && !events.some((x) => x.date === e.date && x.sources?.some((s) => s.url === e.sources[0].url)));
  if (!fresh.length) return null;
  const n = fresh.length;
  const note = `${n} WARN ${n > 1 ? "notices" : "notice"} added from state records, matched by the exact company name.`;
  return {
    ...old,
    summary: [old.summary, note].filter(Boolean).join(" "),
    events: [...events, ...fresh].sort((a, b) => a.date.localeCompare(b.date)),
    searched: [...new Set([...(old.searched ?? []), ...(warn.searched ?? [])])],
    ...(warn.open_questions ? { open_questions: [...new Set([...(old.open_questions ?? []), ...warn.open_questions])] } : {}),
  };
}

// ---------- page reading for the word match ----------

// The company's own pages, full text, robots.txt respected. Returns [{ url, title, text }].
export async function readOwnPages(website, fetchFn, paths = PBC_PATHS) {
  let base;
  try { base = new URL(website); } catch { return []; }
  if (base.protocol !== "https:") return [];
  const get = (u) => fetchFn(u, { headers: { "User-Agent": USER_AGENT, Accept: "text/html" }, redirect: "follow" });
  let rules = [];
  try { const r = await get(new URL("/robots.txt", base).href); if (r.ok) rules = disallowed(await r.text()); } catch {}
  const pages = [];
  for (const p of paths) {
    if (rules.some((r) => p.startsWith(r.replace(/\*.*$/, "")))) continue;
    try {
      const res = await get(new URL(p, base).href);
      if (!res.ok || !/text\/html/.test(res.headers.get("Content-Type") || "")) continue;
      if (res.url && new URL(res.url).host !== base.host) continue;
      const html = await res.text();
      const title = (/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "").replace(/\s+/g, " ").trim() || p;
      pages.push({ url: res.url || new URL(p, base).href, title, text: pageText(html) });
    } catch {}
  }
  return pages;
}
