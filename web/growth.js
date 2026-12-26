// Likely to hire soon: public signs that a company will add staff in the next month or two.
// A fund raise (SEC Form D), a federal contract (USAspending.gov) or a faster pace of new roles (our roles table).
// They sit beside governance and hiring fit and never change a score. See docs/fit.md#likely-to-hire-soon.

export const KINDS = ["raise", "contract"];
// How long each sign counts, in days. Funded companies hire within about 35 to 90 days when they hire at all
// (docs/fit.md#likely-to-hire-soon). A contract win raises growth for many quarters, so it counts longer.
export const WINDOW = { raise: 90, contract: 180, layoff: 90 };
// The pace counts as up with at least this many new roles in 30 days, and twice the monthly pace before.
export const PACE_MIN = 3;

const DATE = /^\d{4}-\d{2}-\d{2}$/;

// Why an event from a script is not valid, or "" if it is. The API refuses an invalid event.
export function growthEventError(e) {
  if (!e || typeof e !== "object") return "Each event must be an object.";
  if (typeof e.id !== "string" || !/^[a-z]+:[\w.:-]{1,200}$/i.test(e.id)) return "Each event needs an id such as sec:0001234567-26-000001.";
  if (!KINDS.includes(e.kind)) return `kind must be one of ${KINDS.join(", ")}.`;
  if (typeof e.date !== "string" || !DATE.test(e.date)) return "date must be YYYY-MM-DD.";
  if (e.amount != null && !(Number.isInteger(e.amount) && e.amount >= 0)) return "amount must be a whole number of US dollars, or null.";
  if (typeof e.title !== "string" || !e.title.trim() || e.title.length > 300) return "title must be 1 to 300 characters.";
  if (typeof e.url !== "string" || !/^https:\/\/\S{4,2000}$/.test(e.url)) return "url must be an https link.";
  if (typeof e.source !== "string" || !/^[\w. ]{2,60}$/.test(e.source)) return "source must name the record, such as SEC Form D.";
  if (!["exact", "name_only"].includes(e.match)) return "match must be exact or name_only.";
  if (e.doubt != null && (typeof e.doubt !== "string" || !e.doubt.trim() || e.doubt.length > 300)) return "doubt must be 1 to 300 characters, or null.";
  return "";
}

// "$4.8M", "$585K", "$900".
export function money(n) {
  if (n == null) return "";
  if (n >= 1e9) return `$${+(n / 1e9).toFixed(1)}B`;
  if (n >= 1e6) return `$${+(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `$${Math.round(n / 1e3)}K`;
  return `$${n}`;
}

const daysAgo = (today, n) => new Date(today.getTime() - n * 86400000).toISOString().slice(0, 10);

// Pace of new roles: { last30, perMonth, up }. row: { last30, prior90, watched } from GET /growth, or undefined.
// Without watched, the roles before the first board read are missing, so the pace never counts as up.
export function pace(row) {
  const last30 = row?.last30 ?? 0;
  const perMonth = Math.round((row?.prior90 ?? 0) / 3);
  return { last30, perMonth, up: !!row?.watched && last30 >= PACE_MIN && last30 >= 2 * Math.max(perMonth, 1) };
}

// Index the GET /growth answer by company id: Map(id -> { events, pace }).
export function growthIndex(data) {
  const out = new Map();
  const at = (id) => out.get(id) ?? out.set(id, { events: [], pace: pace(undefined) }).get(id);
  for (const e of data?.growth ?? []) at(e.company_id).events.push(e);
  for (const m of data?.momentum ?? []) at(m.company_id).pace = pace(m);
  return out;
}

// The signs for one company, newest first: [{ kind, date, text }]. Empty if none is recent.
// Contracts from one source become one line: how many, the total, and the largest.
export function soonSigns(g, today = new Date()) {
  if (!g) return [];
  const since = daysAgo(today, WINDOW.contract);
  const recent = g.events.filter((e) => e.date >= daysAgo(today, WINDOW[e.kind] ?? WINDOW.contract));
  const note = (e) => (e.match === "name_only" ? " (matched by name only, check it)" : "");
  // A weak sign: a maintainer doubts the record belongs to this company. It shows, marked, and never ranks.
  const weak = (e) => ({ ...line(e), weak: true, text: `Weak sign: ${line(e).text.replace(note(e), "")}. Doubt: ${e.doubt.replace(/\.$/, "")}` });
  const line = (e) => e.kind === "raise"
    ? { kind: "raise", date: e.date, url: e.url, text: `Raised ${e.amount ? money(e.amount) : "money"} on ${e.date} (${e.source})${note(e)}` }
    : { kind: "contract", date: e.date, url: e.url, text: `Won a ${money(e.amount)} contract on ${e.date}: ${e.title} (${e.source})${note(e)}` };
  const signs = recent.filter((e) => e.doubt).map(weak);
  signs.push(...recent.filter((e) => e.kind === "raise" && !e.doubt).map(line));
  const deals = recent.filter((e) => e.kind === "contract" && !e.doubt);
  if (deals.length) {
    const top = [...deals].sort((a, b) => (b.amount ?? 0) - (a.amount ?? 0))[0];
    const total = deals.reduce((n, e) => n + (e.amount ?? 0), 0);
    const newest = deals.map((e) => e.date).sort().at(-1);
    signs.push({
      kind: "contract", date: newest, url: top.url,
      text: deals.length === 1
        ? `Won a ${money(top.amount)} contract on ${top.date}: ${top.title} (${top.source})${note(top)}`
        : `Won ${deals.length} contracts worth ${money(total)} since ${since}, the largest ${money(top.amount)}: ${top.title} (${top.source})${note(top)}`,
    });
  }
  if (g.pace.up) {
    signs.push({
      kind: "pace", date: daysAgo(today, 0), url: null,
      text: `Posted ${g.pace.last30} new roles in the last 30 days, against about ${g.pace.perMonth} a month before`,
    });
  }
  return signs.sort((a, b) => b.date.localeCompare(a.date));
}

export const likelySoon = (g, today) => soonSigns(g, today).length > 0;

// Layoffs in the last 90 days, from the company's layoffs signal (WARN notices and press): [{ kind, date, text, url }].
// A caution only: it lowers the company in the order and never hides it. WARN notices lead job loss by 1 to 2 months.
export function layoffCaution(layoffs, today = new Date()) {
  const since = daysAgo(today, WINDOW.layoff);
  return (layoffs?.events ?? []).filter((e) => e.date >= since && !e.entity && e.status !== "rejected")
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((e) => ({
      kind: "layoff", date: e.date, url: e.sources?.[0]?.url ?? null,
      text: `Layoff on ${e.date}${e.count != null ? ` of ${e.count} people` : ""}${e.summary ? `: ${e.summary.replace(/\.$/, "")}` : ""}`,
    }));
}

// The order of signs, never a sum: the pace of new roles ranks first because it measures hiring itself. Then
// two other signs, then one. A layoff caution puts a company below others with the same signs.
// Returns a number for sorting: higher first. A weak sign does not count.
export function soonRank(signs, cautions = []) {
  const kinds = new Set(signs.filter((s) => !s.weak).map((s) => s.kind));
  const other = ["raise", "contract"].filter((k) => kinds.has(k)).length;
  const tier = kinds.has("pace") ? 3 : other;
  return tier * 2 - (cautions.length ? 1 : 0);
}
