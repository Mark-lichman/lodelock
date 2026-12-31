// The long plan (lodelock-plan/2): one target role, a research list and dated touchpoints over the search length.
// Runs in the browser and in Node (tests). No network calls. Nothing here names a person: the plan names roles,
// and the research list gives searches the job seeker runs. See docs/strategy.md.
import { templatePlan, planToMarkdown } from "./strategy.js";
import { roleFit } from "./fit.js";
import { searchMonths } from "./profile.js";
import { pickStories, pickNarrative, storySentence, citedStory } from "./stories.js";

export const PLAN2_FORMAT = "lodelock-plan/2";
export const KINDS = ["connect", "follow", "talk", "engage", "contribute", "publish", "share", "ask", "review"];
// The default search length when the person has not said how long they can wait. Technical roles fill in about
// 75 days (Ashby, 2026), so a longer default plan asks too late. See docs/strategy.md.
export const DEFAULT_MONTHS = 3;
const DAY = 86400_000;
const ASK_GAP_DAYS = 90;

const iso = (d) => new Date(d).toISOString().slice(0, 10);
const addDays = (d, n) => new Date(new Date(d).getTime() + n * DAY);
const clip = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
// The team inside a sentence. No known team: plain words in a step, a placeholder to fill in a draft message.
const teamText = (team) => (team ? `the ${team} team` : "the team you want to join");
const teamDraft = (team) => `the ${team || "<team name>"} team`;
const roleText = (role) => (role === MANAGER.other ? "hiring manager" : role);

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
// pickedId: the role the person chose on the match page. When it is open, the plan aims at that role and its posting.
export function targetRole(company, roles, history, profile, pickedId = null) {
  const base = guessTarget(company, roles, history, profile);
  const picked = pickedId ? (roles ?? []).find((r) => r.id === pickedId && !r.closed_at && r.title) : null;
  if (!picked) return base;
  return {
    role: clip(picked.title, 100), team: clip(teamOf(picked.title) ?? base.team, 100),
    why: clip(`You picked this role on the match page. ${base.why}`, 300),
    role_ids: [picked.id, ...(base.role_ids ?? []).filter((id) => id !== picked.id)].slice(0, 10),
    picked_id: picked.id,
  };
}

function guessTarget(company, roles, history, profile) {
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
  return { role: clip(role, 100), team: clip(team ?? (WORK[fn] ? `${WORK[fn][0].toUpperCase()}${WORK[fn].slice(1)}` : ""), 100), why: clip(why, 300), ...(ids.length ? { role_ids: ids } : {}) };
}

const q = encodeURIComponent;
const hostOf = (u) => { try { return new URL(u).host.replace(/^www\./, ""); } catch { return ""; } };

// Searches the person runs to find the team and its public work. Every link is a search, never a person.
export function researchList(company, target) {
  const name = company.name;
  const team = target.team;
  const host = hostOf(company.website);
  const words = (...parts) => parts.filter(Boolean).join(" ");
  const out = [];
  // People you already know there come first: a warm path is the cheapest one (Rajkumar et al., Science 2022).
  out.push({ kind: "connections", label: `Your 1st and 2nd degree connections at ${name}`, url: `https://www.linkedin.com/search/results/people/?keywords=${q(name)}&network=${q('["F","S"]')}` });
  if (host) out.push({ kind: "blog", label: `${name}'s own posts about ${team || "its work"}`, url: `https://www.google.com/search?q=${q(words(`site:${host}`, team || "blog"))}` });
  out.push({ kind: "talks", label: team ? `Talks by ${name}'s ${team} team` : `Talks by ${name} staff`, url: `https://www.youtube.com/results?search_query=${q(words(name, team, "talk"))}` });
  out.push({ kind: "github", label: `${name} on GitHub`, url: `https://github.com/search?q=${q(name)}&type=users` });
  out.push({ kind: "podcast", label: `Podcasts with ${name} staff`, url: `https://www.google.com/search?q=${q(words(name, team, "podcast episode"))}` });
  out.push({ kind: "news", label: `Recent news about ${name}`, url: `https://news.google.com/search?q=${q(name)}` });
  out.push({ kind: "people_search", label: `LinkedIn people search: ${target.role} at ${name}`, url: `https://www.linkedin.com/search/results/people/?keywords=${q(`${name} ${target.role}`)}` });
  return out;
}

