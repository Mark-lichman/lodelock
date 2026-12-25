// POST /api/lodelock/strategy: a mission and one company's evidence -> a 90-day plan draft.
// The client is passed in, so tests run without the network or the SDK.
import { DRAFT_SCHEMA, isDraft } from "../web/strategy.js";

export const MODEL = "claude-opus-5-5";
// On a policy decline the API reroutes to a fallback model inside the same call.
const FALLBACK = { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" };

export const SYSTEM = `You help an experienced tech worker plan 90 days of work toward a job at one company whose governance fits their mission.

You get their mission (the roles they want, or their own words), an optional note on their skills, how much each governance signal matters to them (0 to 3), and the company's public governance evidence from the Lodelock registry.

Write a plan they can follow:
- Skill gaps compare what they can do with what this company's work needs. If they gave no skills note, infer from their roles and say so in "why".
- The portfolio project serves both their mission and the company's customers. It is small enough to finish in six weeks of spare time.
- Outreach names roles and groups, never named people. Never invent contacts, emails, job openings, programs or facts about the company.
- Questions target the evidence that is weak, claimed, stale or missing, starting with the signals that matter most to them.
- Use only the evidence given for claims about the company. If something is unknown, say so.
- Plain words, short sentences, no hype, no em dashes.`;

const clip = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

export function prompt(b) {
  const m = b?.mission ?? {};
  const c = b?.company ?? {};
  const roles = (Array.isArray(m.roles) ? m.roles : []).slice(0, 3)
    .map((r, i) => `${i + 1}. ${clip(r?.title, 120)} for ${clip(r?.buyer, 300)}. Problem: ${clip(r?.problem, 300)} Offer: ${clip(r?.offer, 300)}`);
  const own = Object.entries(m.own_words ?? {}).slice(0, 3).map(([k, v]) => `${clip(k, 20)}: ${clip(v, 400)}`);
  const weights = Object.entries(m.weights ?? {}).slice(0, 12).map(([k, v]) => `${clip(k, 40)}=${Number(v) || 0}`).join(", ");
  const signals = (Array.isArray(c.signals) ? c.signals : []).slice(0, 12)
    .map((s) => `- ${clip(s?.key, 40)} [${clip(s?.status, 12)}${s?.stale_since ? `, stale since ${clip(s.stale_since, 10)}` : ""}]: ${clip(s?.value, 200)}. ${clip(s?.summary, 600)}`);
  return [
    "MISSION",
    m.persona ? `Persona: ${clip(m.persona, 300)}` : "",
    roles.length ? `Roles they want:\n${roles.join("\n")}` : "",
    own.length ? `In their words:\n${own.join("\n")}` : "",
    `How much each signal matters: ${weights || "(not given)"}`,
    `Dealbreakers: ${(Array.isArray(m.dealbreakers) ? m.dealbreakers : []).slice(0, 4).map((d) => clip(d, 40)).join(", ") || "none"}`,
    "",
    "SKILLS NOTE",
    clip(b?.skills, 800) || "(none given)",
    "",
    `COMPANY: ${clip(c.name, 120)} (${clip(c.country, 4)})`,
    c.mission ? `Stated mission: ${clip(c.mission, 400)}` : "",
    "Governance evidence:",
    ...signals,
  ].filter((l) => l !== "").join("\n");
}

const reply = (data, status = 200) => ({ status, data });

// Returns { status, data }. index.js turns it into a Response.
export async function strategy(client, b) {
  const name = clip(b?.company?.name, 120);
  const any = (b?.mission?.roles?.length || Object.keys(b?.mission?.own_words ?? {}).length || clip(b?.skills, 10));
  if (!name) return reply({ error: "Pick a company first." }, 400);
  if (!any) return reply({ error: "Add your roles or your own words to the mission first." }, 400);
  try {
    const res = await client.beta.messages.create({
      model: MODEL, max_tokens: 16000, ...FALLBACK,
      output_config: { effort: "medium", format: { type: "json_schema", schema: DRAFT_SCHEMA } },
      system: SYSTEM,
      messages: [{ role: "user", content: prompt(b) }],
    });
    if (res.stop_reason === "refusal") return reply({ error: "Could not draft a plan from this mission. Try rewording a role." }, 422);
    if (res.stop_reason === "max_tokens") return reply({ error: "The draft ran too long. Try again." }, 502);
    const text = res.content.find((c) => c.type === "text")?.text;
    let draft;
    try { draft = JSON.parse(text); } catch { return reply({ error: "The draft came back broken. Try again." }, 502); }
    if (!isDraft(draft)) return reply({ error: "The draft came back incomplete. Try again." }, 502);
    return reply({ draft, model: res.model });
  } catch (e) {
    if (e?.status === 429) return reply({ error: "Lots of people are trying this right now. Try again in a minute." }, 503);
    if (typeof e?.status === "number") return reply({ error: "The AI service had a problem. Try again in a minute." }, 502);
    return reply({ error: "Something went wrong on our side. Try again." }, 500);
  }
}
