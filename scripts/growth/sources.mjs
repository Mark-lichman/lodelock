// Pure parts of the growth signal check: name matching and the two public records it reads.
// SEC EDGAR full-text search for Form D (a private company's notice of a sale of shares, which is how a fund raise
// shows up in public), and USAspending.gov for federal contracts. No AI call. See docs/fit.md#likely-to-hire-soon.

// Contracts below this amount are licenses and small orders, not a sign of hiring.
export const MIN_CONTRACT = 100_000;

const LEGAL = new Set(["inc", "incorporated", "llc", "corp", "corporation", "co", "company", "ltd", "limited", "pbc",
  "pc", "lp", "llp", "plc", "sa", "gmbh", "bv", "ag", "the"]);

// "Pair Team, Inc." -> "pair team". "ANTHROPIC, PBC" -> "anthropic". Drops a d/b/a part and legal endings.
export function normName(name) {
  const words = String(name ?? "").toLowerCase().replace(/\b(d\/b\/a|dba|f\/k\/a|fka)\b.*$/, "").replace(/&/g, " and ")
    .replace(/\(cik[^)]*\)/g, " ").replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter(Boolean);
  while (words.length > 1 && LEGAL.has(words.at(-1))) words.pop();
  while (words.length > 1 && words[0] === "the") words.shift();
  return words.join(" ");
}

// "exact", "name_only" (a one-word name, so another company with that name could match), or null.
export function nameMatch(companyName, recordName) {
  const a = normName(companyName);
  if (!a || a !== normName(recordName)) return null;
  return a.includes(" ") ? "exact" : "name_only";
}

const isoDay = (d) => d.toISOString().slice(0, 10);

// EDGAR full-text search for Form D filings that name the company, filed since the date.
export function formDSearchUrl(name, since, today = new Date()) {
  const q = encodeURIComponent(`"${String(name).replace(/"/g, "")}"`);
  return `https://efts.sec.gov/LATEST/search-index?q=${q}&forms=D&dateRange=custom&startdt=${since}&enddt=${isoDay(today)}`;
}

const nodash = (adsh) => adsh.replace(/-/g, "");
export const formDDocUrl = (cik, adsh) => `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${nodash(adsh)}/primary_doc.xml`;
const formDIndexUrl = (cik, adsh) => `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${nodash(adsh)}/${adsh}-index.htm`;

// Form D filings in a search answer whose issuer is the company. Amendments (D/A) are left out, so one raise
// counts once. Returns [{ cik, adsh, date, issuer, match }].
export function formDFilings(search, companyName) {
  const out = [];
  const seen = new Set();
  for (const h of search?.hits?.hits ?? []) {
    const s = h._source ?? {};
    if (s.form !== "D") continue;
    const adsh = s.adsh ?? String(h._id ?? "").split(":")[0];
    if (!/^\d{10}-\d{2}-\d{6}$/.test(adsh) || seen.has(adsh)) continue;
    // The first name is the issuer. Later names are related companies in the same filing.
    const issuer = String(s.display_names?.[0] ?? "").replace(/\s*\(CIK[^)]*\)\s*$/i, "").trim();
    const match = nameMatch(companyName, issuer);
    if (!match) continue;
    seen.add(adsh);
    out.push({ cik: s.ciks?.[0], adsh, date: s.file_date, issuer, match });
  }
  return out;
}

// The amount sold so far, from a Form D primary_doc.xml, in whole dollars. null if the form gives none.
export function formDAmount(xml) {
  const m = /<totalAmountSold>\s*([\d.]+)\s*<\/totalAmountSold>/i.exec(String(xml ?? ""));
  const n = m ? Math.round(Number(m[1])) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function formDEvent(f, amount) {
  return {
    id: `sec:${f.adsh}`, kind: "raise", date: f.date, amount,
    title: `Form D filed by ${f.issuer}`.slice(0, 300), url: formDIndexUrl(f.cik, f.adsh), source: "SEC Form D", match: f.match,
  };
}

// The USAspending request for one company's federal contracts since the date.
export function contractRequest(name, since, today = new Date()) {
  return {
    filters: { recipient_search_text: [name], award_type_codes: ["A", "B", "C", "D"], time_period: [{ start_date: since, end_date: isoDay(today) }] },
    fields: ["Award ID", "Recipient Name", "Award Amount", "Start Date", "Awarding Agency", "Description", "generated_internal_id"],
    limit: 50, sort: "Award Amount", order: "desc",
  };
}
export const CONTRACT_URL = "https://api.usaspending.gov/api/v2/search/spending_by_award/";

// Contracts in a USAspending answer whose recipient is the company, at least MIN_CONTRACT, starting since the date.
export function contractEvents(answer, companyName, since) {
  const out = [];
  for (const r of answer?.results ?? []) {
    const match = nameMatch(companyName, r["Recipient Name"]);
    const amount = Math.round(Number(r["Award Amount"]));
    const id = r.generated_internal_id;
    if (!match || !id || !(amount >= MIN_CONTRACT) || !(r["Start Date"] >= since)) continue;
    // Descriptions come in capitals, so they get sentence case. Agency names keep their own case.
    // Some agencies put an order number and "!" before the text, such as "8512214123!CANDY".
    const desc = String(r.Description ?? "").trim().replace(/^\d+!\s*/, "").toLowerCase().replace(/^\S/, (c) => c.toUpperCase());
    const what = [r["Awarding Agency"], desc].filter(Boolean).join(": ");
    out.push({
      id: `usaspending:${id}`.slice(0, 210), kind: "contract", date: r["Start Date"], amount,
      title: (what || `Award ${r["Award ID"]}`).slice(0, 300), url: `https://www.usaspending.gov/award/${encodeURIComponent(id)}`,
      source: "USAspending.gov", match,
    });
  }
  return out;
}
