// The keyword check: how many of a posting's keywords a resume uses. Runs in the browser and in Node (tests).
// The resume never leaves the browser. This is a keyword match, not an ATS score: no ATS publishes how it ranks.
// All calls to the vendored library go through this file, so a Lodelock scorer can replace it here.
import { analyzeResume } from "./vendor/ats-checker/index.mjs";

export const KEYWORD_LIB = { name: "@pranavraut033/ats-checker", version: "2.0.0", license: "MIT" };
// A posting shorter than this gives no basis for a match. The library scores an empty posting at about 60.
export const MIN_POSTING_WORDS = 40;

const words = (s) => (String(s ?? "").match(/[\p{L}\p{N}+#.]+/gu) ?? []).length;
const norm = (s) => String(s).toLowerCase().replace(/\s+/g, " ").trim();
const named = (text, term) => new RegExp(`(^|[^\\p{L}\\p{N}])${term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^\\p{L}\\p{N}])`, "iu").test(text);
const uniq = (list) => [...new Set(list.map(norm).filter(Boolean))];

// Terms the library pulls from a posting that are not skills: web addresses, and fragments such as "multi-week+".
const NOISE = /(\.(com|org|io|net|ai|co|dev|app|jobs)$)|\/|^[^a-z0-9]|[+]$(?<!c\+\+)|^\d+$/i;
const keep = (t) => t.length >= 2 && t.length <= 40 && !NOISE.test(t);

// Returns { basis: false, reason } or { basis: true, score, overall, notes, matched, missing, lib }.
// score: the share of the posting's keywords the resume uses, 0 to 100. This is the keyword match.
// overall: the library's own score, which also takes points off for resume sections and format.
// today pins the date the library uses for "Present" in a resume, so the same input gives the same score.
export function keywordMatch(resume, posting, { today = new Date() } = {}) {
  if (words(posting) < MIN_POSTING_WORDS) return { basis: false, reason: "No basis for a match: the posting has too little text." };
  if (words(resume) < 30) return { basis: false, reason: "Add your resume text first." };
  const r = analyzeResume({ resumeText: String(resume), jobDescription: String(posting), config: { referenceDate: new Date(today).toISOString().slice(0, 10) } });
  // The library also lists skills from its own default profile. Keep only the ones the posting names.
  const inPosting = (t) => named(posting, t);
  const matched = uniq([...r.matchedKeywords, ...r.matchedSkills.filter(inPosting)]).filter(keep);
  const missing = uniq([...r.missingKeywords, ...r.missingSkills.filter(inPosting)]).filter(keep).filter((t) => !matched.includes(t));
  const total = matched.length + missing.length;
  if (!total) return { basis: false, reason: "No basis for a match: the posting names no keywords the check knows." };
  // Lodelock removes contact lines on purpose, so the library's notes about them do not apply.
  const notes = r.warnings.filter((w) => /penalty/i.test(w) && !/contact|email|phone/i.test(w));
  return {
    basis: true, score: Math.round((matched.length / total) * 100), overall: Math.max(0, Math.min(100, Math.round(r.score))),
    notes, matched, missing, lib: KEYWORD_LIB,
  };
}
