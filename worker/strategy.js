// POST /api/lodelock/strategy: a mission and one company's evidence -> a 90-day plan draft, on the site key.
// The prompt, the request and the reply check live in web/ai.js, which the browser also uses with the person's own key.
// The client is passed in, so tests run without the network or the SDK.
import { MODEL, PLAN_SYSTEM, LONG_SYSTEM, longPrompt, planPrompt, PLAN_STEP, runStep } from "../web/ai.js";

export { MODEL, LONG_SYSTEM, longPrompt };
export const SYSTEM = PLAN_SYSTEM;
export const prompt = planPrompt;

// Returns { status, data }. index.js turns it into a Response.
export const strategy = (client, b, { onUsage } = {}) => runStep(PLAN_STEP, b, (p) => client.beta.messages.create(p), { onUsage });
