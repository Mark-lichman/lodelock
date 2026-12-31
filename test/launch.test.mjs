import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { parse } from "yaml";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const pages = readdirSync(new URL("../web/", import.meta.url)).filter((f) => f.endsWith(".html"));

test("every page has the host theme marker once, inside <head>", () => {
  for (const p of pages) {
    const html = read(`web/${p}`);
    assert.equal(html.match(/<!-- lodelock:head[^>]*-->/g)?.length, 1, p);
    assert.ok(html.indexOf("lodelock:head") < html.indexOf("</head>"), p);
  }
});

test("pages link to each other by relative paths, so they work under /lodelock/", () => {
  for (const p of pages) {
    const html = read(`web/${p}`);
    for (const [, href] of html.matchAll(/(?:href|src)="([^"#]+)"/g)) {
      if (/^(https?:|mailto:)/.test(href) || href.startsWith("${")) continue;
      assert.ok(!href.startsWith("/"), `${p}: ${href} is root-relative`);
    }
    for (const [, url] of html.matchAll(/fetch\("([^"]+)"/g)) {
      assert.ok(url.startsWith("./") || url.startsWith("/api/lodelock/"), `${p}: fetch ${url}`);
    }
  }
});

test("the issue forms parse and the correction form lists every signal", () => {
  const schema = JSON.parse(read("schema/company.schema.json"));
  const signals = Object.keys(schema.properties.signals.properties);
  const form = parse(read(".github/ISSUE_TEMPLATE/correction.yml"));
  const options = form.body.find((b) => b.id === "signal").attributes.options;
  for (const s of signals) assert.ok(options.includes(s), s);
  for (const f of ["add-company.yml", "config.yml"]) assert.ok(parse(read(`.github/ISSUE_TEMPLATE/${f}`)));
});

test("the changelog names the package version", () => {
  const { version } = JSON.parse(read("package.json"));
  assert.match(read("CHANGELOG.md"), new RegExp(`^## ${version.replace(/\./g, "\\.")} `, "m"));
});

test("no page claims that nothing is ever sent: a host can count visits, and account saving sends changes", () => {
  for (const f of ["index.html", "profile.html"]) {
    const html = readFileSync(new URL(`../web/${f}`, import.meta.url), "utf8");
    assert.doesNotMatch(html, /sends nothing anywhere|Nothing leaves it/i, f);
    assert.match(html, /unless you save (them|it) to your account or send (them|it) in an AI step/, f);
  }
});
