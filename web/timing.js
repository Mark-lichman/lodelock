// Timing and the hiring manager (phase 2 of docs/plan-interview-strategy.md): a role's age, "New this week",
// the manager's title from the posting's "reports to" line, and the ask-first step before "Apply".
// Runs in the browser and in Node (tests). No network calls. Nothing here names a person: the manager step gives
// a title and a search link.
import { storySentence } from "./stories.js";

// A role first seen in the last 7 days is new. The tracker's "first week" group uses the same line.
export const NEW_DAYS = 7;
const DAY = 86400_000;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const clip = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const safeUrl = (u) => /^https?:\/\//i.test(String(u ?? ""));
const iso = (d) => new Date(d).toISOString().slice(0, 10);

// Whole days since the role was first seen. Null without a date.
export function ageDays(role, today = new Date()) {
  const first = String(role?.first_seen ?? "").slice(0, 10);
  if (!DATE.test(first)) return null;
  const now = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  return Math.max(0, Math.round((now - Date.parse(`${first}T00:00:00Z`)) / DAY));
}

export const isNew = (role, today = new Date()) => { const d = ageDays(role, today); return d !== null && d <= NEW_DAYS; };

// "New this week, posted 2 days ago", "posted 40 days ago", or "" without a date.
export function ageText(role, today = new Date()) {
  const d = ageDays(role, today);
  if (d === null) return "";
  const ago = d === 0 ? "posted today" : `posted ${d} day${d === 1 ? "" : "s"} ago`;
  return isNew(role, today) ? `New this week, ${ago}` : ago;
}

// --- The hiring manager's title, from the posting text ---

// Words that make a phrase a job title. A phrase without one is a person's name or noise, and is dropped.
const TITLE_WORDS = /\b(head|director|vp|svp|evp|vice president|chief|c[a-z]o|manager|lead|leader|founder|co-founder|president|officer|principal|engineering|product|design|data|operations|marketing|sales|clinical|medical|technology|research)\b/i;
const REPORTS = /\b(?:reports?|reporting)\s+(?:directly\s+)?(?:in\s+)?to\s*:?\s*([^\n.;()!?]{2,160})/gi;
// A title ends where the sentence moves on: "the VP of Product and work with design" -> "the VP of Product".
const STOP = /\s+(?:and|who|with|on|in order|to|as|while|within|at|for|you|we|they|this|that|-|–|—)\s+.*$/i;

// "one of our Engineering Managers" -> "Engineering Manager".
const tidy = (s) => s.replace(/^\s*(?:one of\s+)?(?:the|our|a|an|your|their)\s+/i, "").replace(/[\s,:–—-]+$/, "").trim()
  .replace(/\b(Manager|Director|Lead|Leader|Officer|Partner)s$/i, "$1");
const isTitle = (s) => s.length >= 2 && s.length <= 80 && TITLE_WORDS.test(s);
// A team or area after a comma: a few words, each capitalized or a short joining word. "Professional Services".
const ARTICLE = /^\s*(?:the|our|a|an|your|their|this)\s/i;
const AREA = /^(?:[A-Z][\w&/-]*|of|and|&|for|the)(?:\s+(?:[A-Z][\w&/-]*|of|and|&|for|the)){0,3}$/;

// The manager's title from a posting, such as "VP of Product". Null if the posting names none, or names only a person.
// "Manager, Professional Services" stays whole. In "Jane Doe, our CTO" the name has no title word, so only "CTO" stays.
export function reportsTo(text) {
  for (const m of String(text ?? "").matchAll(REPORTS)) {
    const raw = m[1].replace(STOP, "").split(",").filter((p) => p.trim());
    const parts = raw.map(tidy);
    const at = parts.findIndex(isTitle);
    if (at < 0) continue;
    let title = parts[at];
    // The area after the title joins it only when the title came first, so a name never joins.
    // A part that opens with "the" or "our" starts a new phrase: "the VP, Care Innovation, the Principal PM will" stops at "Care Innovation".
    if (at === 0) for (const [j, p] of parts.slice(1).entries()) { if (ARTICLE.test(raw[j + 1]) || !AREA.test(p) || !isTitle(`${title}, ${p}`)) break; title = `${title}, ${p}`; }
    return title;
  }
  return null;
}

