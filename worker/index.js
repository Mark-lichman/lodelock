// Lodelock Worker: serves web/, POST /api/lodelock/strategy, POST /api/lodelock/profile and the database API at /api/lodelock/v1/.
// The mission and the resume are sent to Claude and never stored or logged.
// jointlc.org can mount handle() inside its own Worker instead of deploying this one.
import Anthropic from "@anthropic-ai/sdk";
import { strategy } from "./strategy.js";
import { readProfile } from "./profile.js";
import { handleApi, runQueue } from "./api.js";

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });

export async function handle(req, env) {
  const url = new URL(req.url);
  const api = await handleApi(req, env, { client: () => new Anthropic({ apiKey: env.ANTHROPIC_API_KEY }), fetch: (u, o) => fetch(u, o) });
  if (api) return api;
  const route = { "/api/lodelock/strategy": strategy, "/api/lodelock/profile": readProfile }[url.pathname];
  if (!route) return null;
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);

  // Same origin only, so other sites cannot spend the API key.
  let originHost = "";
  try { originHost = new URL(req.headers.get("Origin") || "").host; } catch {}
  if (originHost !== url.host) return json({ error: "Not allowed." }, 403);

  const ip = req.headers.get("CF-Connecting-IP") || "local";
  if (env.STRATEGY_LIMIT && !(await env.STRATEGY_LIMIT.limit({ key: ip })).success) {
    return json({ error: "Too many tries in a row. Wait a minute and try again." }, 429);
  }
  if (Number(req.headers.get("Content-Length") || 0) > 64_000) return json({ error: "Request too large." }, 413);

  let body;
  try { body = await req.json(); } catch { return json({ error: "Bad request." }, 400); }
  const { status, data } = await route(new Anthropic({ apiKey: env.ANTHROPIC_API_KEY }), body);
  return json(data, status);
}

// The cron trigger in wrangler.jsonc runs the enrichment queue. ENRICH_PER_RUN caps the Claude calls per run.
export async function scheduled(env) {
  if (!env.DB || !env.ANTHROPIC_API_KEY) return [];
  const limit = Math.max(0, Math.min(20, Number.parseInt(env.ENRICH_PER_RUN ?? "5", 10) || 0));
  return runQueue(env.DB, { client: new Anthropic({ apiKey: env.ANTHROPIC_API_KEY }), fetchFn: (u, o) => fetch(u, o), limit });
}

export default {
  async fetch(req, env) {
    return (await handle(req, env)) ?? env.ASSETS.fetch(req);
  },
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(scheduled(env));
  },
};
