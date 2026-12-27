// Hiring fit: which open roles fit a profile, how much a company hired for work like it in the last 12 months,
// and the search length rules. Runs in the browser and in Node (tests). No network calls.
// The role rules follow verified-job-scout's filters: title include and exclude, location, remote and pay floor.
import { titleRule } from "./profile.js";
import { ROLE_LABELS } from "./evidence.js";

const rx = (terms) => (terms?.length ? new RegExp(terms.map((t) => `(?:${t})`).join("|"), "i") : null);
const escape = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const remoteable = (role) => role.remote === true || /\bremote\b/i.test(role.location ?? "");
// A location that names only a country, such as "United States" with no city. Boards such as Workable list a
// role open across the country this way and leave the remote flag empty. "Remote OK" counts it as open to you;
// "Remote only" does not, because the posting never says remote.
const COUNTRY_ONLY = /^\s*(united states( of america)?|usa|u\.?s\.?a?\.?|canada|united kingdom|uk)\s*$/i;
const nationwide = (role) => role.remote !== false && (role.location ?? "").split(/\s*[;|]\s*/).some((p) => COUNTRY_ONLY.test(p));

export const FIT_STATES = { fits: "Fits your titles", near: "Close to your titles", no: "Does not fit" };

// One role against one profile. Returns { state: "fits" | "near" | "no", why, skills }.
// "near" means the title missed your titles, but the role is your kind of work at your level.
export function roleFit(role, profile) {
  const w = profile.want ?? {};
  const title = String(role.title ?? "");
  const inc = rx((w.titles ?? []).map(titleRule));
  const exc = rx((w.exclude_titles ?? []).map(titleRule));
  if (exc?.test(title)) return { state: "no", why: "The title has a word you exclude", skills: [] };

  const places = (w.locations ?? []).filter((l) => l.trim());
  const at = rx(places.map((l) => `\\b${escape(l.trim())}\\b`));
  let placeOk;
  if (w.remote === "only") placeOk = remoteable(role);
  else if (!at) placeOk = true;
  else placeOk = (w.remote !== "no" && (remoteable(role) || nationwide(role))) || at.test(role.location ?? "");
  if (!placeOk) return { state: "no", why: w.remote === "only" ? "Not a remote role" : "Not in a place you picked", skills: [] };

  const floor = w.pay_floor ?? 0;
  const top = role.pay_max ?? role.pay_min;
  if (floor && top != null && top < floor) return { state: "no", why: "Pays below your floor", skills: [] };

  const skills = (profile.skills ?? []).map((s) => s.name).filter((n) => n && new RegExp(`(^|[^\\p{L}\\p{N}])${escape(n)}($|[^\\p{L}\\p{N}])`, "iu").test(title));
  if (!inc || inc.test(title)) return { state: "fits", why: inc ? "Matches your titles" : "You set no titles", skills };
  const kind = (w.functions ?? []).includes(role.function) && (!(w.levels ?? []).length || w.levels.includes(role.level));
  return kind ? { state: "near", why: `Your kind of work (${role.function}, ${role.level})`, skills } : { state: "no", why: "The title does not match your titles", skills };
}

// Hiring fit for one company. openRoles: its open roles. history: rows of { function, level, n } for the last 12 months.
export function companyHiring(openRoles, history, profile) {
  const rated = openRoles.map((r) => ({ ...r, fit: roleFit(r, profile) }));
  const order = (a, b) => b.fit.skills.length - a.fit.skills.length || String(b.first_seen).localeCompare(String(a.first_seen));
  const fits = rated.filter((r) => r.fit.state === "fits").sort(order);
  const near = rated.filter((r) => r.fit.state === "near").sort(order);
  const fns = profile.want?.functions ?? [];
  const similar = history.filter((h) => fns.includes(h.function)).reduce((n, h) => n + h.n, 0);
  return { open: rated.length, fits, near, similar, rank: fits.length * 1000 + near.length * 30 + Math.min(similar, 29) };
}

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export function hiringLine(h) {
  const now = h.fits.length ? `${plural(h.fits.length, "open role")} fit${h.fits.length === 1 ? "s" : ""}`
    : h.near.length ? `${plural(h.near.length, "open role")} close to your titles` : "No open role now";
  return `${now}, ${plural(h.similar, "similar role")} this year`;
}

// The date 12 months before today, for the roles history.
export function yearAgo(today = new Date()) {
  const d = new Date(today);
  d.setUTCFullYear(d.getUTCFullYear() - 1);
  return d.toISOString().slice(0, 10);
}

