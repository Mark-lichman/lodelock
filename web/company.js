// The company page: layoff history first, then people and automation, founder mission, governance signals
// and roles. Pure: it builds HTML from one registry company, an optional mission and the date, so tests run in Node.
import { matchCompany, cutoffDate, FIT_LABELS, SIGNAL_LABELS } from "./match.js";
import { buildMission } from "./mission.js";
import { DEPTH_LABELS, POSITION_LABELS, TAG_LABELS, ROLE_LABELS, FOUNDER_TAGS, positionOf } from "./evidence.js";
import { companyHiring, hiringLine, workLikeYours, workLikeYoursText } from "./fit.js";
import { FUNCTIONS, LEVELS } from "./roles.js";
import { ageText, isNew } from "./timing.js";
import { OPEN_REGISTRIES, BLOCKED_REGISTRIES, countryCorrectionUrl } from "./registries.js";

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
// Only http and https links become links.
const safeUrl = (u) => (/^https?:\/\//i.test(String(u ?? "")) ? String(u) : null);
const KIND_LABELS = { primary: "Filing or record", company: "Company's own words", leader: "Founder or leader", secondary: "Press or review", inferred: "Inferred" };
const PROTECTION = FOUNDER_TAGS.slice(0, 5);
const COMPLETENESS = FOUNDER_TAGS.slice(5);
const OWN_SECTION = ["layoffs", "founder_mission", "automation_stance"];

export function sourceList(sources) {
  if (!sources?.length) return "";
  return `<ul class="src">${sources.map((s) => {
    const url = safeUrl(s.url);
    const title = url ? `<a href="${esc(url)}" rel="noopener" target="_blank">${esc(s.title)}</a>` : esc(s.title);
    const who = s.speaker ? `${esc(s.speaker)}, ` : "";
    const from = s.derived_from?.length ? ` from ${s.derived_from.map((u) => (safeUrl(u) ? `<a href="${esc(u)}" rel="noopener" target="_blank">${esc(new URL(u).host)}</a>` : esc(u))).join(", ")}` : "";
    return `<li>${who}${title}, ${esc(s.publisher)}${s.published ? `, ${esc(s.published)}` : ""} <span class="status">(${KIND_LABELS[s.kind] ?? esc(s.kind)}${from})</span>${s.quote ? `<br><q>${esc(s.quote)}</q>` : ""}</li>`;
  }).join("")}</ul>`;
}

const badge = (fit, mission) => (mission ? `<span class="badge b-${fit}">${FIT_LABELS[fit]}</span>` : "");
const statusNote = (s) => (s ? `<span class="status">${esc(s.status)}${s.stale_since ? `, stale since ${esc(s.stale_since)}` : ""}</span>` : "");

function eventLine(e) {
  const size = `${e.count != null ? `${e.count} people` : "count not known"}${typeof e.share === "number" ? `, ${Math.round(e.share * 1000) / 10}% of staff` : ""}`;
  return `<li><b>${esc(e.date)}</b>: ${size}${e.entity ? ` <span class="status">(at ${esc(e.entity)}, not scored)</span>` : ""} <span class="status">(${esc(e.status)})</span>${e.note ? `<br>${esc(e.note)}` : ""}${sourceList(e.sources)}</li>`;
}

export function layoffSection(company, row, mission, today) {
  const s = company.signals?.layoffs;
  const cutoff = cutoffDate(today);
  let body;
  if (!s) {
    body = `<p>Nobody has checked this company for layoffs yet.</p>`;
  } else {
    const events = [...(s.events ?? [])].sort((a, b) => b.date.localeCompare(a.date));
    const recent = events.filter((e) => e.date >= cutoff);
    const older = events.filter((e) => e.date < cutoff);
    const head = recent.length
      ? `${recent.length} layoff${recent.length > 1 ? "s" : ""} since ${esc(cutoff)}`
      : `No layoffs found since ${esc(cutoff)}`;
    const answer = mission ? ` <span class="small muted">against your answer on a hard year</span>` : "";
    body = `<div class="co-head"><span class="big">${head}</span>${badge(row.fit, mission)}${answer}</div>
      ${statusNote(s)}
      ${recent.length ? `<ul class="ev">${recent.map(eventLine).join("")}</ul>` : ""}
      ${!recent.length ? `<p class="small">Small layoffs need no WARN notice (a legal notice required before large layoffs), so a clean record says less for a company under 100 people.</p>` : ""}
      ${s.summary ? `<p class="muted small">${esc(s.summary)}</p>` : ""}
      ${s.searched?.length ? `<p class="small" style="margin-bottom:2px"><b>Where we looked</b></p><ul class="small">${s.searched.map((w) => `<li>${esc(w)}</li>`).join("")}</ul>` : ""}
      ${sourceList(s.sources)}
      ${older.length ? `<details><summary>Older than 3 years, not scored (${older.length})</summary><ul class="ev">${older.map(eventLine).join("")}</ul></details>` : ""}`;
  }
  return `<section id="layoffs"><h2>Layoff history</h2><div class="panel">${body}</div></section>`;
}

function placePanel(place, title, data) {
  const pos = positionOf(place, data?.tags ?? []);
  const scale = ["augments", "mixed", "replaces"].map((p) => `<span class="${p === pos ? "at" : ""}">${POSITION_LABELS[p]}</span>`).join("");
  const roles = (label, list, cls) => (list?.length ? `<div class="tag ${cls}"><b>${label}:</b> ${list.map((r) => esc(ROLE_LABELS[r] ?? r)).join(", ")}</div>` : "");
  return `<div class="panel" data-place="${place}">
    <div class="k small muted">${title}</div>
    ${data ? `<div class="scale">${scale}</div>
      ${pos === "none" ? `<p class="small">${POSITION_LABELS.none}</p>` : ""}
      <p class="pos"><b>${esc(pos ? POSITION_LABELS[pos] : "No stated aim")}</b></p>
      ${roles("Helps", data.helps, "on")}${roles("Replaces", data.replaces, "neg")}
      <ul class="small tags">${data.tags.map((t) => `<li>${esc(TAG_LABELS[t] ?? t)}</li>`).join("")}</ul>`
    : `<p class="small muted">Nothing found.</p>`}
  </div>`;
}

const warnBox = (hits) => (hits?.length ? `<p class="warn-box" role="note"><b>${esc(workLikeYoursText(hits))}</b> This does not change the score.</p>` : "");

export function automationSection(company, row, mission, hits = []) {
  const s = company.signals?.automation_stance;
  const intro = `<p class="small muted">Does the company aim to make people's work easier, or to replace people? This reads what the company says, not what its software really does.</p>`;
  if (!s || s.status === "unknown") {
    return `<section id="automation"><h2>People and automation</h2>${intro}<div class="panel"><p>Nobody has checked this yet.</p>${s?.searched?.length ? `<ul class="small">${s.searched.map((w) => `<li>${esc(w)}</li>`).join("")}</ul>` : ""}</div></section>`;
  }
  return `<section id="automation"><h2>People and automation</h2>${intro}
    <div class="co-head">${badge(row.fit, mission)}${statusNote(s)}</div>
    ${warnBox(hits)}
    <div class="side">${placePanel("product", "Its product, for customers' workers", s.product)}${placePanel("inside", "Inside the company, for its own staff", s.inside)}</div>
    ${s.summary ? `<p class="small">${esc(s.summary)}</p>` : ""}
    ${sourceList(s.sources)}
    ${s.counter ? `<div class="panel counter"><div class="k small muted">A later statement that softens this</div><p class="small">${esc(s.counter.summary)}</p>${sourceList(s.counter.sources)}</div>` : ""}
    ${s.open_questions?.length ? `<p class="small muted">Still open: ${s.open_questions.map(esc).join(" ")}</p>` : ""}
  </section>`;
}

export function founderSection(company, row, mission) {
  const s = company.signals?.founder_mission;
  if (!s || s.status === "unknown") {
    return `<section id="founder"><h2>Founder mission</h2><div class="panel"><p>No founder essays or statements found yet.</p></div></section>`;
  }
  const tags = s.tags ?? [];
  const list = (keys) => keys.map((t) => `<div class="tag ${tags.includes(t) ? "on" : "off"}">${esc(TAG_LABELS[t])}${tags.includes(t) ? "" : " <span class=\"muted\">(not found)</span>"}</div>`).join("");
  const complete = COMPLETENESS.filter((t) => tags.includes(t)).length;
  return `<section id="founder"><h2>Founder mission</h2>
    <p class="small muted">From the founders' own words. A founder statement counts at most 0.35, so it never outweighs a legal filing.</p>
    <div class="co-head">${badge(row.fit, mission)}${statusNote(s)}</div>
    ${s.summary ? `<p class="small">${esc(s.summary)}</p>` : ""}
    ${sourceList(s.sources)}
    <div class="cols">
      <div class="col"><div class="k">Protection</div>${list(PROTECTION)}</div>
      <div class="col"><div class="k">Completeness: ${complete} of 5 <span class="small muted">(shown, not scored)</span></div>${list(COMPLETENESS)}</div>
    </div>
  </section>`;
}

export function governanceSection(company, rows, mission) {
  const items = rows.filter((r) => !OWN_SECTION.includes(r.key)).map((r) => `<div class="sig">
    <div class="sig-head"><span class="sig-name">${esc(SIGNAL_LABELS[r.key])}</span>${badge(r.fit, mission)}${statusNote(r.signal)}</div>
    <p class="small">${esc(r.reason)}</p>
    ${r.signal?.summary ? `<p class="muted small">${esc(r.signal.summary)}</p>` : ""}
    ${sourceList(r.signal?.sources)}
  </div>`).join("");
  return `<section id="governance"><h2>Governance signals</h2>${items}</section>`;
}

export function candidatesSection(candidates) {
  if (!candidates?.length) return "";
  return `<section id="candidates"><h2>Waiting for review</h2>
    <p class="small muted">Evidence found by the enrichment job or sent in by readers. It does not count toward any score until a maintainer reads the source.</p>
    <ul class="src">${candidates.map((c) => `<li><b>${esc(SIGNAL_LABELS[c.signal] ?? c.signal)}</b>: ${safeUrl(c.url) ? `<a href="${esc(c.url)}" rel="noopener" target="_blank">${esc(c.title || c.url)}</a>` : esc(c.title)} <span class="status">(${KIND_LABELS[c.kind] ?? esc(c.kind)}, unreviewed)</span>${c.quote ? `<br><q>${esc(c.quote)}</q>` : ""}</li>`).join("")}</ul>
  </section>`;
}

const money = (n) => `$${Math.round(n / 1000)}k`;
function payText(r) {
  if (r.pay_min && r.pay_max) return `${money(r.pay_min)} to ${money(r.pay_max)}`;
  if (r.pay_max || r.pay_min) return money(r.pay_max || r.pay_min);
  return "";
}

// One open role: its age, the fit, the ask-first step, and two posting checks that send only the role id.
function roleItem(r, withFit, ctx = {}) {
  const url = safeUrl(r.url);
  const today = ctx.today ?? new Date();
  const fresh = isNew(r, today);
  const bits = [r.location, r.remote ? "remote" : "", payText(r), fresh ? "" : ageText(r, today)].filter(Boolean).map(esc).join(" · ");
  const ask = `<p class="small ask">${ctx.id ? `<b>Ask first:</b> ask someone you know at the company for a referral, then apply. <a href="plan.html?company=${encodeURIComponent(ctx.id)}">The plan has the note</a>.` : "<b>Ask first:</b> ask someone you know at the company for a referral, then apply."}</p>`;
  const why = withFit && r.fit ? `<br><span class="small muted">${esc(r.fit.why)}${r.fit.skills?.length ? `, names ${esc(r.fit.skills.join(", "))}` : ""}</span>` : "";
  return `<li class="role" data-role="${esc(r.id)}">
    ${url ? `<a href="${esc(url)}" rel="noopener" target="_blank">${esc(r.title)}</a>` : esc(r.title)}
    ${fresh ? `<span class="new">${esc(ageText(r, today))}</span> ` : ""}<span class="small muted">${bits}</span>${why}
    ${withFit ? ask : ""}
    <div><button type="button" class="btn ghost kw-btn" data-role="${esc(r.id)}">Check my resume against this role</button>
      <button type="button" class="btn ghost mgr-btn" data-role="${esc(r.id)}">Find the hiring manager's title</button></div>
    <div class="mgr-out" aria-live="polite"></div>
    <div class="kw-out" aria-live="polite"></div>
  </li>`;
}

// The 12-month history as a table: one row per function, one column per level, counts in the cells.
export function historyTable(history) {
  if (!history?.length) return `<p class="small muted">No roles seen in the last 12 months.</p>`;
  const fns = FUNCTIONS.filter((f) => history.some((h) => h.function === f));
  const lvls = LEVELS.filter((l) => history.some((h) => h.level === l));
  const n = (f, l) => history.filter((h) => h.function === f && h.level === l).reduce((a, h) => a + h.n, 0);
  return `<table class="hist"><caption class="small muted">Roles seen in the last 12 months, open or closed</caption>
    <thead><tr><th scope="col">Work</th>${lvls.map((l) => `<th scope="col">${esc(l)}</th>`).join("")}</tr></thead>
    <tbody>${fns.map((f) => `<tr><th scope="row">${esc(f)}</th>${lvls.map((l) => `<td>${n(f, l) || ""}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
}

// data: { roles, history } from GET /v1/companies/<id>/roles?open=1&live=1, { offline: true }, or null while it loads.
export function rolesSection(data, profile, ctx = {}) {
  const head = `<section id="roles"><h2>Roles</h2>`;
  if (!data) return `${head}<p class="small muted">Loading roles from the job boards.</p></section>`;
  if (data.offline) return `${head}<p class="small muted">Hiring data is offline. Open roles and the roles history come from the Lodelock database, which this server does not reach.</p></section>`;
  const open = (data.roles ?? []).filter((r) => !r.closed_at);
  const note = `<p class="small muted">Open roles come from the company's own job board. The Worker reads the board before it lists a role as open. The keyword check runs in your browser: your resume is never sent.</p>`;
  const resumeBox = `<div class="kw-resume" hidden><label for="kwResume"><b>Your resume text</b> <span class="small muted">(stays in this browser)</span></label><textarea id="kwResume" rows="6"></textarea></div>`;
  let lists;
  if (!profile) {
    lists = `<p class="small"><a href="profile.html">Add a profile</a> to see which roles fit you.</p>
      ${open.length ? `<ul class="roles">${open.map((r) => roleItem(r, false, ctx)).join("")}</ul>` : `<p>No open role now.</p>`}`;
  } else {
    const h = companyHiring(open, data.history ?? [], profile);
    const rest = open.length - h.fits.length - h.near.length;
    const others = open.filter((r) => !h.fits.some((x) => x.id === r.id) && !h.near.some((x) => x.id === r.id));
    lists = `<p class="big">${esc(hiringLine(h))}</p>
      ${h.fits.length ? `<h3>Open roles that fit</h3><ul class="roles">${h.fits.map((r) => roleItem(r, true, ctx)).join("")}</ul>` : ""}
      ${h.near.length ? `<h3>Close to your titles</h3><ul class="roles">${h.near.map((r) => roleItem(r, true, ctx)).join("")}</ul>` : ""}
      ${!open.length ? `<p>No open role now. The plan is long term, so the company stays on your list.</p>` : ""}
      ${rest ? `<details><summary>Other open roles (${rest})</summary><ul class="roles">${others.map((r) => roleItem(r, false, ctx)).join("")}</ul></details>` : ""}`;
  }
  return `${head}${note}${resumeBox}${lists}<h3>Hiring in the last 12 months</h3>${historyTable(data.history)}</section>`;
}

// The keyword check result for one role. r comes from keywordMatch() in web/keywords.js.
export function keywordHtml(r) {
  if (!r.basis) return `<p class="small">${esc(r.reason)}</p>`;
  const chips = (list, add) => list.map((k) => `<li>${esc(k)}${add ? ` <button type="button" class="link add-skill" data-skill="${esc(k)}">Add to my skills</button>` : ""}</li>`).join("");
  return `<div class="kw">
    <p><b>Keyword match: ${r.score}%</b> <span class="small">of the posting's keywords are in your resume (${r.matched.length} of ${r.matched.length + r.missing.length}).</span><br><span class="small muted">This is a keyword match, not an ATS score: no ATS publishes how it ranks resumes.</span></p>
    ${r.matched.length ? `<p class="small"><b>In your resume</b></p><ul class="chips">${chips(r.matched, false)}</ul>` : ""}
    ${r.missing.length ? `<p class="small"><b>Missing from your resume</b>. Add a keyword only if you have the skill.</p><ul class="chips">${chips(r.missing, true)}</ul>` : ""}
    <details class="small"><summary>The library's overall score: ${r.overall} of 100</summary><p class="small">It also takes points off for resume sections and format.${r.notes.length ? "" : " It found nothing to take off."} Contact lines are left out, because Lodelock removes them.</p>${r.notes.length ? `<ul>${r.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>` : ""}</details>
    <p class="small muted">Scored in your browser by ${esc(r.lib.name)} ${esc(r.lib.version)} (${esc(r.lib.license)}).</p>
  </div>`;
}

// A warning when nobody has confirmed where the company is based (country XX). It names the registries
// Lodelock's checks read, links the ones that block automated reads, and links the correction form.
export function countrySection(company) {
  if (company.country !== "XX") return "";
  const open = OPEN_REGISTRIES.map((r) => r.name.replace(/ (Department|Secretary) of State$/, "")).join(", ");
  return `<section class="warn-box" id="country-check">
    <p><b>Headquarters not confirmed.</b> No registry record confirms where this company is based yet. Lodelock's checks read only the open records of ${esc(open)}.</p>
    <p>${BLOCKED_REGISTRIES.map((r) => esc(r.state)).join(" and ")} block automated reads, so a person has to check them by hand:</p>
    <ul>${BLOCKED_REGISTRIES.map((r) => `<li><a href="${esc(r.url)}" rel="noopener" target="_blank">${esc(r.name)}</a></li>`).join("")}</ul>
    <p>If you find the company, <a href="${esc(countryCorrectionUrl(company))}" rel="noopener" target="_blank">send a correction</a> with a link to the record. A maintainer checks it and adds it to the registry.</p>
  </section>`;
}

// The whole page body for one company. mission may be null: then the page shows evidence without fits.
// extra.roles: the roles data for rolesSection(). extra.profile: the person's saved profile, or null.
export function companyPage(company, mission, today = new Date(), candidates = [], { roles = null, profile = null } = {}) {
  const m = matchCompany(company, mission ?? buildMission({ today }), today);
  const row = (key) => m.rows.find((r) => r.key === key);
  const site = safeUrl(company.website);
  const meta = [
    company.country === "XX" ? `<a href="#country-check">Country not confirmed</a>` : esc(company.country),
    site ? `<a href="${esc(site)}" rel="noopener" target="_blank">${esc(new URL(site).host)}</a>` : "",
    `<span class="depth d-${m.depth}">${DEPTH_LABELS[m.depth]}</span>`,
    m.review === "unreviewed" ? `<span class="badge b-concern">Unreviewed</span>` : "",
    company.last_reviewed ? `reviewed ${esc(company.last_reviewed)}` : "",
  ].filter(Boolean).join(" · ");
  return `<div class="co-head"><h1 tabindex="-1">${esc(company.name)}</h1>${mission ? `<span class="score" title="Fit score, -100 to 100">${m.score > 0 ? "+" : ""}${m.score}</span>` : ""}</div>
    <p class="meta">${meta}</p>
    ${company.mission ? `<p class="muted">Stated mission: ${esc(company.mission)}</p>` : ""}
    ${mission ? "" : `<p class="small"><a href="./">Make your mission</a> to see how each signal fits you.</p>`}
    ${countrySection(company)}
    ${layoffSection(company, row("layoffs"), mission, today)}
    ${automationSection(company, row("automation_stance"), mission, workLikeYours(company, profile))}
    ${founderSection(company, row("founder_mission"), mission)}
    ${governanceSection(company, m.rows, mission)}
    ${candidatesSection(candidates)}
    ${rolesSection(roles, profile, { id: company.id, today })}
    <p class="actions">${mission ? `<a class="btn" href="plan.html?company=${encodeURIComponent(company.id)}">Make a plan</a>` : ""}<a class="btn ghost" href="match.html">Back to the list</a></p>`;
}
