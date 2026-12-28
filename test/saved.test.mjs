// Phase 1 of docs/plan-launch-jointlc.md: the saved profile and the header pill. Every CRM call goes to a fake.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { makeD1 } from "./helpers/d1.mjs";
import { handleAi } from "../worker/ai-routes.js";
import { GHL_API } from "../worker/pass.js";
import { buildMission, readSitMap, DEMO_SIT } from "../web/mission.js";
import { emptyProfile } from "../web/profile.js";
import { toSaved, fromSaved, sameAsSaved, SAVED_FORMAT, SAVED_MAX_BYTES } from "../web/saved.js";
import { pillText, daysLeft } from "../web/account-sync.js";
import validateSaved from "../worker/db/validate-saved-profile.js";

const TODAY = new Date("2026-12-28T12:00:00Z");
const ORIGIN = "https://site.test";
const schema = (n) => JSON.parse(readFileSync(new URL(`../schema/${n}.schema.json`, import.meta.url), "utf8"));
const ajv = new Ajv2020({ strict: true, allErrors: true });
addFormats(ajv);
ajv.addSchema(schema("mission"));
ajv.addSchema(schema("profile"));
const validSaved = ajv.compile(schema("saved-profile"));

const mission = buildMission({ map: readSitMap(DEMO_SIT), chosen: [0], answers: {}, today: TODAY });
function profile() {
  const p = emptyProfile(TODAY);
  p.resume_text = "Pat Example, pat@example.com, 555 0100. Ten years of product work.";
  p.summary = "Product leader.";
  p.skills = [{ name: "SQL", level: "expert", years: 8 }];
  p.want = { titles: ["Product Manager"], functions: ["product"], levels: ["senior"], remote: "ok", locations: ["Fremont, CA"], pay_floor: 180000 };
  p.search.months = 6;
  p.stories = [{ title: "Claims engine", proves: "I ship", customer: "Payers", decision: "Cut scope", number: "Cut 40%", result: "Shipped", tags: ["health"] }];
  return p;
}

test("the saved copy holds the mission, want and search, and never the resume, skills or stories", () => {
  const s = toSaved({ mission, profile: profile(), now: TODAY });
  assert.deepEqual(Object.keys(s).sort(), ["format", "mission", "saved_at", "search", "want"]);
  assert.equal(s.format, SAVED_FORMAT);
  assert.equal(s.want.pay_floor, 180000);
  assert.deepEqual(s.want.locations, ["Fremont, CA"]);
  assert.equal(s.search.months, 6);
  const text = JSON.stringify(s);
  for (const secret of ["pat@example.com", "Claims engine", "SQL", "Product leader."]) assert.ok(!text.includes(secret), secret);
  assert.ok(validSaved(s), JSON.stringify(validSaved.errors));
  assert.ok(validateSaved(s), "the Worker's standalone check agrees");
  assert.equal(toSaved({ mission: null, profile: profile() }), null);
  // A mission alone is enough.
  assert.ok(validateSaved(toSaved({ mission, now: TODAY })));
  // The Worker refuses a copy with resume text in it.
  assert.equal(validateSaved({ ...s, resume_text: "x" }), false);
  assert.equal(validateSaved({ ...s, want: { ...s.want, stories: [] } }), false);
});

test("loading a saved copy keeps this browser's resume and stories", () => {
  const s = toSaved({ mission, profile: profile(), now: TODAY });
  const here = { ...emptyProfile(TODAY), resume_text: "local resume", stories: [{ title: "Local story" }] };
  const out = fromSaved(s, here, TODAY);
  assert.equal(out.mission, s.mission);
  assert.equal(out.profile.resume_text, "local resume");
  assert.equal(out.profile.stories[0].title, "Local story");
  assert.deepEqual(out.profile.want, s.want);
  assert.equal(out.profile.search.months, 6);
  // A new device with no profile gets an empty one with the saved want and search.
  const fresh = fromSaved(s, null, TODAY);
  assert.equal(fresh.profile.format, "lodelock-profile/1");
  assert.deepEqual(fresh.profile.skills, []);
  assert.ok(sameAsSaved(s, out.mission, out.profile));
  assert.equal(sameAsSaved(s, out.mission, { ...out.profile, want: { ...s.want, pay_floor: 1 } }), false);
  assert.equal(fromSaved({ format: "other" }), null);
});

