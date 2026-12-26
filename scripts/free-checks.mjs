// Runs the free governance checks over every company in the database and writes the new signals.
// No AI call, so no fee. Each check fills only a signal the record does not have yet.
//   LODELOCK_API=https://jointlc.org/api/lodelock/v1/ LODELOCK_MAINTAINER_KEY=... node scripts/free-checks.mjs
//   --only=bcorp,pbc,warn   run some checks     --dry-run   print what would change, write nothing
//   --limit=50              stop after 50 companies
//   --bcorp-sitemap=FILE    B Lab's sitemap.xml, saved by hand in a browser (B Lab blocks automated reads)
// See docs/evidence.md#free-checks.
import { readFileSync } from "node:fs";
import validateCompany from "../worker/db/validate-company.js";
import { readXlsx } from "./free/xlsx.mjs";
import { USER_AGENT, BCORP_BASE, bcorpSlugs, bcorpGuesses, bcorpSignal, bcorpListed, pbcSignal, readOwnPages, caRows, txRows, blnRows, parseCsv, warnSignal, mergeWarn } from "./free/checks.mjs";

export const WARN_FILES = [
  { state: "ca", url: "https://edd.ca.gov/siteassets/files/jobs_and_training/warn/warn_report1.xlsx", title: "WARN report, July 2026 to date", publisher: "California Employment Development Department", sheet: "Detailed WARN Report" },
  ...[2024, 2025, 2026].map((y) => ({ state: "tx", url: `https://www.twc.texas.gov/sites/default/files/oei/docs/warn-act-listings-${y}-twc.xlsx`, title: `WARN Act listings ${y}`, publisher: "Texas Workforce Commission" })),
];
// Every other state: Big Local News (Stanford University) gathers each state's WARN records into one file,
// under the Apache 2.0 license. California and Texas come from the states' own files above.
export const WARN_BLN = {
  url: "https://raw.githubusercontent.com/biglocalnews/warn-github-flow/transformer/data/warn-transformer/processed/consolidated.csv",
  page: "https://github.com/biglocalnews/warn-github-flow/blob/transformer/data/warn-transformer/processed/consolidated.csv",
  title: "WARN notices from state records", publisher: "Big Local News, Stanford University", skip: ["CA", "TX"],
};
// WARN notices from the last 10 years only.
export const WARN_SINCE = (today) => `${Number(today.slice(0, 4)) - 10}${today.slice(4)}`;
export const WARN_SEARCHED = ["California EDD WARN report, July 2026 to date", "Texas Workforce Commission WARN listings, 2024 to 2026",
  "Big Local News WARN notices from about 40 other states and DC"];

const arg = (n) => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const get = (u, accept = "*/*") => fetch(u, { headers: { "User-Agent": USER_AGENT, Accept: accept }, redirect: "follow" });

// Pure: the record with the new signals, and the names of the signals added.
// found: new signals, kept only where the record has none. merged: signals that replace the record's own,
// such as a layoffs signal with WARN events added.
export function withSignals(company, found, merged = {}) {
  const signals = { ...(company.signals ?? {}) };
  const added = [];
  for (const [key, s] of Object.entries(found)) {
    if (!s) continue;
    const old = signals[key];
    if (old && old.status !== "unknown") continue;
    signals[key] = s;
    added.push(key);
  }
  for (const [key, s] of Object.entries(merged)) {
    if (!s || added.includes(key)) continue;
    signals[key] = s;
    added.push(key);
  }
  return { company: { ...company, signals }, added };
}

