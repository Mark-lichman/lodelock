// The profile: a resume read and role preferences, in the lodelock-profile/1 format (schema/profile.schema.json).
// Pure functions, so the page and the tests share them. Nothing here calls the network.
// See docs/profile.md.
import { FUNCTIONS, LEVELS, classifyFunction, classifyLevel } from "./roles.js";
import { checkStories, checkNarratives } from "./stories.js";

export const PROFILE_FORMAT = "lodelock-profile/1";
export const SKILL_LEVELS = ["learning", "working", "strong", "expert"];
export const REMOTE = ["only", "ok", "no"];
export const STAGES = ["seed", "early", "growth", "late", "public", "nonprofit", "any"];
export const SEARCH_MONTHS = [1, 3, 6, 12];

// How long the person can wait for the right company. The mission page asks it, and the profile shows it too.
// The profile's value wins. Without a profile, the mission page saves it alone under SEARCH_KEY.
export const SEARCH_KEY = "lodelock_search";
export const TIME_QUESTION = {
  prompt: "How long can you wait to find the right company?",
  help: "If you need a job soon, Lodelock counts the mission signals that matter less to you for less, and leans on companies hiring now.",
  options: [
    { months: 1, label: "Not long: I need a job within a month" },
    { months: 3, label: "About 3 months" },
    { months: 6, label: "About 6 months" },
    { months: 12, label: "A year or more: I can wait for the right company" },
  ],
};
export const timeLabel = (months) => TIME_QUESTION.options.find((o) => o.months === months)?.label ?? null;

// The search length in months: the profile's, else the saved answer, else null (not asked yet).
export function searchMonths(profile, search) {
  if (SEARCH_MONTHS.includes(profile?.search?.months)) return profile.search.months;
  if (SEARCH_MONTHS.includes(search?.months)) return search.months;
  return null;
}
export { FUNCTIONS, LEVELS };

// --- Contact lines ---

