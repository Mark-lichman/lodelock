import { test } from "node:test";
import assert from "node:assert/strict";
import { tierOf, confidenceOf, depthOf, positionOf, insideReplaceCount, allSources } from "../web/evidence.js";

const s = (kind) => ({ url: "https://example.com", title: "T", publisher: "P", kind });

test("the best source kind sets the tier", () => {
  assert.equal(tierOf({ sources: [s("leader"), s("company")] }), "company");
  assert.equal(tierOf({ sources: [] }), null);
  assert.equal(tierOf({ events: [{ sources: [s("primary")] }] }), "primary");
  assert.equal(tierOf({ counter: { sources: [s("secondary")] } }), "secondary");
});

test("confidence is the lower of the status factor and the tier cap", () => {
  assert.equal(confidenceOf({ status: "verified", sources: [s("primary")] }), 1);
  assert.equal(confidenceOf({ status: "verified", sources: [s("secondary")] }), 0.5);
  assert.equal(confidenceOf({ status: "verified", sources: [s("leader")] }), 0.35);
  assert.equal(confidenceOf({ status: "extracted", sources: [s("inferred")] }), 0.2);
  assert.equal(confidenceOf({ status: "claimed", sources: [] }), 0.5);
  assert.equal(confidenceOf({ status: "unknown", sources: [s("primary")] }), 0);
});

test("depth follows the best source across all signals", () => {
  assert.equal(depthOf({ signals: { a: { sources: [s("leader")] }, b: { sources: [s("primary")] } } }), "full");
  assert.equal(depthOf({ signals: { a: { sources: [s("company")] } } }), "partial");
  assert.equal(depthOf({ signals: { a: { sources: [s("inferred")] } } }), "light");
  assert.equal(depthOf({ signals: {} }), "none");
});

test("automation positions per place", () => {
  assert.equal(positionOf("product", ["augments_workers"]), "augments");
  assert.equal(positionOf("product", ["augments_workers", "replaces_roles"]), "mixed");
  assert.equal(positionOf("product", ["sells_headcount_cuts"]), "replaces");
  assert.equal(positionOf("product", ["no_worker_impact"]), "none");
  assert.equal(positionOf("inside", []), null);
  assert.equal(insideReplaceCount(["retrains_staff", "ai_layoffs", "ai_first_policy"]), 2);
  assert.equal(allSources({ sources: [s("primary")], counter: { sources: [s("secondary")] } }).length, 2);
});
