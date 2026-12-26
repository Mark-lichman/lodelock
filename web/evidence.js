// Evidence strength: source kinds, signal tiers, company depth, and the automation positions.
// Shared by the match page (browser), the Worker store and the tests. No network calls.
// The rules are in docs/design/database.md.

// How much one signal can count, by the best kind of source behind it.
export const TIER_CAP = { primary: 1, company: 1, secondary: 0.5, leader: 0.35, inferred: 0.2 };
// How much one signal can count, by its review status.
export const STATUS_FACTOR = { verified: 1, claimed: 0.5, extracted: 0.5 };
const KIND_RANK = { primary: 4, company: 3, secondary: 2, leader: 1, inferred: 0 };

export const DEPTH_LABELS = { full: "Full evidence", partial: "Partial evidence", light: "Light evidence", none: "No evidence yet" };

// Every source one signal rests on: its own, each layoff event's, and a softening statement's.
export function allSources(signal) {
  return [...(signal?.sources ?? []), ...(signal?.events ?? []).flatMap((e) => e.sources ?? []), ...(signal?.counter?.sources ?? [])];
}

// The best source kind behind one signal, or null if it has none.
export function tierOf(signal) {
  let best = null;
  for (const s of allSources(signal)) if (s?.kind in KIND_RANK && (best === null || KIND_RANK[s.kind] > KIND_RANK[best])) best = s.kind;
  return best;
}

// The confidence factor for one signal: the lower of its status factor and its tier cap.
// A signal with no sources keeps its status factor, as in 0.1.
export function confidenceOf(signal) {
  const status = STATUS_FACTOR[signal?.status] ?? 0;
  const tier = tierOf(signal);
  return tier ? Math.min(status, TIER_CAP[tier]) : status;
}

// Evidence depth for a company: full with a filing, partial with the company's own words, light otherwise.
export function depthOf(company) {
  const tiers = Object.values(company?.signals ?? {}).map(tierOf).filter(Boolean);
  if (tiers.includes("primary")) return "full";
  if (tiers.includes("company")) return "partial";
  return tiers.length ? "light" : "none";
}

// automation_stance: which tags push each place toward helping people, and which toward replacing them.
export const AUTOMATION = {
  product: {
    helps: ["augments_workers", "human_in_loop"],
    replaces: ["replaces_roles", "sells_headcount_cuts"],
    none: ["no_worker_impact"],
  },
  inside: {
    helps: ["retrains_staff"],
    replaces: ["ai_hiring_freeze", "ai_layoffs", "replaces_contractors", "ai_first_policy"],
    none: [],
  },
};

// The roles automation_stance can name as helped or replaced. Matches the schema.
export const ROLES = ["customer_support", "sales_development", "recruiting", "data_entry", "bookkeeping", "writing",
  "translation", "design", "software_engineering", "qa_testing", "paralegal", "clinical_documentation", "call_center",
  "driving", "warehouse", "other"];

// founder_mission tags. The first five bear on protection and count toward the score. The last five are shown only.
export const FOUNDER_TAGS = ["states_purpose", "long_term_intent", "people_commitment", "customer_funded", "exit_focus",
  "founder_values", "values_trace", "world_mission", "bold_goal", "growth_culture"];

export const POSITION_LABELS = { augments: "Makes work easier", mixed: "Mixed", replaces: "Replaces people", none: "Does not touch jobs" };

// The position of one place ("product" or "inside"): augments, mixed, replaces, none, or null with no tags.
export function positionOf(place, tags = []) {
  const rules = AUTOMATION[place];
  const helps = tags.some((t) => rules.helps.includes(t));
  const replaces = tags.some((t) => rules.replaces.includes(t));
  if (helps && replaces) return "mixed";
  if (replaces) return "replaces";
  if (helps) return "augments";
  if (tags.some((t) => rules.none.includes(t))) return "none";
  return null;
}

// How many inside tags point at replacing the company's own staff.
export const insideReplaceCount = (tags = []) => tags.filter((t) => AUTOMATION.inside.replaces.includes(t)).length;

// Plain labels for the tags and roles the company page shows.
export const TAG_LABELS = {
  states_purpose: "States why the company exists",
  long_term_intent: "Plans for the long term or to stay independent",
  people_commitment: "Commits to how it treats its people",
  customer_funded: "Funded by customers, not investors",
  exit_focus: "Talks about a sale or an IPO as a goal",
  founder_values: "Founder states personal values",
  values_trace: "Ties those values to how the company works",
  world_mission: "Names a change in the world it works toward",
  bold_goal: "Names a large, specific goal",
  growth_culture: "Commits to its people's growth",
  augments_workers: "Product helps workers do their jobs",
  human_in_loop: "A person approves the product's work",
  replaces_roles: "Product replaces workers",
  sells_headcount_cuts: "Sells the product as a way to cut staff",
  no_worker_impact: "Product does not touch anyone's job",
  retrains_staff: "Retrains its own staff for new work",
  ai_hiring_freeze: "Hires only where AI cannot do the work",
  ai_layoffs: "Laid off staff and named AI as the reason",
  replaces_contractors: "Replaces contractors with AI",
  ai_first_policy: "AI-first policy for its own staff",
};

export const ROLE_LABELS = {
  customer_support: "Customer support", sales_development: "Sales development", recruiting: "Recruiting",
  data_entry: "Data entry", bookkeeping: "Bookkeeping", writing: "Writing", translation: "Translation", design: "Design",
  software_engineering: "Software engineering", qa_testing: "QA testing", paralegal: "Paralegal work",
  clinical_documentation: "Clinical notes", call_center: "Call center", driving: "Driving", warehouse: "Warehouse work", other: "Other work",
};
