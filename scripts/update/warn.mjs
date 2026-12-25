// WARN check: looks for layoff notices filed since each company's last review.
// WARN notices are the advance layoff notices that US employers must file with a state.
// Each state publishes them differently. The first source is Texas, which has an open API.
// Add a state by adding an entry to SOURCES with a `query` and a `rows` mapper.

export const SOURCES = {
  TX: {
    label: "Texas Workforce Commission WARN notices",
    page: "https://data.texas.gov/d/8w53-c4f6",
    query(names, since) {
      const like = names.map((n) => `upper(job_site_name) like '%${n.toUpperCase().replace(/'/g, "''")}%'`).join(" or ");
      const where = `notice_date > '${since}T00:00:00' and (${like})`;
      return `https://data.texas.gov/resource/8w53-c4f6.json?$limit=500&$where=${encodeURIComponent(where)}`;
    },
    rows: (json) => json.map((r) => ({
      date: String(r.notice_date ?? "").slice(0, 10),
      employer: r.job_site_name,
      place: [r.city_name, "TX"].filter(Boolean).join(", "),
      count: r.total_layoff_number != null ? Number(r.total_layoff_number) : null,
    })),
  },
};

export const warnNames = (company) => company.identifiers?.warn_names ?? [company.name];

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// Whole-word match, so "REI" does not match "Reinhart".
export const nameMatches = (name, employer) => new RegExp(`(^|[^A-Za-z0-9])${escapeRe(name)}($|[^A-Za-z0-9])`, "i").test(employer ?? "");

// Pure: assign notice rows to companies and turn them into leads.
export function warnLeads(companies, rows, state) {
  const out = new Map();
  for (const c of companies) {
    const names = warnNames(c);
    const hits = rows.filter((r) => r.date > c.last_reviewed && names.some((n) => nameMatches(n, r.employer)));
    out.set(c.id, hits.map((r) => ({
      source: "warn",
      date: r.date,
      title: `WARN notice: ${r.employer}, ${r.place}${r.count != null ? `, ${r.count} people` : ""}`,
      url: SOURCES[state].page,
      signals: ["layoffs"],
    })));
  }
  return out;
}

// One query per state for all companies at once.
export async function checkWarn(companies, { fetch, states = Object.keys(SOURCES) }) {
  const active = companies.filter((c) => warnNames(c).length);
  const leads = new Map(companies.map((c) => [c.id, []]));
  const notes = [];
  if (!active.length) return { leads, notes };
  const since = active.map((c) => c.last_reviewed).sort()[0];
  const names = [...new Set(active.flatMap(warnNames))];
  for (const state of states) {
    const src = SOURCES[state];
    const res = await fetch(src.query(names, since), { headers: { Accept: "application/json" } });
    if (!res.ok) { notes.push(`${src.label}: HTTP ${res.status}`); continue; }
    for (const [id, l] of warnLeads(active, src.rows(await res.json()), state)) leads.get(id).push(...l);
  }
  return { leads, notes };
}