async function main() {
  const api = process.env.LODELOCK_API;
  const key = process.env.LODELOCK_MAINTAINER_KEY;
  const dry = process.argv.includes("--dry-run");
  const only = new Set((arg("only") ?? "bcorp,pbc,warn").split(","));
  const limit = Number(arg("limit") ?? Infinity);
  if (!api?.endsWith("/v1/")) throw new Error("Set LODELOCK_API to the API base ending in /v1/");
  if (!dry && !key) throw new Error("Set LODELOCK_MAINTAINER_KEY, or pass --dry-run");
  const today = new Date().toISOString().slice(0, 10);

  const dump = await (await get(`${api}dump`, "application/json")).json();
  const companies = dump.companies.slice(0, limit);
  console.log(`${companies.length} companies`);

  // B Lab blocks automated reads, so a person saves https://www.bcorporation.net/sitemap.xml in a browser
  // and passes --bcorp-sitemap=<file>. Without the file, the script tries to fetch it.
  let slugs = new Set();
  let pagesBlocked = false;
  if (only.has("bcorp")) {
    const file = arg("bcorp-sitemap");
    if (file) {
      slugs = bcorpSlugs(readFileSync(file, "utf8"));
      console.log(`B Lab directory (from ${file}): ${slugs.size} company pages`);
    } else {
      const r = await get("https://www.bcorporation.net/sitemap.xml", "application/xml");
      if (r.ok) slugs = bcorpSlugs(await r.text());
      console.log(r.ok ? `B Lab directory: ${slugs.size} company pages` : `B Lab directory refused automated access (HTTP ${r.status}). Save the sitemap in a browser and pass --bcorp-sitemap=<file>.`);
    }
  }
  let warn = [];
  if (only.has("warn")) {
    for (const f of WARN_FILES) {
      const bytes = new Uint8Array(await (await get(f.url)).arrayBuffer());
      const rows = readXlsx(bytes, f.sheet ? { sheet: f.sheet } : {});
      const source = { url: f.url, title: f.title, publisher: f.publisher };
      warn.push(...(f.state === "ca" ? caRows(rows, source) : txRows(rows, source)));
    }
    const bln = await get(WARN_BLN.url, "text/csv");
    if (bln.ok) warn.push(...blnRows(parseCsv(await bln.text()), { url: WARN_BLN.page, title: WARN_BLN.title, publisher: WARN_BLN.publisher }, WARN_BLN.skip));
    else console.log(`Big Local News WARN file: HTTP ${bln.status}, so only California and Texas are read`);
    // Older notices often name a different company that once used the name, such as a 1998 "Lovable Company".
    warn = warn.filter((r) => r.date >= WARN_SINCE(today));
    console.log(`WARN: ${warn.length} notices since ${WARN_SINCE(today)}`);
  }

  const tally = { b_corp: 0, legal_purpose: 0, layoffs: 0, written: 0, failed: 0 };
  for (const [i, c] of companies.entries()) {
    const found = {};
    const merged = {};
    if (only.has("warn")) {
      const w = warnSignal(c, warn, today, WARN_SEARCHED);
      const old = c.signals?.layoffs;
      // A record with no layoff evidence gets the WARN signal. A record with some gets the new notices added.
      if (!old || (old.status === "unknown" && !old.events?.length)) found.layoffs = w;
      else merged.layoffs = mergeWarn(old, w);
    }
    if (only.has("bcorp") && !(c.signals?.b_corp)) {
      const guesses = bcorpGuesses(c, slugs);
      for (const slug of guesses) {
        if (pagesBlocked) break;
        const url = `${BCORP_BASE}${slug}/`;
        try {
          const r = await get(url, "text/html");
          if (r.ok) found.b_corp = bcorpSignal(c, url, await r.text(), today);
          else if (r.status === 403) { pagesBlocked = true; console.log("B Lab blocks automated page reads, so name matches are saved as claimed"); }
        } catch {}
        await sleep(1000);
        if (found.b_corp) break;
      }
      // A page read failed: fall back to the first name match, status claimed.
      if (!found.b_corp && pagesBlocked && guesses.length) found.b_corp = bcorpListed(c, guesses[0], today);
    }
    if (only.has("pbc") && c.website && !(c.signals?.legal_purpose && c.signals.legal_purpose.status !== "unknown")) {
      found.legal_purpose = pbcSignal(c, await readOwnPages(c.website, (u, o) => fetch(u, o)), today);
    }
    const { company, added } = withSignals(c, found, merged);
    if (!added.length) continue;
    for (const k of added) tally[k]++;
    if (!validateCompany(company)) { tally.failed++; console.log(`${c.id}: fails the schema`, JSON.stringify(validateCompany.errors.slice(0, 3))); continue; }
    console.log(`${i + 1}/${companies.length} ${c.id}: ${added.join(", ")}`);
    if (dry) continue;
    const r = await fetch(`${api}companies/${encodeURIComponent(c.id)}`, {
      method: "PUT", headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({ company, reason: `free checks: ${added.join(", ")}` }),
    });
    if (r.ok) tally.written++; else { tally.failed++; console.log(`${c.id}: ${r.status} ${(await r.text()).slice(0, 200)}`); }
  }
  console.log(JSON.stringify(tally));
}

if (import.meta.url === `file:///${process.argv[1]?.replace(/\\/g, "/").replace(/^\//, "")}` || process.argv[1]?.endsWith("free-checks.mjs")) {
  main().catch((e) => { console.error(e.message); process.exit(1); });
}
