// Lodelock strategy step: a 90-day plan for one company. Runs in the browser and in Node (tests).
// templatePlan() works offline from the mission and the registry evidence.
// The Worker (worker/strategy.js) can draft a richer plan with Claude. It returns the same shape.
import { matchCompany } from "./match.js";

export const PLAN_FORMAT = "lodelock-plan/1";

// The shape the Worker asks Claude for, and the shape templatePlan() returns under `draft`.
export const DRAFT_SCHEMA = {
  type: "object", additionalProperties: false,
  required: ["summary", "skill_gaps", "project", "outreach", "questions", "weeks"],
  properties: {
    summary: { type: "string", description: "Two plain sentences: why this company fits the mission, and the biggest open question." },
    skill_gaps: {
      type: "array", description: "Two to four gaps between what the person can do now and what this company's work needs.",
      items: {
        type: "object", additionalProperties: false, required: ["skill", "why", "how"],
        properties: {
          skill: { type: "string", description: "The skill, in a few words." },
          why: { type: "string", description: "One sentence on why this company needs it." },
          how: { type: "string", description: "One sentence on how to close the gap in 90 days, with a free or cheap resource type." },
        },
      },
    },
    project: {
      type: "object", additionalProperties: false, required: ["title", "what", "serves_you", "serves_them", "steps"],
      properties: {
        title: { type: "string", description: "3 to 8 words." },
        what: { type: "string", description: "Two sentences: what the person builds and who can use it." },
        serves_you: { type: "string", description: "One sentence on how it serves the person's mission." },
        serves_them: { type: "string", description: "One sentence on how it serves the company's mission or customers." },
        steps: { type: "array", items: { type: "string" }, description: "Four to six steps, each one sentence." },
      },
    },
    outreach: {
      type: "array", description: "Three to five people to reach, by role, never by name.",
      items: {
        type: "object", additionalProperties: false, required: ["who", "why", "how"],
        properties: {
          who: { type: "string", description: "A role or group, for example 'engineers on the claims team'." },
          why: { type: "string", description: "One sentence on what they can tell or do for the person." },
          how: { type: "string", description: "One sentence on where to find them and what to send." },
        },
      },
    },
    questions: { type: "array", items: { type: "string" }, description: "Three to five questions to ask in conversations, about the governance evidence that is weak, missing or stale." },
    weeks: {
      type: "array", description: "Six two-week blocks covering days 1 to 90, in order.",
      items: {
        type: "object", additionalProperties: false, required: ["label", "focus", "tasks"],
        properties: {
          label: { type: "string", description: "For example 'Weeks 1-2'." },
          focus: { type: "string", description: "A few words." },
          tasks: { type: "array", items: { type: "string" }, description: "Two to four tasks, each one sentence." },
        },
      },
    },
  },
};

const clip = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const nonEmpty = (a) => Array.isArray(a) && a.length > 0;

// True if `d` has every field the plan page shows. Used on Worker output before it is trusted.
export function isDraft(d) {
  if (!d || typeof d !== "object" || typeof d.summary !== "string") return false;
  const strings = (o, keys) => o && keys.every((k) => typeof o[k] === "string");
  return nonEmpty(d.skill_gaps) && d.skill_gaps.every((g) => strings(g, ["skill", "why", "how"])) &&
    strings(d.project, ["title", "what", "serves_you", "serves_them"]) && nonEmpty(d.project.steps) &&
    nonEmpty(d.outreach) && d.outreach.every((o) => strings(o, ["who", "why", "how"])) &&
    nonEmpty(d.questions) && d.questions.every((q) => typeof q === "string") &&
    nonEmpty(d.weeks) && d.weeks.every((w) => strings(w, ["label", "focus"]) && nonEmpty(w.tasks));
}

// The long plan's AI shape: the 0.1 draft plus one message per touchpoint kind.
// It has no field for a person's name: messages address a role, and placeholders stand in for the rest.
export const LONG_SCHEMA = {
  type: "object", additionalProperties: false, required: ["draft", "messages", "bridges"],
  properties: {
    draft: DRAFT_SCHEMA,
    messages: {
      type: "object", additionalProperties: false, required: ["talk", "engage", "share", "ask"],
      properties: {
        talk: { type: "string", description: "A request for a 20 minute talk about the team, sent to someone the person knows there, under 60 words. Name one specific thing the team shipped or said, as <one specific thing>." },
        engage: { type: "string", description: "A reply to one of the team's public posts or talks, under 75 words. Use <topic> for the post." },
        share: { type: "string", description: "A note that sends the portfolio project write-up to the target role, under 120 words. Use <link> for the link." },
        ask: { type: "string", description: "One clear ask: a 20 minute talk or a referral for an open role, under 75 words." },
      },
    },
    bridges: {
      type: "array", description: "One per story in the request, in the same order. Empty if the request has no stories.",
      items: {
        type: "object", additionalProperties: false, required: ["title", "bridge"],
        properties: {
          title: { type: "string", description: "The story's title, exactly as given." },
          bridge: { type: "string", description: "One sentence under 40 words that ties the story to this company's work or open roles. Use only facts from the story and the evidence." },
        },
      },
    },
  },
};