const EMAIL = /[\w.+-]+@[\w-]+\.[\w.-]+/;
const PHONE = /(\+?\d[\d\s().-]{7,}\d)/;
const URL_RX = /\b(https?:\/\/|www\.)\S+|\b(linkedin\.com|github\.com|gitlab\.com|twitter\.com|x\.com)\/\S*/i;
const STREET = /^\s*\d{1,6}\s+[A-Za-z0-9 .'-]+\b(street|st|avenue|ave|road|rd|boulevard|blvd|lane|ln|drive|dr|way|court|ct|place|pl|terrace|parkway|pkwy)\b\.?/i;
const ZIP_LINE = /^[A-Za-z .'-]+,\s*[A-Z]{2}\s+\d{5}(-\d{4})?\s*$/;

// The resume without contact lines. The first short line is taken as the name and removed too.
// Returns { text, removed } so the page can show exactly what leaves the browser.
export function stripContact(resume) {
  const lines = String(resume ?? "").replace(/\r\n?/g, "\n").split("\n");
  const kept = [];
  const removed = [];
  let sawText = false;
  for (const line of lines) {
    const t = line.trim();
    if (!t) { kept.push(""); continue; }
    const looksLikeName = !sawText && /^[\p{L} .'-]{3,60}$/u.test(t) && t.split(/\s+/).length <= 4;
    sawText = true;
    if (looksLikeName || EMAIL.test(t) || PHONE.test(t.replace(/\b(19|20)\d{2}\s*[-–—]\s*((19|20)\d{2}|present)\b/gi, "")) || URL_RX.test(t) || STREET.test(t) || ZIP_LINE.test(t)) {
      removed.push(t);
      continue;
    }
    kept.push(line);
  }
  return { text: kept.join("\n").replace(/\n{3,}/g, "\n\n").trim(), removed };
}

// --- Local read: word lists, no AI ---

// Canonical skill name and the words that name it. Word boundaries are added around each pattern.
const SKILLS = [
  ["Python", "python"], ["JavaScript", "javascript|ecmascript"], ["TypeScript", "typescript"], ["Java", "java(?!script)"],
  ["Go", "golang|go(?= developer| engineer|,)"], ["Rust", "rust"], ["C++", "c\\+\\+"], ["C#", "c#|\\.net"], ["Ruby", "ruby|rails"],
  ["Kotlin", "kotlin"], ["Swift", "swift"], ["Scala", "scala"], ["PHP", "php"], ["R", "r(?= programming| language|,)|rstudio"],
  ["SQL", "sql"], ["PostgreSQL", "postgres(ql)?"], ["MySQL", "mysql"], ["MongoDB", "mongo(db)?"], ["Redis", "redis"],
  ["Elasticsearch", "elastic ?search"], ["Snowflake", "snowflake"], ["BigQuery", "bigquery"], ["dbt", "dbt"],
  ["Spark", "spark|pyspark"], ["Kafka", "kafka"], ["Airflow", "airflow"], ["Data pipelines", "data pipelines?|etl|elt"],
  ["Data modeling", "data model(l)?ing"], ["Data analysis", "data analysis|analytics"], ["Statistics", "statistics|statistical"],
  ["Machine learning", "machine learning|ml models?"], ["Deep learning", "deep learning|neural networks?"], ["PyTorch", "pytorch"],
  ["TensorFlow", "tensorflow"], ["LLMs", "llms?|large language models?|gpt|claude"], ["NLP", "nlp|natural language processing"],
  ["Computer vision", "computer vision"], ["React", "react(\\.js)?"], ["Vue", "vue(\\.js)?"], ["Angular", "angular"],
  ["Node.js", "node(\\.js)?"], ["Django", "django"], ["Flask", "flask"], ["GraphQL", "graphql"], ["REST APIs", "rest(ful)? apis?"],
  ["AWS", "aws|amazon web services"], ["GCP", "gcp|google cloud"], ["Azure", "azure"], ["Kubernetes", "kubernetes|k8s"],
  ["Docker", "docker"], ["Terraform", "terraform"], ["CI/CD", "ci/cd|continuous integration|github actions|jenkins"],
  ["Linux", "linux"], ["Distributed systems", "distributed systems"], ["Microservices", "microservices"],
  ["System design", "system design|systems architecture"], ["Security", "security|appsec|infosec"], ["Observability", "observability|monitoring|datadog|prometheus"],
  ["iOS", "ios"], ["Android", "android"], ["Embedded", "embedded|firmware"],
  ["Product strategy", "product strategy|product vision"], ["Roadmapping", "roadmaps?|roadmapping"], ["User research", "user research|customer interviews|usability testing"],
  ["A/B testing", "a/b test(s|ing)?|experimentation"], ["Product analytics", "product analytics|amplitude|mixpanel"], ["Go to market", "go[- ]to[- ]market|gtm"],
  ["Pricing", "pricing"], ["Figma", "figma"], ["Prototyping", "prototyp(e|es|ing)"], ["Interaction design", "interaction design"],
  ["Design systems", "design systems?"], ["Accessibility", "accessibility|wcag|a11y"], ["UX writing", "ux writing|content design"],
  ["Visual design", "visual design"], ["Agile", "agile|scrum|kanban"], ["Mentoring", "mentor(ed|ing)?|coaching"],
  ["Hiring", "hiring|recruiting|interviewing"], ["People management", "managed (a team|teams|\\d+ engineers)|people management|direct reports"],
  ["Stakeholder management", "stakeholder"], ["Technical writing", "technical writing|documentation"],
  ["FHIR", "fhir|hl7"], ["HIPAA", "hipaa"], ["Payments", "payments"], ["Compliance", "compliance|soc ?2"],
];
const SKILL_RX = SKILLS.map(([name, rx]) => [name, new RegExp(`(?<![\\w+#])(${rx})(?![\\w+#])`, "gi")]);

const DOMAINS = [
  ["health", /\b(health ?care|health|clinical|patients?|hospital|medical|ehr)\b/gi],
  ["climate", /\b(climate|carbon|decarboni[sz]|emissions)\b/gi],
  ["energy", /\b(energy|solar|grid|battery|utilit(y|ies))\b/gi],
  ["education", /\b(education|edtech|learning platform|students?|schools?)\b/gi],
  ["finance", /\b(fintech|banking|payments|lending|insurance|financial services)\b/gi],
  ["government", /\b(government|civic|public sector|govtech)\b/gi],
  ["nonprofit", /\b(nonprofit|non-profit|ngo|philanthrop)\w*/gi],
  ["food", /\b(food|agricultur\w*|farm(s|ing)?)\b/gi],
  ["outdoor", /\b(outdoor|apparel|recreation)\b/gi],
  ["developer tools", /\b(developer tools|devtools|developer experience|sdks?)\b/gi],
  ["security", /\b(cyber ?security|security products?)\b/gi],
  ["e-commerce", /\b(e-?commerce|retail|marketplace)\b/gi],
];

const TITLE_WORDS = /\b(engineer|developer|manager|director|designer|scientist|analyst|researcher|architect|lead|head of|vp|vice president|chief|founder|co-founder|consultant|product owner|programmer|administrator|specialist)\b/i;
const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, sept: 8, oct: 9, nov: 10, dec: 11 };
const MONTH = "(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?";
const RANGE = new RegExp(`(?:${MONTH}\\s+|(\\d{1,2})/)?((?:19|20)\\d{2})\\s*(?:-|–|—|to)\\s*(?:(?:${MONTH}\\s+|(\\d{1,2})/)?((?:19|20)\\d{2})|(present|current|now|today))`, "gi");

// Work spans found in the text, merged where they overlap, as [startMonth, endMonth] counts since year 0.
export function workSpans(text, today = new Date()) {
  const now = today.getUTCFullYear() * 12 + today.getUTCMonth();
  const spans = [];
  for (const m of String(text).matchAll(RANGE)) {
    const sm = m[1] ? MONTHS[m[1].slice(0, 4).toLowerCase()] ?? MONTHS[m[1].slice(0, 3).toLowerCase()] : m[2] ? Number(m[2]) - 1 : 0;
    const start = Number(m[3]) * 12 + (sm ?? 0);
    let end;
    if (m[7]) end = now;
    else {
      const em = m[4] ? MONTHS[m[4].slice(0, 4).toLowerCase()] ?? MONTHS[m[4].slice(0, 3).toLowerCase()] : m[5] ? Number(m[5]) - 1 : 11;
      end = Number(m[6]) * 12 + (em ?? 11);
    }
    if (end >= start && end <= now + 1 && now - start < 60 * 12) spans.push([start, Math.min(end, now)]);
  }
  spans.sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const s of spans) {
    const last = merged.at(-1);
    if (last && s[0] <= last[1] + 1) last[1] = Math.max(last[1], s[1]);
    else merged.push([...s]);
  }
  return merged;
}

const yearsOf = (spans) => Math.round((spans.reduce((n, [a, b]) => n + (b - a + 1), 0) / 12) * 2) / 2;

function recentTitles(text) {
  const out = [];
  for (const raw of String(text).split("\n")) {
    const line = raw.replace(RANGE, " ").replace(/[|•·]/g, ",").trim();
    if (!line || line.length > 120 || !TITLE_WORDS.test(line)) continue;
    // "Staff Engineer, Acme" or "Staff Engineer at Acme" or "Acme — Staff Engineer"
    const parts = line.split(/\s+(?:at|@)\s+|,|\s[-–—]\s/).map((p) => p.trim()).filter(Boolean);
    const title = parts.find((p) => TITLE_WORDS.test(p) && p.split(/\s+/).length <= 8);
    if (!title || /[.!?]$/.test(title) || /^(i|we|led|built|managed)\b/i.test(title)) continue;
    const clean = title.replace(/\s+/g, " ").slice(0, 100);
    if (!out.some((t) => t.toLowerCase() === clean.toLowerCase())) out.push(clean);
    if (out.length === 5) break;
  }
  return out;
}

// Skills, years, titles and domains from resume text, with word lists. Free, and in the browser.
export function localRead(resume, today = new Date()) {
  const text = stripContact(resume).text;
  const skills = [];
  for (const [name, rx] of SKILL_RX) {
    const n = (text.match(rx) ?? []).length;
    if (n) skills.push({ name, level: n >= 5 ? "expert" : n >= 3 ? "strong" : "working", n });
  }
  skills.sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
  const domains = DOMAINS.map(([d, rx]) => [d, (text.match(rx) ?? []).length]).filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).map(([d]) => d).slice(0, 10);
  const titles = recentTitles(text);
  const years = yearsOf(workSpans(text, today));
  const first = text.split("\n").map((l) => l.trim()).find((l) => l.length > 40 && /[a-z]/.test(l));
  return {
    summary: (first ?? "").slice(0, 1500),
    skills: skills.slice(0, 60).map(({ name, level }) => ({ name, level })),
    experience: { years, recent_titles: titles, ...(domains.length ? { domains } : {}) },
  };
}

