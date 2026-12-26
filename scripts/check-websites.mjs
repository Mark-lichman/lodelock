// Checks every company's website against the website its job board names, and fixes the ones it trusts.
// No AI call, so no fee. Reads public board pages, 4 at a time.
//   LODELOCK_API=https://jointlc.org/api/lodelock/v1/ node scripts/check-websites.mjs             report only
//   LODELOCK_API=... LODELOCK_MAINTAINER_KEY=... node scripts/check-websites.mjs --apply        save the fixes
//   --out=FILE   write every verdict as JSON     --only=unreviewed   skip reviewed companies
// See docs/evidence.md#website-check.
import { writeFileSync } from "node:fs";
import validateCompany from "../worker/db/validate-company.js";
import { USER_AGENT, boardUrl, boardSite, judge, pickFix } from "./websites/check.mjs";

const arg = (n) => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3);

async function main() {
  const api = process.env.LODELOCK_API;
  const key = process.env.LODELOCK_MAINTAINER_KEY;
  const apply = process.argv.includes("--apply");
  if (!api?.endsWith("/v1/")) throw new Error("Set LODELOCK_API to the API base ending in /v1/");
  if (apply && !key) throw new Error("--apply needs LODELOCK_MAINTAINER_KEY");
  const json = async (u) => (await fetch(u)).json();
  const [{ companies }, { boards }] = await Promise.all([json(`${api}dump`), json(`${api}boards`)]);
  const byId = new Map(companies.map((c) => [c.id, c]));
  const rows = boards.filter((b) => byId.has(b.company_id) && boardUrl(b.ats, b.board))
    .filter((b) => arg("only") !== "unreviewed" || byId.get(b.company_id).review === "unreviewed")
    .map((b) => ({ ...b, website: byId.get(b.company_id).website ?? null }));

  // Two at a time with a short pause, because the boards slow down a fast reader. A board that refuses gets one
  // more try after 5 seconds, so a refusal is never read as "the board names no website".
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const read = async (r) => {
    for (const wait of [0, 5000]) {
      await sleep(wait);
      try {
        const res = await fetch(boardUrl(r.ats, r.board), { headers: { "User-Agent": USER_AGENT } });
        if (res.ok) return { site: boardSite(r.ats, await res.text()), read: true };
      } catch {}
    }
    return { site: null, read: false };
  };
  const out = [];
  let i = 0;
  const worker = async () => {
    while (i < rows.length) {
      const r = rows[i++];
      const { site, read: ok } = await read(r);
      out.push({ ...r, board_site: site, ...(ok ? judge(r, site) : { verdict: "board did not answer", trust: false }) });
      await sleep(250);
    }
  };
  await Promise.all([1, 2].map(worker));

  const tally = {};
  for (const o of out) tally[o.verdict] = (tally[o.verdict] ?? 0) + 1;
  // One fix per company, from all of its boards.
  const fixes = new Map();
  for (const id of new Set(out.map((o) => o.company_id))) {
    const fix = pickFix(out.filter((o) => o.company_id === id));
    if (fix) fixes.set(id, fix);
  }
  for (const o of fixes.values()) console.log(`${o.company_id}: ${byId.get(o.company_id).website ?? "none"} -> ${o.website} (${o.why})`);
  for (const o of out.filter((x) => !x.trust && (x.verdict === "mismatch" || x.verdict === "missing"))) console.log(`left: ${o.company_id} (${o.why}: ${o.board_site})`);
  if (arg("out")) writeFileSync(arg("out"), JSON.stringify(out, null, 1));

  let written = 0, failed = 0;
  if (apply) {
    for (const o of fixes.values()) {
      const company = { ...byId.get(o.company_id), website: o.website };
      if (!validateCompany(company)) { failed++; continue; }
      const r = await fetch(`${api}companies/${encodeURIComponent(o.company_id)}`, {
        method: "PUT", headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
        body: JSON.stringify({ company, reason: `website: the ${o.ats} board names ${o.website}` }),
      });
      r.ok ? written++ : failed++;
    }
  }
  console.log(JSON.stringify({ ...tally, fixes: fixes.size, written, failed }));
}

if (process.argv[1]?.endsWith("check-websites.mjs")) main().catch((e) => { console.error(e.message); process.exit(1); });
