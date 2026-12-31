// Lodelock match step: ranks registry companies against a mission file and keeps the evidence
// behind every rank. Runs in the browser (ES module) and in Node (tests). No network calls.
import { SIGNALS } from "./mission.js";
import { confidenceOf, depthOf, positionOf, insideReplaceCount, POSITION_LABELS } from "./evidence.js";

export const SIGNAL_LABELS = {
  legal_purpose: "Legal purpose",
  b_corp: "B Corp",
  ownership: "Ownership",
  mission_guardian: "Mission guardian",
  founder_control: "Founder control",
  governance_fortress: "Takeover defenses",
  mission_drive: "Mission drive",
  market_pressure: "Investor pressure",
  layoffs: "Layoffs",
  capital_allocation: "Use of profits",
  customer_outcomes: "Customer record",
  director_oath: "Director's oath",
  founder_mission: "Founder mission",
  automation_stance: "People and automation",
};

// Points for each fit. A signal with no evidence scores 0 but still counts in the maximum,
// so a company that publishes less ranks lower.
export const FIT_POINTS = { meets: 2, partial: 1, neutral: 0, concern: -1, against: -2 };
export const FIT_LABELS = { meets: "Fits", partial: "Partly fits", neutral: "Neutral", concern: "Concern", against: "Does not fit", none: "No evidence" };
// The 12 governance signals from 0.1. "Publishes too little to check" counts only these.
const CORE = SIGNALS.slice(0, 12);
const YEARS_BACK = 3;
const BIG_LAYOFF = 0.1;

export const DEALBREAKER_LABELS = {
  big_layoff_3y: "Cut 10% or more of its staff in the last 3 years",
  regulator_penalty_3y: "Paid a regulator penalty in the last 3 years",
  activist_on_board: "Has an activist investor on its board",
  too_little_public: "Publishes too little to check",
};

export function cutoffDate(today) {
  const d = new Date(today);
  d.setUTCFullYear(d.getUTCFullYear() - YEARS_BACK);
  return d.toISOString().slice(0, 10);
}

const has = (tags, t) => Array.isArray(tags) && tags.includes(t);
const first = (tags) => (Array.isArray(tags) ? tags[0] : undefined);

