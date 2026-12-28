// The channel record: how each application reached the company, and which channels bring interviews.
// Runs in the browser and in Node (tests). No network calls. See docs/plan-interview-strategy.md, phase 0,
// and docs/tracker.md#what-works-for-you.
import { normName } from "./applied.js";
import { classifyLevel } from "./roles.js";

export const CHANNELS = ["cold", "referral", "recruiter", "inbound", "manager", "unknown"];
export const CHANNEL_LABELS = {
  cold: "Cold application",
  referral: "Referral",
  recruiter: "Recruiter",
  inbound: "The company wrote first",
  manager: "Hiring manager, direct",
  unknown: "Not recorded",
};
// A rate shows only once its group has this many applications.
export const MIN_GROUP = 10;
// The localStorage key for channels the person set by hand on imported rows. It survives each new import.
export const FIXES_KEY = "lodelock_channel_fixes";

// Job scout's "how found" column, and its status text, name the channel in free words. A person or a recruiter
// in the text wins over a job board, because the board only found the role.
const RULES = [
  ["referral", /\b(referr(al|ed)|warm intro|intro from|introduced by)\b/i],
  ["recruiter", /\b(paraform|recruiter|agency|headhunter|talent partner)\b/i],
  ["inbound", /\b(inbound|reached out|outreach to me|they wrote|sourced me)\b/i],
  ["manager", /\b(hiring manager|hm direct|wrote to the (cpo|ceo|founder|manager))\b/i],
];
const COLD = /\b(scout|sheet|sweep|linkedin|easy apply|job board|board|ipm|exa|speedrun|ledger|careers page|indeed|built ?in|glassdoor)\b/i;

export function scoutChannel(how = "", status = "") {
  // The how-found column speaks first. In the status, "recruiter screen" names an interview step, not the channel.
  for (const [ch, rx] of RULES) if (rx.test(how)) return ch;
  const said = String(status).replace(/\brecruiter (screen|call|interview)s?\b/gi, "");
  for (const [ch, rx] of RULES) if (rx.test(said)) return ch;
  return COLD.test(how) && !/\bnot scout\b/i.test(how) ? "cold" : "unknown";
}

// Did the role reach an interview at any point? "INTERVIEWED, REJECTED" did. A skipped role never did.
export const reachedInterview = (status = "") => !/skipped|not submitted/i.test(status) && /\b(interview|screen|intro call|offer)/i.test(status);

const normTitle = (t) => String(t).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
export const roleKey = (r) => `${normName(r.company)}|${normTitle(r.title)}`;

// One row per role. Job scout appends a line for each status change, so one role has many lines.
// The merged role keeps the first channel that is not unknown, the newest status, and whether it ever reached an interview.
export function mergeRoles(rows, fixes = {}) {
  const map = new Map();
  for (const r of [...rows].sort((a, b) => a.date.localeCompare(b.date))) {
    const k = roleKey(r);
    const m = map.get(k) ?? { key: k, date: r.date, company: r.company, title: r.title, channel: "unknown", interviewed: false, statuses: [] };
    if (m.channel === "unknown" && r.channel && r.channel !== "unknown") m.channel = r.channel;
    m.interviewed ||= !!r.interviewed || r.status === "interview" || r.status === "offer";
    m.statuses.push(r.status);
    if (r.days_posted != null && m.days_posted == null) m.days_posted = r.days_posted;
    if (r.resume_version && !m.resume_version) m.resume_version = r.resume_version;
    if (r.story_used && !m.story_used) m.story_used = r.story_used;
    if (r.artifact && !m.artifact) m.artifact = r.artifact;
    for (const k of ["referral_asked_at", "manager_contacted_at", "followed_up_at", "manager_followed_up_at"]) if (r[k] && !m[k]) m[k] = r[k];
    // A reply: one the person recorded, an interview, or a rejection or offer, which are answers too.
    m.replied ||= !!r.first_reply_at || !!r.interviewed || ["interview", "rejected", "offer"].includes(r.status);
    map.set(k, m);
  }
  return [...map.values()].map((m) => {
    const real = m.statuses.filter((s) => s !== "skipped");
    const out = { ...m, status: real.at(-1) ?? "skipped", skipped: !real.length };
    if (CHANNELS.includes(fixes[m.key])) out.channel = fixes[m.key];
    delete out.statuses;
    return out;
  });
}

const group = (roles, keyOf, order, labels) => {
  const by = new Map(order.map((k) => [k, { key: k, label: labels[k] ?? k, apps: 0, interviews: 0, replies: 0 }]));
  for (const r of roles) {
    const k = keyOf(r);
    if (!by.has(k)) by.set(k, { key: k, label: labels[k] ?? k, apps: 0, interviews: 0, replies: 0 });
    const g = by.get(k);
    g.apps++;
    if (r.interviewed) g.interviews++;
    if (r.replied) g.replies++;
  }
  return [...by.values()].filter((g) => g.apps).map((g) => ({ ...g, rate: g.apps >= MIN_GROUP ? g.interviews / g.apps : null }));
};

const LEVEL_ORDER = ["exec", "director", "staff", "lead", "senior", "mid", "junior"];
const LEVEL_LABELS = { exec: "VP, chief or head", director: "Director or head of", staff: "Staff or principal", lead: "Lead or manager", senior: "Senior", mid: "Mid level", junior: "Junior" };
const AGE_LABELS = { week: "First week", later: "Later", unknown: "Not recorded" };

// The "What works for you" panel: applications and interviews by channel, by title level, by the role's age, and by story.
// Skipped roles are not applications.
export function whatWorks(rows, fixes = {}) {
  const roles = mergeRoles(rows, fixes).filter((r) => !r.skipped);
  return {
    roles: roles.length,
    companies: new Set(roles.map((r) => normName(r.company))).size,
    interviews: roles.filter((r) => r.interviewed).length,
    replies: roles.filter((r) => r.replied).length,
    channel: group(roles, (r) => r.channel, CHANNELS, CHANNEL_LABELS),
    level: group(roles, (r) => classifyLevel(r.title), LEVEL_ORDER, LEVEL_LABELS),
    age: group(roles, (r) => (r.days_posted == null ? "unknown" : r.days_posted <= 7 ? "week" : "later"), ["week", "later", "unknown"], AGE_LABELS),
    // By the story the application led with. Shown once any application records one.
    resume: roles.some((r) => r.resume_version) ? group(roles, (r) => r.resume_version || "", [], { "": "Not recorded" }) : [],
    artifact: roles.some((r) => r.artifact) ? group(roles, (r) => r.artifact || "", [], { "": "None", one_page: "One-page idea", video: "Short video", project: "Project write-up" }) : [],
    story: roles.some((r) => r.story_used) ? group(roles, (r) => r.story_used || "", [], { "": "No story recorded" }) : [],
    unknown: roles.filter((r) => r.channel === "unknown"),
  };
}

// "2 of 56 (4%)", or "2 of 6, too few to compare".
export function rateText(g) {
  return g.rate == null ? `${g.interviews} of ${g.apps}, too few to compare` : `${g.interviews} of ${g.apps} (${Math.round(g.rate * 100)}%)`;
}
