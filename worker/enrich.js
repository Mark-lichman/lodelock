// Enrichment: read a company's own pages and ask Claude for candidate evidence for founder_mission and
// automation_stance. A candidate survives only if its quote appears word for word in the page it cites.
// The fetch function and the Claude client are passed in, so tests run without the network or the SDK.
// See docs/design/database.md#enrichment.
import { AUTOMATION, FOUNDER_TAGS, ROLES } from "../web/evidence.js";

export const MODEL = "claude-opus-5-5";
const FALLBACK = { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" };
export const USER_AGENT = "lodelock-enrich (+https://github.com/Mark-lichman/lodelock)";
export const PATHS = ["/", "/about", "/mission", "/values", "/careers", "/blog"];
const PAGE_CHARS = 12_000;
const TOTAL_CHARS = 40_000;
const MIN_QUOTE = 20;

const AUTOMATION_TAGS = [...AUTOMATION.product.helps, ...AUTOMATION.product.replaces, ...AUTOMATION.product.none,
  ...AUTOMATION.inside.helps, ...AUTOMATION.inside.replaces];

export const CANDIDATE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["candidates"],
  properties: {
    candidates: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["signal", "tags", "kind", "speaker", "place", "roles_helped", "roles_replaced", "quote", "url"],
        properties: {
          signal: { enum: ["founder_mission", "automation_stance"] },
          tags: { type: "array", items: { enum: [...FOUNDER_TAGS, ...AUTOMATION_TAGS] } },
          kind: { enum: ["company", "leader"] },
          speaker: { type: "string", description: "kind leader: the name and role as the page gives them. Otherwise empty." },
          place: { enum: ["product", "inside", "none"], description: "automation_stance: product or inside. founder_mission: none." },
          roles_helped: { type: "array", items: { enum: ROLES } },
          roles_replaced: { type: "array", items: { enum: ROLES } },
          quote: { type: "string", description: "Exact words copied from the page, 1 to 3 sentences." },
          url: { type: "string", description: "The URL of the page the quote is on, as given in the page header." },
        },
      },
    },
  },
};

export const SYSTEM = `You read a company's own web pages and pull out evidence for two governance signals. A person uses the evidence to judge whether the company protects its mission and its workers.

founder_mission: what the founders say the company exists to do.
- states_purpose: a founder states why the company exists.
- long_term_intent: a founder commits to a time scale of decades, or to staying independent.
- people_commitment: a founder commits to how the company treats its people.
- customer_funded: the company says customers fund it, not investors.
- exit_focus: a founder talks about a sale, an IPO or an exit as a goal.
- founder_values: a founder states personal values.
- values_trace: the page ties those values to how the company works.
- world_mission: a founder names a change in the world the company works toward.
- bold_goal: a founder names a large, specific goal.
- growth_culture: the company commits to its people's growth.

automation_stance: whether the company uses AI to make work easier or to replace people.
- place "product" is what the product does to its customers' workers: augments_workers, human_in_loop, replaces_roles, sells_headcount_cuts, no_worker_impact.
- place "inside" is what the company does with its own staff: retrains_staff, ai_hiring_freeze, ai_layoffs, replaces_contractors, ai_first_policy.
- Watch for words such as "replace", "AI employee", "digital worker", "headcount", "save hires", "instead of hiring", "AI-first".
- roles_helped and roles_replaced name the kinds of work the quote says the product or policy helps or replaces.

Rules:
- Copy each quote exactly from the page text, 1 to 3 sentences. Never change, join or shorten words inside a quote.
- Use kind "leader" only when the page names the person speaking. Put their name and role in speaker. Otherwise use kind "company" and an empty speaker.
- Give only tags the quote itself supports. Leave a signal out when no quote supports it.
- Marketing claims about a product count as product evidence. A job posting or a careers page counts as inside evidence.
- Return at most 12 candidates. Return an empty list if nothing fits.`;

