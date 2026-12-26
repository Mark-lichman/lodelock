// The company page: layoff history first, then people and automation, founder mission, governance signals
// and roles. Pure: it builds HTML from one registry company, an optional mission and the date, so tests run in Node.
import { matchCompany, cutoffDate, FIT_LABELS, SIGNAL_LABELS } from "./match.js";
import { buildMission } from "./mission.js";
import { DEPTH_LABELS, POSITION_LABELS, TAG_LABELS, ROLE_LABELS, FOUNDER_TAGS, positionOf } from "./evidence.js";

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

export function automationSection(company, row, mission) {
  const s = company.signals?.automation_stance;
  const intro = `<p class="small muted">Does the company aim to make people's work easier, or to replace people? This reads what the company says, not what its software really does.</p>`;
  if (!s || s.status === "unknown") {
    return `<section id="automation"><h2>People and automation</h2>${intro}<div class="panel"><p>Nobody has checked this yet.</p>${s?.searched?.length ? `<ul class="small">${s.searched.map((w) => `<li>${esc(w)}</li>`).join("")}</ul>` : ""}</div></section>`;
  }
  return `<section id="automation"><h2>People and automation</h2>${intro}
    <div class="co-head">${badge(row.fit, mission)}${statusNote(s)}</div>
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

// The whole page body for one company. mission may be null: then the page shows evidence without fits.
export function companyPage(company, mission, today = new Date(), candidates = []) {
  const m = matchCompany(company, mission ?? buildMission({ today }), today);
  const row = (key) => m.rows.find((r) => r.key === key);
  const site = safeUrl(company.website);
  const meta = [
    esc(company.country),
    site ? `<a href="${esc(site)}" rel="noopener" target="_blank">${esc(new URL(site).host)}</a>` : "",
    `<span class="depth d-${m.depth}">${DEPTH_LABELS[m.depth]}</span>`,
    m.review === "unreviewed" ? `<span class="badge b-concern">Unreviewed</span>` : "",
    company.last_reviewed ? `reviewed ${esc(company.last_reviewed)}` : "",
  ].filter(Boolean).join(" · ");
  return `<div class="co-head"><h1 tabindex="-1">${esc(company.name)}</h1>${mission ? `<span class="score" title="Fit score, -100 to 100">${m.score > 0 ? "+" : ""}${m.score}</span>` : ""}</div>
    <p class="meta">${meta}</p>
    ${company.mission ? `<p class="muted">Stated mission: ${esc(company.mission)}</p>` : ""}
    ${mission ? "" : `<p class="small"><a href="./">Make your mission</a> to see how each signal fits you.</p>`}
    ${layoffSection(company, row("layoffs"), mission, today)}
    ${automationSection(company, row("automation_stance"), mission)}
    ${founderSection(company, row("founder_mission"), mission)}
    ${governanceSection(company, m.rows, mission)}
    ${candidatesSection(candidates)}
    <section id="roles"><h2>Roles</h2><p class="small muted">Open roles arrive with the job scout feed in a later release.</p></section>
    <p class="actions">${mission ? `<a class="btn" href="plan.html?company=${encodeURIComponent(company.id)}">Make a 90-day plan</a>` : ""}<a class="btn ghost" href="match.html">Back to the list</a></p>`;
}
