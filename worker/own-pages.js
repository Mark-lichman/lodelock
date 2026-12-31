// The benefit corporation check from a company's own pages: a free word match, no AI call.
// scripts/free-checks.mjs runs it for the whole registry. The Worker runs it at once for a requested company.
import { pageText, normalize, PATHS } from "./enrich.js";
import { robotsRules, robotsAllow } from "./robots.js";

export const PBC_PATHS = [...PATHS, "/about-us", "/company", "/legal", "/terms"];
const PBC = /\b(public benefit corporation|benefit corporation|PBC)\b/;
// The sentence must speak for the company: "we", "our" or the company's name.
const SELF = (name) => new RegExp(`\\b(we|our|we're|us)\\b|${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "i");

// A legal_purpose signal from the company's pages, or null. pages: [{ url, title, text }].
export function pbcSignal(company, pages, today) {
  for (const p of pages) {
    for (const s of p.text.replace(/\s+/g, " ").split(/(?<=[.!?])\s+/)) {
      if (s.length > 400 || !PBC.test(s) || !SELF(company.name).test(s)) continue;
      if (/\b(not|isn't|never)\b[^.]{0,30}benefit corporation/i.test(s)) continue;
      if (!normalize(p.text).includes(normalize(s))) continue;
      return {
        value: "says it is a benefit corporation", tags: ["benefit_corp"], status: "extracted",
        summary: "The company's own site says it is a benefit corporation. A free word match found it, so confirm it in the state's business records.",
        sources: [{ url: p.url, title: p.title.slice(0, 300), publisher: company.name, accessed: today, kind: "company", quote: s.trim() }],
        open_questions: ["Check the charter or the state business search to confirm the benefit corporation status."],
      };
    }
  }
  return null;
}

// The company's own pages, full text, robots.txt respected. Returns [{ url, title, text }].
export async function readOwnPages(website, fetchFn, { paths = PBC_PATHS, userAgent }) {
  let base;
  try { base = new URL(website); } catch { return []; }
  if (base.protocol !== "https:") return [];
  const get = (u) => fetchFn(u, { headers: { "User-Agent": userAgent, Accept: "text/html" }, redirect: "follow" });
  let rules = [];
  try { const r = await get(new URL("/robots.txt", base).href); if (r.ok) rules = robotsRules(await r.text()); } catch {}
  const pages = [];
  for (const p of paths) {
    if (!robotsAllow(p, rules)) continue;
    try {
      const res = await get(new URL(p, base).href);
      if (!res.ok || !/text\/html/.test(res.headers.get("Content-Type") || "")) continue;
      if (res.url && new URL(res.url).host !== base.host) continue;
      const html = await res.text();
      const title = (/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "").replace(/\s+/g, " ").trim() || p;
      pages.push({ url: res.url || new URL(p, base).href, title, text: pageText(html) });
    } catch {}
  }
  return pages;
}
