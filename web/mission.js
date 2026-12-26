// Lodelock mission step: the governance values questions, the /sit/ map reader,
// and the mission file builder. Runs in the browser (as an ES module) and in Node (tests).
// Nothing here talks to a network.

export const MISSION_FORMAT = "lodelock-mission/1";

// The registry signals, in the order docs/signals.md lists them: the twelve 0.1 governance signals,
// then founder_mission and automation_stance.
export const SIGNALS = [
  "legal_purpose", "b_corp", "ownership", "mission_guardian", "founder_control", "governance_fortress",
  "mission_drive", "market_pressure", "layoffs", "capital_allocation", "customer_outcomes", "director_oath",
  "founder_mission", "automation_stance",
];

export const OWNERS = [
  { id: "foundation", label: "A foundation or purpose trust" },
  { id: "employees", label: "Its employees" },
  { id: "cooperative", label: "Its customers, as a co-op" },
  { id: "founders", label: "Its founders" },
  { id: "family", label: "A family" },
  { id: "public", label: "Public shareholders" },
  { id: "venture", label: "Venture investors" },
];

// Each option sets weights (0 ignore, 1 note, 2 matters, 3 matters a lot) and stances
// (which way a signal should point). Later questions overwrite earlier ones for the same key.
export const QUESTIONS = [
  {
    id: "hard_year",
    prompt: "If the company has a hard year, what do you expect it to do?",
    kind: "one",
    options: [
      { id: "keep_everyone", label: "Keep everyone and take the hit", weights: { layoffs: 3 }, stances: { layoffs: "avoid" } },
      { id: "small_fair_cuts", label: "Small, fair cuts are OK", weights: { layoffs: 2 }, stances: { layoffs: "limit" } },
      { id: "part_of_business", label: "Layoffs are part of business", weights: { layoffs: 1 }, stances: { layoffs: "accept" } },
    ],
  },
  {
    id: "owners_trust",
    prompt: "Which owners do you trust to protect a mission?",
    help: "Pick any that fit.",
    kind: "many",
    options: OWNERS.map((o) => ({ id: o.id, label: o.label })),
  },
  {
    id: "owners_avoid",
    prompt: "Which owners make you wary?",
    help: "Pick any that fit, or none.",
    kind: "many",
    options: [...OWNERS.map((o) => ({ id: o.id, label: o.label })), { id: "none", label: "None of them", exclusive: true }],
  },
  {
    id: "investor_pull",
    prompt: "How much should outside investors shape the company?",
    kind: "one",
    options: [
      { id: "as_little", label: "As little as possible", weights: { market_pressure: 3, governance_fortress: 2 }, stances: { market_pressure: "low", governance_fortress: "want" } },
      { id: "some", label: "Some pressure keeps a company honest", weights: { market_pressure: 1, governance_fortress: 1 }, stances: { market_pressure: "some" } },
      { id: "no_view", label: "I have no view", weights: { market_pressure: 0, governance_fortress: 0 } },
    ],
  },
  {
    id: "mission_lock",
    prompt: "Should the law protect the mission, or are good leaders enough?",
    kind: "one",
    options: [
      {
        id: "law", label: "The law: a charter, a trust or a guardian",
        weights: { legal_purpose: 3, mission_guardian: 3, b_corp: 2, director_oath: 1 },
        stances: { legal_purpose: "want", mission_guardian: "want", b_corp: "want", director_oath: "want" },
      },
      {
        id: "leaders", label: "Good leaders are enough",
        weights: { legal_purpose: 1, mission_guardian: 1, b_corp: 1, director_oath: 0 },
      },
      {
        id: "unsure", label: "I am not sure yet",
        weights: { legal_purpose: 2, mission_guardian: 2, b_corp: 1, director_oath: 1 },
        stances: { legal_purpose: "want", mission_guardian: "want" },
      },
    ],
  },
  {
    id: "founder_votes",
    prompt: "A founder who holds most of the votes is...",
    kind: "one",
    options: [
      { id: "guard", label: "A guard for the mission", weights: { founder_control: 2 }, stances: { founder_control: "want" } },
      { id: "risk", label: "A risk if they change their mind", weights: { founder_control: 2 }, stances: { founder_control: "avoid" } },
      { id: "depends", label: "It depends on the founder", weights: { founder_control: 1 } },
    ],
  },
  {
    id: "business_model",
    prompt: "Should the company earn money only when its customers do well?",
    kind: "one",
    options: [
      { id: "must", label: "Yes, that is a must", weights: { mission_drive: 3 }, stances: { mission_drive: "want" } },
      { id: "nice", label: "It is a plus", weights: { mission_drive: 2 }, stances: { mission_drive: "want" } },
      { id: "no_matter", label: "It does not matter to me", weights: { mission_drive: 0 } },
    ],
  },
  {
    id: "profits",
    prompt: "When the company makes a profit, what should it do with it?",
    kind: "one",
    options: [
      { id: "reinvest", label: "Put it back into people and product", weights: { capital_allocation: 3 }, stances: { capital_allocation: "reinvest" } },
      { id: "balance", label: "Reinvest most, return some to owners", weights: { capital_allocation: 1 }, stances: { capital_allocation: "balance" } },
      { id: "no_view", label: "I have no view", weights: { capital_allocation: 0 } },
    ],
  },
  {
    id: "customer_record",
    prompt: "How much does the company's record with customers and regulators matter?",
    kind: "one",
    options: [
      { id: "a_lot", label: "A lot", weights: { customer_outcomes: 3 } },
      { id: "some", label: "Some", weights: { customer_outcomes: 2 } },
      { id: "little", label: "Not much", weights: { customer_outcomes: 1 } },
    ],
  },
  {
    id: "founder_words",
    prompt: "How much do you trust a founder's own words?",
    help: "Small companies often have no filings, only what the founders write. Lodelock always counts founder words for less than a legal record.",
    kind: "one",
    options: [
      { id: "some", label: "Some: count them, but less than legal records", weights: { founder_mission: 2 } },
      { id: "a_lot", label: "A lot: they matter to me as much as a charter", weights: { founder_mission: 3 } },
      { id: "not_at_all", label: "Not at all: show me only filings", weights: { founder_mission: 0 } },
    ],
  },
  {
    id: "automation",
    prompt: "How do you feel about a company that replaces people's jobs with AI, its own staff or its customers' staff?",
    kind: "one",
    options: [
      { id: "avoid", label: "I want to avoid it", weights: { automation_stance: 3 }, stances: { automation_stance: "avoid" } },
      { id: "accept_hitl", label: "It is OK if people keep the final call", weights: { automation_stance: 2 }, stances: { automation_stance: "accept_hitl" } },
      { id: "no_view", label: "I have no view", weights: { automation_stance: 1 }, stances: { automation_stance: "no_view" } },
    ],
  },
  {
    id: "dealbreakers",
    prompt: "Rule a company out if it...",
    help: "Pick any that fit, or none.",
    kind: "many",
    options: [
      { id: "big_layoff_3y", label: "Cut 10% or more of its staff in the last 3 years" },
      { id: "regulator_penalty_3y", label: "Paid a regulator penalty in the last 3 years" },
      { id: "activist_on_board", label: "Has an activist investor on its board" },
      { id: "too_little_public", label: "Publishes too little to check" },
      { id: "none", label: "None of these", exclusive: true },
    ],
  },
];

