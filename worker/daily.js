// The daily job email (docs/plan-launch-jointlc.md, phase 3).
// Once a day the cron scores each opted-in account's new open roles with the free rules in web/fit.js and the
// mission score from web/match.js. No Claude call. Each email goes to DAILY_WEBHOOK_URL as one lodelock-daily
// event, and a CRM workflow sends it to a contact tagged lodelock-daily. Lodelock sends no email itself.
// Turning the email on or off posts lodelock-daily-on or lodelock-daily-off to DAILY_OPT_WEBHOOK_URL, and a
// workflow adds or removes the tag. A local run sets both to "off": the Worker prints the events instead.
import { roleFit, searchFactor } from "../web/fit.js";
import { matchCompany } from "../web/match.js";
import { DEPTH_LABELS } from "../web/evidence.js";
import { getCompany } from "./db/store.js";

export const DAILY_MAX = 15;
export const PER_COMPANY = 3;
// A role counts as new for 14 days after it was first seen, and each role goes out once per account.
export const NEW_DAYS = 14;
// The cron runs each hour. The email goes out on the hour DAILY_HOUR (UTC), 13 by default (5 or 6 a.m. Pacific).
export const DAILY_HOUR = 13;
// True on the hour the email goes out.
export const dailyDue = (env, now = new Date()) => now.getUTCHours() === Number.parseInt(env.DAILY_HOUR ?? String(DAILY_HOUR), 10);
const off = (v) => String(v ?? "").toLowerCase() === "off";
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c]));
const daysBefore = (today, n) => { const d = new Date(`${today}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };

// Posts one event to a CRM webhook, or prints it on a local run. Returns true when the CRM took it.
export async function postEvent(url, payload, fetchFn) {
  if (!url) return false;
  if (off(url)) { console.log(`[local] ${payload.event} event: ${JSON.stringify(payload)}`); return true; }
  return fetchFn(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) }).then((r) => r.ok, () => false);
}

// The opt-in event. It carries the email and the tag, nothing about the search.
export const optEvent = (email, on) => ({ event: on ? "lodelock-daily-on" : "lodelock-daily-off", email, tags: ["lodelock-daily"] });

// Pure: the roles for one account, best fit first. saved: the saved profile. matches: Map of company id -> match.
// roles: open roles first seen in the last NEW_DAYS. sent: Set of role ids this account already got.
// Returns { items, total }: at most `max` items, and the count of every new role that fits.
export function dailyRoles({ saved, matches, roles, sent = new Set(), max = DAILY_MAX }) {
  const profile = { want: saved.want };
  const items = [];
  for (const role of roles) {
    if (sent.has(role.id)) continue;
    const match = matches.get(role.company_id);
    if (!match || match.dealbreakers.length) continue;
    const fit = roleFit(role, profile);
    if (fit.state === "no") continue;
    items.push({ role, match, fit });
  }
  const scored = (m) => (m.depth === "none" ? 0 : 1);
  items.sort((a, b) => (a.fit.state === "fits" ? 0 : 1) - (b.fit.state === "fits" ? 0 : 1)
    || scored(b.match) - scored(a.match) || b.match.score - a.match.score
    || String(b.role.first_seen).localeCompare(String(a.role.first_seen)) || a.role.id.localeCompare(b.role.id));
  // At most PER_COMPANY roles from one company, so one big employer does not fill the email.
  const per = new Map();
  const picked = items.filter((i) => { const n = (per.get(i.role.company_id) ?? 0) + 1; per.set(i.role.company_id, n); return n <= PER_COMPANY; });
  return { items: picked.slice(0, max), total: items.length };
}

const pay = (r) => (r.pay_min || r.pay_max ? `$${[r.pay_min, r.pay_max].filter(Boolean).map((n) => `${Math.round(n / 1000)}k`).join(" to ")}` : "");
const missionLine = (m) => (m.depth === "none" ? "Not scored yet." : `Mission ${m.score > 0 ? "+" : ""}${m.score}, ${DEPTH_LABELS[m.depth].toLowerCase()}.`);

// Pure: the email for one account. links: { company(id), account, request }. Returns { subject, html, text }.
export function dailyEmail({ items, total }, links) {
  const n = items.length;
  const subject = `${total} new role${total === 1 ? "" : "s"} that fit${total === 1 ? "s" : ""} you`;
  const blocks = items.map(({ role, match, fit }) => {
    const facts = [role.location, pay(role), role.first_seen ? `first seen ${role.first_seen}` : ""].filter(Boolean).join(" · ");
    const fitText = fit.state === "fits" ? "Fits your titles" : "Close to your titles";
    const evidence = match.depth === "none" ? "See what is known" : "See the evidence";
    return {
      html: `<p style="margin:0 0 18px"><a href="${esc(role.url)}"><b>${esc(role.title)}</b></a><br>${esc(match.name)}${facts ? ` · ${esc(facts)}` : ""}<br>${esc(fitText)}. ${esc(missionLine(match))} <a href="${esc(links.company(match.id))}">${evidence}</a></p>`,
      text: `${role.title}\n${match.name}${facts ? ` · ${facts}` : ""}\n${fitText}. ${missionLine(match)} ${evidence}: ${links.company(match.id)}\nApply: ${role.url}`,
    };
  });
  const more = total > n ? `The ${n} best of ${total}. The rest are on the match page.` : "";
  const footer = { html: `<p style="font-size:13px"><a href="${esc(links.account)}">Change what you get</a> · <a href="${esc(links.request)}">Ask Lodelock to score a company</a></p>`,
    text: `Change what you get: ${links.account}\nAsk Lodelock to score a company: ${links.request}` };
  return {
    subject,
    html: `<div style="font-family:Georgia,serif;font-size:16px;line-height:1.45">${blocks.map((b) => b.html).join("")}${more ? `<p>${esc(more)}</p>` : ""}${footer.html}</div>`,
    text: [...blocks.map((b) => b.text), more, footer.text].filter(Boolean).join("\n\n"),
  };
}

// The event for one email. It holds roles, companies and mission scores: no resume, stories or answers.
export const dailyEvent = (email, mail, count) => ({ event: "lodelock-daily", email, subject: mail.subject, html: mail.html, text: mail.text, count, tags: ["lodelock-daily"] });

// The daily run. Returns { accounts, sent, empty, failed, skipped }.
export async function runDaily(env, { fetchFn, now = new Date() }) {
  const db = env.DB;
  const out = { accounts: 0, sent: 0, empty: 0, failed: 0, skipped: null };
  if (!env.DAILY_WEBHOOK_URL || !env.SITE_ORIGIN) return { ...out, skipped: "DAILY_WEBHOOK_URL and SITE_ORIGIN are not both set" };
  const today = now.toISOString().slice(0, 10);
  const accounts = (await db.prepare(`SELECT a.id, a.email, s.body FROM accounts a JOIN saved_profiles s ON s.account_id = a.id
    WHERE a.daily_on = 1 AND (a.daily_sent_on IS NULL OR a.daily_sent_on < ?)`).bind(today).all()).results;
  if (!accounts.length) return out;
  const roles = (await db.prepare("SELECT * FROM roles WHERE closed_at IS NULL AND first_seen >= ? ORDER BY first_seen DESC, id LIMIT 5000")
    .bind(daysBefore(today, NEW_DAYS)).all()).results.map((r) => ({ ...r, remote: r.remote === null ? null : r.remote === 1 }));
  // Only the companies with a new role. getCompany leaves out hidden ones.
  const companies = [];
  for (const id of new Set(roles.map((r) => r.company_id))) { const c = await getCompany(db, id); if (c) companies.push(c); }
  const origin = env.SITE_ORIGIN.replace(/\/+$/, "");
  const links = {
    company: (id) => `${origin}${env.COMPANY_PAGE || "/lodelock/company.html"}?id=${encodeURIComponent(id)}`,
    account: `${origin}${env.ACCOUNT_PAGE || "/lodelock/account.html"}`,
    request: `${origin}${env.MATCH_PAGE || "/lodelock/match.html"}#requestBox`,
  };
  for (const a of accounts) {
    out.accounts++;
    let saved;
    try { saved = JSON.parse(a.body); } catch { continue; }
    if (!saved?.mission || !saved.want?.titles?.length) continue;
    const factor = saved.search?.months ? searchFactor(saved.search.months) : 1;
    const matches = new Map(companies.map((c) => [c.id, matchCompany(c, saved.mission, now, { factor })]));
    const sent = new Set((await db.prepare("SELECT role_id FROM daily_sent WHERE account_id = ?").bind(a.id).all()).results.map((r) => r.role_id));
    const picked = dailyRoles({ saved, matches, roles, sent });
    // No new role that fits: no email today.
    if (!picked.items.length) {
      out.empty++;
      await db.prepare("UPDATE accounts SET daily_sent_on = ? WHERE id = ?").bind(today, a.id).run();
      continue;
    }
    const ok = await postEvent(env.DAILY_WEBHOOK_URL, dailyEvent(a.email, dailyEmail(picked, links), picked.items.length), fetchFn);
    if (!ok) { out.failed++; continue; }
    await db.batch([
      db.prepare("UPDATE accounts SET daily_sent_on = ? WHERE id = ?").bind(today, a.id),
      ...picked.items.map(({ role }) => db.prepare("INSERT OR IGNORE INTO daily_sent (account_id, role_id, sent_on) VALUES (?, ?, ?)").bind(a.id, role.id, today)),
    ]);
    out.sent++;
  }
  await db.prepare("DELETE FROM daily_sent WHERE sent_on < ?").bind(daysBefore(today, 60)).run();
  return out;
}
