// The tracker: touchpoints done and next, per company, from the plans in localStorage (lodelock_plans).
// Runs in the browser and in Node (tests). No network calls. Exports a calendar file (.ics), job scout's
// state/applied.csv, and a tracker file to move the plans to another browser. See docs/tracker.md.
import { PLAN2_FORMAT, KIND_LABELS } from "./attention.js";
import { roleFit } from "./fit.js";
import { CHANNELS } from "./channels.js";
import { askedOn, ageDays } from "./timing.js";

export const TRACKER_FORMAT = "lodelock-tracker/1";
export const APPLIED_FIELDS = ["date", "company", "title", "url", "status"];
export const APPLIED_STATUSES = ["applied", "interview", "rejected", "offer", "skipped", "closed"];
const DAY = 86400_000;
const iso = (d) => new Date(d).toISOString().slice(0, 10);
const addDays = (d, n) => iso(new Date(new Date(`${d}T00:00:00Z`).getTime() + n * DAY));
const clip = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

export const isPlan2 = (p) => !!p && p.format === PLAN2_FORMAT && Array.isArray(p.touchpoints) && !!p.company?.id;

// One row per plan: the next step, its state against today, and what is done.
export function trackerRows(plans, today = new Date()) {
  const now = iso(today);
  return Object.values(plans ?? {}).filter(isPlan2).map((plan) => {
    const next = plan.touchpoints.find((t) => t.state === "todo") ?? null;
    const done = plan.touchpoints.filter((t) => t.state === "done");
    let when = "finished";
    if (next) when = next.window.end < now ? "late" : next.window.start <= now ? "now" : "later";
    return { id: plan.company.id, name: plan.company.name, plan, next, when, done, left: plan.touchpoints.filter((t) => t.state === "todo").length };
  }).sort((a, b) => ({ late: 0, now: 1, later: 2, finished: 3 })[a.when] - ({ late: 0, now: 1, later: 2, finished: 3 })[b.when]
    || String(a.next?.window.start ?? "9").localeCompare(String(b.next?.window.start ?? "9")) || a.name.localeCompare(b.name));
}

// The plan's on_open step is due when the company has an open role that fits: the roles that fit, then the near ones.
// Without a profile, any open role in the target role's ids counts. Roles that closed never count.
export function openRoleAlert(plan, roles, profile) {
  if (!plan?.on_open) return [];
  const open = (roles ?? []).filter((r) => !r.closed_at);
  if (!profile) return open.filter((r) => (plan.target?.role_ids ?? []).includes(r.id));
  const rated = open.map((r) => ({ ...r, fit: roleFit(r, profile) }));
  // The newest roles first within each group: an application in the first week does best.
  const fresh = (a, b) => (ageDays(a) ?? 999) - (ageDays(b) ?? 999);
  return [...rated.filter((r) => r.fit.state === "fits").sort(fresh), ...rated.filter((r) => r.fit.state === "near").sort(fresh)];
}

const update = (plan, id, fn) => ({ ...plan, touchpoints: plan.touchpoints.map((t) => (t.id === id ? fn(t) : t)) });

// Mark a step done. The note is the person's own words, kept in this browser.
export function markDone(plan, id, { on = new Date(), note = "" } = {}) {
  return update(plan, id, (t) => ({ ...t, state: "done", done_on: iso(on), ...(clip(note, 1000) ? { note: clip(note, 1000) } : {}) }));
}

export function skip(plan, id) {
  return update(plan, id, (t) => ({ ...t, state: "skipped" }));
}

export function undo(plan, id) {
  return update(plan, id, ({ done_on, ...t }) => ({ ...t, state: "todo" }));
}

// Push a step a week later. Every later step still to do moves too, so the order and the 90 days between asks hold.
export function pushWeek(plan, id, days = 7) {
  const i = plan.touchpoints.findIndex((t) => t.id === id);
  if (i < 0) return plan;
  return {
    ...plan,
    touchpoints: plan.touchpoints.map((t, j) => (j >= i && t.state === "todo"
      ? { ...t, window: { start: addDays(t.window.start, days), end: addDays(t.window.end, days) } } : t)),
  };
}

export function setNotes(plan, text) {
  const notes = clip(text, 4000);
  const { notes: _, ...rest } = plan;
  return notes ? { ...rest, notes } : rest;
}