// Fit of one tagged signal. Returns { fit, reason }.
export function fitTags(key, tags, mission) {
  const stance = mission.stances?.[key];
  switch (key) {
    case "legal_purpose":
      if (has(tags, "benefit_corp")) return { fit: stance === "want" ? "meets" : "partial", reason: "Its charter names a public purpose" };
      if (has(tags, "nonprofit")) return { fit: stance === "want" ? "meets" : "partial", reason: "A nonprofit owns or runs it" };
      return { fit: stance === "want" ? "against" : "neutral", reason: "No public purpose in its charter" };
    case "b_corp":
      if (has(tags, "certified")) return { fit: stance === "want" ? "meets" : "partial", reason: "Certified B Corp" };
      if (has(tags, "former")) return { fit: stance === "want" ? "against" : "concern", reason: "Gave up its B Corp certification" };
      return { fit: "neutral", reason: "Not a B Corp" };
    case "ownership": {
      const { prefer = [], avoid = [] } = mission.ownership ?? {};
      const top = first(tags);
      if (avoid.includes(top)) return { fit: "against", reason: `Controlled by an owner type you are wary of (${top})` };
      if (prefer.includes(top)) return { fit: "meets", reason: `Controlled by an owner type you trust (${top})` };
      if (tags.some((t) => prefer.includes(t))) return { fit: "partial", reason: "An owner type you trust holds a stake, but not control" };
      if (tags.some((t) => avoid.includes(t))) return { fit: "concern", reason: "An owner type you are wary of holds a stake" };
      return { fit: "neutral", reason: `Owner type: ${tags.join(", ")}` };
    }
    case "mission_guardian":
      if (has(tags, "present")) return { fit: stance === "want" ? "meets" : "partial", reason: "A guardian with real power protects the mission" };
      if (has(tags, "weak") || has(tags, "disputed")) return { fit: "partial", reason: has(tags, "disputed") ? "A guardian exists, but its power is in dispute" : "A guardian exists, but its power is limited" };
      return { fit: stance === "want" ? "against" : "neutral", reason: "No mission guardian" };
    case "founder_control":
      if (has(tags, "control")) return { fit: stance === "want" ? "meets" : stance === "avoid" ? "against" : "neutral", reason: "Founders hold voting control" };
      if (has(tags, "leads")) return { fit: stance === "want" ? "partial" : "neutral", reason: "Founders or their family lead, without voting control" };
      return { fit: stance === "avoid" ? "meets" : "neutral", reason: "No founder control" };
    case "governance_fortress":
      if (has(tags, "strong")) return { fit: stance === "want" ? "meets" : "partial", reason: "Strong defenses against a hostile sale" };
      if (has(tags, "some")) return { fit: "partial", reason: "Some defenses against a hostile sale" };
      return { fit: stance === "want" ? "against" : "neutral", reason: "Few defenses against a hostile sale" };
    case "mission_drive":
      if (has(tags, "present")) return { fit: stance === "want" ? "meets" : "partial", reason: "It earns money only by serving its mission" };
      return { fit: stance === "want" ? "against" : "neutral", reason: "Its profits do not depend on its mission" };
    case "market_pressure": {
      // An activist on the board means high pressure, even without a level tag.
      const level = ["low", "medium", "high"].find((l) => has(tags, l)) ?? "high";
      const activist = has(tags, "activist_on_board") ? ", with an activist investor on the board" : "";
      const reason = { low: "Little short-term investor pressure", medium: "Some investor pressure, held back by a controlling owner", high: "Exposed to short-term investor pressure" }[level] + activist;
      if (stance === "low") return { fit: { low: "meets", medium: "partial", high: "against" }[level], reason };
      if (stance === "some") return { fit: { low: "partial", medium: "meets", high: "partial" }[level], reason };
      return { fit: "neutral", reason };
    }
    case "capital_allocation": {
      const use = ["reinvest", "balanced", "returns"].find((l) => has(tags, l));
      const reason = { reinvest: "Puts most profit back into the business or its mission", balanced: "Reinvests and pays some profit to owners", returns: "Returns large amounts to shareholders through buybacks or dividends" }[use];
      if (stance === "reinvest") return { fit: { reinvest: "meets", balanced: "partial", returns: "against" }[use], reason };
      if (stance === "balance") return { fit: { reinvest: "meets", balanced: "meets", returns: "partial" }[use], reason };
      return { fit: "neutral", reason };
    }
    case "customer_outcomes":
      if (has(tags, "penalty")) return { fit: "concern", reason: "At least one fine or settlement on record" };
      if (has(tags, "warning")) return { fit: "concern", reason: "At least one regulator warning on record" };
      if (has(tags, "recall")) return { fit: "neutral", reason: "Product recalls on record, no fines found" };
      return { fit: "meets", reason: "No regulator action found" };
    case "director_oath":
      if (has(tags, "present")) return { fit: stance === "want" ? "meets" : "partial", reason: "Directors take a public oath to the mission" };
      return { fit: "neutral", reason: "No director's oath" };
    case "founder_mission": {
      // Only protection tags score. Completeness tags show on the company page.
      const protect = ["states_purpose", "long_term_intent", "people_commitment", "customer_funded"].filter((t) => has(tags, t)).length;
      if (has(tags, "exit_focus")) {
        const cares = (mission.weights?.market_pressure ?? 1) >= 2;
        return { fit: cares ? "against" : "concern", reason: "The founder talks mostly about a sale or a fast exit" };
      }
      if (protect >= 3) return { fit: "meets", reason: `The founder commits to the mission in ${protect} of 4 ways` };
      if (protect >= 1) return { fit: "partial", reason: `The founder commits to the mission in ${protect} of 4 ways` };
      return { fit: "neutral", reason: "The founder states no commitment that protects the mission" };
    }
    default:
      return { fit: "neutral", reason: "" };
  }
}

