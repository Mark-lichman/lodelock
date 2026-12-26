// Writes seed SQL that loads company records into the D1 database.
//   node scripts/import-registry.mjs                       from registry/*.yaml to worker/db/seed.sql
//   node scripts/import-registry.mjs --dump=dump.json      from a nightly dump file instead
//   node scripts/import-registry.mjs --out=path.sql        another output path
// Then: cd worker && npx wrangler d1 execute lodelock --remote --file db/seed.sql
// Every record must pass schema/company.schema.json. The script stops at the first one that fails.
import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import validateCompany from "../worker/db/validate-company.js";
import { companyStatements, toSql } from "../worker/db/store.js";
import { loadDocs } from "./build-registry.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

export function seedSql(docs, { writer = "import", at = new Date().toISOString() } = {}) {
  const stmts = [];
  for (const doc of docs) {
    if (!validateCompany(doc)) throw new Error(`${doc?.id ?? "a record"} fails the schema: ${JSON.stringify(validateCompany.errors.slice(0, 3))}`);
    stmts.push(...companyStatements(doc, { writer, at, reason: "import" }));
  }
  return toSql(stmts);
}

export function docsFromDump(text) {
  const dump = JSON.parse(text);
  if (dump.format !== "lodelock-dump/1" || !Array.isArray(dump.companies)) throw new Error("not a lodelock-dump/1 file");
  return dump.companies;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
  const dump = arg("dump");
  const docs = dump ? docsFromDump(readFileSync(dump, "utf8")) : loadDocs();
  const out = arg("out") ?? join(root, "worker", "db", "seed.sql");
  writeFileSync(out, seedSql(docs));
  console.log(`wrote ${out} (${docs.length} companies)`);
}
