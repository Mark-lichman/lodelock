// Validates every company file in registry/ against schema/company.schema.json,
// then applies the rules JSON Schema cannot express. Exit code 1 on any error.
//
//   node scripts/validate.mjs            check registry/
//   node scripts/validate.mjs <dir>      check another folder (tests use this)

import { readFileSync, readdirSync } from "node:fs";
import { basename, join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { parse } from "yaml";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const STALE_DAYS = 365;

export function loadValidator() {
  const schema = JSON.parse(readFileSync(join(root, "schema", "company.schema.json"), "utf8"));
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  addFormats(ajv);
  return ajv.compile(schema);
}

// Rules beyond the schema. Returns { errors, warnings } as arrays of strings.
export function checkRules(company, fileId, today = new Date()) {
  const errors = [];
  const warnings = [];
  const todayIso = today.toISOString().slice(0, 10);

  if (company.id !== fileId) errors.push(`id "${company.id}" does not match the file name "${fileId}"`);

  // No date may sit in the future.
  walk(company, "", (path, key, value) => {
    if (["accessed", "published", "last_reviewed", "date"].includes(key) && typeof value === "string" && value > todayIso) {
      errors.push(`${path} is in the future (${value})`);
    }
  });

  // verified needs a source a contributor can read first-hand: primary, company or leader.
  const signals = company.signals ?? {};
  for (const [name, signal] of Object.entries(signals)) {
    if (signal.status === "verified" && Array.isArray(signal.sources) && !hasFirstHand(signal.sources)) {
      errors.push(`signals.${name} is verified but cites no primary, company or leader source`);
    }
  }
  for (const [i, event] of (signals.layoffs?.events ?? []).entries()) {
    if (event.status === "verified" && !hasFirstHand(event.sources)) {
      errors.push(`signals.layoffs.events[${i}] is verified but cites no primary or company source`);
    }
  }

  const ageDays = (today - new Date(company.last_reviewed)) / 86_400_000;
  if (ageDays > STALE_DAYS) warnings.push(`last_reviewed is ${Math.floor(ageDays)} days old, review it again`);

  return { errors, warnings };
}

function hasFirstHand(sources) {
  return sources.some((s) => s.kind === "primary" || s.kind === "company" || s.kind === "leader");
}

function walk(node, path, visit) {
  if (Array.isArray(node)) node.forEach((v, i) => walk(v, `${path}[${i}]`, visit));
  else if (node && typeof node === "object") {
    for (const [k, v] of Object.entries(node)) {
      const p = path ? `${path}.${k}` : k;
      visit(p, k, v);
      walk(v, p, visit);
    }
  }
}

export function validateDir(dir, today = new Date()) {
  const validate = loadValidator();
  const results = [];
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".yaml")).sort()) {
    const fileId = basename(file, ".yaml");
    // The yaml parser keeps dates as strings, which is what the schema expects.
    const company = parse(readFileSync(join(dir, file), "utf8"));
    const errors = [];
    if (!validate(company)) {
      for (const e of validate.errors) errors.push(`${e.instancePath || "/"} ${e.message}`);
    }
    const rules = company && typeof company === "object" ? checkRules(company, fileId, today) : { errors: [], warnings: [] };
    results.push({ file, errors: [...errors, ...rules.errors], warnings: rules.warnings });
  }
  return results;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const dir = process.argv[2] ?? join(root, "registry");
  const results = validateDir(dir);
  let failed = 0;
  for (const r of results) {
    if (r.errors.length) failed++;
    console.log(`${r.errors.length ? "FAIL" : "ok  "} ${r.file}`);
    for (const e of r.errors) console.log(`     error: ${e}`);
    for (const w of r.warnings) console.log(`     warning: ${w}`);
  }
  console.log(`${results.length} files, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