export function isLongDraft(d) {
  return !!d && isDraft(d.draft) && ["engage", "share", "ask"].every((k) => typeof d.messages?.[k] === "string");
}

// What the page sends to the Worker: only the mission's work, the person's own skills note,
// and the company's public evidence. Clipped so a large file cannot run up the bill.
// extra (the long plan): profile skills, strengths and titles, the target role, the company's role titles, the
// search length, and the two or three stories the plan picked. Never the resume text, the rules or the pay floor.
export function strategyRequest(mission, company, skills = "", extra = null) {
  const roles = (mission.roles ?? []).slice(0, 3).map((r) => ({ title: clip(r.title, 120), buyer: clip(r.buyer, 300), problem: clip(r.problem, 300), offer: clip(r.offer, 300) }));
  const own = Object.fromEntries(Object.entries(mission.own_words ?? {}).map(([k, v]) => [k, clip(v, 400)]).filter(([, v]) => v));
  const signals = Object.entries(company.signals ?? {}).map(([key, s]) => ({
    key, status: s.status, value: clip(s.value, 200), summary: clip(s.summary, 600),
    ...(s.stale_since ? { stale_since: s.stale_since } : {}),
  }));
  return {
    mission: { persona: clip(mission.persona, 300), roles, own_words: own, weights: mission.weights ?? {}, dealbreakers: mission.dealbreakers ?? [] },
    skills: clip(skills, 800),
    company: { id: company.id, name: clip(company.name, 120), country: company.country, mission: clip(company.mission, 400), signals },
    ...(extra ? { long: longRequest(extra) } : {}),
  };
}

function longRequest({ profile, target, roles = [], months, stories = [], narrative = null }) {
  const p = profile ?? {};
  const told = (stories ?? []).slice(0, 3).map((s) => ({
    title: clip(s.title, 60), proves: clip(s.proves, 200), customer: clip(s.customer, 100),
    decision: clip(s.decision, 200), number: clip(s.number, 200), result: clip(s.result, 200),
  }));
  return {
    search_months: [1, 3, 6, 12].includes(months) ? months : 3,
    profile: {
      skills: (p.skills ?? []).slice(0, 30).map((x) => clip(x.name, 60)),
      strengths: (p.strengths ?? []).slice(0, 5).map((x) => clip(x, 200)),
      titles: (p.want?.titles ?? []).slice(0, 10).map((x) => clip(x, 80)),
    },
    target: target ? { role: clip(target.role, 100), team: clip(target.team, 100), why: clip(target.why, 300) } : null,
    roles: roles.filter((r) => !r.closed_at).slice(0, 15).map((r) => clip(r.title, 120)),
    ...(told.length ? { stories: told } : {}),
    ...(narrative?.label ? { narrative: { label: clip(narrative.label, 60), pitch: clip(narrative.pitch, 200) } } : {}),
  };
}

const WEAK = new Set(["none", "concern", "against"]);