// Layoffs come from events, not tags.
export function fitLayoffs(signal, mission, today) {
  const cutoff = cutoffDate(today);
  // Layoffs at a related entity (e.g. a parent foundation) are shown but not scored.
  const recent = (signal.events ?? []).filter((e) => e.date >= cutoff && !e.entity);
  const stance = mission.stances?.layoffs;
  if (!recent.length) {
    const reason = signal.events?.length ? `No layoffs found since ${cutoff}` : "No layoffs found";
    return { fit: "meets", reason, recent };
  }
  const shares = recent.map((e) => e.share).filter((s) => typeof s === "number");
  const max = shares.length ? Math.max(...shares) : null;
  const unknownSize = max == null || shares.length < recent.length;
  const sizes = max == null ? "size not known" : `largest known ${Math.round(max * 1000) / 10}% of staff${unknownSize ? ", some sizes not known" : ""}`;
  const reason = `${recent.length} layoff${recent.length > 1 ? "s" : ""} since ${cutoff}, ${sizes}`;
  if (stance === "avoid") return { fit: !unknownSize && max < 0.02 ? "partial" : "against", reason, recent };
  if (stance === "limit") return { fit: max != null && max >= BIG_LAYOFF ? "against" : "partial", reason, recent };
  if (stance === "accept") return { fit: max != null && max >= BIG_LAYOFF ? "partial" : "neutral", reason, recent };
  return { fit: max != null && max >= BIG_LAYOFF ? "concern" : "neutral", reason, recent };
}

// automation_stance has two places, product and inside, so it reads them, not a single tag list.
export function fitAutomation(signal, mission) {
  const stance = mission.stances?.automation_stance;
  const product = positionOf("product", signal.product?.tags);
  const inside = positionOf("inside", signal.inside?.tags);
  const insideCount = insideReplaceCount(signal.inside?.tags);
  const reason = [product && `Product: ${POSITION_LABELS[product].toLowerCase()}`, inside && `Its own staff: ${POSITION_LABELS[inside].toLowerCase()}`].filter(Boolean).join(". ");
  const fits = [];
  if (inside === "replaces" || inside === "mixed") {
    const strong = insideCount >= 2 && (stance === "avoid" || (mission.weights?.layoffs ?? 1) >= 2);
    fits.push(strong ? "against" : "concern");
  }
  if (product === "replaces" || product === "mixed") fits.push(stance === "avoid" ? "against" : stance === "accept_hitl" ? "concern" : "neutral");
  if (!fits.length) {
    const good = inside === "augments" || product === "augments";
    fits.push(good && stance !== "no_view" ? "meets" : "neutral");
  }
  // The worst place decides the fit.
  const fit = fits.sort((a, b) => FIT_POINTS[a] - FIT_POINTS[b])[0];
  return { fit, reason: reason || "No stated aim about people's jobs" };
}

// A stale signal (newest source over a year old) counts half.
const STALE_FACTOR = 0.5;

// One row per signal, with the evidence attached.
export function rowsFor(company, mission, today) {
  return SIGNALS.map((key) => {
    const row = rowFor(company, mission, today, key);
    return row.signal?.stale_since ? { ...row, confidence: row.confidence * STALE_FACTOR } : row;
  });
}

function rowFor(company, mission, today, key) {
  {
    const weight = mission.weights?.[key] ?? 1;
    const s = company.signals?.[key];
    const base = { key, label: SIGNAL_LABELS[key], weight, signal: s ?? null };
    if (!s) return { ...base, fit: "none", reason: "Nobody has checked this yet", confidence: 0 };
    if (key === "layoffs") {
      // A search that found nothing is weak evidence of no layoffs.
      const confidence = s.status === "unknown" ? 0.5 : confidenceOf(s);
      return { ...base, ...fitLayoffs(s, mission, today), confidence };
    }
    if (key === "automation_stance") {
      if (s.status === "unknown" || (!s.product && !s.inside)) return { ...base, fit: "none", reason: "Not found", confidence: 0 };
      return { ...base, ...fitAutomation(s, mission), confidence: confidenceOf(s) };
    }
    if (s.status === "unknown" || !s.tags?.length) return { ...base, fit: "none", reason: `${s.value ?? "Not found"}`, confidence: 0 };
    return { ...base, ...fitTags(key, s.tags, mission), confidence: confidenceOf(s) };
  }
}

