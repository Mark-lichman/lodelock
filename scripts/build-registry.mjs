// Writes web/registry.json from registry/*.yaml, for the match page.
//   node scripts/build-registry.mjs           write the file
//   node scripts/build-registry.mjs --check   exit 1 if the file is out of date (CI)
import { readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { depthOf } from "../web/evidence.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "web", "registry.json");

const pickSource = (s) => ({
  ...(s.url ? { url: s.url } : {}),
  title: s.title,
  publisher: s.publisher,
  kind: s.kind,
  ...(s.published ? { published: s.published } : {}),
  ...(s.quote ? { quote: s.quote } : {}),
  ...(s.speaker ? { speaker: s.speaker } : {}),
  ...(s.derived_from ? { derived_from: s.derived_from } : {}),
});
const pickPlace = (p) => ({ tags: p.tags ?? [], ...(p.helps ? { helps: p.helps } : {}), ...(p.replaces ? { replaces: p.replaces } : {}) });

// Sorted by id, as the database sorts them. File names sort differently: "assured-health.yaml" is before "assured.yaml".
export function loadDocs(dir = join(root, "registry")) {
  return readdirSync(dir).filter((f) => f.endsWith(".yaml")).map((f) => parse(readFileSync(join(dir, f), "utf8")))
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

// The match page's registry.json, from company records (YAML files or the database dump).
export function buildRegistry(docs = loadDocs()) {
  const companies = docs.map((c) => {
    const signals = {};
    for (const [key, s] of Object.entries(c.signals ?? {})) {
      signals[key] = {
        status: s.status,
        ...(s.stale_since ? { stale_since: s.stale_since } : {}),
        ...(s.value ? { value: s.value } : {}),
        ...(s.tags ? { tags: s.tags } : {}),
        ...(s.summary ? { summary: s.summary } : {}),
        sources: (s.sources ?? []).map(pickSource),
        ...(s.events ? { events: s.events.map((e) => ({ ...e, sources: e.sources.map(pickSource) })) } : {}),
        ...(s.product ? { product: pickPlace(s.product) } : {}),
        ...(s.inside ? { inside: pickPlace(s.inside) } : {}),
        ...(s.searched?.length ? { searched: s.searched } : {}),
        ...(s.counter ? { counter: { summary: s.counter.summary, sources: (s.counter.sources ?? []).map(pickSource) } } : {}),
      };
    }
    const record = { ...c, signals };
    return {
      id: c.id,
      name: c.name,
      country: c.country,
      ...(c.website ? { website: c.website } : {}),
      ...(c.mission_statement ? { mission: c.mission_statement.text } : {}),
      in_incorruptible: c.in_incorruptible?.named === true,
      last_reviewed: c.last_reviewed,
      ...(c.review === "unreviewed" ? { review: "unreviewed" } : {}),
      depth: depthOf(record),
      signals,
    };
  });
  return JSON.stringify({ format: "lodelock-registry/1", companies }, null, 1) + "\n";
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const json = buildRegistry();
  if (process.argv.includes("--check")) {
    const same = existsSync(out) && readFileSync(out, "utf8").replace(/\r\n/g, "\n") === json;
    console.log(same ? "web/registry.json is up to date" : "web/registry.json is out of date: run npm run build");
    process.exit(same ? 0 : 1);
  }
  writeFileSync(out, json);
  console.log(`wrote web/registry.json (${JSON.parse(json).companies.length} companies)`);
}
