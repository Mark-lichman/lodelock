// Measure (phase 4 of docs/plan-interview-strategy.md): compare applications under the new steps with the old log,
// and judge each tactic by the person's own record. After 30 applications under the new steps, a tactic whose
// group reaches an interview less often is marked optional in the plan. Runs in the browser and in Node (tests).
// No network calls. It reads only this browser's tracker.
import { mergeRoles, MIN_GROUP } from "./channels.js";

// The applications under the new steps before the plan marks any tactic optional.
export const MIN_NEW = 30;
// The localStorage key for the date the new steps started, when the person sets it by hand.
export const SINCE_KEY = "lodelock_new_steps_since";
const DATE = /^\d{4}-\d{2}-\d{2}$/;

// Each tactic, how a merged application shows it, and which applications it is compared with.
// has(r): true, false, or null when the record cannot say (the role's age was not recorded).
export const TACTICS = [
  { id: "referral", label: "Ask for a referral first", has: (r) => r.channel === "referral" || !!r.referral_asked_at },
  { id: "manager", label: "Write to the hiring manager", has: (r) => r.channel === "manager" || !!r.manager_contacted_at },
  { id: "first_week", label: "Apply in the first week", has: (r) => (r.days_posted == null ? null : r.days_posted <= 7) },
  { id: "story", label: "Lead with a story", has: (r) => !!r.story_used },
  { id: "follow_up", label: "Follow up once", has: (r) => !!r.followed_up_at || !!r.manager_followed_up_at },
  { id: "artifact", label: "Send a small piece of work", has: (r) => !!r.artifact },
];
export const VERDICT_LABELS = { keep: "Keep: more interviews", optional: "Optional for you: no gain yet", too_few: "Too few to compare" };

const count = (roles) => ({
  apps: roles.length,
  replies: roles.filter((r) => r.replied).length,
  interviews: roles.filter((r) => r.interviewed).length,
});
const rate = (g, k) => (g.apps ? g[k] / g.apps : 0);

// "keep" when the tactic's group reaches an interview more often (replies break a tie), "optional" when it does not,
// "too_few" while either group has fewer than 10 applications.
export function verdict(withG, withoutG) {
  if (withG.apps < MIN_GROUP || withoutG.apps < MIN_GROUP) return "too_few";
  const a = rate(withG, "interviews"), b = rate(withoutG, "interviews");
  if (a !== b) return a > b ? "keep" : "optional";
  return rate(withG, "replies") > rate(withoutG, "replies") ? "keep" : "optional";
}

// The day the new steps started: the date the person set, else the first plan's created date. Null without either.
export function startDate(plans, saved = null) {
  if (typeof saved === "string" && DATE.test(saved)) return saved;
  const dates = Object.values(plans ?? {}).map((p) => p?.created).filter((d) => typeof d === "string" && DATE.test(d)).sort();
  return dates[0] ?? null;
}

// Every application this browser knows: job scout's imported rows and each plan's own applications.
export function allRows(scoutRows, plans) {
  const own = Object.values(plans ?? {}).flatMap((p) => (p?.applied ?? []).map((a) => ({ ...a, company: p.company?.name ?? "" })));
  return [...(scoutRows ?? []), ...own];
}

// The report: the old log against the new steps, and each tactic within the new steps.
// optional holds the tactic ids the plan marks optional. It stays empty until 30 applications under the new steps.
export function measure({ scoutRows = [], plans = {}, fixes = {}, saved = null } = {}) {
  const since = startDate(plans, saved);
  const roles = mergeRoles(allRows(scoutRows, plans), fixes).filter((r) => !r.skipped);
  const after = since ? roles.filter((r) => r.date >= since) : [];
  const before = since ? roles.filter((r) => r.date < since) : roles;
  const ready = after.length >= MIN_NEW;
  const tactics = TACTICS.map((t) => {
    const withG = count(after.filter((r) => t.has(r) === true));
    const withoutG = count(after.filter((r) => t.has(r) === false));
    return { id: t.id, label: t.label, with: withG, without: withoutG, verdict: verdict(withG, withoutG) };
  });
  const optional = new Set(ready ? tactics.filter((t) => t.verdict === "optional").map((t) => t.id) : []);
  return { since, old: count(before), now: count(after), ready, left: Math.max(0, MIN_NEW - after.length), tactics, optional };
}

// "3 of 40 (8%)". Rates show only for a group of 10 or more.
export function share(n, apps) {
  if (!apps) return "none";
  return apps >= MIN_GROUP ? `${n} of ${apps} (${Math.round((n / apps) * 100)}%)` : `${n} of ${apps}`;
}
