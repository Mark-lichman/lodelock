// Nightly: pull the database dump and write it to git, so every change shows in history.
//   node scripts/pull-dump.mjs                 needs LODELOCK_API, for example https://jointlc.org/api/lodelock/v1/
//   node scripts/pull-dump.mjs --file=d.json   use a dump file instead of the API
// Writes registry/<id>.yaml only for records whose content changed, so hand formatting stays on the rest.
// Removes the file of a company the dump no longer has (hidden after a removal request).
// Also writes dump/companies.json, the CC BY 4.0 copy for the release.
import { readFileSync, readdirSync, writeFileSync, unlinkSync, existsSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { parse, stringify } from "yaml";
import validateCompany from "../worker/db/validate-company.js";
import { docsFromDump } from "./import-registry.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

export const toYaml = (doc) => stringify(doc, { lineWidth: 100, minContentWidth: 40 });

// Plans the file writes for one dump against a registry folder. Pure apart from reading the folder.
export function planWrites(companies, dir) {
  for (const c of companies) {
    if (!validateCompany(c)) throw new Error(`${c?.id ?? "a record"} fails the schema`);
    if (!/^[a-z0-9-]+$/.test(c.id)) throw new Error(`bad id: ${c.id}`);
  }
  const existing = readdirSync(dir).filter((f) => f.endsWith(".yaml"));
  // A dump that drops most companies is a broken dump, not a set of removals.
  if (existing.length && companies.length < existing.length / 2) throw new Error(`the dump has ${companies.length} companies and git has ${existing.length}: stopping`);
  const write = [];
  for (const c of companies) {
    const file = `${c.id}.yaml`;
    const old = existing.includes(file) ? parse(readFileSync(join(dir, file), "utf8")) : null;
    if (!isDeepStrictEqual(old, c)) write.push({ file, text: toYaml(c) });
  }
  const ids = new Set(companies.map((c) => `${c.id}.yaml`));
  const remove = existing.filter((f) => !ids.has(f));
  return { write, remove };
}

async function main() {
  const file = process.argv.find((a) => a.startsWith("--file="))?.slice(7);
  let text;
  if (file) text = readFileSync(file, "utf8");
  else {
    const api = process.env.LODELOCK_API;
    if (!api) throw new Error("set LODELOCK_API or pass --file=");
    const res = await fetch(new URL("dump", api.endsWith("/") ? api : api + "/"));
    if (!res.ok) throw new Error(`dump: HTTP ${res.status}`);
    text = await res.text();
  }
  const companies = docsFromDump(text);
  const dir = join(root, "registry");
  const { write, remove } = planWrites(companies, dir);
  for (const w of write) writeFileSync(join(dir, w.file), w.text);
  for (const f of remove) unlinkSync(join(dir, f));
  mkdirSync(join(root, "dump"), { recursive: true });
  writeFileSync(join(root, "dump", "companies.json"), JSON.stringify({ format: "lodelock-dump/1", license: "CC-BY-4.0", companies }, null, 1) + "\n");
  console.log(`changed ${write.length}, removed ${remove.length}, total ${companies.length}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch((e) => { console.error(e.message); process.exit(1); });
