// The long plan (lodelock-plan/2): one target role, a research list and dated touchpoints over the search length.
// Runs in the browser and in Node (tests). No network calls. Nothing here names a person: the plan names roles,
// and the research list gives searches the job seeker runs. See docs/strategy.md.
import { templatePlan, planToMarkdown } from "./strategy.js";
import { roleFit } from "./fit.js";
import { searchMonths } from "./profile.js";

export const PLAN2_FORMAT = "lodelock-plan/2";
export const KINDS = ["follow", "engage", "contribute", "publish", "share", "ask"];
const DAY = 86400_000;
const ASK_GAP_DAYS = 90;

const iso = (d) => new Date(d).toISOString().slice(0, 10);
const addDays = (d, n) => new Date(new Date(d).getTime() + n * DAY);
const clip = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const MANAGER = { engineering: "Engineering manager", product: "Product lead", design: "Design manager", data: "Data and analytics manager", research: "Research lead", other: "Hiring manager" };
const WORK = { engineering: "engineering", product: "product", design: "design", data: "data", research: "research", other: "" };

// The team a title names: "Senior Engineering Manager, Growth" -> "Growth". Null if it names none.
export function teamOf(title) {
  const t = String(title ?? "");
  const after = /,\s*([^,(]+)/.exec(t)?.[1] ?? /\(([^)]+)\)/.exec(t)?.[1] ?? null;
  if (!after) return null;
  const team = after.split(/\s+[-–—|]\s+/)[0].trim();
  if (!team || team.length > 60 || /^(remote|hybrid|us|usa|emea|apac|uk|eu|[A-Z]{2})$/i.test(team) || /\d/.test(team)) return null;
  return team;
}

// The role to reach at one company, from its roles and the person's profile. It cites the roles history.
// roles: the company's roles (open and closed). history: [{ function, level, n }] for the last 12 months.
export function targetRole(company, roles, history, profile) {
  const fns = profile?.want?.functions?.length ? profile.want.functions : ["other"];
  const open = (roles ?? []).filter((r) => !r.closed_at);
  const rated = open.map((r) => ({ ...r, fit: profile ? roleFit(r, profile) : { state: "near" } }));
  const fits = rated.filter((r) => r.fit.state === "fits");
  const near = rated.filter((r) => r.fit.state === "near");
  const pool = fits.length ? fits : near.length ? near : open.filter((r) => fns.includes(r.function));
  // The work to aim at: the person's first function that the company hires for, else their first function.
  const fn = fns.find((f) => pool.some((r) => r.function === f) || (history ?? []).some((h) => h.function === f && h.n > 0)) ?? fns[0];
  const teams = new Map();
  for (const r of pool.filter((x) => x.function === fn || !fns.includes(x.function))) {
    const t = teamOf(r.title);
    if (t) teams.set(t, [...(teams.get(t) ?? []), r.id]);
  }
  // A team counts only if at least two roles name it. One title alone is too thin to aim a plan at.
  const [team, teamIds] = [...teams.entries()].filter(([, ids]) => ids.length >= 2)
    .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))[0] ?? [null, []];
  const yearCount = (history ?? []).filter((h) => h.function === fn).reduce((n, h) => n + h.n, 0);
  const openCount = open.filter((r) => r.function === fn).length;
  const role = `${MANAGER[fn] ?? MANAGER.other}${team ? `, ${team}` : ""}`;
  const parts = [];
  if (yearCount) parts.push(`${plural(yearCount, `${WORK[fn] ? `${WORK[fn]} ` : ""}role`)} seen in 12 months`);
  if (openCount) parts.push(`${openCount} open now`);
  if (team && teamIds.length) parts.push(`${teamIds.length} of the roles that fit you name the ${team} team`);
  const why = parts.length ? `${parts.join(", ")}.` : `No roles history yet: Lodelock has not seen ${company.name}'s job board. Reach the person who hires for ${WORK[fn] || "your kind of"} work.`;
  const ids = (teamIds.length ? teamIds : pool.map((r) => r.id)).slice(0, 10);
  return { role: clip(role, 100), team: clip(team ?? (WORK[fn] ? `${WORK[fn][0].toUpperCase()}${WORK[fn].slice(1)}` : "The team you want"), 100), why: clip(why, 300), ...(ids.length ? { role_ids: ids } : {}) };
}

