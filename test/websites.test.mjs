// The website check: what each board names, the domain compare, and which board sites to trust. No network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { boardSite, domainOf, judge, boardUrl, pickFix } from "../scripts/websites/check.mjs";

test("each board names its website its own way", () => {
  assert.equal(boardSite("ashby", 'x{"publicWebsite":"https://headway.co/"}x'), "https://headway.co/");
  assert.equal(boardSite("workable", '{"name":"Medeloop","url":"http://medeloop.ai"}'), "http://medeloop.ai");
  assert.equal(boardSite("workable", "not json"), null);
  assert.equal(boardSite("greenhouse", '<link href="https://gmpg.org/xfn/11"><a href="https://boards.greenhouse.io/x"></a><a href="https://billiontoone.com/">'), "https://billiontoone.com/");
  assert.equal(boardSite("lever", '<a href="https://cdn.x.com/a.png"></a>'), null);
  assert.equal(boardUrl("ashby", "headway"), "https://jobs.ashbyhq.com/headway");
  assert.equal(boardUrl("workday", "x"), null);
});

test("domains compare without www or a subdomain", () => {
  assert.equal(domainOf("https://www.whoop.com/us/en/"), "whoop.com");
  assert.equal(domainOf("https://grow.summerhealth.com/"), "summerhealth.com");
  assert.equal(domainOf("https://www.example.co.uk"), "example.co.uk");
  assert.equal(domainOf("not a url"), null);
});

test("a board field is trusted, and a board link only if it names the company", () => {
  const row = (ats, id, website) => ({ company_id: id, ats, board: id, website });
  assert.deepEqual(judge(row("ashby", "headway", "https://headway.co"), "https://headway.co/"), { verdict: "match", trust: false });
  const fix = judge(row("ashby", "capsule", "https://www.capsule.com"), "https://capsule.video/");
  assert.equal(fix.verdict, "mismatch");
  assert.equal(fix.website, "https://capsule.video");
  assert.equal(judge(row("ashby", "x-y", null), "http://xy.health/").website, "https://xy.health", "a missing website is filled, on https");
  assert.equal(judge(row("greenhouse", "candid", "https://www.candid.com"), "https://www.candidco.com/careers").website, "https://www.candidco.com");
  const odd = judge(row("greenhouse", "early-medical", "https://earlymedical.com"), "https://peterattiamd.com/");
  assert.equal(odd.trust, false);
  assert.equal(odd.website, undefined);
  assert.equal(judge(row("lever", "x", "https://x.com"), null).verdict, "board names none");
});

test("one fix per company: a website field beats a link, and two fields that disagree cancel out", () => {
  const v = (ats, website) => ({ ats, trust: true, website });
  assert.equal(pickFix([v("lever", "https://www.myparadigmhealth.com"), v("ashby", "https://www.paradigmhealth.ai")]).website, "https://www.paradigmhealth.ai");
  assert.equal(pickFix([v("ashby", "https://a.com"), v("workable", "https://b.com")]), null);
  assert.equal(pickFix([v("greenhouse", "https://a.com"), v("lever", "https://www.a.com")]).website, "https://a.com");
  assert.equal(pickFix([{ ats: "ashby", trust: false }]), null);
  assert.equal(pickFix([{ ats: "ashby", verdict: "match", trust: false }, v("lever", "https://other.com")]), null, "a board that already matches wins");
  assert.equal(pickFix([{ ats: "ashby", verdict: "board did not answer", trust: false }, v("lever", "https://other.com")]), null, "wait for the stronger board");
});
