// Follow-up and the stage check (phase 3 of docs/plan-interview-strategy.md).
// Follow-up: five business days after a message with no reply, the tracker shows one follow-up step, on a second
// channel. Once the person follows up or gets a reply, that message never shows a follow-up again.
// Stage check: a note when a role's level is above the person's past titles, with the company's recent raise.
// Runs in the browser and in Node (tests). No network calls. Nothing here names a person.
import { classifyLevel, LEVELS } from "./roles.js";
import { money } from "./growth.js";

export const FOLLOW_DAYS = 5;
const DAY = 86400_000;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const iso = (d) => new Date(d).toISOString().slice(0, 10);
const clip = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

// Weekdays after `from`, up to and including `to`. "2026-12-25" (a Friday) to "2027-01-01" is 5.
export function businessDays(from, to = new Date()) {
  const f = String(from ?? "").slice(0, 10);
  if (!DATE.test(f)) return null;
  const start = Date.parse(`${f}T00:00:00Z`);
  const end = Date.UTC(new Date(to).getUTCFullYear(), new Date(to).getUTCMonth(), new Date(to).getUTCDate());
  let n = 0;
  for (let t = start + DAY; t <= end; t += DAY) { const w = new Date(t).getUTCDay(); if (w !== 0 && w !== 6) n++; }
  return n;
}

// The touchpoints whose note goes to one person and expects an answer. A public reply (engage) does not.
export const ANSWERED_KINDS = new Set(["talk", "share", "ask"]);
// An application with one of these statuses has its answer.
const SETTLED = new Set(["interview", "rejected", "offer", "skipped", "closed"]);