const q = encodeURIComponent;
const hostOf = (u) => { try { return new URL(u).host.replace(/^www\./, ""); } catch { return ""; } };

// Searches the person runs to find the team and its public work. Every link is a search, never a person.
export function researchList(company, target) {
  const name = company.name;
  const team = target.team;
  const host = hostOf(company.website);
  const out = [];
  if (host) out.push({ kind: "blog", label: `${name}'s own posts about ${team}`, url: `https://www.google.com/search?q=${q(`site:${host} ${team}`)}` });
  out.push({ kind: "talks", label: `Talks by ${name}'s ${team} team`, url: `https://www.youtube.com/results?search_query=${q(`${name} ${team} talk`)}` });
  out.push({ kind: "github", label: `${name} on GitHub`, url: `https://github.com/search?q=${q(name)}&type=users` });
  out.push({ kind: "podcast", label: `Podcasts with ${name} staff`, url: `https://www.google.com/search?q=${q(`${name} ${team} podcast episode`)}` });
  out.push({ kind: "news", label: `Recent news about ${name}`, url: `https://news.google.com/search?q=${q(name)}` });
  out.push({ kind: "people_search", label: `LinkedIn people search: ${target.role} at ${name}`, url: `https://www.linkedin.com/search/results/people/?keywords=${q(`${name} ${target.role}`)}` });
  return out;
}

// The touchpoint ladder for each search length, with each step's share of the time.
// Short searches drop the slow steps (contribute, publish). A 12-month search has a second round.
export const LADDERS = {
  1: [["engage", 5], ["share", 3], ["ask", 7]],
  3: [["follow", 2], ["engage", 4], ["share", 3], ["ask", 4]],
  6: [["follow", 2], ["engage", 4], ["contribute", 6], ["publish", 6], ["share", 4], ["ask", 4]],
  12: [["follow", 3], ["engage", 6], ["contribute", 8], ["publish", 8], ["share", 5], ["ask", 5], ["engage", 9], ["ask", 8]],
};
// Days each search length covers. A 1 month search puts the ask in week 2, and leaves the rest to apply.
const SPAN = { 1: 15, 3: 90, 6: 182, 12: 365 };

function stepText(kind, ctx, round) {
  const { role, team } = ctx.target;
  const project = ctx.project;
  const work = ctx.published ? `the write-up of ${project}` : "one piece of your past work that fits a problem they named";
  switch (kind) {
    case "follow": return { action: `Read the ${team} team's recent posts, talks and code. Note two problems they named in public.`, why: "You need a problem they said in public before you can help with it." };
    case "engage": return round > 1
      ? { action: `Reply to a new post from the ${team} team with what you learned since you shared your work.`, why: "Stay in touch with something new, not a reminder.", draft_message: `Your post on <topic> lines up with what I found while building ${project}: <one finding>. Thought it might be useful.` }
      : { action: `Reply to one post or talk from the ${team} team with a real point or question.`, why: "Show up with something useful before you ask for anything.", draft_message: "Your post on <topic> made me think about <one specific point>. Have you tried <idea>? I ran into the same problem at <your past team>." };
    case "contribute": return { action: `Open an issue or a small pull request on ${ctx.company}'s public code, if it has any. If not, answer a question in its community forum.`, why: "Work they can see says more than a line on a resume." };
    case "publish": return { action: `Finish the portfolio project (${project}) and write it up in one page.`, why: "One link that shows the work they hire for." };
    case "share": return { action: `Send ${work} to the ${role}.`, why: "It ties your work to a problem they named.", draft_message: ctx.published
      ? `I built ${project} after reading your post on <topic>. It <what it does>. It takes two minutes to read: <link>.`
      : `Your post on <topic> matched work I did at <your past team>: <what you did and what changed>. Here is a short note on it: <link>.` };
    case "ask": return round > 1
      ? { action: `Ask the ${role} for a referral to an open role, or for a talk about the team's next year.`, why: "One clear ask, at least 90 days after the last one.", draft_message: `The ${team} team has <open role> posted. Given ${project}, would you be open to referring me, or to a short talk about whether it fits?` }
      : { action: `Ask the ${role} for a 20 minute talk about the team's next year, or a referral for an open role.`, why: "One clear ask, after you gave something first.", draft_message: `Would you have 20 minutes in the next few weeks to talk about where the ${team} team is going? I would like to learn whether my work fits.` };
    default: return { action: "", why: "" };
  }
}

