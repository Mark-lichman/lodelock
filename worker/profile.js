// POST /api/lodelock/profile: resume text -> skills, years, titles and domains, read by Claude on the site key.
// The prompt, the request and the reply check live in web/ai.js, which the browser also uses with the person's own key.
// The Worker stores and logs nothing. The client is passed in, so tests run without the network or the SDK.
import { MODEL, READ_SYSTEM, READ_STEP, runStep } from "../web/ai.js";

export { MODEL };
export const SYSTEM = READ_SYSTEM;

export const readProfile = (client, body, { onUsage } = {}) => runStep(READ_STEP, body, (p) => client.beta.messages.create(p), { onUsage });
