// The AI routes on the site's key: POST /api/lodelock/profile, /strategy and /enrich, and GET /api/lodelock/ai.
// The site key serves everyone when siteAi(env) is on (a self-hosted copy). Otherwise it serves only search pass
// holders, within each pass's caps (worker/pass.js). /enrich always needs a pass: it reads company pages for one member.
// deps.client() returns a Claude client and deps.fetch reads web pages and the CRM. Tests pass fakes for both.
import { strategy } from "./strategy.js";
import { readProfile } from "./profile.js";
import { runEnrichment } from "./api.js";
import { siteAi } from "./site.js";
import { passGate, passSummary, handleAccount } from "./pass.js";
import { logUsage, getCompany } from "./db/store.js";

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
const ROUTES = { "/api/lodelock/strategy": ["plan", strategy], "/api/lodelock/profile": ["read", readProfile], "/api/lodelock/enrich": ["enrich", null] };

export async function handleAi(req, env, deps) {
  const url = new URL(req.url);
  const account = await handleAccount(req, env, deps);
  if (account) return account;
  // The pages ask this first, to pick the site key, the pass or the person's own key. It costs nothing.
  if (url.pathname === "/api/lodelock/ai") return json({ site: siteAi(env), pass: await passSummary(req, env) });
  const hit = ROUTES[url.pathname];
  if (!hit) return null;
  const [step, route] = hit;
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);
  if (!env.ANTHROPIC_API_KEY) return json({ error: "This site runs AI steps on your own Anthropic key.", code: "own_key" }, 403);

  // Same origin only, so other sites cannot spend the API key.
  let originHost = "";
  try { originHost = new URL(req.headers.get("Origin") || "").host; } catch {}
  if (originHost !== url.host) return json({ error: "Not allowed." }, 403);

  let holder = null;
  if (step === "enrich" || !siteAi(env)) {
    const gate = await passGate(req, env, step);
    if (!gate.account) return json(gate.data, gate.status);
    holder = gate.account.id;
  }

  const ip = req.headers.get("CF-Connecting-IP") || "local";
  if (env.STRATEGY_LIMIT && !(await env.STRATEGY_LIMIT.limit({ key: ip })).success) {
    return json({ error: "Too many tries in a row. Wait a minute and try again." }, 429);
  }
  if (Number(req.headers.get("Content-Length") || 0) > 64_000) return json({ error: "Request too large." }, 413);

  let body;
  try { body = await req.json(); } catch { return json({ error: "Bad request." }, 400); }

  if (step === "enrich") {
    const doc = typeof body?.company === "string" ? await getCompany(env.DB, body.company) : null;
    if (!doc) return json({ error: "No such company." }, 404);
    const res = await runEnrichment(env.DB, doc, { writer: `pass:${holder.slice(0, 12)}`, client: deps.client(), fetchFn: deps.fetch, account: holder });
    if (res.status !== 200) return json({ error: res.error }, res.status);
    const { status, ...rest } = res;
    return json({ ok: true, ...rest });
  }
  // Each call on the site key logs its token counts (no text). A pass holder's calls count against the pass.
  const onUsage = env.DB ? (row, ok) => logUsage(env.DB, row, { payer: "site", account: holder, ok }) : undefined;
  const { status, data } = await route(deps.client(), body, { onUsage });
  return json(data, status);
}
