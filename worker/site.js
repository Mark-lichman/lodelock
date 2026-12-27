// The site key serves AI steps only when it is set and SITE_KEY_AI is not "off".
// jointlc.org sets SITE_KEY_AI to "off": people there use their own key in the browser.
// A self-hosted copy keeps its key in .dev.vars and keeps working as before.
export const siteAi = (env) => !!env?.ANTHROPIC_API_KEY && String(env?.SITE_KEY_AI ?? "").toLowerCase() !== "off";
