// Tests each "Likely to hire soon" sign against our own roles table: did the company post new roles in the
// 60 days after the sign, more often than companies with no such sign? No AI call. See docs/fit.md#check-the-signs.

export const HORIZON = 60;   // days after the sign
export const HIRED_MIN = 3;  // new roles in that time that count as hiring
export const ENOUGH = 30;    // signs of one kind before a rate means much; about 200 before any weight

const DAY = 86400000;
const shift = (date, n) => new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);

// Map(company id -> sorted first_seen dates), one per title and place, so a repost counts once.
export function postingDates(roles) {
  const by = new Map();
  for (const r of roles) {
    const key = `${String(r.title).toLowerCase()}|${String(r.location ?? "").toLowerCase()}`;
    const m = by.get(r.company_id) ?? by.set(r.company_id, new Map()).get(r.company_id);
    if (!m.has(key) || r.first_seen < m.get(key)) m.set(key, r.first_seen);
  }
  return new Map([...by].map(([id, m]) => [id, [...m.values()].sort()]));
}

// The first day the roles table could see a posting close: before it, postings that closed are missing.
export function watchStart(roles) {
  const seen = roles.map((r) => r.closed_at ?? r.last_seen).filter(Boolean).sort();
  return seen[0] ?? null;
}

const postedBetween = (dates, from, to) => (dates ?? []).filter((d) => d > from && d <= to).length;

// Pace signs at the first of each month: 3+ new roles in 30 days and twice the monthly pace of the 90 before.
export function paceSigns(dates, start, end) {
  const out = [];
  for (let d = new Date(`${start.slice(0, 7)}-01T00:00:00Z`); d.toISOString().slice(0, 10) <= end; d.setUTCMonth(d.getUTCMonth() + 1)) {
    const day = d.toISOString().slice(0, 10);
    if (day < start) continue;
    for (const [id, list] of dates) {
      const last30 = postedBetween(list, shift(day, -30), day);
      const perMonth = postedBetween(list, shift(day, -120), shift(day, -30)) / 3;
      if (last30 >= 3 && last30 >= 2 * Math.max(perMonth, 1)) out.push({ company_id: id, kind: "pace", date: day });
    }
  }
  return out;
}

// signs: [{ company_id, kind, date }]. dates: from postingDates. Only signs from start to today - HORIZON count.
// For each kind: n, hired (signs followed by HIRED_MIN+ new roles), precision, base (the same rate for companies
// with no sign of that kind, on the same dates), lift (precision / base) and enough (n >= ENOUGH).
export function signLift(signs, dates, { start, today }) {
  const end = shift(today, -HORIZON);
  const ids = [...dates.keys()];
  const hired = (id, day) => postedBetween(dates.get(id), day, shift(day, HORIZON)) >= HIRED_MIN;
  const out = [];
  for (const kind of [...new Set(signs.map((s) => s.kind))].sort()) {
    const mine = signs.filter((s) => s.kind === kind && s.date >= start && s.date <= end);
    const withSign = new Set(mine.map((s) => s.company_id));
    let yes = 0, baseSum = 0;
    for (const s of mine) {
      if (hired(s.company_id, s.date)) yes++;
      const others = ids.filter((id) => !withSign.has(id));
      baseSum += others.length ? others.filter((id) => hired(id, s.date)).length / others.length : 0;
    }
    const n = mine.length;
    const precision = n ? yes / n : null;
    const base = n ? baseSum / n : null;
    out.push({ kind, n, hired: yes, precision, base, lift: precision != null && base ? precision / base : null, enough: n >= ENOUGH });
  }
  return { start, end, results: out };
}