// Dated touchpoints for one plan. ctx: { company, target, project }. start: the first day.
export function touchpoints(months, start, ctx) {
  const ladder = LADDERS[months] ?? LADDERS[6];
  const span = SPAN[months] ?? SPAN[6];
  const total = ladder.reduce((n, [, w]) => n + w, 0);
  let day = 0;
  const seen = {};
  const published = ladder.some(([k]) => k === "publish");
  return ladder.map(([kind, w], i) => {
    const len = Math.max(2, Math.round((w / total) * span));
    const from = day;
    day += len;
    seen[kind] = (seen[kind] ?? 0) + 1;
    const text = stepText(kind, { ...ctx, published }, seen[kind]);
    return { id: `t${i + 1}`, kind, window: { start: iso(addDays(start, from)), end: iso(addDays(start, day - 1)) }, ...text, state: "todo" };
  });
}

// The rule from the design: at most one ask per 90 days.
export function asksSpaced(points) {
  const asks = points.filter((p) => p.kind === "ask").map((p) => new Date(p.window.start).getTime());
  return asks.every((t, i) => i === 0 || (t - asks[i - 1]) / DAY >= ASK_GAP_DAYS);
}

// The fact check from verified-job-scout, for message drafts. A sentence with a number that is in no source is
// removed. Dashes become commas. Stock phrases are flagged. Placeholders in <angle brackets> are left alone.
const NUM = /\$?\d[\d,]*(?:\.\d+)?(?:%|x(?![a-z])|[kKmM](?![a-zA-Z])|\+)?/g;
const core = (n) => n.toLowerCase().replace(/[$, ]/g, "").replace(/[+%x]$/, "");
export const STOCK = ["hope this finds you well", "hope you are well", "reach out", "touch base", "circle back", "synergy",
  "passionate", "excited to", "leverage", "game-changer", "game changer", "rockstar", "pick your brain", "thought leader",
  "world-class", "best-in-class", "i came across your profile", "just wanted to", "quick question", "would love to connect",
  "perfect fit", "unique opportunity"];

export function factCheck(text, sources) {
  const known = new Set((String(sources ?? "").match(NUM) ?? []).map(core));
  const removed = [];
  const kept = [];
  for (const sentence of String(text ?? "").replace(/\s*[–—]\s*/g, ", ").split(/(?<=[.!?])\s+/)) {
    const bare = sentence.replace(/<[^>]*>/g, " ");
    const bad = [];
    for (const m of bare.matchAll(NUM)) {
      const after = bare.slice(m.index + m[0].length, m.index + m[0].length + 16).toLowerCase();
      if (/^\s*-?\s*min/.test(after)) continue; // "a 20 minute talk" is an ask, not a claim
      if (!known.has(core(m[0]))) bad.push(m[0]);
    }
    if (bad.length) removed.push({ sentence, why: `number not in your profile or the sources: ${bad.join(", ")}` });
    else if (sentence.trim()) kept.push(sentence);
  }
  const low = kept.join(" ").toLowerCase();
  const flags = STOCK.filter((s) => low.includes(s)).map((s) => `stock phrase "${s}"`);
  return { text: kept.join(" "), removed, flags };
}