test("the pill says Sign in, or the days left on the pass, and nothing on a site with no accounts", () => {
  const now = Date.parse("2026-12-28T12:00:00Z");
  assert.equal(pillText({ enabled: false }), null);
  assert.equal(pillText(undefined), null);
  assert.deepEqual(pillText({ enabled: true, signed_in: false }), { text: "Sign in", link: true });
  assert.equal(pillText({ enabled: true, signed_in: true, active: true, until: "2027-01-31" }, now).text, "Signed in · pass: 35 days left");
  assert.equal(pillText({ enabled: true, signed_in: true, active: true, until: "2026-12-28" }, now).text, "Signed in · pass: 1 day left");
  assert.equal(pillText({ enabled: true, signed_in: true, active: false, until: "2026-12-01" }, now).text, "Signed in · pass ended");
  assert.equal(pillText({ enabled: true, signed_in: true, active: false, until: null }, now).text, "Signed in");
  assert.equal(daysLeft("2026-12-29", now), 2);
});

test("every page but the account page has the pill in its header", () => {
  for (const f of ["index", "match", "plan", "profile", "company", "tracker", "research"]) {
    const html = readFileSync(new URL(`../web/${f}.html`, import.meta.url), "utf8");
    const header = html.match(/<header>[\s\S]*?<\/header>/)[0];
    assert.match(header, /id="acctPill"/, f);
    assert.match(html, /import \{ pill \} from "\.\/account-sync\.js"; pill\(document\.getElementById\("acctPill"\)\)/, f);
  }
  assert.doesNotMatch(readFileSync(new URL("../web/account.html", import.meta.url), "utf8"), /acctPill/);
  for (const f of ["index", "match", "profile"]) assert.match(readFileSync(new URL(`../web/${f}.html`, import.meta.url), "utf8"), /schedulePush\(\)/, f);
});

// --- The routes, on a fake CRM and an in-memory database ---

function setup() {
  const db = makeD1();
  const env = { DB: db, ANTHROPIC_API_KEY: "k", SITE_KEY_AI: "off", ACCOUNT_SECRET: "test-secret-0123456789", PASS_PAGE_URL: "https://crm.test/pass",
    SIGNIN_WEBHOOK_URL: "https://crm.test/hook", GHL_TOKEN: "pit-test", GHL_LOCATION_ID: "loc1", GHL_PASS_FIELD_ID: "f1" };
  const calls = [];
  const fetchFn = async (url, opts = {}) => {
    calls.push({ url, opts });
    if (url === "https://crm.test/hook") return new Response("{}", { status: 200 });
    if (url.startsWith(`${GHL_API}/contacts/search/duplicate`)) return new Response(JSON.stringify({ contact: null }), { status: 200 });
    return new Response("no", { status: 404 });
  };
  const call = (path, { method = "GET", body, raw, cookie, origin = ORIGIN } = {}) => handleAi(new Request(`${ORIGIN}${path}`, {
    method, headers: { "Content-Type": "application/json", Origin: origin, ...(cookie ? { Cookie: cookie } : {}) },
    ...(raw !== undefined ? { body: raw } : body !== undefined ? { body: JSON.stringify(body) } : {}),
  }), env, { fetch: fetchFn, client: () => null });
  return { db, call, calls };
}

async function signIn(s, email) {
  await s.call("/api/lodelock/account/signin", { method: "POST", body: { email } });
  const link = JSON.parse(s.calls.filter((c) => c.url === "https://crm.test/hook").at(-1).opts.body).link;
  const res = await s.call("/api/lodelock/account/verify", { method: "POST", body: { token: new URL(link).searchParams.get("t") } });
  assert.equal(res.status, 200);
  return res.headers.get("Set-Cookie").split(";")[0];
}

