// Job scout's applied list, kept in this browser (lodelock_applied), so the match page marks the companies
// you already applied to. Reads job scout's applied.txt ("date | Company | Title | status | how found")
// and state/applied.csv ("date,company,title,url,status"). See docs/tracker.md.
import { APPLIED_STATUSES } from "./tracker.js";
import { CHANNELS, scoutChannel, reachedInterview } from "./channels.js";

export const APPLIED_KEY = "lodelock_applied";
export const APPLIED_LABELS = { applied: "applied", interview: "interviewed", rejected: "rejected", offer: "offer", skipped: "skipped", closed: "closed with no hire" };

const SUFFIX = /\b(the|inc|incorporated|llc|ltd|limited|corp|corporation|co|company|gmbh|plc|sa|ag|bv|pbc)\b/g;
// The same rule as the database's company names (worker/intake.js), so "Acme, Inc." finds "Acme".
export const normName = (n) => String(n).toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9 ]+/g, " ").replace(SUFFIX, " ").replace(/\s+/g, " ").trim();

// "Cambiar (Oluko Learning)" is known by either name.
export const nameKeys = (name) => {
  const s = String(name);
  const inner = /\(([^)]+)\)/.exec(s)?.[1];
  return [...new Set([normName(s.replace(/\([^)]*\)/g, "")), ...(inner ? [normName(inner)] : [])])].filter(Boolean);
};

// Job scout writes free text after the date. The last word that settles it wins: an offer, then a rejection.
export function scoutStatus(text) {
  const t = String(text);
  if (APPLIED_STATUSES.includes(t.trim().toLowerCase())) return t.trim().toLowerCase();
  if (/not submitted|skipped/i.test(t)) return "skipped";
  if (/\boffer/i.test(t)) return "offer";
  if (/reject/i.test(t)) return "rejected";
  if (/interview/i.test(t)) return "interview";
  return "applied";
}

const csvLine = (line) => {
  const out = []; let cur = ""; let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true; else if (c === ",") { out.push(cur); cur = ""; } else cur += c;
  }
  return [...out, cur];
};

// The tactics an applied.txt line records, as bracket tags in any column after the title:
// "[asked: 2026-12-28] [manager: 2026-12-29] [story: Verification launch] [resume: AI v2] [work: one_page] [posted: 3]".
// A later line for the same role adds "[followed: 2027-01-05]" or "[replied: 2027-01-06]". See docs/tracker.md#tactic-tags.
const DAY_TAGS = { asked: "referral_asked_at", manager: "manager_contacted_at", followed: "followed_up_at", replied: "first_reply_at", manager_followed: "manager_followed_up_at", manager_replied: "manager_replied_at" };
const TEXT_TAGS = { story: ["story_used", 100], resume: ["resume_version", 60] };
export const ARTIFACT_TAGS = ["one_page", "video", "project"];
export function scoutTactics(text) {
  const out = {};
  for (const [, key, raw] of String(text ?? "").matchAll(/\[([a-z_]+):\s*([^\]]*)\]/gi)) {
    const k = key.toLowerCase(), v = raw.trim();
    if (DAY_TAGS[k] && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))) out[DAY_TAGS[k]] = v;
    else if (TEXT_TAGS[k] && v) out[TEXT_TAGS[k][0]] = v.slice(0, TEXT_TAGS[k][1]);
    else if (k === "work" && ARTIFACT_TAGS.includes(v)) out.artifact = v;
    else if (k === "posted" && /^\d{1,3}$/.test(v)) out.days_posted = Number(v);
  }
  return out;
}

// Rows { date, company, title, url, status } from either job scout file. Lines that are not rows are skipped.
export function readScoutApplied(text) {
  const lines = String(text).split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
  const rows = [];
  const csv = /^date,company,title/i.test(lines[0] ?? "");
  for (const line of csv ? lines.slice(1) : lines) {
    const f = csv ? csvLine(line) : line.split("|").map((x) => x.trim());
    if (!/^\d{4}-\d{2}-\d{2}/.test(f[0] ?? "") || !f[1]) continue;
    const [date, company, title = "", a, b, c] = f;
    const status = csv ? b : a;
    // applied.txt's fifth column says how the role was found. The tracker's CSV may carry a channel column.
    const channel = csv ? (CHANNELS.includes(c) ? c : "unknown") : scoutChannel(b ?? "", a ?? "");
    rows.push({ date: date.slice(0, 10), company: company.slice(0, 200), title: title.slice(0, 200),
      url: csv && /^https?:\/\//i.test(a ?? "") ? a.slice(0, 2000) : "", status: scoutStatus(status),
      channel, interviewed: reachedInterview(status ?? ""), ...scoutTactics(f.slice(3).join(" | ")) });
  }
  return rows;
}

// Map from a normalized company name to its applications, newest first. Plans' own applied lists count too.
export function appliedIndex(rows = [], plans = {}) {
  const all = [...rows, ...Object.values(plans).flatMap((p) => (p.applied ?? []).map((a) => ({ ...a, company: p.company?.name ?? "" })))];
  const map = new Map();
  for (const r of all) for (const k of nameKeys(r.company)) map.set(k, [...(map.get(k) ?? []), r]);
  for (const list of map.values()) list.sort((a, b) => b.date.localeCompare(a.date));
  return map;
}

// The applications at one company, or an empty list.
export const appliedAt = (index, name) => [...new Set(nameKeys(name).flatMap((k) => index.get(k) ?? []))];

// "Applied: 3 roles, newest 2026-11-02 (rejected)". Skipped roles do not count as applications.
export function appliedLine(list) {
  const real = list.filter((a) => a.status !== "skipped");
  if (!real.length) return "";
  const n = real.length;
  return `You applied to ${n} role${n > 1 ? "s" : ""} here, newest ${real[0].date} (${APPLIED_LABELS[real[0].status]}).`;
}
