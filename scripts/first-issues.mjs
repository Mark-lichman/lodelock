// Turns the registry's open questions into `good first issue` drafts for new contributors.
//   node scripts/first-issues.mjs            print the drafts
//   node scripts/first-issues.mjs --create   open them on GitHub with the gh CLI (skips titles that exist)
//   node scripts/first-issues.mjs --limit=8  how many to draft (default 8)
import { execFileSync } from "node:child_process";
import { loadCompanies } from "./update.mjs";

// Questions that point at one public document are the easiest start.
const EASY = /\b(read|check|confirm|find)\b/i;
// Ordering a record or reading a book costs money, so it is not a first issue.
const PAID = /^order\b|\bbook\b/i;

export function drafts(companies, limit = 8) {
  const all = [];
  for (const { company: c } of companies) {
    for (const [key, s] of Object.entries(c.signals ?? {})) {
      for (const q of s.open_questions ?? []) {
        if (PAID.test(q)) continue;
        all.push({
          title: `${c.name}: ${q.length > 70 ? `${q.slice(0, 67)}...` : q}`,
          body: [
            `**Company file:** \`registry/${c.id}.yaml\``,
            `**Signal:** \`${key}\` (status: ${s.status})`,
            "",
            `**Open question:** ${q}`,
            "",
            "**To do:** find a public source that answers it, update the signal and its sources, and set `last_reviewed`. See [CONTRIBUTING.md](https://github.com/Mark-lichman/lodelock/blob/main/CONTRIBUTING.md).",
            "",
            "If you find nothing, that is useful too: add where you looked to `searched`.",
          ].join("\n"),
          easy: EASY.test(q),
          id: c.id,
        });
      }
    }
  }
  // Easy ones first, then at most one per company so the list spreads out.
  all.sort((a, b) => Number(b.easy) - Number(a.easy));
  const per = new Map(), out = [];
  for (const d of all) {
    if (per.get(d.id)) continue;
    per.set(d.id, (per.get(d.id) ?? 0) + 1);
    out.push(d);
    if (out.length >= limit) break;
  }
  return out;
}

function main() {
  const args = process.argv.slice(2);
  const limit = Number(args.find((a) => a.startsWith("--limit="))?.slice(8) ?? 8);
  const list = drafts(loadCompanies(), limit);
  if (!args.includes("--create")) {
    for (const d of list) console.log(`- ${d.title}`);
    console.log(`\n${list.length} drafts. Run with --create to open them.`);
    return;
  }
  const existing = new Set(JSON.parse(execFileSync("gh", ["issue", "list", "--state", "all", "--limit", "500", "--json", "title"], { encoding: "utf8" })).map((i) => i.title));
  for (const d of list) {
    if (existing.has(d.title)) { console.log(`exists: ${d.title}`); continue; }
    console.log(execFileSync("gh", ["issue", "create", "--title", d.title, "--body", d.body, "--label", "good first issue"], { encoding: "utf8" }).trim());
  }
}

if (process.argv[1]?.endsWith("first-issues.mjs")) main();