test("a signed-in member saves, reads back and deletes a saved profile, and nobody else sees it", async () => {
  const s = setup();
  const saved = toSaved({ mission, profile: profile(), now: TODAY });
  assert.equal((await s.call("/api/lodelock/account/profile")).status, 401);
  assert.equal((await s.call("/api/lodelock/account/profile", { method: "POST", body: { saved } })).status, 401);
  const pat = await signIn(s, "pat@example.com");
  assert.deepEqual(await (await s.call("/api/lodelock/account/profile", { cookie: pat })).json(), { saved: null });
  const put = await s.call("/api/lodelock/account/profile", { method: "POST", body: { saved }, cookie: pat });
  assert.equal(put.status, 200);
  const back = (await (await s.call("/api/lodelock/account/profile", { cookie: pat })).json()).saved;
  assert.deepEqual(back.want, saved.want);
  assert.deepEqual(back.mission, saved.mission);
  // Saving again replaces the one copy.
  const again = { ...saved, search: { ...saved.search, months: 12 } };
  assert.equal((await s.call("/api/lodelock/account/profile", { method: "POST", body: { saved: again }, cookie: pat })).status, 200);
  assert.equal(s.db.raw.prepare("SELECT COUNT(*) AS n FROM saved_profiles").get().n, 1);
  // Another account sees nothing.
  const sam = await signIn(s, "sam@example.com");
  assert.deepEqual(await (await s.call("/api/lodelock/account/profile", { cookie: sam })).json(), { saved: null });
  // Delete removes it at once.
  assert.equal((await s.call("/api/lodelock/account/profile/delete", { method: "POST", cookie: pat })).status, 200);
  assert.deepEqual(await (await s.call("/api/lodelock/account/profile", { cookie: pat })).json(), { saved: null });
  assert.equal(s.db.raw.prepare("SELECT COUNT(*) AS n FROM saved_profiles").get().n, 0);
});

test("the Worker refuses a saved profile with resume text, a bad shape or too many bytes", async () => {
  const s = setup();
  const pat = await signIn(s, "pat@example.com");
  const saved = toSaved({ mission, profile: profile(), now: TODAY });
  const bad = await s.call("/api/lodelock/account/profile", { method: "POST", body: { saved: { ...saved, resume_text: "Pat Example" } }, cookie: pat });
  assert.equal(bad.status, 400);
  assert.match((await bad.json()).error, /^This is not a saved profile/);
  assert.equal((await s.call("/api/lodelock/account/profile", { method: "POST", body: { saved: { ...saved, format: "x" } }, cookie: pat })).status, 400);
  const huge = { saved: { ...saved, mission: { ...saved.mission, persona: "x".repeat(SAVED_MAX_BYTES) } } };
  assert.equal((await s.call("/api/lodelock/account/profile", { method: "POST", raw: JSON.stringify(huge), cookie: pat })).status, 413);
  assert.equal(s.db.raw.prepare("SELECT COUNT(*) AS n FROM saved_profiles").get().n, 0);
  // A request from another site is refused before any read.
  const cross = await s.call("/api/lodelock/account/profile", { method: "POST", body: { saved }, cookie: pat, origin: "https://evil.test" });
  assert.equal(cross.status, 403);
  assert.equal(s.db.raw.prepare("SELECT COUNT(*) AS n FROM saved_profiles").get().n, 0);
});

test("a short mission file that the pages accept still saves, with the empty fields filled in", () => {
  const short = { format: "lodelock-mission/1", roles: [], weights: mission.weights, stances: {}, dealbreakers: [] };
  const s = toSaved({ mission: short, profile: profile(), now: TODAY });
  assert.ok(validateSaved(s), JSON.stringify(validateSaved.errors));
  assert.equal(s.mission.created, "2026-12-28");
  assert.deepEqual(s.mission.weights, mission.weights);
  assert.ok(sameAsSaved(s, short, profile()), "the filled-in fields do not count as a difference");
  // A full mission saves unchanged.
  assert.deepEqual(toSaved({ mission, now: TODAY }).mission, mission);
});