// Offline plan from the evidence alone. No AI, no network.
export function templatePlan({ mission, company, skills = "", today = new Date() }) {
  const match = matchCompany(company, mission, today);
  // A role title fits inside a sentence. The person's own words are a sentence of their own, so the plan quotes them once.
  const role = mission.roles?.[0]?.title?.trim().replace(/[.!?]+$/, "");
  const own = mission.own_words?.work?.trim().replace(/[.!?]+$/, "");
  const work = role || own || "the work you want";
  const shows = role ? `that applies ${role} to` : own ? `that shows the work you described ("${own}") on` : "that shows the work you want to do, on";
  const important = match.rows.filter((r) => r.weight >= 2);
  const toCheck = important.filter((r) => WEAK.has(r.fit) || r.signal?.status !== "verified" || r.signal?.stale_since).slice(0, 4);
  const careers = company.website ? `${company.website.replace(/\/$/, "")}` : `${company.name}'s website`;
  const questions = toCheck.length
    ? toCheck.map((r) => `${r.label}: ${r.fit === "none" ? "Nobody has checked this. What is the real answer?" : `the registry says "${r.reason}". Is that still true, and how does it affect your team?`}`)
    : ["Which decisions does the board make that affect your team's work?", "When did the company last cut costs, and how did it decide?"];
  const draft = {
    summary: `${company.name} scores ${match.score > 0 ? "+" : ""}${match.score} against your mission, with evidence for ${match.evidence} of ${match.rows.length} signals. ` +
      (toCheck.length ? `Check ${toCheck.map((r) => r.label.toLowerCase()).join(", ")} before you commit.` : "The signals that matter most to you have verified evidence."),
    skill_gaps: [
      { skill: "Fit with the open roles", why: `${company.name}'s job posts name the skills it hires for.`, how: `Read three current posts on ${careers}, list each skill you lack, and pick the one that shows up most.` },
      { skill: "Knowledge of the company's customers", why: "Interviews reward people who already understand the customer's problem.", how: "Read the company's last annual report or impact report, and write one page on its customers' biggest problem." },
    ],
    project: {
      title: `Proof of work: ${work}`.slice(0, 80),
      what: `Build something small and public ${shows} a problem ${company.name}'s customers have. Keep it to two or three weeks, so it never delays an ask.`,
      serves_you: role ? `It is practice at ${role}, the work your mission names.` : "It is practice at the work your mission names.",
      serves_them: `It shows ${company.name} you understand its customers before you ask for anything.`,
      steps: [
        "Pick one customer problem from the company's own reports or reviews.",
        "Sketch the smallest thing that helps, and write down how you will know it works.",
        "Build it in the open, with a short weekly note on what you learned.",
        "Show it to two people who have that problem and fix what they point out.",
        "Write a one-page case study with a link and a screenshot.",
      ],
    },
    outreach: [
      { who: `People you already know at ${company.name}`, why: "A warm introduction is the fastest path in, and referred people reach interviews far more often.", how: "Run the connections search in the research list, and ask the closest one for a 20 minute talk." },
      { who: role ? `People who do ${role} at ${company.name}` : `People at ${company.name} who do the work you want`, why: "They know what the job is like and which skills matter.", how: "Find them on LinkedIn or the company blog, and ask one specific question about their work." },
      { who: "Former employees", why: "They can speak freely about how the company treats staff in hard years.", how: "Search LinkedIn for past titles at the company and ask for 15 minutes." },
      { who: "The hiring manager for the role you want", why: "They decide, and a project that fits their customers stands out.", how: "Send the case study with two sentences on why you built it." },
    ],
    questions,
    weeks: [
      { label: "Weeks 1-2", focus: "Find who you know", tasks: [
        "Run the connections search and list everyone you know there, or one step away.",
        ...toCheck.slice(0, 2).map((r) => `Read the sources for ${r.label.toLowerCase()} and note anything that changed.`),
      ].slice(0, 4) },
      { label: "Weeks 3-4", focus: "Ask for a talk", tasks: ["Ask the closest contact for a 20 minute talk about the team.", "Read three open job posts and list the skills you lack."] },
      { label: "Weeks 5-6", focus: "Start a small project", tasks: ["Pick one customer problem from the talk or the company's reports.", "Sketch the smallest useful version."] },
      { label: "Weeks 7-8", focus: "Build in the open", tasks: ["Finish a first version and show it to two people with the problem.", "Write the one-page case study."] },
      { label: "Weeks 9-10", focus: "Share the work", tasks: ["Send the case study to the people you talked to, one at a time.", "If a role that fits opens, ask your contact for a referral within three days."] },
      { label: "Weeks 11-12", focus: "Review", tasks: ["Apply to any role that fits, with the case study linked.", "Decide: extend the plan, or move to the next company on your list."] },
    ],
  };
  return { format: PLAN_FORMAT, created: today.toISOString().slice(0, 10), company: { id: company.id, name: company.name }, score: match.score, skills: clip(skills, 800), source: "template", draft };
}

export function planToMarkdown(plan) {
  const d = plan.draft;
  const out = [`# 90-day plan: ${plan.company.name}`, "", `Made ${plan.created} with Lodelock (${plan.source === "ai" ? "drafted with Claude, check it before you act" : "template"}).`, "", d.summary, ""];
  out.push("## Skill gaps", "", ...d.skill_gaps.map((g) => `- **${g.skill}.** ${g.why} ${g.how}`), "");
  out.push(`## Portfolio project: ${d.project.title}`, "", d.project.what, "", `- For you: ${d.project.serves_you}`, `- For them: ${d.project.serves_them}`, "", ...d.project.steps.map((s, i) => `${i + 1}. ${s}`), "");
  out.push("## Outreach", "", ...d.outreach.map((o) => `- **${o.who}.** ${o.why} ${o.how}`), "");
  out.push("## Questions to ask", "", ...d.questions.map((q) => `- ${q}`), "");
  out.push("## Week by week", "");
  for (const w of d.weeks) out.push(`### ${w.label}: ${w.focus}`, "", ...w.tasks.map((t) => `- [ ] ${t}`), "");
  return out.join("\n");
}
