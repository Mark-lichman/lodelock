// Likely to hire soon: public signs that a company will add staff in the next month or two.
// A fund raise (SEC Form D), a federal contract (USAspending.gov) or a faster pace of new roles (our roles table).
// They sit beside governance and hiring fit and never change a score. See docs/fit.md#likely-to-hire-soon.

export const KINDS = ["raise", "contract"];
// A raise or contract older than this no longer counts as a sign of hiring soon.
export const RECENT_DAYS = 180;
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
  const since = daysAgo(today, RECENT_DAYS);
  const recent = g.events.filter((e) => e.date >= since);
  const note = (e) => (e.match === "name_only" ? " (matched by name only, check it)" : "");
  const signs = recent.filter((e) => e.kind === "raise").map((e) => ({
    kind: "raise", date: e.date, url: e.url,
    text: `Raised ${e.amount ? money(e.amount) : "money"} on ${e.date} (${e.source})${note(e)}`,
  }));
  const deals = recent.filter((e) => e.kind === "contract");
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