// The touchpoints for each search length: [kind, first day, last day], counted from the plan's start.
// Every length has two tracks. The fast track maps who you know and asks for a talk in weeks 3 to 6.
// The long track (follow, engage, share) builds the tie for the top company. Every plan ends with a review.
// A talk and an ask are both asks, so they sit at least 90 days apart. The referral for an open role is not on
// the calendar: it is the plan's on_open step, and it fires when a matching role opens.
export const LADDERS = {
  1: [["connect", 0, 3], ["talk", 4, 10], ["share", 7, 13], ["review", 28, 30]],
  3: [["connect", 0, 7], ["follow", 0, 13], ["talk", 14, 41], ["engage", 28, 55], ["share", 42, 69], ["review", 84, 90]],
  6: [["connect", 0, 7], ["follow", 0, 13], ["talk", 14, 41], ["engage", 28, 55], ["contribute", 42, 62], ["publish", 56, 76],
    ["share", 77, 104], ["ask", 112, 139], ["review", 175, 182]],
  12: [["connect", 0, 7], ["follow", 0, 20], ["talk", 14, 41], ["engage", 28, 62], ["contribute", 56, 83], ["publish", 77, 104],
    ["share", 105, 139], ["ask", 140, 167], ["engage", 200, 240], ["ask", 250, 280], ["review", 358, 365]],
};
export const SPAN = { 1: 30, 3: 90, 6: 182, 12: 365 };

// The kinds whose step has a draft note. Each note cites one story from the plan, in turn.
const DRAFT_KINDS = new Set(["talk", "engage", "share", "ask"]);

// Tactic 6: a short plan sends a small piece of work in place of a project. A one-page idea, or a 2 minute video
// that walks through it. Long plans keep the portfolio project.
export const ARTIFACT_KINDS = ["one_page", "video", "project"];
export const ARTIFACT_LABELS = { one_page: "One-page idea", video: "Short video", project: "Project write-up" };
export function artifactIdea({ company, target, story = null }) {
  const team = target?.team;
  return {
    kind: "one_page",
    title: clip(team ? `One-page idea for ${company}'s ${team} team` : `One-page idea for ${company}`, 120),
    outline: [
      `The problem: one problem ${team ? `the ${team} team` : company} or its customers named in public, in their words.`,
      "The idea: one change you would make, and who it helps.",
      "The test: how you would check it in 30 days, and the number that would move.",
      story ? `Why you: ${clip(story.title, 60)}, where ${clip(story.number, 200).replace(/[.!?]+$/, "").replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase())}.` : "Why you: one past result that shows you did this before.",
      "Keep it to one page, or a 2 minute screen recording that walks through it.",
    ],
  };
}

function stepText(kind, ctx, round) {
  const role = roleText(ctx.target.role);
  const team = teamText(ctx.target.team), draftTeam = teamDraft(ctx.target.team);
  // The person names the project once they pick it, so a draft message holds a placeholder until then.
  const project = ctx.project || "<your project>";
  const work = ctx.published ? `the write-up of ${ctx.project || "your portfolio project"}` : ctx.artifact ? `a one-page idea (or a 2 minute video) on a problem they named` : "one piece of your past work that fits a problem they named";
  // With a story, the note cites it in one sentence. Without one, a placeholder asks the person for it.
  const s = ctx.story ? storySentence(ctx.story) : null;
  switch (kind) {
    case "connect": return { action: `Run the connections search in the research list. Write down everyone you already know at ${ctx.company}, and who could introduce you to ${team}.`, why: "A warm introduction beats a cold message, and most people already know someone two steps away." };
    case "talk": return { action: `Ask one person you know at ${ctx.company}, or one they introduce you to, for a 20 minute talk about ${team}.`, why: "An early, small ask. It teaches you what the team needs and makes you known before a role opens.", draft_message: `I saw <one specific thing the team shipped or said>. Would you have 20 minutes in the next few weeks to tell me how ${draftTeam} works? ${s ? `I do similar work. ${s}` : "I do similar work at <your past team>."}` };
    case "review": return { action: "Review the plan. If no role fits yet, extend it to a longer search, or move to the next company on your list.", why: "A plan with an end date gets a decision instead of drifting." };
    case "follow": return { action: `Read recent posts, talks and code from ${team}. Note two problems they named in public.`, why: "You need a problem they said in public before you can help with it." };
    case "engage": return round > 1
      ? { action: `Reply to a new post from ${team} with what you learned since you shared your work.`, why: "Stay in touch with something new, not a reminder.", draft_message: `Your post on <topic> lines up with what I found while building ${project}: <one finding>.${s ? ` ${s}` : ""} Thought it might be useful.` }
      : { action: `Reply to one post or talk from ${team} with a real point or question.`, why: "Show up with something useful before you ask for anything.", draft_message: `Your post on <topic> made me think about <one specific point>. Have you tried <idea>? ${s ? `I ran into the same problem. ${s}` : "I ran into the same problem at <your past team>."}` };
    case "contribute": return { action: `Open an issue or a small pull request on ${ctx.company}'s public code, if it has any. If not, answer a question in its community forum.`, why: "Work they can see says more than a line on a resume." };
    case "publish": return { action: `Finish the portfolio project${ctx.project ? ` (${ctx.project})` : ""} in two or three weeks, and write it up in one page.`, why: "One link that shows the work they hire for. Keep it small, so it never delays the next ask." };
    case "share": return { action: `Send ${work} to the ${role}.`, why: "It ties your work to a problem they named.", draft_message: ctx.published
      ? `I built ${project} after reading your post on <topic>. It <what it does>.${s ? ` ${s}` : ""} It takes two minutes to read: <link>.`
      : ctx.artifact ? `Your post on <topic> made me think about <the problem>. I wrote a one-page idea on it: <link>.${s ? ` ${s}` : ""}`
      : s ? `Your post on <topic> matched work I did. ${s} Here is a short note on it: <link>.`
      : `Your post on <topic> matched work I did at <your past team>: <what you did and what changed>. Here is a short note on it: <link>.` };
    case "ask": return round > 1
      ? { action: `Ask the ${role} for a referral to an open role, or for a talk about the team's next year.`, why: "One clear ask, at least 90 days after the last one.", draft_message: `${draftTeam.replace("the", "The")} has <open role> posted. Given ${project}, would you be open to referring me, or to a short talk about whether it fits?${s ? ` ${s}` : ""}` }
      : { action: `Ask the ${role} for a 20 minute talk about the team's next year, or a referral for an open role.`, why: "One clear ask, after you gave something first.", draft_message: `Would you have 20 minutes in the next few weeks to talk about where ${draftTeam} is going? I would like to learn whether my work fits.${s ? ` ${s}` : ""}` };
    default: return { action: "", why: "" };
  }
}

