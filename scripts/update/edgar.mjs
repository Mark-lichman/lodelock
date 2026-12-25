// SEC EDGAR check: lists filings made since a company's last review that bear on its signals.
// Uses the free submissions API. The SEC asks every client to send a User-Agent with a contact.
// https://www.sec.gov/os/accessing-edgar-data

// Which filings to report, and the signals each one bears on.
const FORMS = {
  "10-K": ["ownership", "market_pressure", "capital_allocation", "layoffs", "customer_outcomes"],
  "20-F": ["ownership", "market_pressure", "capital_allocation", "layoffs", "customer_outcomes"],
  "40-F": ["ownership", "market_pressure", "capital_allocation", "layoffs", "customer_outcomes"],
  "DEF 14A": ["capital_allocation", "founder_control", "governance_fortress"],
  "SC 13D": ["market_pressure"],
  "SCHEDULE 13D": ["market_pressure"],
  "S-1": ["legal_purpose", "ownership", "governance_fortress", "founder_control"],
  "F-1": ["legal_purpose", "ownership", "governance_fortress", "founder_control"],
};

// 8-K items worth a look. https://www.sec.gov/files/form8-k.pdf
const ITEMS = {
  "2.05": { what: "costs of exit or disposal, often a layoff", signals: ["layoffs"] },
  "3.03": { what: "a change to shareholder rights", signals: ["governance_fortress"] },
  "5.01": { what: "a change in control", signals: ["ownership", "founder_control"] },
  "5.02": { what: "a director or officer change", signals: ["founder_control"] },
  "5.03": { what: "a charter or bylaw amendment", signals: ["legal_purpose", "governance_fortress"] },
};

export const cikUrl = (cik) => `https://data.sec.gov/submissions/CIK${String(cik).padStart(10, "0")}.json`;
const docUrl = (cik, accession, doc) => `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${accession.replace(/-/g, "")}/${doc}`;

// Pure: turn a submissions JSON into leads newer than `since` (YYYY-MM-DD).
export function edgarLeads(submissions, cik, since) {
  const r = submissions?.filings?.recent;
  if (!r?.form) return [];
  const leads = [];
  for (let i = 0; i < r.form.length; i++) {
    const date = r.filingDate[i];
    if (!(date > since)) continue;
    const form = r.form[i];
    const url = docUrl(cik, r.accessionNumber[i], r.primaryDocument[i]);
    if (FORMS[form]) {
      leads.push({ source: "edgar", date, title: `${form} filed`, url, signals: FORMS[form] });
    } else if (form === "8-K" || form === "8-K/A") {
      for (const item of String(r.items[i] ?? "").split(",").map((s) => s.trim())) {
        const hit = ITEMS[item];
        if (hit) leads.push({ source: "edgar", date, title: `${form} item ${item}: ${hit.what}`, url, signals: hit.signals });
      }
    }
  }
  return leads.sort((a, b) => b.date.localeCompare(a.date));
}

// Fetches and checks one company. `fetch` and `userAgent` are passed in so tests run offline.
export async function checkEdgar(company, { fetch, userAgent }) {
  const cik = company.identifiers?.sec_cik;
  if (!cik) return { leads: [], notes: [] };
  if (!userAgent) return { leads: [], notes: ["EDGAR skipped: set SEC_USER_AGENT to a name and contact email"] };
  const res = await fetch(cikUrl(cik), { headers: { "User-Agent": userAgent, Accept: "application/json" } });
  if (!res.ok) return { leads: [], notes: [`EDGAR returned HTTP ${res.status} for CIK ${cik}`] };
  const data = await res.json();
  return { leads: edgarLeads(data, cik, company.last_reviewed), notes: [], filer: data.name };
}
