// Finds fund raises (SEC Form D) and federal contracts (USAspending.gov) for every company, and saves them as
// growth signals. No AI call, so no fee. See docs/fit.md#likely-to-hire-soon.
//   LODELOCK_API=https://jointlc.org/api/lodelock/v1/ SEC_USER_AGENT="Name contact@example.org" node scripts/growth-signals.mjs
//   ... LODELOCK_MAINTAINER_KEY=... node scripts/growth-signals.mjs --apply      save them
//   --since=YYYY-MM-DD   default 12 months ago     --only=id1,id2   these companies only     --out=FILE   write all as JSON
// The SEC refuses a client with no contact in its User-Agent, so without SEC_USER_AGENT the script skips Form D.
import { writeFileSync } from "node:fs";
import { formDSearchUrl, formDFilings, formDDocUrl, formDAmount, formDEvent, contractRequest, contractEvents, CONTRACT_URL } from "./growth/sources.mjs";

const arg = (n) => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const api = process.env.LODELOCK_API;
  const key = process.env.LODELOCK_MAINTAINER_KEY;
  const ua = process.env.SEC_USER_AGENT;
  const apply = process.argv.includes("--apply");
  if (!api?.endsWith("/v1/")) throw new Error("Set LODELOCK_API to the API base ending in /v1/");
  if (apply && !key) throw new Error("--apply needs LODELOCK_MAINTAINER_KEY");
  const since = arg("since") ?? new Date(Date.now() - 365 * 86400000).toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(since)) throw new Error("--since must be YYYY-MM-DD");
  if (!ua) console.log("SEC_USER_AGENT is not set, so Form D is skipped. Set it to a name and a contact email.");

  const only = arg("only")?.split(",");
  const { companies } = await (await fetch(`${api}dump`)).json();
  const list = companies.filter((c) => !only || only.includes(c.id));

  // One retry after 5 seconds, so a busy answer is never read as "no record".
  const getJson = async (url, init) => {
    for (const wait of [0, 5000]) {
      await sleep(wait);
      try {
        const r = await fetch(url, init);
        if (r.ok) return await r.json();
        if (r.status === 403) throw new Error(`${new URL(url).host} refused the request (403)`);
      } catch (e) { if (/refused/.test(e.message)) throw e; }
    }
    return null;
  };
  const secHeaders = { "User-Agent": ua, Accept: "application/json" };

  const found = [];
  let missed = 0;
  for (const c of list) {
    const events = [];
    if (ua) {
      const search = await getJson(formDSearchUrl(c.name, since), { headers: secHeaders });
      if (!search) missed++;
      for (const f of formDFilings(search, c.name)) {
        await sleep(150);
        const doc = await fetch(formDDocUrl(f.cik, f.adsh), { headers: { "User-Agent": ua } }).catch(() => null);
        events.push(formDEvent(f, doc?.ok ? formDAmount(await doc.text()) : null));
      }
      await sleep(150);
    }
    const answer = await getJson(CONTRACT_URL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(contractRequest(c.name, since)) });
    if (!answer) missed++;
    events.push(...contractEvents(answer, c.name, since));
    await sleep(200);
    if (events.length) {
      found.push({ company_id: c.id, events });
      for (const e of events) console.log(`${c.id}: ${e.kind} ${e.date} ${e.amount ?? "?"} ${e.match === "name_only" ? "(name only) " : ""}${e.title}`);
    }
  }
  if (arg("out")) writeFileSync(arg("out"), JSON.stringify(found, null, 1));

  let written = 0, failed = 0;
  if (apply) {
    for (const f of found) {
      const r = await fetch(`${api}companies/${encodeURIComponent(f.company_id)}/growth`, {
        method: "PUT", headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
        body: JSON.stringify({ events: f.events.slice(0, 50), reason: "growth-signals: SEC Form D and USAspending.gov" }),
      });
      r.ok ? (written += f.events.length) : failed++;
    }
  }
  const count = (k) => found.reduce((n, f) => n + f.events.filter((e) => e.kind === k).length, 0);
  console.log(JSON.stringify({ companies: list.length, with_signals: found.length, raises: count("raise"), contracts: count("contract"), no_answer: missed, written, failed }));
}

if (process.argv[1]?.endsWith("growth-signals.mjs")) main().catch((e) => { console.error(e.message); process.exit(1); });