// --- The profile file ---

const today10 = (d) => d.toISOString().slice(0, 10);

export function emptyProfile(today = new Date()) {
  return {
    format: PROFILE_FORMAT, created: today10(today), read_by: "hand", summary: "", skills: [],
    experience: { years: 0, recent_titles: [] },
    search: { months: 3, start: today10(today) },
    want: { titles: [], functions: [], levels: [], remote: "ok" },
    rules: [], strengths: [],
  };
}

// Functions and levels the titles point at, for a profile that names titles only.
export function inferWant(titles) {
  const functions = [...new Set(titles.map(classifyFunction))];
  const levels = [...new Set(titles.map(classifyLevel))];
  return { functions: functions.length ? functions : ["other"], levels: levels.length ? levels : ["mid"] };
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const isStrList = (v, max, len) => Array.isArray(v) && v.length <= max && v.every((x) => typeof x === "string" && x.length <= len);

// The same rules as schema/profile.schema.json, with plain messages, for the browser (no Ajv there).
// Returns a list of { path, message }. An empty list means the profile is valid.
export function checkProfile(p) {
  const errs = [];
  const bad = (path, message) => errs.push({ path, message });
  if (!p || typeof p !== "object" || Array.isArray(p)) return [{ path: "", message: "This is not a profile file." }];
  const allowed = ["format", "created", "read_by", "resume_text", "summary", "skills", "experience", "search", "want", "rules", "strengths", "stories", "narratives"];
  for (const k of Object.keys(p)) if (!allowed.includes(k)) bad(k, `"${k}" is not a profile field.`);
  if (p.format !== PROFILE_FORMAT) bad("format", `The format must be ${PROFILE_FORMAT}.`);
  if (typeof p.created !== "string" || !DATE.test(p.created)) bad("created", "The created date must look like 2027-01-04.");
  if (!["local", "ai", "scout_import", "hand"].includes(p.read_by)) bad("read_by", "read_by must be local, ai, scout_import or hand.");
  if (p.resume_text !== undefined && (typeof p.resume_text !== "string" || p.resume_text.length > 40000)) bad("resume_text", "The resume text is longer than 40,000 characters.");
  if (typeof p.summary !== "string" || p.summary.length > 1500) bad("summary", "The summary must be text of at most 1,500 characters.");
  if (!Array.isArray(p.skills) || p.skills.length > 60) bad("skills", "Skills must be a list of at most 60.");
  else p.skills.forEach((s, i) => {
    if (!s || typeof s.name !== "string" || !s.name || s.name.length > 60) bad(`skills[${i}].name`, "Each skill needs a name of at most 60 characters.");
    if (!SKILL_LEVELS.includes(s?.level)) bad(`skills[${i}].level`, `A skill level is one of ${SKILL_LEVELS.join(", ")}.`);
    if (s?.years !== undefined && !(typeof s.years === "number" && s.years >= 0 && s.years <= 60)) bad(`skills[${i}].years`, "Skill years must be 0 to 60.");
    for (const k of Object.keys(s ?? {})) if (!["name", "level", "years"].includes(k)) bad(`skills[${i}].${k}`, `"${k}" is not a skill field.`);
  });
  const e = p.experience;
  if (!e || typeof e !== "object") bad("experience", "Experience is missing.");
  else {
    if (!(typeof e.years === "number" && e.years >= 0 && e.years <= 60)) bad("experience.years", "Years of work must be 0 to 60.");
    if (!isStrList(e.recent_titles, 5, 100)) bad("experience.recent_titles", "Recent titles: at most 5, each at most 100 characters.");
    if (e.domains !== undefined && !isStrList(e.domains, 10, 60)) bad("experience.domains", "Domains: at most 10.");
    if (e.top_title_size !== undefined && !(Number.isInteger(e.top_title_size) && e.top_title_size >= 1 && e.top_title_size <= 1_000_000)) bad("experience.top_title_size", "People at the company of your top title: a whole number from 1 to 1,000,000.");
    for (const k of Object.keys(e)) if (!["years", "recent_titles", "domains", "top_title_size"].includes(k)) bad(`experience.${k}`, `"${k}" is not an experience field.`);
  }
  const s = p.search;
  if (!s || !SEARCH_MONTHS.includes(s.months)) bad("search.months", "Search length is 1, 3, 6 or 12 months.");
  if (!s || typeof s.start !== "string" || !DATE.test(s.start)) bad("search.start", "The search start date must look like 2027-01-04.");
  for (const k of Object.keys(s ?? {})) if (!["months", "start"].includes(k)) bad(`search.${k}`, `"${k}" is not a search field.`);
  const w = p.want;
  if (!w || typeof w !== "object") bad("want", "What you want is missing.");
  else {
    if (!isStrList(w.titles, 10, 80) || !w.titles.length) bad("want.titles", "Name 1 to 10 target titles.");
    if (w.exclude_titles !== undefined && !isStrList(w.exclude_titles, 20, 80)) bad("want.exclude_titles", "At most 20 titles to leave out.");
    if (!Array.isArray(w.functions) || !w.functions.length || !w.functions.every((f) => FUNCTIONS.includes(f))) bad("want.functions", `Pick at least one function: ${FUNCTIONS.join(", ")}.`);
    if (!Array.isArray(w.levels) || !w.levels.length || !w.levels.every((l) => LEVELS.includes(l))) bad("want.levels", `Pick at least one level: ${LEVELS.join(", ")}.`);
    if (w.domains !== undefined && !isStrList(w.domains, 10, 60)) bad("want.domains", "At most 10 domains.");
    if (w.stages !== undefined && !(Array.isArray(w.stages) && w.stages.every((x) => STAGES.includes(x)))) bad("want.stages", `Company stages are ${STAGES.join(", ")}.`);
    if (w.locations !== undefined && !isStrList(w.locations, 10, 80)) bad("want.locations", "At most 10 places.");
    if (!REMOTE.includes(w.remote)) bad("want.remote", "Remote is only, ok or no.");
    if (w.pay_floor !== undefined && !(Number.isInteger(w.pay_floor) && w.pay_floor >= 0)) bad("want.pay_floor", "The pay floor is a whole number of dollars.");
    const keys = ["titles", "exclude_titles", "functions", "levels", "domains", "stages", "locations", "remote", "pay_floor"];
    for (const k of Object.keys(w)) if (!keys.includes(k)) bad(`want.${k}`, `"${k}" is not a field of what you want.`);
  }
  if (!isStrList(p.rules, 15, 200)) bad("rules", "Rules: at most 15, each at most 200 characters.");
  if (!isStrList(p.strengths, 5, 200)) bad("strengths", "Strengths: at most 5, each at most 200 characters.");
  if (p.stories !== undefined) errs.push(...checkStories(p.stories));
  if (p.narratives !== undefined) errs.push(...checkNarratives(p.narratives));
  return errs;
}

// --- Job scout profile.md ---

const list = (a) => a.join(", ");
const STAGE_WORDS = { seed: "seed", early: "early stage", growth: "growth stage", late: "late stage", public: "public", nonprofit: "nonprofit", any: "any stage" };

export function toScoutProfileMd(p) {
  const w = p.want;
  const who = [p.summary.trim()];
  if (p.skills.length) who.push(`Skills: ${p.skills.map((s) => `${s.name} (${s.level}${s.years ? `, ${s.years} years` : ""})`).join("; ")}.`);
  who.push(`Experience: ${p.experience.years} years.${p.experience.recent_titles.length ? ` Recent titles: ${list(p.experience.recent_titles)}.` : ""}${p.experience.domains?.length ? ` Domains: ${list(p.experience.domains)}.` : ""}`);
  const where = w.remote === "only" ? "remote only" : [...(w.locations ?? []), ...(w.remote === "ok" ? ["remote"] : [])].join(", ") || "anywhere, on site";
  const wantLines = [
    `- Roles: ${list(w.titles)}.`,
    `- Functions: ${list(w.functions)}. Levels: ${list(w.levels)}.`,
    w.domains?.length ? `- Domain: ${list(w.domains)}.` : "",
    w.stages?.length ? `- Company: ${list(w.stages.map((s) => STAGE_WORDS[s]))}.` : "",
    `- Location: ${where}.`,
    `- Search: ${p.search.months} months, starting ${p.search.start}.`,
    w.pay_floor ? `- Pay floor: $${w.pay_floor.toLocaleString("en-US")} base a year.` : "",
  ].filter(Boolean);
  const rules = [...p.rules.map((r) => `- ${r}`), ...(w.exclude_titles?.length ? [`- Not these titles: ${list(w.exclude_titles)}.`] : [])];
  return [
    "# My profile", "",
    `Exported from Lodelock on ${p.created}. The scorer reads it every run. Facts only.`, "",
    "## Who I am", ...who, "",
    "## What I want", ...wantLines, "",
    "## Rules (drop the posting if it breaks one)", ...(rules.length ? rules : ["- None."]), "",
    "## Strengths to lead with", ...p.strengths.map((s, i) => `${i + 1}. ${s}`), "",
  ].join("\n");
}

const splitList = (s) => String(s).replace(/\.\s*$/, "").split(/\s*(?:,|;|\bor\b|\band\b)\s*/i).map((x) => x.trim()).filter(Boolean);

// Read a job scout profile.md back. Lines it cannot map go into summary, so nothing is lost.
export function fromScoutProfileMd(md, today = new Date()) {
  const p = emptyProfile(today);
  p.read_by = "scout_import";
  const sections = {};
  let cur = null;
  for (const line of String(md).replace(/\r\n?/g, "\n").split("\n")) {
    const h = /^##\s+(.*)$/.exec(line);
    if (h) {
      const t = h[1].toLowerCase();
      cur = t.startsWith("who") ? "who" : t.startsWith("what") ? "want" : t.startsWith("rules") ? "rules" : t.startsWith("strength") ? "strengths" : "other";
      sections[cur] ??= [];
      continue;
    }
    if (cur) sections[cur].push(line);
  }
  const extra = [];
  const who = [];
  for (const line of sections.who ?? []) {
    const t = line.trim();
    let m;
    if ((m = /^Skills:\s*(.*)$/i.exec(t))) {
      for (const part of m[1].replace(/\.$/, "").split(/\s*;\s*/)) {
        const sm = /^(.+?)\s*\((\w+)(?:,\s*([\d.]+) years)?\)$/.exec(part);
        if (sm && SKILL_LEVELS.includes(sm[2])) p.skills.push({ name: sm[1].trim(), level: sm[2], ...(sm[3] ? { years: Number(sm[3]) } : {}) });
        else if (part.trim()) p.skills.push({ name: part.trim().slice(0, 60), level: "working" });
      }
    } else if ((m = /^Experience:\s*([\d.]+) years\.(.*)$/i.exec(t))) {
      p.experience.years = Number(m[1]);
      const titles = /Recent titles:\s*([^.]*)\./i.exec(m[2]);
      const doms = /Domains:\s*([^.]*)\./i.exec(m[2]);
      if (titles) p.experience.recent_titles = titles[1].split(/\s*,\s*/).filter(Boolean).slice(0, 5);
      if (doms) p.experience.domains = doms[1].split(/\s*,\s*/).filter(Boolean).slice(0, 10);
    } else who.push(line);
  }
  for (const line of sections.want ?? []) {
    const t = line.trim().replace(/^[-*]\s*/, "");
    if (!t) continue;
    let m;
    if ((m = /^Roles?:\s*(.*)$/i.exec(t))) p.want.titles = splitList(m[1]).slice(0, 10);
    else if ((m = /^Functions:\s*([^.]*)\.(?:\s*Levels:\s*([^.]*)\.)?/i.exec(t))) {
      p.want.functions = m[1].split(/\s*,\s*/).filter((f) => FUNCTIONS.includes(f));
      if (m[2]) p.want.levels = m[2].split(/\s*,\s*/).filter((l) => LEVELS.includes(l));
    } else if ((m = /^Domains?:\s*(.*)$/i.exec(t))) {
      // The first sentence lists the fields. A later sentence or a long item stays as text in the summary.
      const [first, ...rest] = m[1].split(/(?<=\.)\s+/);
      const items = splitList(first.replace(/\bfirst\b/i, ""));
      const fit = items.filter((x) => x.length <= 60);
      if (fit.length) p.want.domains = fit.slice(0, 10);
      if (rest.length || fit.length < items.length || /\bfirst\b/i.test(first)) extra.push(`Domain: ${m[1]}`);
    }
    else if ((m = /^Company:\s*(.*)$/i.exec(t))) {
      const words = m[1].toLowerCase();
      const stages = [];
      if (/\bseed\b/.test(words)) stages.push("seed");
      if (/\bearly\b|series a/.test(words)) stages.push("early");
      if (/\bgrowth\b|series [bc]/.test(words)) stages.push("growth");
      if (/\blate\b/.test(words)) stages.push("late");
      if (/\bpublic\b/.test(words)) stages.push("public");
      if (/non-?profit/.test(words)) stages.push("nonprofit");
      if (/\bany\b/.test(words)) stages.push("any");
      if (stages.length) p.want.stages = stages;
      if (!stages.length || !/^[\w\s,.-]+$/.test(m[1]) || /inside|team|only if/i.test(m[1])) extra.push(`Company: ${m[1]}`);
    } else if ((m = /^Location:\s*(.*)$/i.exec(t))) {
      const v = m[1].replace(/\.$/, "");
      if (/^remote only$/i.test(v)) p.want.remote = "only";
      else {
        const parts = splitList(v);
        const remote = parts.some((x) => /\bremote\b/i.test(x));
        p.want.remote = remote ? "ok" : "no";
        const places = parts.filter((x) => !/\bremote\b/i.test(x) && !/^anywhere/i.test(x) && !/^on site$/i.test(x));
        if (places.length) p.want.locations = places.slice(0, 10).map((x) => x.slice(0, 80));
        if (/within|miles|hybrid|in the us/i.test(v)) extra.push(`Location: ${v}.`);
      }
    } else if ((m = /^Search:\s*(\d+) months?(?:, starting (\d{4}-\d{2}-\d{2}))?/i.exec(t))) {
      const months = Number(m[1]);
      if (SEARCH_MONTHS.includes(months)) p.search.months = months;
      if (m[2]) p.search.start = m[2];
    } else if ((m = /^Pay floor:\s*\$?([\d,]+)/i.exec(t))) p.want.pay_floor = Number(m[1].replace(/,/g, ""));
    else extra.push(t);
  }
  for (const line of sections.rules ?? []) {
    const t = line.trim().replace(/^[-*]\s*/, "");
    if (!t || /^none\.?$/i.test(t)) continue;
    const m = /^Not these titles:\s*(.*)$/i.exec(t);
    if (m) p.want.exclude_titles = m[1].replace(/\.$/, "").split(/\s*,\s*/).filter(Boolean).slice(0, 20);
    else p.rules.push(t.slice(0, 200));
  }
  p.rules = p.rules.slice(0, 15);
  for (const line of sections.strengths ?? []) {
    const t = line.trim().replace(/^(\d+[.)]|[-*])\s*/, "");
    if (t) p.strengths.push(t.slice(0, 200));
  }
  if (p.strengths.length > 5) { extra.push(...p.strengths.slice(5).map((s) => `Strength: ${s}`)); p.strengths = p.strengths.slice(0, 5); }
  for (const line of sections.other ?? []) if (line.trim()) extra.push(line.trim());
  if (!p.want.functions.length || !p.want.levels.length) {
    const inferred = inferWant(p.want.titles);
    if (!p.want.functions.length) p.want.functions = inferred.functions;
    if (!p.want.levels.length) p.want.levels = inferred.levels;
  }
  p.summary = [who.join("\n").trim(), ...extra].filter(Boolean).join("\n").slice(0, 1500);
  return p;
}