// Everything the fact check counts as a source: the profile, the mission's own words, the company's evidence and roles.
export function sourceText({ profile, mission, company, roles = [], target }) {
  const p = profile ?? {};
  return [
    p.summary, (p.skills ?? []).map((s) => `${s.name} ${s.years ?? ""}`).join(" "), (p.strengths ?? []).join(" "),
    (p.want?.titles ?? []).join(" "), (p.experience?.recent_titles ?? []).join(" "), p.experience?.years,
    Object.values(mission?.own_words ?? {}).join(" "), (mission?.roles ?? []).map((r) => `${r.title} ${r.problem} ${r.offer}`).join(" "),
    Object.values(company?.signals ?? {}).map((s) => `${s.value ?? ""} ${s.summary ?? ""}`).join(" "),
    roles.map((r) => r.title).join(" "), target?.why,
  ].filter((x) => x !== undefined && x !== null).join("\n");
}

// Run the fact check on every draft message in a plan. Returns the plan with checked drafts and a note per step.
export function checkPlan(plan, sources) {
  return {
    ...plan,
    touchpoints: plan.touchpoints.map((t) => {
      if (!t.draft_message) return t;
      const c = factCheck(t.draft_message, sources);
      const notes = [...c.removed.map((r) => `Removed: "${clip(r.sentence, 120)}" (${r.why})`), ...c.flags];
      const { checks, ...rest } = t;
      return { ...rest, draft_message: clip(c.text, 1200), ...(notes.length ? { checks: notes } : {}) };
    }),
  };
}

// The whole long plan. roles and history come from the database API, or are empty when it is offline.
// search: the saved answer to "How long can you wait?", used when there is no profile.
export function longPlan({ mission, company, profile = null, search = null, roles = [], history = [], skills = "", today = new Date() }) {
  const base = templatePlan({ mission, company, skills, today });
  const months = searchMonths(profile, search) ?? 6;
  const target = targetRole(company, roles, history, profile);
  const start = addDays(today, 1);
  const plan = {
    format: PLAN2_FORMAT, created: iso(today), company: base.company, score: base.score, source: "template",
    search_months: months, skills: base.skills, draft: base.draft, target, research: researchList(company, target),
    touchpoints: touchpoints(months, start, { company: company.name, target, project: base.draft.project.title }),
  };
  return checkPlan(plan, sourceText({ profile, mission, company, roles, target }));
}

// An AI draft replaces the 0.1 draft and the message texts. Dates, the target and the research list stay local.
// The fact check runs again on the new messages.
export function applyAi(plan, ai, sources) {
  const messages = ai.messages ?? {};
  const seen = {};
  const next = {
    ...plan, source: "ai", draft: ai.draft,
    touchpoints: plan.touchpoints.map((t) => {
      seen[t.kind] = (seen[t.kind] ?? 0) + 1;
      const msg = seen[t.kind] === 1 && typeof messages[t.kind] === "string" && messages[t.kind].trim() ? messages[t.kind] : null;
      return msg ? { ...t, draft_message: msg } : t;
    }),
  };
  return checkPlan(next, sources);
}

const KIND_LABELS = { follow: "Follow", engage: "Engage", contribute: "Contribute", publish: "Publish", share: "Share", ask: "Ask" };
export { KIND_LABELS };

export function plan2ToMarkdown(plan) {
  const out = [`## Target role: ${plan.target.role}`, "", plan.target.why, "", "## Research list", "",
    ...plan.research.map((r) => `- [${r.label}](${r.url})`), "", `## Touchpoints over ${plural(plan.search_months, "month")}`, ""];
  for (const t of plan.touchpoints) {
    out.push(`### ${KIND_LABELS[t.kind]}: ${t.window.start} to ${t.window.end}`, "", `- [ ] ${t.action}`, "", `Why: ${t.why}`, "");
    if (t.draft_message) out.push(`> ${t.draft_message}`, "");
    if (t.checks?.length) out.push(...t.checks.map((c) => `- Fact check: ${c}`), "");
  }
  return out.join("\n");
}

// The whole plan as Markdown: the title, the long plan parts, then the 0.1 parts as the first 90 days.
export function fullMarkdown(plan) {
  const lines = planToMarkdown(plan).split("\n");
  const rest = lines.slice(5).map((l) => (l.startsWith("#") ? `#${l}` : l));
  return [`# Plan: ${plan.company.name}`, ...lines.slice(1, 5), "", plan2ToMarkdown(plan), "## Your first 90 days", "", ...rest].join("\n");
}