// Text of an HTML page: no scripts, styles or tags, entities decoded, whitespace collapsed.
export function pageText(html) {
  return String(html)
    .replace(/<(script|style|noscript|svg|template)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(br|p|div|li|h[1-6]|section|article|tr)\b[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, "\"").replace(/&#39;|&apos;|&#x27;/g, "'")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&rsquo;|&#8217;/g, "’").replace(/&lsquo;|&#8216;/g, "‘")
    .replace(/&ldquo;|&#8220;/g, "“").replace(/&rdquo;|&#8221;/g, "”").replace(/&mdash;|&#8212;/g, "—").replace(/&ndash;|&#8211;/g, "–")
    .replace(/[ \t\r\f\v]+/g, " ").replace(/\s*\n\s*/g, "\n").trim();
}

// For the quote check: one space for any whitespace, straight quotes, lower case.
export const normalize = (t) => String(t).replace(/[‘’]/g, "'").replace(/[“”]/g, "\"").replace(/\s+/g, " ").trim().toLowerCase();

// The Disallow rules for "User-agent: *" in a robots.txt file.
export function disallowed(robots) {
  const rules = [];
  let applies = false;
  let inGroup = false;
  for (const raw of String(robots).split(/\r?\n/)) {
    const line = raw.replace(/#.*/, "").trim();
    const m = /^([a-z-]+)\s*:\s*(.*)$/i.exec(line);
    if (!m) continue;
    const field = m[1].toLowerCase();
    const value = m[2].trim();
    if (field === "user-agent") {
      if (!inGroup) applies = false;
      inGroup = true;
      if (value === "*" || /lodelock/i.test(value)) applies = true;
    } else {
      inGroup = false;
      if (field === "disallow" && applies && value) rules.push(value);
    }
  }
  return rules;
}

const blocked = (path, rules) => rules.some((r) => path.startsWith(r.replace(/\*.*$/, "")));

// Fetch the company's own pages. Returns [{ url, title, text }]. Same host only, robots.txt respected.
export async function fetchPages(website, fetchFn, { paths = PATHS } = {}) {
  const base = new URL(website);
  if (base.protocol !== "https:") return [];
  const get = (u) => fetchFn(u, { headers: { "User-Agent": USER_AGENT, Accept: "text/html,text/plain" }, redirect: "follow" });
  let rules = [];
  try {
    const r = await get(new URL("/robots.txt", base).href);
    if (r.ok) rules = disallowed(await r.text());
  } catch { /* no robots.txt: no rules */ }
  const pages = [];
  let total = 0;
  for (const p of paths) {
    if (blocked(p, rules) || total >= TOTAL_CHARS) continue;
    const url = new URL(p, base).href;
    try {
      const res = await get(url);
      if (!res.ok || !/text\/html|text\/plain/.test(res.headers.get("Content-Type") || "")) continue;
      // A redirect to another host is not the company's own page.
      if (res.url && new URL(res.url).host !== base.host) continue;
      const html = await res.text();
      const title = (/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "").replace(/\s+/g, " ").trim();
      const text = pageText(html).slice(0, Math.min(PAGE_CHARS, TOTAL_CHARS - total));
      if (text.length < 40 || pages.some((pg) => pg.text === text)) continue;
      pages.push({ url: res.url || url, title: title || new URL(url).pathname, text });
      total += text.length;
    } catch { /* skip the page */ }
  }
  return pages;
}

export function prompt(company, pages) {
  return [
    `COMPANY: ${company.name} (${company.website})`,
    "",
    ...pages.flatMap((p) => [`=== PAGE ${p.url}`, `Title: ${p.title}`, p.text, ""]),
  ].join("\n");
}

const uniq = (a) => [...new Set(a)];

// Keep the candidates whose quote is on the page they cite, with tags that fit their signal and place.
export function checkCandidates(candidates, pages) {
  const byUrl = new Map(pages.map((p) => [p.url, normalize(p.text)]));
  const kept = [];
  const dropped = [];
  for (const c of Array.isArray(candidates) ? candidates : []) {
    const text = byUrl.get(c?.url);
    const quote = String(c?.quote ?? "").trim();
    if (!text) { dropped.push({ quote, why: "cites a page that was not read" }); continue; }
    if (quote.length < MIN_QUOTE) { dropped.push({ quote, why: "quote too short" }); continue; }
    if (!text.includes(normalize(quote))) { dropped.push({ quote, why: "quote not found word for word" }); continue; }
    let tags;
    let place = null;
    if (c.signal === "founder_mission") tags = uniq((c.tags ?? []).filter((t) => FOUNDER_TAGS.includes(t)));
    else if (c.signal === "automation_stance" && (c.place === "product" || c.place === "inside")) {
      place = c.place;
      const rules = AUTOMATION[place];
      tags = uniq((c.tags ?? []).filter((t) => [...rules.helps, ...rules.replaces, ...rules.none].includes(t)));
    } else { dropped.push({ quote, why: "no signal or place" }); continue; }
    if (!tags.length) { dropped.push({ quote, why: "no tag fits" }); continue; }
    const leader = c.kind === "leader" && String(c.speaker ?? "").trim();
    kept.push({
      signal: c.signal,
      tags,
      place,
      kind: leader ? "leader" : "company",
      ...(leader ? { speaker: String(c.speaker).trim().slice(0, 200) } : {}),
      roles_helped: place ? uniq((c.roles_helped ?? []).filter((r) => ROLES.includes(r))) : [],
      roles_replaced: place ? uniq((c.roles_replaced ?? []).filter((r) => ROLES.includes(r))) : [],
      quote: quote.slice(0, 1000),
      url: c.url,
      title: pages.find((p) => p.url === c.url).title.slice(0, 300),
    });
  }
  return { kept, dropped };
}

// Read the pages, ask Claude, check the quotes. Returns { status, candidates, dropped, pages } or { status, error }.
export async function enrich(company, { fetchFn, client }) {
  if (!company?.website) return { status: 400, error: "The company has no website to read." };
  const pages = await fetchPages(company.website, fetchFn);
  if (!pages.length) return { status: 422, error: "No pages could be read. The site may block robots or be down." };
  let res;
  try {
    res = await client.beta.messages.create({
      model: MODEL, max_tokens: 8000, ...FALLBACK,
      output_config: { effort: "medium", format: { type: "json_schema", schema: CANDIDATE_SCHEMA } },
      system: SYSTEM,
      messages: [{ role: "user", content: prompt(company, pages) }],
    });
  } catch (e) {
    return { status: e?.status === 429 ? 503 : 502, error: "The AI service had a problem. Try again later." };
  }
  if (res.stop_reason === "refusal") return { status: 422, error: "The AI service declined these pages." };
  if (res.stop_reason === "max_tokens") return { status: 502, error: "The answer ran too long." };
  let parsed;
  try { parsed = JSON.parse(res.content.find((c) => c.type === "text")?.text ?? ""); } catch { return { status: 502, error: "The answer came back broken." }; }
  const { kept, dropped } = checkCandidates(parsed?.candidates, pages);
  return { status: 200, candidates: kept, dropped, pages: pages.map((p) => p.url) };
}

// Turn checked candidates into new record signals, for the signals the company does not have yet.
// Returns the signals to add; a signal the company already has is left for a maintainer to review.
export function signalsFrom(company, candidates, { accessed }) {
  const have = new Set(Object.keys(company.signals ?? {}));
  const source = (c) => ({
    url: c.url, title: c.title, publisher: company.name, accessed, kind: c.kind,
    ...(c.speaker ? { speaker: c.speaker } : {}), quote: c.quote,
  });
  const out = {};
  const fm = candidates.filter((c) => c.signal === "founder_mission");
  if (fm.length && !have.has("founder_mission")) {
    out.founder_mission = {
      value: fm.some((c) => c.kind === "leader") ? "In the founders' own words" : "In the company's own words",
      tags: uniq(fm.flatMap((c) => c.tags)),
      status: "extracted",
      summary: "Found by the enrichment job on the company's own pages. Not yet read by a maintainer.",
      sources: fm.map(source),
    };
  }
  const au = candidates.filter((c) => c.signal === "automation_stance");
  if (au.length && !have.has("automation_stance")) {
    const place = (p) => {
      const rows = au.filter((c) => c.place === p);
      if (!rows.length) return undefined;
      const helps = uniq(rows.flatMap((c) => c.roles_helped));
      const replaces = uniq(rows.flatMap((c) => c.roles_replaced));
      return { tags: uniq(rows.flatMap((c) => c.tags)), ...(helps.length ? { helps } : {}), ...(replaces.length ? { replaces } : {}) };
    };
    const product = place("product");
    const inside = place("inside");
    out.automation_stance = {
      status: "extracted",
      summary: "Found by the enrichment job on the company's own pages. Not yet read by a maintainer.",
      ...(product ? { product } : {}),
      ...(inside ? { inside } : {}),
      sources: au.map(source),
    };
  }
  return out;
}