// Dated touchpoints for one plan. ctx: { company, target, project, stories }. start: the first day.
// The notes take the plan's stories in turn, so a short plan uses the best match first and a long one uses all.
export function touchpoints(months, start, ctx) {
  const ladder = LADDERS[months] ?? LADDERS[DEFAULT_MONTHS];
  const stories = ctx.stories ?? [];
  const seen = {};
  let told = 0;
  const published = ladder.some(([k]) => k === "publish");
  return ladder.map(([kind, from, to], i) => {
    seen[kind] = (seen[kind] ?? 0) + 1;
    const story = DRAFT_KINDS.has(kind) && stories.length ? stories[told++ % stories.length] : null;
    const text = stepText(kind, { ...ctx, published, story, artifact: !published && !!ctx.artifact }, seen[kind]);
    return { id: `t${i + 1}`, kind, window: { start: iso(addDays(start, from)), end: iso(addDays(start, to)) }, ...text, ...(story ? { story: story.title } : {}), state: "todo" };
  });
}

// The step that waits for a role to open: ask a person you know for a referral within days, whatever the date.
// Its note cites the best-matched story.
export function onOpen(ctx) {
  const role = roleText(ctx.target.role);
  const team = teamText(ctx.target.team), draftTeam = teamDraft(ctx.target.team).replace("the", "The");
  const story = ctx.stories?.[0] ?? null;
  return {
    action: `When a role that fits you opens on ${team}, ask the person you know best at ${ctx.company} for a referral within three days. Then apply.`,
    why: "Roles like this fill in about 75 days, and referred people reach interviews far more often than cold applicants.",
    draft_message: story
      ? `${draftTeam} just posted <role title>. It matches work I did. ${storySentence(story)} Would you be open to referring me, or telling me who the ${role} is?`
      : `${draftTeam} just posted <role title>. It matches <one specific piece of your work>. Would you be open to referring me, or telling me who the ${role} is?`,
    ...(story ? { story: story.title } : {}),
  };
}

// The rule from the design: at most one ask per 90 days. A talk request counts as an ask.
export function asksSpaced(points) {
  const asks = points.filter((p) => p.kind === "ask" || p.kind === "talk").map((p) => new Date(p.window.start).getTime());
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
    (p.stories ?? []).map((s) => [s.title, s.proves, s.customer, s.decision, s.number, s.result].join(" ")).join("\n"),
  ].filter((x) => x !== undefined && x !== null).join("\n");
}