// --- Job scout config.toml parts ---

const tomlStr = (s) => `"${String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
const tomlList = (a) => `[${a.map(tomlStr).join(", ")}]`;
const rxEscape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// A title becomes a job scout title rule: its words in order, whole words, any spacing.
export const titleRule = (t) => `\\b${t.trim().toLowerCase().split(/\s+/).map(rxEscape).join("\\s+")}\\b`;

export function toScoutConfig(p) {
  const w = p.want;
  const queries = [];
  for (const t of w.titles.slice(0, 3)) for (const d of (w.domains?.length ? w.domains.slice(0, 2) : [""])) queries.push(`${t} ${d}`.trim());
  const locations = w.remote === "only" ? ["\\bremote\\b"] : (w.locations ?? []).map(rxEscape);
  return [
    `# Exported from Lodelock on ${p.created}. Copy these parts into your config.toml.`,
    "# They replace the job scout defaults for the same keys. Your [boards], [registry] and [notify] parts stay yours.",
    `profile = "profile.md"`,
    "",
    "[search]",
    `title_include = ${tomlList(w.titles.map(titleRule))}`,
    `title_exclude = ${tomlList((w.exclude_titles ?? []).map(titleRule))}`,
    "title_extra = []",
    `location_include = ${tomlList(locations)}`,
    `remote_ok = ${w.remote !== "no"}`,
    `max_age_days = ${p.search.months === 1 ? 7 : 14}`,
    "",
    "[pay]",
    `floor = ${w.pay_floor ?? 0}`,
    "",
    "[discovery]",
    `queries = ${tomlList(queries)}`,
    "",
  ].join("\n");
}

