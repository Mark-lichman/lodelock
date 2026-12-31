// The one shared registry: every copy sends data upstream. No network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseArgs, evidenceRequest, issueUrl, main } from "../scripts/contribute.mjs";
import { REPO, UPSTREAM_API, VIA } from "../web/upstream.js";
import { REPO as REGISTRIES_REPO } from "../web/registries.js";

const good = { company: "small-co", signal: "layoffs", url: "https://news.example/story", quote: "Small Co cut two jobs in March." };

test("the upstream address has one home", () => {
  assert.equal(REGISTRIES_REPO, REPO, "registries.js reads the repo from upstream.js");
  assert.match(UPSTREAM_API, /^https:\/\/.+\/api\/lodelock\/v1\/$/);
  assert.ok(!VIA.includes("maintainer"), "via names a client, never a role");
});

test("parseArgs reads pairs and bare flags", () => {
  assert.deepEqual(parseArgs(["evidence", "--company", "a", "--dry-run"]), { command: "evidence", opts: { company: "a", "dry-run": true } });
  assert.throws(() => parseArgs(["evidence", "loose"]), /Unexpected word/);
});

test("an evidence request goes to the shared registry, marked as a script, with no key", () => {
  const req = evidenceRequest(good);
  assert.equal(req.url, `${UPSTREAM_API}evidence`);
  assert.equal(JSON.parse(req.init.body).via, "script");
  assert.equal(req.init.headers.Authorization, undefined);
  assert.equal(JSON.parse(evidenceRequest({ ...good, via: "agent" }).init.body).via, "agent");
});

test("an evidence request refuses bad input before it sends", () => {
  assert.throws(() => evidenceRequest({ ...good, quote: undefined }), /--quote/);
  assert.throws(() => evidenceRequest({ ...good, signal: "vibes" }), /--signal/);
  assert.throws(() => evidenceRequest({ ...good, via: "maintainer" }), /--via/);
  assert.throws(() => evidenceRequest({ ...good, url: "http://news.example" }), /https/);
});

test("company and correction commands fill in an upstream issue form", () => {
  const add = new URL(issueUrl("company", { name: "Acme Co", website: "https://acme.example" }));
  assert.equal(`${add.origin}${add.pathname}`, `${REPO}/issues/new`);
  assert.equal(add.searchParams.get("template"), "add-company.yml");
  assert.equal(add.searchParams.get("website"), "https://acme.example");
  const fix = new URL(issueUrl("correction", { company: "acme", wrong: "The founder left.", source: "https://acme.example/news" }));
  assert.equal(fix.searchParams.get("template"), "correction.yml");
  assert.throws(() => issueUrl("correction", { company: "acme" }), /--wrong/);
});

test("main sends one evidence row and says it waits for review", async () => {
  const sent = [];
  const lines = [];
  const fetchFn = async (url, init) => { sent.push({ url, init }); return new Response(JSON.stringify({ ok: true, id: "sub:small-co:1" }), { status: 201 }); };
  const argv = ["evidence", ...Object.entries(good).flatMap(([k, v]) => [`--${k}`, v])];
  await main(argv, { env: {}, fetchFn, log: (l) => lines.push(l) });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].url, `${UPSTREAM_API}evidence`);
  assert.match(lines.at(-1), /waits for a maintainer review/);
});

test("main names a test endpoint and sends nothing on a dry run", async () => {
  const lines = [];
  const fetchFn = async () => assert.fail("a dry run sends nothing");
  const argv = ["evidence", ...Object.entries(good).flatMap(([k, v]) => [`--${k}`, v]), "--dry-run"];
  await main(argv, { env: { LODELOCK_UPSTREAM: "http://localhost:8831/api/lodelock/v1/" }, fetchFn, log: (l) => lines.push(l) });
  assert.match(lines[0], /Test mode/);
  assert.match(lines[1], /^POST http:\/\/localhost:8831/);
});

test("AGENTS.md points agents at the shared registry and the contribute script", () => {
  const doc = readFileSync(new URL("../AGENTS.md", import.meta.url), "utf8");
  assert.ok(doc.includes(UPSTREAM_API), "AGENTS.md names the upstream API");
  assert.ok(doc.includes(REPO), "AGENTS.md names the upstream repo");
  assert.match(doc, /npm run contribute/);
  assert.match(readFileSync(new URL("../CLAUDE.md", import.meta.url), "utf8"), /AGENTS\.md/);
});