// Run the fact check on every draft message in a plan. Returns the plan with checked drafts and a note per step.
export function checkPlan(plan, sources) {
  const open = plan.on_open?.draft_message ? factCheck(plan.on_open.draft_message, sources) : null;
  return {
    ...plan,
    ...(open ? { on_open: { ...plan.on_open, draft_message: clip(open.text, 1200) } } : {}),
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
// roleId: the role picked on the match page, or null.
export function longPlan({ mission, company, profile = null, search = null, roles = [], history = [], skills = "", roleId = null, today = new Date() }) {
  const base = templatePlan({ mission, company, skills, today });
  const months = searchMonths(profile, search) ?? DEFAULT_MONTHS;
  const target = targetRole(company, roles, history, profile, roleId);
  const start = addDays(today, 1);
  const stories = pickStories(profile?.stories, { company, roles, target });
  const narrative = pickNarrative(profile?.narratives, { company, roles, target });
  // Short plans have no project step, so they send a one-page idea.
  const artifact = LADDERS[months]?.some(([k]) => k === "publish") ? null : artifactIdea({ company: company.name, target, story: stories[0] ?? null });
  const plan = {
    format: PLAN2_FORMAT, created: iso(today), company: base.company, score: base.score, source: "template",
    search_months: months, skills: base.skills, draft: base.draft, target, research: researchList(company, target),
    ...(stories.length ? { stories } : {}),
    ...(narrative ? { narrative } : {}),
    ...(artifact ? { artifact } : {}),
    touchpoints: touchpoints(months, start, { company: company.name, target, stories, artifact }),
    on_open: onOpen({ company: company.name, target, stories }),
  };
  return checkPlan(plan, sourceText({ profile, mission, company, roles, target }));
}

// An AI draft replaces the 0.1 draft and the message texts. Dates, the target and the research list stay local.
// ai.bridges adds a one-line bridge from each story to the company's work. A message that cites none of the plan's
// stories gets its own story's sentence added, so every note still cites one. The fact check runs again.
export function applyAi(plan, ai, sources) {
  const messages = ai.messages ?? {};
  const stories = (plan.stories ?? []).map((s) => {
    const b = (Array.isArray(ai.bridges) ? ai.bridges : []).find((x) => typeof x?.bridge === "string" && x.bridge.trim() && citedStory(x.title, [s]));
    const { bridge, ...rest } = s;
    return b ? { ...rest, bridge: clip(b.bridge, 300) } : rest;
  });
  const seen = {};
  const next = {
    ...plan, source: "ai", draft: ai.draft, ...(stories.length ? { stories } : {}),
    touchpoints: plan.touchpoints.map((t) => {
      seen[t.kind] = (seen[t.kind] ?? 0) + 1;
      const msg = seen[t.kind] === 1 && typeof messages[t.kind] === "string" && messages[t.kind].trim() ? messages[t.kind] : null;
      if (!msg) return t;
      const own = stories.find((s) => s.title === t.story);
      const named = citedStory(msg, stories);
      if (named) return { ...t, draft_message: msg, story: named.title };
      return { ...t, draft_message: own ? `${msg.trim()} ${storySentence(own)}` : msg };
    }),
  };
  return checkPlan(next, sources);
}

const KIND_LABELS = { connect: "Find who you know", follow: "Follow", talk: "Ask for a talk", engage: "Engage", contribute: "Contribute", publish: "Publish", share: "Share", ask: "Ask", review: "Review" };
export { KIND_LABELS };

export function plan2ToMarkdown(plan) {
  const out = [`## Target role: ${plan.target.role}`, "", plan.target.why, "", "## Research list", "",
    ...plan.research.map((r) => `- [${r.label}](${r.url})`), ""];
  if (plan.narrative) out.push("## Lead with", "", `**${plan.narrative.label}.** ${plan.narrative.pitch}${plan.narrative.resume_version ? ` Resume: ${plan.narrative.resume_version}.` : ""}`, "");
  if (plan.artifact) out.push(`## ${plan.artifact.title}`, "", ...plan.artifact.outline.map((l, i) => `${i + 1}. ${l}`), "");
  if (plan.stories?.length) {
    out.push("## Stories to tell", "");
    for (const s of plan.stories) {
      out.push(`- **${s.title}.** ${s.proves}${s.matched?.length ? ` Fits: ${s.matched.join(", ")}.` : ""}`);
      if (s.bridge) out.push(`  ${s.bridge}`);
    }
    out.push("");
  }
  out.push(`## Touchpoints over ${plural(plan.search_months, "month")}`, "");
  if (plan.manager) {
    const m = plan.manager;
    out.push("### The hiring manager", "", m.guessed ? `No posting names a manager yet. Search for the ${m.title}.` : `${m.role_title} reports to the ${m.title}.`, "", `- [${m.title} at ${plan.company.name}](${m.search_url})`, "");
    if (m.draft_message) out.push(`> ${m.draft_message}`, "");
  }
  if (plan.on_open) out.push("### When a role opens", "", `- [ ] ${plan.on_open.action}`, "", `Why: ${plan.on_open.why}`, "", `> ${plan.on_open.draft_message}`, "");
  for (const t of plan.touchpoints) {
    out.push(`### ${KIND_LABELS[t.kind]}: ${t.window.start} to ${t.window.end}`, "", `- [ ] ${t.action}`, "", `Why: ${t.why}`, "");
    if (t.story) out.push(`Story: ${t.story}`, "");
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