// Record an application. The applied list exports to job scout, so it never sends the role again.
// channel, days_posted and resume_version feed the "What works for you" panel (web/channels.js).
export function addApplied(plan, { title, url = "", status = "applied", on = new Date(), channel = "unknown", days_posted = null, resume_version = "", story_used = "", manager_contacted = false, artifact = "" }) {
  const days = Number.parseInt(days_posted, 10);
  const row = {
    date: iso(on), title: clip(title, 200), url: /^https?:\/\//i.test(url) ? clip(url, 2000) : "", status: APPLIED_STATUSES.includes(status) ? status : "applied",
    channel: CHANNELS.includes(channel) ? channel : "unknown",
    ...(Number.isInteger(days) && days >= 0 && days <= 365 ? { days_posted: days } : {}),
    ...(clip(resume_version, 60) ? { resume_version: clip(resume_version, 60) } : {}),
    ...(clip(story_used, 60) ? { story_used: clip(story_used, 60) } : {}),
    // The referral ask recorded with "I asked" in the open-role alert, for the same role title.
    ...(askedOn(plan, title) ? { referral_asked_at: askedOn(plan, title) } : {}),
    ...(manager_contacted ? { manager_contacted_at: iso(on) } : {}),
    ...(["one_page", "video", "project"].includes(artifact) ? { artifact } : {}),
  };
  if (!row.title) return plan;
  return { ...plan, applied: [...(plan.applied ?? []), row].slice(-100) };
}

const csvCell = (v) => { const s = String(v ?? ""); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

// Job scout's state/applied.csv: date, company, title, url, status. Oldest first.
export function appliedCsv(plans) {
  const rows = Object.values(plans ?? {}).filter(isPlan2)
    .flatMap((p) => (p.applied ?? []).map((a) => ({ ...a, company: p.company.name })))
    .sort((a, b) => a.date.localeCompare(b.date) || a.company.localeCompare(b.company));
  return [APPLIED_FIELDS.join(","), ...rows.map((r) => APPLIED_FIELDS.map((f) => csvCell(r[f])).join(","))].join("\r\n") + "\r\n";
}

// iCalendar text: escape, then fold lines at 75 octets as RFC 5545 asks.
const icsText = (s) => String(s ?? "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
function fold(line) {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const out = [];
  let cur = "";
  for (const ch of line) {
    if (new TextEncoder().encode(cur + ch).length > (out.length ? 74 : 75)) { out.push(cur); cur = ch; } else cur += ch;
  }
  out.push(cur);
  return out.join("\r\n ");
}
const icsDate = (d) => d.replace(/-/g, "");

// A calendar file with one all-day event per step still to do. ids limits it to some companies.
export function toIcs(plans, { today = new Date(), ids = null } = {}) {
  const stamp = new Date(today).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Lodelock//Tracker//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH"];
  for (const plan of Object.values(plans ?? {}).filter(isPlan2)) {
    if (ids && !ids.includes(plan.company.id)) continue;
    for (const t of plan.touchpoints.filter((x) => x.state === "todo")) {
      lines.push("BEGIN:VEVENT", `UID:${plan.company.id}-${t.id}-${plan.created}@lodelock`, `DTSTAMP:${stamp}`,
        `DTSTART;VALUE=DATE:${icsDate(t.window.start)}`, `DTEND;VALUE=DATE:${icsDate(addDays(t.window.end, 1))}`,
        `SUMMARY:${icsText(`${KIND_LABELS[t.kind]}: ${plan.company.name}`)}`,
        `DESCRIPTION:${icsText(`${t.action}\nWhy: ${t.why}${t.draft_message ? `\nDraft: ${t.draft_message}` : ""}`)}`,
        "TRANSP:TRANSPARENT", "END:VEVENT");
    }
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}

// The tracker file: every plan, to keep a copy or move it to another browser.
export function trackerFile(plans, today = new Date()) {
  return { format: TRACKER_FORMAT, saved: iso(today), plans: Object.fromEntries(Object.entries(plans ?? {}).filter(([, p]) => isPlan2(p))) };
}

// Read a tracker file back. Returns { plans } or { error }. A plan already here is kept if the file's copy is older.
export function readTracker(data, current = {}) {
  if (!data || data.format !== TRACKER_FORMAT || typeof data.plans !== "object") return { error: "That file is not a Lodelock tracker file." };
  const incoming = Object.values(data.plans).filter(isPlan2);
  if (!incoming.length) return { error: "The file has no plans in it." };
  const plans = { ...current };
  for (const p of incoming) {
    const mine = plans[p.company.id];
    const doneCount = (x) => x.touchpoints.filter((t) => t.state !== "todo").length;
    if (!isPlan2(mine) || p.created > mine.created || (p.created === mine.created && doneCount(p) >= doneCount(mine))) plans[p.company.id] = p;
  }
  return { plans };
}
