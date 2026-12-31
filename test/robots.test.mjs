// robots.txt rules, as RFC 9309 defines them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { robotsRules, robotsAllow } from "../worker/robots.js";

const ok = (robots, path) => robotsAllow(path, robotsRules(robots));
const all = (...lines) => ["User-agent: *", ...lines].join("\n");

test("a wildcard rule blocks only the paths it matches", () => {
  const r = all("Disallow: /*.pdf$", "Disallow: */cart/", "Disallow: /*?", "Disallow: /a*b*c");
  for (const p of ["/", "/about", "/file.pdf.html", "/cart", "/acb"]) assert.ok(ok(r, p), p);
  for (const p of ["/file.pdf", "/en/cart/", "/about?x=1", "/a1b2c3"]) assert.ok(!ok(r, p), p);
});

test("a full block still blocks every page", () => {
  for (const rule of ["/", "/*", "*"]) for (const p of ["/", "/about"]) assert.ok(!ok(all(`Disallow: ${rule}`), p), `${rule} ${p}`);
});

test("the end mark matches the end of the path only", () => {
  assert.ok(!ok(all("Disallow: /$"), "/"));
  assert.ok(ok(all("Disallow: /$"), "/about"));
  assert.ok(ok(all("Disallow: /ab*b$"), "/ab"), "the parts of a rule never overlap");
});

test("the longest rule wins, and Allow wins a tie", () => {
  assert.ok(ok(all("Disallow: /", "Allow: /about"), "/about"));
  assert.ok(!ok(all("Disallow: /", "Allow: /about"), "/careers"));
  assert.ok(ok(all("Disallow: /a", "Allow: /a"), "/a"));
});

test("the group that names us beats the group for every robot", () => {
  assert.ok(!ok("User-agent: *\nAllow: /\n\nUser-agent: lodelock-enrich\nDisallow: /\n", "/"));
  assert.ok(ok("User-agent: Googlebot\nDisallow: /a\n\nUser-agent: *\nDisallow: /b\nDisallow:\n", "/a"));
  assert.ok(!ok("User-agent: Googlebot\nUser-agent: *\nDisallow: /b\n", "/b"), "agents that share a group");
  assert.ok(ok("", "/"));
});
