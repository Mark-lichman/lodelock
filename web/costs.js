// Lodelock AI cost measurement, for open access phase 3. Shared by the Worker, the browser and the tests.
// A usage row holds the step, the model and the token counts of one call. It never holds text from the request or the reply.

export const STEPS = ["read", "plan", "enrich"];
export const PAYERS = ["site", "key"];

// US dollars per million tokens. The fallback models are here because a refused call can run on one of them.
// cache_write is the 5 minute cache price (1.25 times input). An unknown model uses the Opus 5.5 price.
export const PRICES = {
  "claude-opus-5-5": { input: 4, output: 20, cache_read: 0.2, cache_write: 5 },
  "claude-opus-5": { input: 5, output: 25, cache_read: 0.5, cache_write: 6.25 },
  "claude-opus-4-8": { input: 5, output: 25, cache_read: 0.5, cache_write: 6.25 },
  "claude-sonnet-5-5": { input: 2, output: 10, cache_read: 0.1, cache_write: 2.5 },
};
const DEFAULT_PRICE = PRICES["claude-opus-5-5"];

// The pass: $5 for 90 days. A typical search is 1 resume read, 3 plan drafts and 10 enrichments.
export const PASS_BUDGET = 5;
export const SEARCH_MIX = { read: 1, plan: 3, enrich: 10 };
// What one pass covers (phase 4). passCaps() and scripts/costs.mjs say when measured costs call for new numbers.
export const PASS_DAYS = 90;
export const PASS_CAPS = { read: 3, plan: 9, enrich: 30 };
// How the pages name each step to a person.
export const STEP_NAMES = { read: "resume reads", plan: "plan drafts", enrich: "company checks" };

const count = (v) => (Number.isInteger(v) && v >= 0 && v <= 10_000_000 ? v : 0);

// The usage row for one Messages API reply, or null if the reply has no usage.
export function usageOf(stepName, res) {
  const u = res?.usage;
  if (!u || !STEPS.includes(stepName)) return null;
  return {
    step: stepName,
    model: typeof res.model === "string" ? res.model.slice(0, 64) : "unknown",
    input: count(u.input_tokens),
    output: count(u.output_tokens),
    cache_read: count(u.cache_read_input_tokens),
    cache_write: count(u.cache_creation_input_tokens),
  };
}

// The problem with a usage row sent to POST /v1/usage, or null if it is fine.
export function usageError(row) {
  if (!row || typeof row !== "object" || Array.isArray(row)) return "Send one usage row.";
  if (!STEPS.includes(row.step)) return `step is one of ${STEPS.join(", ")}.`;
  if (typeof row.model !== "string" || !/^[a-z0-9.-]{1,64}$/.test(row.model)) return "model is a model id.";
  for (const k of ["input", "output", "cache_read", "cache_write"]) {
    if (!Number.isInteger(row[k] ?? 0) || (row[k] ?? 0) < 0 || (row[k] ?? 0) > 2_000_000) return `${k} is a token count.`;
  }
  const extra = Object.keys(row).filter((k) => !["step", "model", "input", "output", "cache_read", "cache_write"].includes(k));
  return extra.length ? `Unknown field: ${extra[0]}.` : null;
}

// The cost of one row in US dollars.
export function costOf(row) {
  const p = PRICES[row.model] ?? DEFAULT_PRICE;
  return ((row.input ?? 0) * p.input + (row.output ?? 0) * p.output
    + (row.cache_read ?? 0) * p.cache_read + (row.cache_write ?? 0) * p.cache_write) / 1_000_000;
}

// The value at fraction q of a sorted list, by the nearest rank.
export function percentile(sorted, q) {
  if (!sorted.length) return null;
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1))];
}

const round = (v, d = 4) => (v === null ? null : Math.round(v * 10 ** d) / 10 ** d);

// Per step: the number of calls, and the median and 90th percentile of cost and tokens.
export function summarize(rows) {
  const out = {};
  for (const step of STEPS) {
    const mine = rows.filter((r) => r.step === step);
    const pick = (f) => mine.map(f).sort((a, b) => a - b);
    const cost = pick(costOf);
    const input = pick((r) => r.input + r.cache_read + r.cache_write);
    const output = pick((r) => r.output);
    out[step] = {
      calls: mine.length,
      cost: { median: round(percentile(cost, 0.5)), p90: round(percentile(cost, 0.9)) },
      input: { median: percentile(input, 0.5), p90: percentile(input, 0.9) },
      output: { median: percentile(output, 0.5), p90: percentile(output, 0.9) },
    };
  }
  return out;
}

// Pass caps from a summary: the most whole typical searches whose 90th percentile cost fits the budget.
// A step with no calls yet uses `fallback`, the plan's estimate. Returns { searches, caps, search_cost: {median, p90} }.
export function passCaps(summary, { budget = PASS_BUDGET, mix = SEARCH_MIX, fallback = { read: 0.06, plan: 0.14, enrich: 0.11 } } = {}) {
  const at = (q) => Object.entries(mix).reduce((sum, [step, n]) => sum + n * (summary[step]?.cost?.[q] ?? fallback[step]), 0);
  const p90 = at("p90");
  const searches = Math.max(1, Math.floor(budget / p90));
  return {
    searches,
    caps: Object.fromEntries(Object.entries(mix).map(([step, n]) => [step, n * searches])),
    search_cost: { median: round(at("median")), p90: round(p90) },
    estimated: Object.keys(mix).filter((step) => !summary[step]?.calls),
  };
}
