// "Email me when it is scored" (docs/plan-launch-jointlc.md, phase 2).
// A signed-in member watches an unreviewed company. When a maintainer marks it reviewed, the Worker posts one
// lodelock-scored event per watcher to SCORED_WEBHOOK_URL, and a CRM workflow emails it. Lodelock sends no email.
// A local run sets SCORED_WEBHOOK_URL to "off": the Worker prints each event instead. Unset, the watches wait.
export const MAX_WATCHES = 20;
const off = (v) => String(v ?? "").toLowerCase() === "off";

// Adds a watch for an unreviewed company. Returns true when the account watches it now.
export async function addWatch(db, account, companyId, now = new Date()) {
  const row = await db.prepare("SELECT review FROM companies WHERE id = ?").bind(companyId).first();
  if (!row || row.review !== "unreviewed") return false;
  const open = await db.prepare("SELECT COUNT(*) AS n FROM company_watches WHERE account_id = ? AND notified_at IS NULL").bind(account.id).first();
  if ((open?.n ?? 0) >= MAX_WATCHES) return false;
  await db.prepare("INSERT OR IGNORE INTO company_watches (company_id, account_id, created_at) VALUES (?, ?, ?)").bind(companyId, account.id, now.toISOString()).run();
  return true;
}

// The event for one watcher. It names the company and its page, nothing about the person's search.
export const scoredEvent = (email, company, link) => ({ event: "lodelock-scored", email, company: company.name, link, tags: ["lc-lodelock-scored"] });

// Posts the event for each watcher who has not heard yet. Returns { sent, failed, waiting }.
export async function notifyScored(env, company, { origin, fetchFn, now = new Date() }) {
  const db = env.DB;
  const rows = (await db.prepare(`SELECT w.account_id, a.email FROM company_watches w JOIN accounts a ON a.id = w.account_id
    WHERE w.company_id = ? AND w.notified_at IS NULL`).bind(company.id).all()).results;
  if (!rows.length) return { sent: 0, failed: 0, waiting: 0 };
  if (!env.SCORED_WEBHOOK_URL) return { sent: 0, failed: 0, waiting: rows.length };
  const link = `${origin}${env.COMPANY_PAGE || "/lodelock/company.html"}?id=${encodeURIComponent(company.id)}`;
  let sent = 0, failed = 0;
  for (const r of rows) {
    const payload = scoredEvent(r.email, company, link);
    let ok;
    if (off(env.SCORED_WEBHOOK_URL)) { console.log(`[local] lodelock-scored event: ${JSON.stringify(payload)}`); ok = true; }
    else ok = await fetchFn(env.SCORED_WEBHOOK_URL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) }).then((x) => x.ok, () => false);
    if (!ok) { failed++; continue; }
    await db.prepare("UPDATE company_watches SET notified_at = ? WHERE company_id = ? AND account_id = ?").bind(now.toISOString(), company.id, r.account_id).run();
    sent++;
  }
  return { sent, failed, waiting: 0 };
}
