// Website check: compares a company's saved website with the website its own job board names.
// Ashby and Workable boards have a website field. Greenhouse and Lever boards only link to the site, so a link
// counts only if its domain carries a word from the company's id or board name. Pure functions, no network.
// scripts/check-websites.mjs runs them. See docs/evidence.md#website-check.

export const USER_AGENT = "lodelock-board-check (+https://github.com/Mark-lichman/lodelock)";

// The page or API that names each board's website.
export const boardUrl = (ats, board) => ({
  ashby: `https://jobs.ashbyhq.com/${board}`,
  workable: `https://apply.workable.com/api/v1/accounts/${board}`,
  greenhouse: `https://job-boards.greenhouse.io/${board}`,
  lever: `https://jobs.lever.co/${board}`,
})[ats] ?? null;

// Links that are never a company's home: the boards themselves, social sites, scripts, images and trackers.
const NOT_HOME = /greenhouse|lever\.co|ashbyhq|workable|linkedin|twitter|x\.com|facebook|instagram|youtube|glassdoor|google|apple\.com|cloudflare|w3\.org|schema\.org|gmpg\.org|onetrust|osano|cookie|privacy|gstatic|jsdelivr|unpkg|cdn|typekit|intellimize|\.(png|jpe?g|svg|gif|ico|js|css)(\?|$)/i;

// The website a board names, from the board's page or API body. Null if it names none.
export function boardSite(ats, body) {
  const text = String(body ?? "");
  if (ats === "ashby") return /"publicWebsite":"(https?:[^"]+)"/.exec(text)?.[1] ?? null;
  if (ats === "workable") { try { const u = JSON.parse(text).url; return /^https?:/.test(u ?? "") ? u : null; } catch { return null; } }
  for (const [, u] of text.matchAll(/href="(https?:\/\/[^"]+)"/g)) if (!NOT_HOME.test(u)) return u;
  return null;
}

const TWO = /\.(co|com|org|net|ac|gov)\.[a-z]{2}$/;
// The registrable domain: www.foo.co.uk -> foo.co.uk, grow.summerhealth.com -> summerhealth.com.
export function domainOf(url) {
  try {
    const h = new URL(url).host.toLowerCase().replace(/^www\./, "");
    return h.split(".").slice(TWO.test(h) ? -3 : -2).join(".");
  } catch { return null; }
}

// One fix per company from all its boards' verdicts. A website field beats a link. Two boards of the same
// strength that name different sites cancel out, so a run never flips a company between two answers.
// No fix when any board already matches the saved site, or when a board with a website field did not answer.
export function pickFix(verdicts) {
  if (verdicts.some((v) => v.verdict === "match")) return null;
  if (verdicts.some((v) => v.verdict === "board did not answer" && (v.ats === "ashby" || v.ats === "workable"))) return null;
  const trusted = verdicts.filter((v) => v.trust);
  for (const strong of [true, false]) {
    const tier = trusted.filter((v) => (v.ats === "ashby" || v.ats === "workable") === strong);
    const sites = new Set(tier.map((v) => domainOf(v.website)));
    if (sites.size === 1) return tier[0];
    if (sites.size > 1) return null;
  }
  return null;
}

// One board's verdict. row: { company_id, ats, board, website }. site: what the board names.
// Returns { verdict, trust, website }: website is the origin to save when the board is trusted and differs.
export function judge(row, site) {
  const saved = domainOf(row.website);
  const named = site && domainOf(site);
  if (!named) return { verdict: "board names none", trust: false };
  if (saved === named) return { verdict: "match", trust: false };
  const field = row.ats === "ashby" || row.ats === "workable";
  const words = [...row.company_id.split("-"), String(row.board).toLowerCase().replace(/[^a-z0-9]/g, "")].filter((w) => w.length >= 4);
  const label = named.split(".")[0];
  const trust = field || words.some((w) => label.includes(w));
  return {
    verdict: saved ? "mismatch" : "missing",
    trust,
    why: field ? `${row.ats} website field` : trust ? "board link names the company" : "board link does not name the company",
    ...(trust ? { website: new URL(site).origin.replace(/^http:/, "https:") } : {}),
  };
}