// Default weight for a signal nobody asked about: note it, do not rank on it.
const DEFAULT_WEIGHT = 1;

// Read the state that jointlc.org/sit/ keeps in localStorage under "tlc_sit".
// Returns { persona, roles } or null. Accepts the raw string or a parsed object.
export function readSitMap(raw) {
  let state = raw;
  if (typeof raw === "string") {
    try { state = JSON.parse(raw); } catch { return null; }
  }
  const read = state && typeof state === "object" ? state.read : null;
  if (!read || !Array.isArray(read.roles) || !read.roles.length) return null;
  const roles = read.roles
    .filter((r) => r && typeof r.title === "string" && r.title.trim())
    .map((r) => ({
      title: clip(r.title, 120),
      buyer: clip(r.buyer, 300),
      problem: clip(r.problem, 300),
      offer: clip(r.offer, 300),
      circles: Array.isArray(r.circles) ? r.circles.filter((c) => ["love", "good", "needs", "paid"].includes(c)) : [],
    }));
  if (!roles.length) return null;
  return { persona: clip(read.persona, 300) || null, roles };
}

function clip(v, max) {
  return String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
}

// Pick or unpick an option. Returns the new list of picked ids for that question.
export function toggle(question, picked, optionId) {
  const opt = question.options.find((o) => o.id === optionId);
  if (!opt) return picked;
  if (question.kind === "one") return [optionId];
  if (picked.includes(optionId)) return picked.filter((id) => id !== optionId);
  if (opt.exclusive) return [optionId];
  const exclusive = new Set(question.options.filter((o) => o.exclusive).map((o) => o.id));
  return [...picked.filter((id) => !exclusive.has(id)), optionId];
}

