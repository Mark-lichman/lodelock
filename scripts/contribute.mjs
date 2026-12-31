// Send registry data to the one shared Lodelock registry, from any copy: a fork, a clone or an agent.
// It never writes a local or private registry. Every submission waits, unreviewed, for a maintainer.
//
//   npm run contribute -- evidence --company <id> --signal <signal> --url <https link> --quote "<exact words>" [--note "..."] [--via agent]
//   npm run contribute -- company --name "<name>" --website <https link> [--why "..."] [--sources "..."]
//   npm run contribute -- correction --company <id> --wrong "..." --source "<https link>"
//
// Add --dry-run to print the request and send nothing. No key is needed or read.
// LODELOCK_UPSTREAM changes the API base for a local test only, for example http://localhost:8831/api/lodelock/v1/.
import { fileURLToPath } from "node:url";
import { REPO, UPSTREAM_API, VIA } from "../web/upstream.js";
import { SIGNALS } from "../web/mission.js";

const COMMANDS = ["evidence", "company", "correction"];

// Pure: "--key value" pairs and bare "--flag" words into an object.
export function parseArgs(argv) {
  const [command, ...rest] = argv;
  const opts = {};
  for (let i = 0; i < rest.length; i++) {
    const m = /^--([\w-]+)$/.exec(rest[i]);
    if (!m) throw new Error(`Unexpected word: ${rest[i]}`);
    const next = rest[i + 1];
    if (next === undefined || next.startsWith("--")) opts[m[1]] = true;
    else { opts[m[1]] = next; i++; }
  }
  return { command, opts };
}

const need = (opts, keys) => {
  const missing = keys.filter((k) => typeof opts[k] !== "string" || !opts[k].trim());
  if (missing.length) throw new Error(`Give ${missing.map((k) => `--${k}`).join(", ")}.`);
};

// Pure: the request for one evidence submission. The Worker checks it again.
export function evidenceRequest(opts, api = UPSTREAM_API) {
  need(opts, ["company", "signal", "url", "quote"]);
  const via = typeof opts.via === "string" ? opts.via : "script";
  if (!SIGNALS.includes(opts.signal)) throw new Error(`Pick --signal from: ${SIGNALS.join(", ")}.`);
  if (!VIA.includes(via)) throw new Error(`Pick --via from: ${VIA.join(", ")}.`);
  if (!/^https:\/\/\S+$/.test(opts.url)) throw new Error("Give an https link in --url.");
  const body = { company: opts.company, signal: opts.signal, url: opts.url, quote: opts.quote, via };
  if (typeof opts.note === "string") body.note = opts.note;
  return { url: new URL("evidence", api).href, init: { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } };
}

// Pure: a link to an upstream issue form, filled in. A person reads it and presses Submit.
export function issueUrl(command, opts) {
  if (command === "company") {
    need(opts, ["name", "website"]);
    const q = new URLSearchParams({ template: "add-company.yml", title: `Add company: ${opts.name}`, company: opts.name, website: opts.website });
    if (typeof opts.why === "string") q.set("why", opts.why);
    if (typeof opts.sources === "string") q.set("sources", opts.sources);
    return `${REPO}/issues/new?${q}`;
  }
  need(opts, ["company", "wrong", "source"]);
  const q = new URLSearchParams({ template: "correction.yml", title: `Correction: ${opts.company}`, company: opts.company, wrong: opts.wrong, source: opts.source });
  return `${REPO}/issues/new?${q}`;
}

export async function main(argv, { env = process.env, fetchFn = fetch, log = console.log } = {}) {
  const { command, opts } = parseArgs(argv);
  if (!COMMANDS.includes(command)) throw new Error(`Pick a command: ${COMMANDS.join(", ")}.`);
  if (command !== "evidence") {
    log(`Open this link, check the form, then press Submit:\n${issueUrl(command, opts)}`);
    return;
  }
  const api = env.LODELOCK_UPSTREAM || UPSTREAM_API;
  if (api !== UPSTREAM_API) log(`Test mode: sending to ${api}, not the shared registry.`);
  const req = evidenceRequest(opts, api);
  if (opts["dry-run"]) { log(`POST ${req.url}\n${req.init.body}`); return; }
  const res = await fetchFn(req.url, req.init);
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out.error || `The registry answered ${res.status}.`);
  log(`Sent. Submission ${out.id} waits for a maintainer review.`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main(process.argv.slice(2)).catch((e) => { console.error(e.message); process.exit(1); });
}
