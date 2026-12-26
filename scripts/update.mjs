// Weekly evidence update. Checks SEC EDGAR, the B Lab directory and state WARN notices for news
// since each company's last review, and marks signals whose sources are over a year old.
// It never changes a claim. It writes leads for a person to check.
//
//   node scripts/update.mjs                 check everything, write the report and stale marks
//   node scripts/update.mjs --dry-run       print the report, change no files
//   node scripts/update.mjs --only=etsy     check one company
//
// Env: SEC_USER_AGENT, a name and contact email for the SEC (EDGAR is skipped without it).
//      LODELOCK_API and LODELOCK_WRITE_KEY: read companies from the database API and write stale
//      marks through it, instead of the YAML files. The nightly dump then brings the marks to git.
// Output: docs/updates/<date>.md when there is anything to report. Exit code 0 either way.
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { checkEdgar } from "./update/edgar.mjs";
import { checkBLab } from "./update/blab.mjs";
import { checkWarn } from "./update/warn.mjs";
import { staleChanges, applyStale } from "./update/stale.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

export function loadCompanies(dir = join(root, "registry")) {
  return readdirSync(dir).filter((f) => f.endsWith(".yaml")).sort().map((f) => {
    const text = readFileSync(join(dir, f), "utf8");
    return { file: join(dir, f), text, company: parse(text) };
  });
}

// Companies from the database dump, in the same shape loadCompanies() returns, without files.
export async function loadCompaniesFromApi(api, { fetch }) {
  const res = await fetch(new URL("dump", api.endsWith("/") ? api : api + "/"));
  if (!res.ok) throw new Error(`dump: HTTP ${res.status}`);
  const { companies } = await res.json();
  return companies.map((company) => ({ file: null, text: null, company }));
}

// Send each stale mark or clear to the API. Returns the number of signals changed.
export async function writeStaleToApi(results, api, key, { fetch }) {
  let changed = 0;
  const base = api.endsWith("/") ? api : api + "/";
  for (const r of results) {
    for (const ch of r.stale) {
      const res = await fetch(new URL(`companies/${encodeURIComponent(r.company.id)}/signals/${encodeURIComponent(ch.key)}`, base), {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
        body: JSON.stringify({ stale_since: ch.action === "mark" ? ch.date : null, reason: `weekly stale check: newest source ${ch.newest}` }),
      });
      if (!res.ok) throw new Error(`stale ${r.company.id}.${ch.key}: HTTP ${res.status}`);
      if ((await res.json()).changed) changed++;
    }
  }
  return changed;
}

// Runs every check. `fetch` is passed in so tests run offline.
export async function runUpdate(entries, { fetch, userAgent, today = new Date(), delayMs = 150 }) {
  const companies = entries.map((e) => e.company);
  const results = new Map(companies.map((c) => [c.id, { company: c, leads: [], notes: [], stale: [] }]));
  const guard = async (id, label, fn) => {
    try { return await fn(); } catch (err) { results.get(id).notes.push(`${label} failed: ${err.message}`); return null; }
  };
  for (const c of companies) {
    const r = results.get(c.id);
    const e = await guard(c.id, "EDGAR", () => checkEdgar(c, { fetch, userAgent }));
    if (e) { r.leads.push(...e.leads); r.notes.push(...e.notes); }
    const b = await guard(c.id, "B Lab", () => checkBLab(c, { fetch }));
    if (b) { r.leads.push(...b.leads); r.notes.push(...b.notes); }
    r.stale = staleChanges(c, today);
    if (delayMs && (c.identifiers?.sec_cik || c.identifiers?.b_lab_slug)) await pause(delayMs);
  }
  try {
    const w = await checkWarn(companies, { fetch });
    for (const [id, l] of w.leads) results.get(id).leads.push(...l);
    if (w.notes.length) for (const r of results.values()) r.notes.push(...w.notes.map((n) => `WARN: ${n}`));
  } catch (err) {
    for (const r of results.values()) r.notes.push(`WARN failed: ${err.message}`);
  }
  return [...results.values()];
}

export function renderReport(results, today) {
  const date = today.toISOString().slice(0, 10);
  const withNews = results.filter((r) => r.leads.length || r.stale.length);
  const notes = [...new Set(results.flatMap((r) => r.notes.map((n) => `${r.company.name}: ${n}`)))];
  const out = [`# Evidence update, ${date}`, ""];
  out.push(withNews.length
    ? `${withNews.length} of ${results.length} companies have something to check. A lead is a filing or notice since the company's last review. It is not a finding: read the source, then update the company file and its \`last_reviewed\` date.`
    : `Nothing new for ${results.length} companies.`, "");
  for (const r of withNews) {
    out.push(`## ${r.company.name}`, "", `File: \`registry/${r.company.id}.yaml\`, last reviewed ${r.company.last_reviewed}.`, "");
    for (const l of r.leads) out.push(`- ${l.date ? `${l.date}: ` : ""}[${l.title}](${l.url}). Check: ${l.signals.map((s) => `\`${s}\``).join(", ")}.`);
    for (const s of r.stale) {
      out.push(s.action === "mark"
        ? `- \`${s.key}\` is stale: its newest source was read on ${s.newest}. This update marks it \`stale_since: ${s.date}\`.`
        : `- \`${s.key}\` was rechecked on ${s.newest}, so this update removes its stale mark.`);
    }
    out.push("");
  }
  if (notes.length) out.push("## Notes", "", ...notes.map((n) => `- ${n}`), "");
  return out.join("\n");
}

async function main() {
  const args = process.argv.slice(2);
  const dry = args.includes("--dry-run");
  const only = args.find((a) => a.startsWith("--only="))?.slice(7);
  const today = new Date();
  const api = process.env.LODELOCK_API;
  const key = process.env.LODELOCK_WRITE_KEY;
  if (api && !key) throw new Error("LODELOCK_API needs LODELOCK_WRITE_KEY");
  let entries = api ? await loadCompaniesFromApi(api, { fetch: globalThis.fetch }) : loadCompanies();
  if (only) entries = entries.filter((e) => e.company.id === only);
  const results = await runUpdate(entries, { fetch: globalThis.fetch, userAgent: process.env.SEC_USER_AGENT, today });
  const report = renderReport(results, today);
  const news = results.some((r) => r.leads.length || r.stale.length);
  if (dry) { console.log(report); return; }
  if (api) {
    console.log(`stale marks sent to the database: ${await writeStaleToApi(results, api, key, { fetch: globalThis.fetch })}`);
  } else {
    for (const r of results) {
      if (!r.stale.length) continue;
      const e = entries.find((x) => x.company.id === r.company.id);
      writeFileSync(e.file, applyStale(e.text, r.stale));
    }
  }
  if (news) {
    mkdirSync(join(root, "docs", "updates"), { recursive: true });
    const path = join(root, "docs", "updates", `${today.toISOString().slice(0, 10)}.md`);
    writeFileSync(path, report);
    console.log(`wrote ${path}`);
  } else {
    console.log("nothing new");
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