// Search length. A short search counts mission weights of 1 and 2 for less. Weight 3 and dealbreakers never drop.
export const SEARCH_FACTOR = { 1: 0.5, 3: 0.75, 6: 1, 12: 1 };
export const searchFactor = (months) => SEARCH_FACTOR[months] ?? 1;
// What the fit page does by default for each search length.
// The page looks for target companies, with or without an open role, so no length hides companies by default.
export function searchDefaults(months) {
  return { sort: months === 1 ? "hiring" : "best", openOnly: false };
}

// True if the company hires for your work: an open role fits or comes close, or it hired for your kinds of work this year.
export const needsYou = (h) => !!h && h.fits.length + h.near.length + h.similar > 0;

// True if the company is likely to hire soon for your kinds of work: a sign that is not weak, and needsYou.
// m.soon: signs from growth.js soonSigns. m.hiring: from companyHiring.
export const soonForYou = (m) => !!m.soon?.some((s) => !s.weak) && needsYou(m.hiring);

// Best fit: companies that fit your mission (governance above 0) and hire for your work come first.
// Inside each group, the higher governance score comes first, then a company likely to hire soon (m.soon, from
// growth.js), then more hiring for your work.
export function bestFitOrder(a, b) {
  const both = (m) => (m.score > 0 && needsYou(m.hiring) ? 1 : 0);
  // m.soonRank from growth.js: the pace of new roles first, then two signs, then one, a recent layoff lower.
  const soon = (m) => m.soonRank ?? (m.soon?.length ? 2 : 0);
  return both(b) - both(a) || b.score - a.score || soon(b) - soon(a) || (b.hiring?.rank ?? 0) - (a.hiring?.rank ?? 0) || a.name.localeCompare(b.name);
}
// How many mission signals a search length counts for less.
export function loweredCount(mission, months) {
  if (searchFactor(months) >= 1) return 0;
  return Object.values(mission.weights ?? {}).filter((w) => w === 1 || w === 2).length;
}

// Work like yours: the replaced roles from automation_stance that match the person's own work.
const FUNCTION_ROLES = { engineering: ["software_engineering", "qa_testing"], design: ["design"] };
const TITLE_ROLES = [
  ["customer_support", /\b(support|customer success|customer service|customer experience)\b/i],
  ["sales_development", /\b(sales development|sdr|bdr|business development rep(resentative)?)\b/i],
  ["recruiting", /\b(recruit\w*|talent acquisition|sourcer)\b/i],
  ["data_entry", /\bdata entry\b/i],
  ["bookkeeping", /\b(bookkeep\w*|accounts (payable|receivable))\b/i],
  ["writing", /\b(writer|copywriter|copywriting|editor|content (strategist|designer|manager)|technical writ\w*)\b/i],
  ["translation", /\b(translat\w*|locali[sz]\w*|interpreter)\b/i],
  ["design", /\b(designer|design)\b/i],
  ["software_engineering", /\b(engineer|developer|programmer)\b/i],
  ["qa_testing", /\b(qa|quality assurance|tester|test engineer)\b/i],
  ["paralegal", /\b(paralegal|legal assistant)\b/i],
  ["clinical_documentation", /\b(scribe|clinical documentation|medical coder)\b/i],
  ["call_center", /\b(call center|contact center)\b/i],
  ["driving", /\bdriver\b/i],
  ["warehouse", /\b(warehouse|fulfillment)\b/i],
];

// The automation_stance roles that describe this person's work, from their functions and titles.
export function yourRoles(profile) {
  const out = new Set();
  for (const f of profile.want?.functions ?? []) for (const r of FUNCTION_ROLES[f] ?? []) out.add(r);
  const titles = [...(profile.want?.titles ?? []), ...(profile.experience?.recent_titles ?? [])];
  for (const t of titles) for (const [role, re] of TITLE_ROLES) if (re.test(t)) out.add(role);
  return out;
}

// Returns [{ role, label, place }] where place is "inside" (its own staff) or "product" (its customers' staff).
// A warning only: it never changes a score.
export function workLikeYours(company, profile) {
  const s = company.signals?.automation_stance;
  if (!s || s.status === "unknown" || !profile) return [];
  const mine = yourRoles(profile);
  const out = [];
  for (const place of ["inside", "product"]) {
    for (const role of s[place]?.replaces ?? []) if (mine.has(role)) out.push({ role, label: ROLE_LABELS[role] ?? role, place });
  }
  return out;
}

export function workLikeYoursText(hits) {
  if (!hits.length) return "";
  const inside = hits.filter((h) => h.place === "inside").map((h) => h.label.toLowerCase());
  const product = hits.filter((h) => h.place === "product").map((h) => h.label.toLowerCase());
  const parts = [];
  if (inside.length) parts.push(`says it replaces its own staff in ${inside.join(", ")}`);
  if (product.length) parts.push(`sells a product that replaces ${product.join(", ")} at its customers`);
  return `Work like yours: this company ${parts.join(", and ")}.`;
}
