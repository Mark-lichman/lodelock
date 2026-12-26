// Checks each "Likely to hire soon" sign against the roles table, and prints how often it came before hiring.
// No AI call, so no fee. Writes nothing. See docs/fit.md#check-the-signs.
//   LODELOCK_API=https://jointlc.org/api/lodelock/v1/ node scripts/check-signs.mjs
import { postingDates, watchStart, paceSigns, signLift, HORIZON, HIRED_MIN, ENOUGH } from "./growth/lift.mjs";

async function main() {
  const api = process.env.LODELOCK_API;
  if (!api?.endsWith("/v1/")) throw new Error("Set LODELOCK_API to the API base ending in /v1/");
  const json = async (u) => (await fetch(u)).json();
  const [{ roles }, { growth }, { companies }] = await Promise.all([
    json(`${api}roles?limit=200000`), json(`${api}growth?since=2000-01-01`), json(`${api}dump`),
  ]);
  const today = new Date().toISOString().slice(0, 10);
  const start = watchStart(roles);
  const dates = postingDates(roles);
  const signs = [
    ...growth.map((g) => ({ company_id: g.company_id, kind: g.kind, date: g.date })),
    ...companies.flatMap((c) => (c.signals?.layoffs?.events ?? []).filter((e) => !e.entity).map((e) => ({ company_id: c.id, kind: "layoff", date: e.date }))),
    ...(start ? paceSigns(dates, start, today) : []),
  ];
  const { end, results } = signLift(signs, dates, { start: start ?? today, today });
  console.log(`Roles watched since ${start ?? "never"}. Signs from then to ${end} count, so each has ${HORIZON} days of roles after it.`);
  console.log(`Hired means ${HIRED_MIN}+ new roles in the ${HORIZON} days after. Base is the same rate for companies with no such sign.`);
  const pct = (x) => (x == null ? "-" : `${Math.round(x * 100)}%`);
  for (const r of results) {
    console.log(`${r.kind.padEnd(9)} n=${String(r.n).padStart(4)}  hired ${pct(r.precision).padStart(4)}  base ${pct(r.base).padStart(4)}  lift ${r.lift == null ? "-" : r.lift.toFixed(2)}${r.enough ? "" : `  (fewer than ${ENOUGH} signs: not enough yet)`}`);
  }
  if (!results.some((r) => r.n)) console.log("No sign is old enough to check yet.");
}

if (process.argv[1]?.endsWith("check-signs.mjs")) main().catch((e) => { console.error(e.message); process.exit(1); });
