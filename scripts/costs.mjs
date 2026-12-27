// Prints what each AI step costs, from GET /v1/usage, and the search pass caps those costs allow.
// No AI call, so no fee. Writes nothing. See docs/plan-open-access.md#phase-3-measure-real-costs.
//   LODELOCK_API=https://jointlc.org/api/lodelock/v1/ node scripts/costs.mjs [days]
import { PASS_BUDGET, SEARCH_MIX } from "../web/costs.js";

const usd = (v) => (v === null || v === undefined ? "n/a" : `$${v.toFixed(3)}`);

async function main() {
  const api = process.env.LODELOCK_API;
  if (!api?.endsWith("/v1/")) throw new Error("Set LODELOCK_API to the API base ending in /v1/");
  const days = Number.parseInt(process.argv[2] || "90", 10) || 90;
  const r = await fetch(`${api}usage?days=${days}`);
  if (!r.ok) throw new Error(`GET usage answered ${r.status}`);
  const out = await r.json();
  console.log(`AI calls in the last ${out.days} days: ${out.calls}\n`);
  console.log("| Step | Calls (site, key) | Median cost | 90th pct cost | Median tokens in, out | Cap |");
  console.log("|---|---|---|---|---|---|");
  for (const [step, s] of Object.entries(out.steps)) {
    console.log(`| ${step} | ${s.calls} (${out.site[step].calls}, ${out.key[step].calls}) | ${usd(s.cost.median)} | ${usd(s.cost.p90)} | `
      + `${s.input.median ?? "n/a"}, ${s.output.median ?? "n/a"} | ${out.pass.caps[step]} |`);
  }
  const mix = Object.entries(SEARCH_MIX).map(([k, n]) => `${n} ${k}`).join(", ");
  console.log(`\nA typical search (${mix}): ${usd(out.pass.search_cost.median)} median, ${usd(out.pass.search_cost.p90)} at the 90th percentile.`);
  console.log(`A $${PASS_BUDGET} pass covers ${out.pass.searches} such searches at the 90th percentile.`);
  if (out.pass.estimated.length) console.log(`No calls yet for ${out.pass.estimated.join(", ")}: those use the plan's estimates.`);
}

main().catch((e) => { console.error(e.message); process.exit(1); });
