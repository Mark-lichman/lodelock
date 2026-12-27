// Lodelock Worker: serves web/, the AI routes and accounts (worker/ai-routes.js, worker/pass.js) and the database API at /api/lodelock/v1/.
// The mission and the resume are sent to Claude and never stored or logged. Only token counts are logged (web/costs.js).
// jointlc.org can mount handle() inside its own Worker instead of deploying this one.
import Anthropic from "@anthropic-ai/sdk";
import { handleApi, runQueue } from "./api.js";
import { checkBoards } from "./roles.js";
import { handleAi } from "./ai-routes.js";

export async function handle(req, env) {
  const deps = { client: () => new Anthropic({ apiKey: env.ANTHROPIC_API_KEY }), fetch: (u, o) => fetch(u, o) };
  return (await handleApi(req, env, deps)) ?? (await handleAi(req, env, deps));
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