// The text the AI read sends: the resume without contact lines, at most 30,000 characters.
export function aiReadRequest(resume) {
  const { text, removed } = stripContact(resume);
  return { resume: text.slice(0, 30000), removed };
}

// Merge an AI or local read into a profile, keeping what the person set.
export function applyRead(profile, read, by) {
  return {
    ...profile,
    read_by: by,
    summary: profile.summary || read.summary || "",
    skills: read.skills.slice(0, 60),
    experience: { ...read.experience, recent_titles: read.experience.recent_titles.slice(0, 5) },
  };
}

// --- The AI read ---

// The shape the Worker asks Claude for. It matches the profile's summary, skills and experience.
export const READ_SCHEMA = {
  type: "object", additionalProperties: false, required: ["summary", "skills", "experience"],
  properties: {
    summary: { type: "string", description: "Two or three plain sentences: the person's work, years and domains. No name, no contact details." },
    skills: {
      type: "array", description: "Up to 30 skills the resume shows, most used first.",
      items: {
        type: "object", additionalProperties: false, required: ["name", "level", "years"],
        properties: {
          name: { type: "string", description: "The skill in 1 to 4 words, for example 'Python' or 'Data pipelines'." },
          level: { enum: SKILL_LEVELS, description: "expert: years of daily use and led others in it. strong: used across jobs. working: used in one job. learning: named as learning." },
          years: { type: "number", description: "Years of use the resume supports. 0 if it does not say." },
        },
      },
    },
    experience: {
      type: "object", additionalProperties: false, required: ["years", "recent_titles", "domains"],
      properties: {
        years: { type: "number", description: "Total years of work, from the dates. Overlapping jobs count once." },
        recent_titles: { type: "array", items: { type: "string" }, description: "Up to 5 job titles, newest first, without company names." },
        domains: { type: "array", items: { type: "string" }, description: "Up to 5 fields the person worked in, such as health or climate, one or two words each." },
      },
    },
  },
};

