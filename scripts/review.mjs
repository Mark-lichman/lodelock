// The review backlog: companies the scout added that no maintainer has checked yet.
//   node scripts/review.mjs list                          the unreviewed companies, oldest first, with what each has
//   node scripts/review.mjs show <id>                     one company: its record and the evidence waiting for review
//   node scripts/review.mjs approve <id> --reason="..."   mark it reviewed (needs LODELOCK_MAINTAINER_KEY)
// Needs LODELOCK_API, for example https://jointlc.org/api/lodelock/v1/. See docs/launch.md#clear-the-review-backlog.
// approve changes only the review state and last_reviewed. Fix the record first with a PUT if it needs a fix.
import { pathToFileURL } from "node:url";

const today = () => new Date().toISOString().slice(0, 10);

// One line per unreviewed company, for a person to scan.
export function backlogLines(companies) {
  return companies.map((c) => {
    const sigs = Object.entries(c.signals ?? {}).filter(([, s]) => s.status !== "unknown").map(([k]) => k);
    return `${c.id.padEnd(28)} ${String(c.country).padEnd(3)} ${String(c.depth).padEnd(8)} ${c.website ?? "(no website)"}  ${sigs.length ? sigs.join(", ") : "no evidence yet"}`;
  });
}

// The record a maintainer PUTs to approve: the same record, reviewed today.
export function approved(company, on = today()) {
  return { ...company, review: "reviewed", last_reviewed: on };
}

export async function run(args, { api, key, fetchFn = fetch, log = console.log }) {
  if (!api || !/^https?:\/\/.+\/v1\/$/.test(api)) throw new Error("Set LODELOCK_API to the API base, ending in /v1/.");
  const get = async (path) => {
    const r = await fetchFn(new URL(path, api));
    const data = await r.json();
    if (!r.ok) throw new Error(data.error || `HTTP ${r.status}`);
    return data;
  };
  const [cmd, id] = args;
  if (cmd === "list") {
    const { companies } = await get("companies?review=unreviewed");
    log(companies.length ? backlogLines(companies).join("\n") : "The backlog is empty.");
    return companies.length;
  }
  if (cmd === "show" && id) {
    const data = await get(`companies/${encodeURIComponent(id)}`);
    log(JSON.stringify({ review: data.review, depth: data.depth, company: data.company, candidates: data.candidates }, null, 2));
    return data;
  }
  if (cmd === "approve" && id) {
    const reason = args.find((a) => a.startsWith("--reason="))?.slice(9);
    if (!reason) throw new Error('Give a reason, such as --reason="checked the website and the board".');
    if (!key) throw new Error("Set LODELOCK_MAINTAINER_KEY.");
    const data = await get(`companies/${encodeURIComponent(id)}`);
    if (data.review !== "unreviewed") { log(`${id} is already ${data.review}.`); return false; }
    // Intake sets XX (unknown) when the sender gives no country. A maintainer sets the real one with a PUT first.
    if (data.company.country === "XX") throw new Error(`${id} has no country yet (XX). Fix the record with a PUT, then approve it.`);
    const r = await fetchFn(new URL(`companies/${encodeURIComponent(id)}`, api), {
      method: "PUT", headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({ company: approved(data.company), reason }),
    });
    const out = await r.json();
    if (!r.ok) throw new Error(`${out.error || `HTTP ${r.status}`}${out.details ? ` ${JSON.stringify(out.details)}` : ""}`);
    log(`${id} is reviewed.`);
    return true;
  }
  throw new Error("Use: list | show <id> | approve <id> --reason=\"...\"");
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  run(process.argv.slice(2), { api: process.env.LODELOCK_API, key: process.env.LODELOCK_MAINTAINER_KEY })
    .catch((e) => { console.error(e.message); process.exit(1); });
}