export function dealbreakersFor(company, rows, mission, today) {
  const wanted = mission.dealbreakers ?? [];
  const cutoff = cutoffDate(today);
  const hits = [];
  const layoffs = rows.find((r) => r.key === "layoffs");
  if (wanted.includes("big_layoff_3y")) {
    // Name the most recent big layoff.
    const big = (layoffs?.recent ?? []).filter((e) => typeof e.share === "number" && e.share >= BIG_LAYOFF).sort((a, b) => b.date.localeCompare(a.date))[0];
    if (big) hits.push({ id: "big_layoff_3y", reason: `Cut about ${Math.round(big.share * 1000) / 10}% of staff on ${big.date}` });
  }
  if (wanted.includes("regulator_penalty_3y")) {
    const co = company.signals?.customer_outcomes;
    const recent = has(co?.tags, "penalty") && (co.sources ?? []).find((s) => s.published && s.published >= cutoff);
    if (recent) hits.push({ id: "regulator_penalty_3y", reason: `${recent.publisher}, ${recent.published}` });
  }
  if (wanted.includes("activist_on_board") && has(company.signals?.market_pressure?.tags, "activist_on_board")) {
    hits.push({ id: "activist_on_board", reason: company.signals.market_pressure.value });
  }
  if (wanted.includes("too_little_public")) {
    // Only a signal someone looked for and did not find counts. A signal nobody has checked says nothing about the company.
    const core = rows.filter((r) => r.signal && CORE.includes(r.key));
    const known = core.filter((r) => r.confidence > 0).length;
    const missing = core.length - known;
    if (missing >= CORE.length / 2) hits.push({ id: "too_little_public", reason: `No public evidence found for ${missing} of ${CORE.length} governance signals` });
  }
  return hits;
}

// The score from -100 to 100. factor scales mission weights of 1 and 2 (a short search). Weight 3 never drops.
function scoreOf(rows, factor) {
  let points = 0, max = 0;
  for (const r of rows) {
    if (!r.weight) continue;
    const w = r.weight >= 3 ? r.weight : r.weight * factor;
    max += w * FIT_POINTS.meets;
    if (r.fit !== "none") points += w * FIT_POINTS[r.fit] * r.confidence;
  }
  return max ? Math.round((points / max) * 100) : 0;
}

// options.factor: the search length factor (see web/fit.js). With a factor below 1, fullScore keeps the score at full weights.
export function matchCompany(company, mission, today = new Date(), { factor = 1 } = {}) {
  const rows = rowsFor(company, mission, today);
  const score = scoreOf(rows, factor);
  const fullScore = factor < 1 ? scoreOf(rows, 1) : score;
  const evidence = rows.filter((r) => r.confidence > 0).length;
  const dealbreakers = dealbreakersFor(company, rows, mission, today);
  rows.sort((a, b) => b.weight - a.weight || FIT_POINTS[b.fit === "none" ? "neutral" : b.fit] - FIT_POINTS[a.fit === "none" ? "neutral" : a.fit]);
  return { id: company.id, name: company.name, country: company.country, website: company.website ?? null, in_incorruptible: !!company.in_incorruptible, last_reviewed: company.last_reviewed, review: company.review ?? "reviewed", depth: company.depth ?? depthOf(company), score, fullScore, evidence, rows, dealbreakers };
}

// Ranked list, ruled-out list, and the companies nobody has checked yet. Ties break on evidence, then name.
export function matchAll(mission, registry, today = new Date(), options = {}) {
  const every = registry.companies.map((c) => matchCompany(c, mission, today, options));
  // A company with no evidence yet, such as a fresh intake, has no score: it goes to the unchecked list, by name.
  const all = every.filter((m) => m.depth !== "none");
  const order = (a, b) => b.score - a.score || b.evidence - a.evidence || a.name.localeCompare(b.name);
  return {
    ranked: all.filter((m) => !m.dealbreakers.length).sort(order),
    ruledOut: all.filter((m) => m.dealbreakers.length).sort(order),
    unchecked: every.filter((m) => m.depth === "none").sort((a, b) => a.name.localeCompare(b.name)),
  };
}

// The two or three lines a card shows before it opens.
export function highlights(match) {
  const weighted = match.rows.filter((r) => r.weight >= 2 && r.fit !== "none");
  const good = weighted.filter((r) => r.fit === "meets").slice(0, 2);
  const bad = weighted.filter((r) => r.fit === "against" || r.fit === "concern").slice(0, 2);
  return { good, bad };
}
