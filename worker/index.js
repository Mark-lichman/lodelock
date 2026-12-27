// Lodelock Worker: serves web/, GET /api/lodelock/ai, POST /api/lodelock/strategy, POST /api/lodelock/profile and the database API at /api/lodelock/v1/.
// The mission and the resume are sent to Claude and never stored or logged. Only token counts are logged (web/costs.js).
// jointlc.org can mount handle() inside its own Worker instead of deploying this one.
import Anthropic from "@anthropic-ai/sdk";
import { strategy } from "./strategy.js";
import { readProfile } from "./profile.js";
import { handleApi, runQueue } from "./api.js";
import { checkBoards } from "./roles.js";
import { siteAi } from "./site.js";
import { logUsage } from "./db/store.js";

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });

export async function handle(req, env) {
  const url = new URL(req.url);
  const api = await handleApi(req, env, { client: () => new Anthropic({ apiKey: env.ANTHROPIC_API_KEY }), fetch: (u, o) => fetch(u, o) });
  if (api) return api;
  // The pages ask this first, to pick the site key or the person's own key. It costs nothing.
  if (url.pathname === "/api/lodelock/ai") return json({ site: siteAi(env) });
  const route = { "/api/lodelock/strategy": strategy, "/api/lodelock/profile": readProfile }[url.pathname];
  if (!route) return null;
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);
  if (!siteAi(env)) return json({ error: "This site runs AI steps on your own Anthropic key.", code: "own_key" }, 403);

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
  // Each call on the site key logs its token counts (no text) to measure costs. See web/costs.js.
  const onUsage = env.DB ? (row) => logUsage(env.DB, row, { payer: "site" }) : undefined;
  const { status, data } = await route(new Anthropic({ apiKey: env.ANTHROPIC_API_KEY }), body, { onUsage });
  return json(data, status);
}

// The cron trigger in wrangler.jsonc runs two jobs. The board check reads job boards and closes roles they dropped:
// it costs no AI call. The enrichment queue runs only with an API key. ENRICH_PER_RUN caps its Claude calls per run.
export async function scheduled(env) {
  if (!env.DB) return {};
  const fetchFn = (u, o) => fetch(u, o);
  const boardLimit = Math.max(0, Math.min(100, Number.parseInt(env.BOARD_CHECKS_PER_RUN ?? "20", 10) || 0));
  const boards = boardLimit ? await checkBoards(env.DB, { fetchFn, limit: boardLimit }) : [];
  if (!env.ANTHROPIC_API_KEY) return { boards, enriched: [] };
  const limit = Math.max(0, Math.min(20, Number.parseInt(env.ENRICH_PER_RUN ?? "5", 10) || 0));
  const enriched = limit ? await runQueue(env.DB, { client: new Anthropic({ apiKey: env.ANTHROPIC_API_KEY }), fetchFn, limit }) : [];
  return { boards, enriched };
}

export default {
  async fetch(req, env) {
    return (await handle(req, env)) ?? env.ASSETS.fetch(req);
  },
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(scheduled(env));
  },
};