// A people search for the title at the company. The person runs it. No code fetches LinkedIn.
export const managerSearchUrl = (company, title) => `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(`${company} ${title}`)}`;

// The plan's manager step: the title, a search link and a short note to the role, citing one story.
// role: the open role the posting came from. story: the plan's best story, or null.
export function managerStep({ company, role, title, story = null, today = new Date() }) {
  const t = clip(title, 80);
  const roleTitle = clip(role?.title, 200);
  return {
    title: t,
    role_title: roleTitle,
    ...(role?.id ? { role_id: clip(role.id, 200) } : {}),
    search_url: managerSearchUrl(company, t),
    draft_message: `I saw the ${roleTitle} role, which reports to the ${t}. ${story ? `It matches work I did. ${storySentence(story)}` : "It matches <one specific piece of your work>."} Would you have 15 minutes before I apply, so I can learn what the team needs most?`,
    ...(story ? { story: story.title } : {}),
    found_on: iso(today),
  };
}

// The step when no posting names a manager: search for the plan's target role instead.
export function managerFallback(company, target) {
  return { title: clip(target?.role || "Hiring manager", 80), search_url: managerSearchUrl(company, target?.role || "hiring manager"), guessed: true };
}

// --- Ask first, then apply ---

const norm = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// Record that the person asked someone for a referral to this role. One entry per role title.
export function recordAsk(plan, { title, url = "" }, today = new Date()) {
  const t = clip(title, 200);
  if (!t) return plan;
  const rest = (plan.referrals ?? []).filter((r) => norm(r.title) !== norm(t));
  return { ...plan, referrals: [...rest, { title: t, ...(safeUrl(url) ? { url: clip(url, 2000) } : {}), asked_on: iso(today) }].slice(-50) };
}

// The date the person asked for a referral to this role title, or null.
export const askedOn = (plan, title) => (plan?.referrals ?? []).find((r) => norm(r.title) === norm(title))?.asked_on ?? null;

// The tracker's alert for open roles that fit: each role shows its age, then "Ask first", then "Apply".
export function openAlertHtml(plan, hits, today = new Date()) {
  const rows = hits.slice(0, 3).map((h) => {
    const asked = askedOn(plan, h.title);
    const age = ageText(h, today);
    const name = safeUrl(h.url) ? `<a href="${esc(h.url)}" rel="noopener" target="_blank">${esc(h.title)}</a>` : esc(h.title);
    return `<li>${name}${age ? ` <span class="small${isNew(h, today) ? " new" : " muted"}">${esc(age)}</span>` : ""}
      <ol class="steps"><li>${asked ? `Asked for a referral on ${esc(asked)}.` : `<b>Ask first.</b> Send the referral note below to the person you know best there. <button class="btn ghost small" type="button" data-act="asked" data-title="${esc(h.title)}" data-url="${esc(safeUrl(h.url) ? h.url : "")}">I asked</button>`}</li>
      <li>${asked ? "" : "Then "}${safeUrl(h.url) ? `<a href="${esc(h.url)}" rel="noopener" target="_blank">${asked ? "Apply" : "apply"}</a>` : asked ? "Apply" : "apply"}${asked ? " now, and name the person who referred you." : ", a day or two after you ask."}</li></ol></li>`;
  });
  return `<p><b>A role that fits is open. Ask for a referral first, then apply.</b></p><ul>${rows.join("")}</ul><p>${esc(plan.on_open?.action)}</p>${plan.on_open?.draft_message ? `<blockquote>${esc(plan.on_open.draft_message)}</blockquote>` : ""}`;
}