// A read from the Worker, cleaned to fit the profile schema, or null if it does not have the shape.
export function cleanRead(r) {
  if (!r || typeof r !== "object" || typeof r.summary !== "string" || !Array.isArray(r.skills) || !r.experience) return null;
  const e = r.experience;
  if (typeof e.years !== "number" || !Array.isArray(e.recent_titles)) return null;
  const str = (v, n) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
  const skills = [];
  for (const s of r.skills) {
    const name = str(s?.name, 60);
    if (!name || !SKILL_LEVELS.includes(s?.level) || skills.some((x) => x.name.toLowerCase() === name.toLowerCase())) continue;
    const years = typeof s.years === "number" && s.years > 0 && s.years <= 60 ? Math.round(s.years * 2) / 2 : undefined;
    skills.push({ name, level: s.level, ...(years ? { years } : {}) });
  }
  const domains = (Array.isArray(e.domains) ? e.domains : []).map((d) => str(d, 60)).filter(Boolean).slice(0, 10);
  return {
    summary: str(r.summary, 1500),
    skills: skills.slice(0, 60),
    experience: {
      years: Math.max(0, Math.min(60, Math.round(e.years * 2) / 2)),
      recent_titles: e.recent_titles.map((t) => str(t, 100)).filter(Boolean).slice(0, 5),
      ...(domains.length ? { domains } : {}),
    },
  };
}