const STEP = {
  application: (x, plan) => ({
    action: `No reply to your application for ${x.title} after ${x.days} business days. Follow up once, outside the application form: write to ${plan.manager && !plan.manager.guessed ? `the ${plan.manager.title} (the plan's manager step)` : "the hiring manager"} or the person you know there.`,
    draft_message: `I applied for the ${x.title} role last week. I would value a short talk about what the team needs most, and I am happy to send a one-page idea first.`,
  }),
  manager: (x) => ({
    action: `No reply from the hiring manager about ${x.title} after ${x.days} business days. Follow up once on a second channel: if you wrote on LinkedIn, use email, or the other way round.`,
    draft_message: `Following up on my note last week about the ${x.title} role. I am happy to send a one-page idea, or leave it here if the timing is wrong.`,
  }),
  touchpoint: (x) => ({
    action: `No reply to your ${x.label} note after ${x.days} business days. Follow up once on a second channel: if you wrote on LinkedIn, use email, or the other way round.`,
    draft_message: "Following up on my note last week. <one new thing since then>. No need to reply if now is not a good time.",
  }),
};
const LABELS = { talk: "talk request", share: "share", ask: "ask" };

// Every message in a plan that is due one follow-up. ref: the applied row index, or the touchpoint id.
export function followUps(plan, today = new Date()) {
  const out = [];
  const due = (since) => { const d = businessDays(since, today); return d !== null && d >= FOLLOW_DAYS ? d : null; };
  (plan?.applied ?? []).forEach((a, i) => {
    let d;
    if (a.status === "applied" && !a.first_reply_at && !a.followed_up_at && (d = due(a.date)) !== null) {
      out.push({ kind: "application", ref: i, title: a.title, sent: a.date, days: d });
    }
    if (a.manager_contacted_at && !a.manager_replied_at && !a.manager_followed_up_at && !SETTLED.has(a.status) && (d = due(a.manager_contacted_at)) !== null) {
      out.push({ kind: "manager", ref: i, title: a.title, sent: a.manager_contacted_at, days: d });
    }
  });
  for (const t of plan?.touchpoints ?? []) {
    let d;
    if (ANSWERED_KINDS.has(t.kind) && t.state === "done" && t.draft_message && !t.replied_on && !t.followed_up_on && (d = due(t.done_on)) !== null) {
      out.push({ kind: "touchpoint", ref: t.id, title: LABELS[t.kind], label: LABELS[t.kind], sent: t.done_on, days: d });
    }
  }
  return out.map((x) => ({ ...x, ...STEP[x.kind](x, plan ?? {}) }));
}

// Record a follow-up (what: "followed") or a reply (what: "replied") on one message. Either one ends its follow-up.
export function markMessage(plan, { kind, ref, what }, today = new Date()) {
  const on = iso(today);
  if (kind === "touchpoint") {
    const key = what === "replied" ? "replied_on" : "followed_up_on";
    return { ...plan, touchpoints: plan.touchpoints.map((t) => (t.id === ref && !t[key] ? { ...t, [key]: on } : t)) };
  }
  const i = Number(ref);
  const key = kind === "manager" ? (what === "replied" ? "manager_replied_at" : "manager_followed_up_at") : (what === "replied" ? "first_reply_at" : "followed_up_at");
  if (!Number.isInteger(i) || !plan.applied?.[i]) return plan;
  return { ...plan, applied: plan.applied.map((a, j) => (j === i && !a[key] ? { ...a, [key]: on } : a)) };
}

// --- The stage check ---

const LEVEL_WORDS = { junior: "junior", mid: "mid level", senior: "senior", staff: "staff or principal", lead: "lead or manager", director: "director or head of", exec: "VP or chief" };
// Staff (the expert track) and lead (the manager track) are one step: moving between them is not a step up.
const RANK = { junior: 0, mid: 1, senior: 2, staff: 3, lead: 3, director: 4, exec: 5 };
const rank = (l) => RANK[l] ?? 1;

// The highest level among the person's recent titles, or null with no titles.
export function titleTop(profile) {
  const titles = profile?.experience?.recent_titles ?? [];
  if (!titles.length) return null;
  return titles.map(classifyLevel).sort((a, b) => rank(b) - rank(a))[0];
}

// A title held at a small company reads lower at a larger one. A chief product officer at 12 people
// often did the work of a lead or a staff product manager. Below SMALL_TEAM the title counts two levels down,
// below MID_TEAM one level down. With no size, the title counts as it reads.
export const SMALL_TEAM = 20;
export const MID_TEAM = 200;
const BY_RANK = ["junior", "mid", "senior", "lead", "director", "exec"];
export function sizeSteps(size) {
  if (!Number.isInteger(size) || size < 1) return 0;
  return size < SMALL_TEAM ? 2 : size < MID_TEAM ? 1 : 0;
}

// The level the person's top title counts as, after the size of the company where they held it.
export function pastTop(profile) {
  const top = titleTop(profile);
  if (top === null) return null;
  const steps = sizeSteps(profile?.experience?.top_title_size);
  if (!steps) return top;
  const r = Math.max(0, rank(top) - steps);
  // Staff and lead share a rank. A stepped-down title keeps the track it came from where it can.
  return r === 3 && top === "staff" ? "staff" : BY_RANK[r];
}

// The largest raise in the company's growth events (SEC Form D, last 12 months), or null.
export function largestRaise(events) {
  const raises = (events ?? []).filter((e) => e.kind === "raise" && !e.doubt && Number.isInteger(e.amount) && e.amount > 0);
  return raises.sort((a, b) => b.amount - a.amount)[0] ?? null;
}

// A raise this large means a company that can hire people who held the title at a similar size.
export const BIG_RAISE = 50_000_000;

// The note for one role, or null. It never changes a score or hides a role.
// - above: the role is two levels above every recent title, or a first director or VP title.
// - big: a director or VP role at a company that raised at least $50M in the last year.
export function stageNote(role, profile, events = []) {
  const level = role?.level && LEVELS.includes(role.level) ? role.level : classifyLevel(role?.title ?? "");
  const top = pastTop(profile);
  const raise = largestRaise(events);
  // One level up is a normal move. Two levels up, or a first director or VP title, gets the note.
  const above = top !== null && (rank(level) - rank(top) >= 2 || (rank(level) >= rank("director") && rank(level) > rank(top)));
  const big = rank(level) >= rank("director") && raise && raise.amount >= BIG_RAISE;
  if (!above && !big) return null;
  const parts = [];
  const size = profile?.experience?.top_title_size;
  if (above) parts.push(sizeSteps(size)
    ? `This ${LEVEL_WORDS[level]} role is above the level your top title reads as (${LEVEL_WORDS[top]}), because you held it at a company of ${size} people.`
    : `This ${LEVEL_WORDS[level]} role is above your recent titles (${LEVEL_WORDS[top]}).`);
  if (big) parts.push(`The company raised ${money(raise.amount)} on ${raise.date}. A company that size often hires someone who held the title at a similar size.`);
  parts.push(above ? "Ask about the scope before you apply, or lead with a role one level down." : "If you held the title at a smaller company, ask about the scope first, or lead with a role one level down.");
  return { level, past: top, ...(raise && big ? { raised: raise.amount, raised_on: raise.date } : {}), above, big: !!big, text: clip(parts.join(" "), 400) };
}
