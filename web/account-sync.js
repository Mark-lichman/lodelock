// The browser side of the saved profile and the header pill (docs/plan-launch-jointlc.md, phase 1).
import { toSaved, OPT_KEY } from "./saved.js";

const parse = (s) => { try { return JSON.parse(s); } catch { return null; } };
const get = (k) => { try { return localStorage.getItem(k); } catch { return null; } };

export const optedIn = () => get(OPT_KEY) === "1";
export function setOpt(on) { try { on ? localStorage.setItem(OPT_KEY, "1") : localStorage.removeItem(OPT_KEY); } catch {} }

// The saved copy of this browser's mission and profile, or null without a mission.
export const localSaved = () => toSaved({ mission: parse(get("lodelock_mission")), profile: parse(get("lodelock_profile")) });

// Sends this browser's copy to the account. force: send even when the person has not turned saving on.
// Returns { ok, error }. Signed out, saving off or no mission: { ok: false } with no call.
export async function pushProfile({ force = false } = {}) {
  if (!force && !optedIn()) return { ok: false };
  const saved = localSaved();
  if (!saved) return { ok: false, error: "Answer the mission questions first. The saved profile starts from your mission." };
  try {
    const r = await fetch("/api/lodelock/account/profile", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ saved }) });
    const out = await r.json().catch(() => ({}));
    return r.ok ? { ok: true, saved_at: out.saved_at } : { ok: false, error: out.error || "Could not save your profile." };
  } catch { return { ok: false, error: "Could not reach the site." }; }
}

// Days from today to the end of a pass date, counting the last day.
export const daysLeft = (until, now = Date.now()) => Math.ceil((Date.parse(`${until}T23:59:59Z`) - now) / 86400_000);

// The pill text for GET /api/lodelock/ai's pass part, or null when the site has no accounts.
export function pillText(pass, now = Date.now()) {
  if (!pass?.enabled) return null;
  if (!pass.signed_in) return { text: "Sign in", link: true };
  if (pass.active && pass.until) {
    const d = daysLeft(pass.until, now);
    return { text: `Signed in · pass: ${d} day${d === 1 ? "" : "s"} left`, link: false };
  }
  return { text: pass.until ? "Signed in · pass ended" : "Signed in", link: false };
}

// Draws the pill in a header element. It links to the account page, with a way back to this page.
export async function pill(node) {
  if (!node) return;
  let data;
  try { const r = await fetch("/api/lodelock/ai"); if (!r.ok) return; data = await r.json(); } catch { return; }
  const t = pillText(data?.pass);
  if (!t) return;
  // A host such as jointlc.org serves pages without ".html", so add it back for the account page's "next" check.
  const last = location.pathname.split("/").pop() || "index";
  const here = last.endsWith(".html") ? last : `${last}.html`;
  const a = document.createElement("a");
  a.className = "pill";
  a.textContent = t.text;
  a.href = here === "account.html" ? "account.html" : `account.html?next=${encodeURIComponent(here + location.search)}`;
  // Most headers list more links after the pill, so a separator follows it. data-sep="0" leaves it off.
  node.replaceChildren(a, node.dataset.sep === "0" ? "" : " · ");
}

// After a mission or profile change: send the new copy once the person stops changing things for a few seconds,
// so a burst of edits makes one call. Does nothing unless saving is on.
let timer = null;
export function schedulePush(wait = 3000) {
  if (!optedIn()) return;
  clearTimeout(timer);
  timer = setTimeout(() => { pushProfile().catch(() => {}); }, wait);
}