export function isAnswered(question, picked) {
  return Array.isArray(picked) && picked.length > 0 && picked.every((id) => question.options.some((o) => o.id === id));
}

// Turn the answers into weights, stances, ownership preferences and dealbreakers.
export function scoreAnswers(answers) {
  const weights = Object.fromEntries(SIGNALS.map((s) => [s, DEFAULT_WEIGHT]));
  const stances = {};
  for (const q of QUESTIONS) {
    for (const id of answers[q.id] ?? []) {
      const opt = q.options.find((o) => o.id === id);
      Object.assign(weights, opt?.weights ?? {});
      Object.assign(stances, opt?.stances ?? {});
    }
  }
  const prefer = (answers.owners_trust ?? []).filter((id) => OWNERS.some((o) => o.id === id));
  const avoid = (answers.owners_avoid ?? []).filter((id) => OWNERS.some((o) => o.id === id) && !prefer.includes(id));
  if (prefer.length || avoid.length) weights.ownership = 3;
  const dealbreakers = (answers.dealbreakers ?? []).filter((id) => id !== "none");
  return { weights, stances, ownership: { prefer, avoid }, dealbreakers };
}

// Build the mission file. map is readSitMap's result or null.
// chosen is a list of role indexes from map.roles. own holds the person's own words.
export function buildMission({ map = null, chosen = [], own = {}, answers = {}, today = new Date() }) {
  const roles = map ? chosen.filter((i) => map.roles[i]).map((i) => map.roles[i]) : [];
  const words = {};
  for (const k of ["work", "people", "problem"]) {
    const v = clip(own[k], 400);
    if (v) words[k] = v;
  }
  const picked = {};
  for (const q of QUESTIONS) if (isAnswered(q, answers[q.id])) picked[q.id] = [...answers[q.id]];
  return {
    format: MISSION_FORMAT,
    created: today.toISOString().slice(0, 10),
    source: roles.length ? "sit" : "own",
    persona: map?.persona ?? null,
    roles,
    own_words: words,
    answers: picked,
    ...scoreAnswers(picked),
  };
}

// Plain-words summary lines for the review screen.
export function describe(mission) {
  const label = (q, id) => QUESTIONS.find((x) => x.id === q)?.options.find((o) => o.id === id)?.label;
  const lines = [];
  for (const q of QUESTIONS) {
    const ids = mission.answers[q.id];
    if (!ids?.length) continue;
    lines.push({ question: q.prompt, answer: ids.map((id) => label(q.id, id)).join(", ") });
  }
  return lines;
}

// Sample /sit/ state for local testing: open the page with ?demo=sit.
export const DEMO_SIT = {
  read: {
    persona: "You make messy systems legible for the people who have to run them.",
    roles: [
      { title: "Fractional data lead for clinics", buyer: "Operations heads at independent primary care clinics", problem: "Their reports disagree and nobody trusts the numbers.", offer: "A three-month cleanup and one dashboard the staff believe.", circles: ["love", "good", "needs", "paid"] },
      { title: "Incident review coach for small SRE teams", buyer: "Engineering managers at 20 to 80 person startups", problem: "Postmortems turn into blame and nothing changes.", offer: "A blameless review practice the team runs on its own.", circles: ["good", "needs", "paid"] },
      { title: "Plain-language docs for health APIs", buyer: "Developer relations leads at health data companies", problem: "Partners give up on the integration halfway.", offer: "Rewritten guides and samples that a new partner can finish in a day.", circles: ["love", "good", "needs"] },
    ],
  },
};
