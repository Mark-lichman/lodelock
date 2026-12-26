import { ROLE_NOUNS, unique, clamp, mergeKeywordRegistries, defaultKeywordRegistry, softwareEngineerProfile, buildCategoryIndex, deriveSkillAliases, normalizeWhitespace, splitLines, detectFormatting, normalizeSkills, tokenize, normalizeForComparison, STOP_WORDS, normalizeSkill, countFrequencies, escapeRegExp, fuzzyEqual, stem } from './chunk-JAFFS7YZ.mjs';
export { defaultKeywordRegistry, defaultProfiles, defaultSkillAliases } from './chunk-JAFFS7YZ.mjs';

// src/utils/languages.ts
var KNOWN_LANGUAGES = [
  "english",
  "spanish",
  "french",
  "german",
  "italian",
  "portuguese",
  "dutch",
  "russian",
  "mandarin",
  "chinese",
  "cantonese",
  "japanese",
  "korean",
  "arabic",
  "hindi",
  "polish",
  "turkish",
  "vietnamese",
  "swedish",
  "norwegian",
  "danish",
  "finnish",
  "greek",
  "hebrew",
  "thai",
  "indonesian",
  "ukrainian",
  "czech"
];
var LANGUAGE_ALIASES = {
  mandarin: "chinese",
  cantonese: "chinese"
};
var LEVEL_RANK = {
  a1: 1,
  a2: 2,
  b1: 3,
  b2: 4,
  c1: 5,
  c2: 6,
  basic: 1,
  elementary: 1,
  limited: 2,
  conversational: 3,
  intermediate: 3,
  professional: 4,
  "upper intermediate": 4,
  advanced: 4,
  fluent: 5,
  native: 6,
  "native speaker": 6,
  bilingual: 6,
  // German
  grundkenntnisse: 1,
  gering: 2,
  gut: 3,
  fortgeschritten: 4,
  flie\u00DFend: 5,
  muttersprache: 6,
  muttersprachler: 6,
  // French
  d\u00E9butant: 1,
  \u00E9l\u00E9mentaire: 1,
  limit\u00E9: 2,
  interm\u00E9diaire: 3,
  avanc\u00E9: 4,
  courant: 5,
  natif: 6,
  "langue maternelle": 6,
  bilingue: 6
};
var LANGUAGE_GROUP = KNOWN_LANGUAGES.join("|");
var LEVEL_GROUP = Object.keys(LEVEL_RANK).sort((a, b) => b.length - a.length).map((l) => l.replace(/\s+/g, "\\s+")).join("|");
var BOUNDARY_START = "(?:^|(?<=[^a-z\xE0-\xFF]))";
var BOUNDARY_END = "(?:$|(?=[^a-z\xE0-\xFF]))";
var LANGUAGE_LEVEL_RE = new RegExp(
  `\\b(${LANGUAGE_GROUP})\\b(?:\\s*[\\(:\\-]?\\s*(${BOUNDARY_START}(?:${LEVEL_GROUP})${BOUNDARY_END}|[abc][12]))?`,
  "gi"
);
var LEVEL_BEFORE_LANGUAGE_RE = new RegExp(
  `${BOUNDARY_START}(${LEVEL_GROUP})${BOUNDARY_END}\\s+(?:in\\s+)?(${LANGUAGE_GROUP})\\b`,
  "gi"
);
function canonicalLanguage(name) {
  const lower = name.toLowerCase();
  return LANGUAGE_ALIASES[lower] ?? lower;
}
function toParsedLanguage(name, level) {
  const normalizedLevel = level?.toLowerCase().replace(/\s+/g, " ");
  return {
    name: canonicalLanguage(name),
    level: normalizedLevel,
    levelRank: normalizedLevel ? LEVEL_RANK[normalizedLevel] : void 0
  };
}
function parseLanguageMentions(text) {
  const found = /* @__PURE__ */ new Map();
  for (const match of text.matchAll(LANGUAGE_LEVEL_RE)) {
    const parsed = toParsedLanguage(match[1], match[2]);
    const existing = found.get(parsed.name);
    if (!existing || (parsed.levelRank ?? 0) > (existing.levelRank ?? 0)) {
      found.set(parsed.name, parsed);
    }
  }
  for (const match of text.matchAll(LEVEL_BEFORE_LANGUAGE_RE)) {
    const parsed = toParsedLanguage(match[2], match[1]);
    const existing = found.get(parsed.name);
    if (!existing || (parsed.levelRank ?? 0) > (existing.levelRank ?? 0)) {
      found.set(parsed.name, parsed);
    }
  }
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name));
}
function diffLanguages(resumeLanguages, requiredLanguages) {
  const byName = new Map(resumeLanguages.map((l) => [l.name, l]));
  const matched = [];
  const missing = [];
  for (const required of requiredLanguages) {
    const have = byName.get(required.name);
    const requiredRank = required.levelRank ?? 0;
    const haveRank = have?.levelRank ?? 0;
    if (have && haveRank >= requiredRank) {
      matched.push(required);
    } else {
      missing.push(required);
    }
  }
  return { matched, missing };
}

// src/utils/titles.ts
var SENIORITY_SIGNALS = [
  { seniority: "principal", pattern: /\bprincipal\b/i },
  { seniority: "lead", pattern: /\b(lead|staff|head of|director)\b/i },
  { seniority: "senior", pattern: /\b(senior|sr\.?)\b/i },
  {
    seniority: "junior",
    pattern: /\b(junior|jr\.?|entry[\s-]?level|intern(?:ship)?|associate)\b/i
  }
];
var SENIORITY_RANK = {
  junior: 0,
  mid: 1,
  senior: 2,
  lead: 3,
  principal: 4
};
function inferSeniority(titles) {
  let best;
  for (const title of titles) {
    for (const { seniority, pattern } of SENIORITY_SIGNALS) {
      if (pattern.test(title)) {
        if (!best || SENIORITY_RANK[seniority] > SENIORITY_RANK[best]) {
          best = seniority;
        }
        break;
      }
    }
  }
  return best;
}
function normalizeTitle(title) {
  return title.toLowerCase().replace(/[.,/#!$%^&*;:{}=_`~()]/g, " ").replace(/\s+/g, " ").trim();
}
function titleTokens(title) {
  const tokens = normalizeTitle(title).split(" ").filter((t) => t && !STOP_WORDS.has(t)).map((t) => stem(t));
  return new Set(tokens);
}
function titleMatch(resumeTitles, jdRoleKeywords) {
  const keywords = jdRoleKeywords.map((k) => stem(normalizeTitle(k))).filter(Boolean);
  if (keywords.length === 0) {
    return 0;
  }
  const resumeTokenSets = resumeTitles.map(titleTokens);
  const roleNounStems = new Set(ROLE_NOUNS.map((n) => stem(n)));
  let matched = 0;
  for (const keyword of keywords) {
    const isRoleNoun = roleNounStems.has(keyword);
    const hit = resumeTokenSets.some((tokens) => {
      if (tokens.has(keyword)) {
        return true;
      }
      return isRoleNoun && [...tokens].some((t) => roleNounStems.has(t) && t === keyword);
    });
    if (hit) {
      matched += 1;
    }
  }
  return matched / keywords.length;
}

// src/core/parser/jd.parser.ts
var DEGREE_VARIANTS = [
  [/\b(?:bachelor(?:'s)?|b\.s\.?|bs\.?|bsc\.?|licence)\b/i, "bachelor"],
  [/\b(?:master(?:'s)?|m\.s\.?|ms\.?|msc\.?|diplom)\b/i, "master"],
  [/\b(?:phd|ph\.d\.?|doctorate|doktor|doctorat)\b/i, "phd"],
  [/\bmba\b/i, "mba"],
  [/\bassociate(?:'s)?\b/i, "associate"]
];
function extractRequiredSkills(lines) {
  const required = [];
  for (const line of lines) {
    if (/must|require|required|need/i.test(line)) {
      required.push(...tokenize(line));
    }
  }
  return required;
}
function extractPreferredSkills(lines) {
  const preferred = [];
  for (const line of lines) {
    if (/preferred|nice to have|plus/i.test(line)) {
      preferred.push(...tokenize(line));
    }
  }
  return preferred;
}
var REQUIRED_HEADER_RE = /^(?:requirements?|must[\s-]?haves?|required\s+skills?|required\s+qualifications?|qualifications?|minimum\s+qualifications?)\s*:?\s*$/i;
var PREFERRED_HEADER_RE = /^(?:preferred(?:\s+skills?|\s+qualifications?)?|nice[\s-]?to[\s-]?haves?|bonus(?:\s+points?)?|pluses?)\s*:?\s*$/i;
var OTHER_HEADER_RE = /^(?:responsibilities|duties|about(?:\s+the)?(?:\s+role|\s+us|\s+company|\s+team)?|what\s+you.?ll\s+do|who\s+you\s+are|benefits|perks|compensation|how\s+to\s+apply|overview|summary|about)\s*:?\s*$/i;
function extractHeaderScopedSkills(lines) {
  const required = [];
  const preferred = [];
  let scope = null;
  for (const line of lines) {
    if (REQUIRED_HEADER_RE.test(line)) {
      scope = "required";
      continue;
    }
    if (PREFERRED_HEADER_RE.test(line)) {
      scope = "preferred";
      continue;
    }
    if (OTHER_HEADER_RE.test(line)) {
      scope = null;
      continue;
    }
    if (scope === "required") {
      required.push(...tokenize(line));
    } else if (scope === "preferred") {
      preferred.push(...tokenize(line));
    }
  }
  return { required, preferred };
}
var ROLE_NOUN_RE = new RegExp(`(${ROLE_NOUNS.join("|")})`, "gi");
function extractRoleKeywords(text) {
  const roleMatches = text.match(ROLE_NOUN_RE) ?? [];
  const fallback = roleMatches.length === 0 ? [text.split(/\n/)[0] ?? ""] : [];
  return unique(tokenize([...roleMatches, ...fallback].join(" ")));
}
function extractTitleContextLines(text) {
  const lines = splitLines(text);
  const roleLines = lines.filter((line) => line.match(ROLE_NOUN_RE) !== null);
  return roleLines.length > 0 ? roleLines : lines.slice(0, 1);
}
function extractMinExperience(text) {
  const match = text.match(
    /(\d{1,2})\+?\s*(?:years?|yrs\.?|jahre?|ans?|années?)/i
  );
  if (!match) return void 0;
  const parsed = Number.parseInt(match[1], 10);
  return parsed <= 60 ? parsed : void 0;
}
var SURFACE_TOKEN_RE = /[a-z0-9][a-z0-9.#+\-/]*[a-z0-9#+]/gi;
function collectKeywordSurfaceForms(rawText, aliases) {
  const matches = rawText.match(SURFACE_TOKEN_RE) ?? [];
  const surfaceForms = {};
  for (const match of matches) {
    const canonical = normalizeSkill(match, aliases);
    if (!(canonical in surfaceForms)) {
      surfaceForms[canonical] = match;
    }
  }
  return surfaceForms;
}
var LANG_SECTION_RE = /^\s*(?:languages?|sprache|langue)s?\s*[:\-–—]?\s*/i;
var LANG_REQUIREMENT_HINT_RE = /\b(fluent|required|must|need|speak|proficient|native|conversational|intermediate|advanced|professional|[abc][12])\b/i;
function isLanguageRequired(lang, jobDescription) {
  return splitLines(jobDescription).some((line) => {
    const lower = line.toLowerCase();
    if (!lower.includes(lang.name)) return false;
    return LANG_SECTION_RE.test(line) || LANG_REQUIREMENT_HINT_RE.test(line);
  });
}
var YEARS_BEFORE_SKILL_RE = /(\d{1,2})\+?\s*years?\s*(?:of|in|with)?\s*((?:[a-z0-9][a-z0-9.#+\-/]*\s*){1,4})/gi;
var SKILL_BEFORE_YEARS_RE = /((?:[a-z0-9][a-z0-9.#+\-/]*[\s,]*){1,4})\(?(\d{1,2})\+?\s*years?\)?/gi;
function extractSkillExperienceRequirements(lines, skillVocab, aliases) {
  const requirements = /* @__PURE__ */ new Map();
  const record = (rawWord, years) => {
    if (!Number.isFinite(years) || years <= 0 || years > 60) return;
    const canonical = normalizeSkill(rawWord, aliases);
    if (!skillVocab.has(rawWord.toLowerCase()) && !skillVocab.has(canonical))
      return;
    const existing = requirements.get(canonical);
    if (existing === void 0 || years > existing) {
      requirements.set(canonical, years);
    }
  };
  for (const line of lines) {
    for (const re of [YEARS_BEFORE_SKILL_RE, SKILL_BEFORE_YEARS_RE]) {
      re.lastIndex = 0;
      let match;
      while (match = re.exec(line)) {
        const years = Number.parseInt(
          re === YEARS_BEFORE_SKILL_RE ? match[1] : match[2],
          10
        );
        const candidateWords = tokenize(
          re === YEARS_BEFORE_SKILL_RE ? match[2] : match[1]
        );
        for (const word of candidateWords) record(word, years);
      }
    }
  }
  return [...requirements.entries()].map(([skill, years]) => ({ skill, years })).sort((a, b) => a.skill.localeCompare(b.skill));
}
function extractDegreeLevels(text) {
  const found = /* @__PURE__ */ new Set();
  for (const [pattern, canonical] of DEGREE_VARIANTS) {
    if (pattern.test(text)) found.add(canonical);
  }
  return [...found];
}
function parseJobDescription(jobDescription, config) {
  const normalizedText = normalizeWhitespace(jobDescription);
  const lines = splitLines(jobDescription);
  const skillVocab = /* @__PURE__ */ new Set();
  for (const [canonical, aliases] of Object.entries(config.skillAliases)) {
    skillVocab.add(canonical.toLowerCase());
    for (const alias of aliases) skillVocab.add(alias.toLowerCase());
  }
  for (const s of config.profile?.mandatorySkills ?? [])
    skillVocab.add(s.toLowerCase());
  for (const s of config.profile?.optionalSkills ?? [])
    skillVocab.add(s.toLowerCase());
  const isSkillLike = (t) => {
    if (skillVocab.has(t)) return true;
    if (/[.#+]/.test(t) && /[a-z]/.test(t)) return true;
    if (t.includes("/"))
      return t.split("/").some((p) => p.length >= 2 && !STOP_WORDS.has(p));
    return false;
  };
  const headerScoped = extractHeaderScopedSkills(lines);
  const requiredSkillsRaw = unique([
    ...extractRequiredSkills(lines),
    ...headerScoped.required
  ]).filter(isSkillLike);
  const preferredSkillsRaw = unique([
    ...extractPreferredSkills(lines),
    ...headerScoped.preferred
  ]).filter(isSkillLike);
  const requiredSkills = normalizeSkills(
    requiredSkillsRaw,
    config.skillAliases
  );
  const preferredSkills = normalizeSkills(
    preferredSkillsRaw,
    config.skillAliases
  );
  const bodyTokens = tokenize(normalizedText).filter(isSkillLike);
  const roleKeywords = extractRoleKeywords(jobDescription);
  const keywords = unique([
    ...requiredSkills,
    ...preferredSkills,
    ...roleKeywords,
    ...bodyTokens
  ]);
  const skillExperienceRequirements = extractSkillExperienceRequirements(
    lines,
    skillVocab,
    config.skillAliases
  );
  return {
    raw: jobDescription,
    normalizedText,
    requiredSkills,
    preferredSkills,
    roleKeywords,
    keywords,
    minExperienceYears: extractMinExperience(jobDescription),
    skillExperienceRequirements,
    educationRequirements: extractDegreeLevels(jobDescription),
    keywordSurfaceForms: collectKeywordSurfaceForms(
      jobDescription,
      config.skillAliases
    ),
    // A language only counts as required if its mention carries a requirement/level cue
    // or sits in a "Languages:" line — plain references ("our Berlin office") don't count.
    requiredLanguages: parseLanguageMentions(jobDescription).filter(
      (lang) => isLanguageRequired(lang, jobDescription)
    ),
    seniority: inferSeniority(extractTitleContextLines(jobDescription))
  };
}

// src/utils/dates.ts
var MONTHS = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
  // German
  januar: 1,
  j\u00E4nner: 1,
  februar: 2,
  m\u00E4rz: 3,
  maerz: 3,
  mai: 5,
  juni: 6,
  juli: 7,
  oktober: 10,
  dezember: 12,
  // French
  janvier: 1,
  f\u00E9vrier: 2,
  fevrier: 2,
  mars: 3,
  avril: 4,
  juin: 6,
  juillet: 7,
  ao\u00FBt: 8,
  aout: 8,
  septembre: 9,
  octobre: 10,
  novembre: 11,
  d\u00E9cembre: 12,
  decembre: 12
};
function parseDateToken(raw) {
  const cleaned = raw.trim().toLowerCase();
  const monthMatch = cleaned.match(/([a-zà-ÿ]{3,9})\s*(\d{4})/i);
  if (monthMatch) {
    const monthName = monthMatch[1].toLowerCase();
    const year = Number.parseInt(monthMatch[2], 10);
    const month = MONTHS[monthName];
    if (!Number.isNaN(year)) {
      return { year, month };
    }
  }
  const slashMatch = cleaned.match(/^(\d{1,2})\/(\d{4})$/);
  if (slashMatch) {
    const month = Number.parseInt(slashMatch[1], 10);
    const year = Number.parseInt(slashMatch[2], 10);
    if (month >= 1 && month <= 12 && !Number.isNaN(year)) {
      return { year, month };
    }
  }
  const yearMatch = cleaned.match(/(20\d{2}|19\d{2})/);
  if (yearMatch) {
    const year = Number.parseInt(yearMatch[1], 10);
    return { year };
  }
  return null;
}
function monthsBetween(start, end) {
  const startMonth = start.month ?? 1;
  const endMonth = end.month ?? 12;
  return (end.year - start.year) * 12 + (endMonth - startMonth + 1);
}
function parseDateRange(text, referenceDate) {
  const normalized = text.trim();
  const rangeMatch = normalized.match(
    /(\d{1,2}\/\d{4}|[A-Za-zà-ÿ]{3,9}\s+\d{4}|\d{4})\s*(?:-|to|through|until|bis|jusqu'à|à|–|—)\s*(Present|Current|Now|Aktuell|Heute|Actuellement|Présent|\d{1,2}\/\d{4}|[A-Za-zà-ÿ]{3,9}\s+\d{4}|\d{4})/i
  );
  if (!rangeMatch) {
    return null;
  }
  const startToken = parseDateToken(rangeMatch[1]);
  const endRaw = rangeMatch[2];
  const isPresent = /present|current|now|aktuell|heute|actuellement|présent|actuel/i.test(
    endRaw
  );
  const endToken = isPresent ? void 0 : parseDateToken(endRaw);
  if (!startToken) {
    return null;
  }
  const ref = referenceDate ?? /* @__PURE__ */ new Date();
  const endTokenResolved = endToken ?? {
    year: ref.getFullYear(),
    month: ref.getMonth() + 1
  };
  const durationInMonths = monthsBetween(startToken, endTokenResolved);
  return {
    raw: normalized,
    start: rangeMatch[1],
    end: isPresent ? "present" : rangeMatch[2],
    durationInMonths: durationInMonths > 0 ? durationInMonths : void 0,
    startYear: startToken.year,
    startMonth: startToken.month,
    endYear: endTokenResolved.year,
    endMonth: endTokenResolved.month
  };
}
function sumExperienceYears(ranges) {
  const withBounds = ranges.filter(
    (r) => r.startYear !== void 0 && r.endYear !== void 0
  );
  if (withBounds.length === ranges.length && ranges.length > 0) {
    const toIndex = (year, month) => year * 12 + month;
    const intervals = withBounds.map((r) => ({
      s: toIndex(r.startYear, r.startMonth ?? 1),
      e: toIndex(r.endYear, r.endMonth ?? 12)
    })).sort((a, b) => a.s - b.s);
    let totalMonths = 0;
    let curStart = intervals[0].s;
    let curEnd = intervals[0].e;
    for (let i = 1; i < intervals.length; i++) {
      const { s, e } = intervals[i];
      if (s <= curEnd) {
        curEnd = Math.max(curEnd, e);
      } else {
        totalMonths += curEnd - curStart + 1;
        curStart = s;
        curEnd = e;
      }
    }
    totalMonths += curEnd - curStart + 1;
    return Number((totalMonths / 12).toFixed(2));
  }
  const months = ranges.reduce(
    (total, r) => total + (r.durationInMonths ?? 0),
    0
  );
  return Number((months / 12).toFixed(2));
}
function detectEmploymentGaps(entries, minGapMonths = 3) {
  const toIndex = (year, month) => year * 12 + month;
  const intervals = entries.filter(
    (e) => e.dates?.startYear !== void 0 && e.dates?.endYear !== void 0
  ).map((e) => ({
    s: toIndex(e.dates.startYear, e.dates.startMonth ?? 1),
    e: toIndex(e.dates.endYear, e.dates.endMonth ?? 12),
    label: e.title || e.company || "previous role"
  })).sort((a, b) => a.s - b.s || b.e - a.e);
  if (intervals.length < 2) {
    return [];
  }
  const gaps = [];
  let curEnd = intervals[0].e;
  let curEndLabel = intervals[0].label;
  for (let i = 1; i < intervals.length; i++) {
    const interval = intervals[i];
    if (interval.s <= curEnd + 1) {
      if (interval.e > curEnd) {
        curEnd = interval.e;
        curEndLabel = interval.label;
      }
      continue;
    }
    const gapMonths = interval.s - curEnd - 1;
    if (gapMonths >= minGapMonths) {
      gaps.push({ afterRole: curEndLabel, months: gapMonths });
    }
    curEnd = interval.e;
    curEndLabel = interval.label;
  }
  return gaps;
}

// src/core/parser/resume.parser.ts
var SECTION_ALIASES = {
  summary: [
    "summary",
    "profile",
    "about",
    "zusammenfassung",
    "profil",
    "r\xE9sum\xE9",
    "\xE0 propos"
  ],
  experience: [
    "experience",
    "work experience",
    "professional experience",
    "employment",
    "work history",
    "employment history",
    "erfahrung",
    "berufserfahrung",
    "exp\xE9rience",
    "exp\xE9rience professionnelle"
  ],
  skills: [
    "skills",
    "technical skills",
    "technologies",
    "f\xE4higkeiten",
    "kenntnisse",
    "comp\xE9tences"
  ],
  education: [
    "education",
    "academics",
    "academic background",
    "ausbildung",
    "formation",
    "\xE9tudes"
  ],
  projects: ["projects", "portfolio", "projekte", "projets"],
  certifications: [
    "certifications",
    "licenses",
    "zertifizierungen",
    "certifications professionnelles"
  ]
};
var STRONG_VERBS = [
  "led",
  "managed",
  "built",
  "designed",
  "implemented",
  "developed",
  "created",
  "improved",
  "optimized",
  "launched",
  "architected",
  "delivered",
  "shipped",
  "collaborated",
  "automated",
  "mentored",
  "modernized",
  "reduced",
  "increased"
];
var WEAK_VERBS = [
  "worked",
  "helped",
  "performed",
  "responsible",
  "assisted",
  "participated",
  "involved"
];
var TITLE_SENIORITY_PREFIXES = [
  "senior",
  "lead",
  "principal",
  "staff",
  "vp",
  "director"
];
var TITLE_MODIFIER_WORDS = [
  "software",
  "full\\s*stack",
  "frontend",
  "backend"
];
var TITLE_PREFIX_WORDS = unique([
  ...TITLE_SENIORITY_PREFIXES,
  ...TITLE_MODIFIER_WORDS,
  ...ROLE_NOUNS
]);
var TITLE_RE = new RegExp(`^(${TITLE_PREFIX_WORDS.join("|")})[^,(-]*`, "i");
var METRIC_RE = /\d|%|\$|\bk\+|\bm\+/i;
function classifyAchievement(line) {
  const lower = line.toLowerCase();
  const hasMetric = METRIC_RE.test(line);
  const hasStrongVerb = STRONG_VERBS.some(
    (verb) => new RegExp(`\\b${verb}\\b`).test(lower)
  );
  const hasWeakVerb = WEAK_VERBS.some(
    (verb) => new RegExp(`\\b${verb}\\b`).test(lower)
  );
  if (hasStrongVerb && hasMetric) {
    return {
      text: line,
      strength: "strong",
      reason: "strong verb + quantified impact"
    };
  }
  if (hasWeakVerb) {
    return { text: line, strength: "weak", reason: "weak verb" };
  }
  return { text: line, strength: "weak", reason: "no quantified impact" };
}
var HEADER_TAIL_RE = /^[\s:.\-–—,]*(?:\d{4}\s*(?:[-–—]|to)\s*(?:\d{4}|present|current|now)|\d{4})?[\s:.\-–—,]*$/i;
var MAX_HEADER_LINE_LENGTH = 60;
function detectSection(line) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length > MAX_HEADER_LINE_LENGTH) return null;
  const normalized = trimmed.toLowerCase();
  for (const [section, aliases] of Object.entries(SECTION_ALIASES)) {
    for (const alias of aliases) {
      const safeAlias = escapeRegExp(alias);
      const headerPattern = new RegExp(`^${safeAlias}(.*)$`, "i");
      const match = normalized.match(headerPattern);
      if (match && HEADER_TAIL_RE.test(match[1])) {
        return section;
      }
    }
  }
  const coreLine = normalized.replace(/[\s:.\-–—,]+$/, "");
  const lineWords = coreLine.split(/\s+/).filter(Boolean);
  for (const [section, aliases] of Object.entries(SECTION_ALIASES)) {
    for (const alias of aliases) {
      const aliasWords = alias.split(/\s+/);
      if (lineWords.length < aliasWords.length) continue;
      const candidateWords = lineWords.slice(0, aliasWords.length);
      const allFuzzy = aliasWords.every(
        (aliasWord, i) => aliasWord !== candidateWords[i] && fuzzyEqual(stem(aliasWord), stem(candidateWords[i]))
      );
      if (!allFuzzy) continue;
      const prefixPattern = new RegExp(
        `^\\s*${candidateWords.map((w) => escapeRegExp(w)).join("\\s+")}(.*)$`,
        "i"
      );
      const prefixMatch = normalized.match(prefixPattern);
      if (prefixMatch && HEADER_TAIL_RE.test(prefixMatch[1])) {
        return section;
      }
    }
  }
  return null;
}
function extractSections(text) {
  const lines = splitLines(text);
  const sections = {};
  const detected = [];
  let current = null;
  const buffer = [];
  const flush = () => {
    if (current) {
      sections[current] = buffer.join("\n").trim();
      buffer.length = 0;
    }
  };
  for (const line of lines) {
    const maybeSection = detectSection(line);
    if (maybeSection) {
      flush();
      current = maybeSection;
      detected.push(maybeSection);
      continue;
    }
    buffer.push(line);
  }
  flush();
  return { sections, detected: unique(detected) };
}
function parseExplicitSkillList(sectionContent) {
  if (!sectionContent) return [];
  const hasBullets = /[•·‣▪○●◦]/.test(sectionContent);
  const normalized = hasBullets ? sectionContent.replace(/\n/g, " ") : sectionContent;
  return normalized.split(/[,;\n]|[•·‣▪○●◦]/).map(
    (skill) => skill.trim().replace(/^[-•·‣▪○●◦\s]+|[-•·‣▪○●◦\s]+$/g, "").trim()
  ).filter(Boolean);
}
function extractKnownSkillsFromText(text, aliases) {
  if (!text) return [];
  const canonicalSet = new Set(
    Object.keys(aliases).map((c) => c.toLowerCase())
  );
  const found = [];
  for (const token of tokenize(text)) {
    const canonical = normalizeSkill(token, aliases);
    if (canonicalSet.has(canonical)) {
      found.push(canonical);
    }
  }
  return unique(found);
}
function parseSkills(sections, aliases) {
  const explicit = normalizeSkills(
    parseExplicitSkillList(sections.skills),
    aliases
  );
  const fromExperience = extractKnownSkillsFromText(
    sections.experience,
    aliases
  );
  const fromSummary = extractKnownSkillsFromText(sections.summary, aliases);
  return normalizeSkills(
    unique([...explicit, ...fromExperience, ...fromSummary]),
    aliases
  );
}
function parseActionVerbs(text) {
  const words = tokenize(text);
  return {
    strong: STRONG_VERBS.filter((verb) => words.includes(verb)),
    weak: WEAK_VERBS.filter((verb) => words.includes(verb))
  };
}
function parseExperience(sectionContent, referenceDate, aliases) {
  if (!sectionContent) {
    return { entries: [], rangesInMonths: [], jobTitles: [], achievements: [] };
  }
  const lines = splitLines(sectionContent);
  const entries = [];
  const rangesInMonths = [];
  const jobTitles = [];
  const achievements = [];
  for (const line of lines) {
    const range = parseDateRange(line, referenceDate);
    const titleMatch2 = line.match(TITLE_RE);
    const title = titleMatch2 ? titleMatch2[0].trim() : void 0;
    if (range) {
      if (title) {
        jobTitles.push(title.toLowerCase());
        entries.push({ title, dates: range, description: line, skills: [] });
      } else {
        const previous = entries[entries.length - 1];
        if (previous && !previous.dates) {
          previous.dates = range;
        } else {
          entries.push({ dates: range, skills: [] });
        }
      }
      if (range.durationInMonths) {
        rangesInMonths.push(range.durationInMonths);
      }
      continue;
    }
    if (title) {
      jobTitles.push(title.toLowerCase());
      const entry = {
        title,
        description: line,
        skills: []
      };
      entries.push(entry);
      achievements.push(classifyAchievement(line));
      continue;
    }
    if (entries.length > 0) {
      const current = entries[entries.length - 1];
      current.description = [current.description, line].filter(Boolean).join(" ").trim();
    }
    achievements.push(classifyAchievement(line));
  }
  for (const entry of entries) {
    entry.skills = extractKnownSkillsFromText(entry.description, aliases);
  }
  return {
    entries,
    rangesInMonths,
    jobTitles: unique(jobTitles),
    achievements
  };
}
function parseEducation(sectionContent) {
  if (!sectionContent) return [];
  return splitLines(sectionContent).map((line) => normalizeForComparison(line));
}
function collectKeywords(text) {
  return unique(tokenize(text));
}
var EMAIL_RE = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i;
var PHONE_RE = /\+?\(?\d{1,4}\)?(?:[\s.-]?\d{2,4}){2,4}/;
var LINKEDIN_RE = /(?:https?:\/\/)?(?:[a-z]{2,3}\.)?linkedin\.com\/(?:in|pub)\/[a-z0-9\-_%]+\/?/i;
var LOCATION_RE = /^[A-Z][A-Za-z.'-]+(?:\s[A-Z][A-Za-z.'-]+)*,\s*[A-Z][A-Za-z]{1,20}$/;
function extractLocation(text) {
  const candidateLines = splitLines(text).slice(0, 8);
  for (const line of candidateLines) {
    if (EMAIL_RE.test(line) || /\d/.test(line)) continue;
    if (LOCATION_RE.test(line)) {
      return line;
    }
  }
  return void 0;
}
function extractContact(text) {
  const email = text.match(EMAIL_RE)?.[0];
  const phone = text.match(PHONE_RE)?.[0]?.trim();
  const linkedin = text.match(LINKEDIN_RE)?.[0];
  const location = extractLocation(text);
  if (!email && !phone && !linkedin && !location) return void 0;
  return { email, phone, linkedin, location };
}
function parseResume(resumeText, config) {
  const normalizedText = normalizeWhitespace(resumeText);
  const { sections, detected } = extractSections(resumeText);
  const skills = parseSkills(sections, config.skillAliases);
  const actionVerbs = parseActionVerbs(normalizedText);
  const experienceData = parseExperience(
    sections.experience,
    config.referenceDate,
    config.skillAliases
  );
  const educationEntries = parseEducation(sections.education);
  let totalExperienceYears = sumExperienceYears(
    experienceData.entries.map((entry) => entry.dates).filter((range) => Boolean(range))
  );
  if (totalExperienceYears === 0) {
    const textToScan = sections.summary ?? normalizedText;
    const yearsMatch = textToScan.match(/(\d{1,2})\+?\s*years?/i);
    if (yearsMatch) {
      const parsed = Number.parseInt(yearsMatch[1], 10);
      totalExperienceYears = parsed <= 60 ? parsed : 0;
    }
  }
  const requiredSections = [
    "summary",
    "experience",
    "skills",
    "education"
  ];
  const warnings = [];
  const lineCount = splitLines(resumeText).length;
  if (resumeText.trim().length < 100) {
    warnings.push(
      "Almost no text was extracted \u2014 the resume may be a scanned/image PDF. Upload a text-based PDF or paste the text directly."
    );
  } else if (lineCount <= 2) {
    warnings.push(
      "Resume text has no line breaks \u2014 the PDF layout likely didn't export cleanly (common with multi-column designs). Export as a single-column PDF or paste plain text for accurate parsing."
    );
  }
  for (const section of requiredSections) {
    if (!detected.includes(section)) {
      warnings.push(`${section} section not detected`);
    }
  }
  const contact = extractContact(resumeText);
  if (!contact?.email) {
    warnings.push(
      "No email address detected \u2014 most ATS require a parseable contact email"
    );
  }
  return {
    raw: resumeText,
    normalizedText,
    detectedSections: detected,
    sectionContent: sections,
    skills,
    jobTitles: experienceData.jobTitles,
    actionVerbs: actionVerbs.strong,
    weakVerbs: actionVerbs.weak,
    achievements: experienceData.achievements,
    educationEntries,
    experience: experienceData.entries,
    totalExperienceYears,
    keywords: collectKeywords(normalizedText),
    languages: parseLanguageMentions(resumeText),
    contact,
    seniority: inferSeniority(experienceData.jobTitles),
    employmentGaps: detectEmploymentGaps(experienceData.entries),
    formatting: detectFormatting(resumeText),
    warnings
  };
}

// src/core/rules/rule.engine.ts
var RuleEngine = class {
  constructor(config) {
    this.config = config;
  }
  applySectionPenalties(resume) {
    const requiredSections = [
      "summary",
      "experience",
      "skills",
      "education"
    ];
    let totalPenalty = 0;
    const warnings = [];
    const penaltyBySection = {
      summary: this.config.sectionPenalties.missingSummary,
      experience: this.config.sectionPenalties.missingExperience,
      skills: this.config.sectionPenalties.missingSkills,
      education: this.config.sectionPenalties.missingEducation,
      projects: 0,
      certifications: 0
    };
    for (const section of requiredSections) {
      if (!resume.detectedSections.includes(section)) {
        const penalty = penaltyBySection[section] ?? 0;
        totalPenalty += penalty;
        warnings.push(`${section} section missing (penalty ${penalty})`);
      }
    }
    return { totalPenalty, warnings };
  }
  applyDefaultRules(input) {
    let totalPenalty = 0;
    const warnings = [];
    const sectionResult = this.applySectionPenalties(input.resume);
    totalPenalty += sectionResult.totalPenalty;
    warnings.push(...sectionResult.warnings);
    if (input.resume.formatting.hasTables) {
      totalPenalty += 8;
      warnings.push("Detected table-like or columnar formatting (penalty 8)");
    }
    if (input.overusedKeywords && input.overusedKeywords.length > 0) {
      const penalty = input.overusedKeywords.length * this.config.keywordDensity.overusePenalty;
      totalPenalty += penalty;
      warnings.push(
        `Keyword stuffing detected for: ${input.overusedKeywords.join(", ")} (penalty ${penalty})`
      );
    }
    if (input.resume.detectedSections.length < 3) {
      totalPenalty += 5;
      warnings.push("Few recognizable sections found (penalty 5)");
    }
    if (!input.resume.contact?.email) {
      const penalty = this.config.sectionPenalties.missingContact;
      totalPenalty += penalty;
      warnings.push(`Missing contact email (penalty ${penalty})`);
    }
    return { totalPenalty, warnings };
  }
  evaluate(input) {
    const defaultResult = this.applyDefaultRules(input);
    let totalPenalty = defaultResult.totalPenalty;
    const warnings = [...defaultResult.warnings];
    for (const rule of this.config.rules) {
      const context = {
        resume: input.resume,
        job: input.job,
        weights: this.config.weights,
        keywordDensity: this.config.keywordDensity,
        breakdown: input.breakdown,
        matchedKeywords: input.matchedKeywords,
        overusedKeywords: input.overusedKeywords
      };
      if (rule.condition(context)) {
        totalPenalty += rule.penalty;
        if (rule.warning) {
          warnings.push(rule.warning);
        }
      }
    }
    return { totalPenalty, warnings };
  }
};

// src/core/scoring/scorer.ts
var REQUIRED_SKILL_WEIGHT = 0.7;
var OPTIONAL_SKILL_WEIGHT = 0.3;
var EXPERIENCE_YEARS_WEIGHT = 0.65;
var EXPERIENCE_ROLE_WEIGHT = 0.2;
var EXPERIENCE_SENIORITY_WEIGHT = 0.15;
var ALL_CATEGORIES = [
  "technical",
  "tool",
  "concept",
  "soft",
  "marketing",
  "domain"
];
var SENIORITY_RANK2 = {
  junior: 0,
  mid: 1,
  senior: 2,
  lead: 3,
  principal: 4
};
var DEGREE_RANK = {
  associate: 1,
  bachelor: 2,
  master: 3,
  mba: 3,
  phd: 4
};
function emptyCategoryBuckets() {
  const buckets = {};
  for (const category of ALL_CATEGORIES) {
    buckets[category] = { matched: [], missing: [] };
  }
  return buckets;
}
function scoreSkills(resume, job, config, matchOptions) {
  const profileRequired = config.profile?.mandatorySkills ?? [];
  const profileOptional = config.profile?.optionalSkills ?? [];
  const required = new Set(
    normalizeSkills(
      [...job.requiredSkills, ...profileRequired],
      config.skillAliases,
      matchOptions
    )
  );
  const optional = new Set(
    normalizeSkills(
      [...job.preferredSkills, ...profileOptional],
      config.skillAliases,
      matchOptions
    )
  );
  const resumeSkills = new Set(
    normalizeSkills(resume.skills, config.skillAliases, matchOptions)
  );
  const matchedRequired = [...required].filter(
    (skill) => resumeSkills.has(skill)
  );
  const matchedOptional = [...optional].filter(
    (skill) => resumeSkills.has(skill)
  );
  const requiredCoverage = required.size === 0 ? 1 : matchedRequired.length / required.size;
  const optionalCoverage = optional.size === 0 ? 1 : matchedOptional.length / optional.size;
  const score = clamp(
    (requiredCoverage * REQUIRED_SKILL_WEIGHT + optionalCoverage * OPTIONAL_SKILL_WEIGHT) * 100,
    0,
    100
  );
  const matched = [...required].filter((skill) => resumeSkills.has(skill)).sort();
  const missing = [...required].filter((skill) => !resumeSkills.has(skill)).sort();
  return { score, matched, missing };
}
function computeSeniorityMatch(resume, job) {
  const resumeSeniority = resume.seniority;
  const required = job.seniority;
  const met = !resumeSeniority || !required || SENIORITY_RANK2[resumeSeniority] >= SENIORITY_RANK2[required];
  return { resume: resumeSeniority, required, met };
}
function scoreExperience(resume, job, config) {
  const seniorityMatch = computeSeniorityMatch(resume, job);
  const requiredYears = job.minExperienceYears ?? config.profile?.minExperience ?? 0;
  if (!requiredYears) {
    return { score: 100, missingYears: 0, seniorityMatch };
  }
  const yearCoverage = clamp(resume.totalExperienceYears / requiredYears, 0, 2);
  const yearsComponent = clamp(yearCoverage, 0, 1) * EXPERIENCE_YEARS_WEIGHT;
  const titleCoverage = job.roleKeywords.length === 0 ? 1 : titleMatch(resume.jobTitles, job.roleKeywords);
  const roleComponent = clamp(titleCoverage, 0, 1) * EXPERIENCE_ROLE_WEIGHT;
  const seniorityComponent = (seniorityMatch.met ? 1 : 0) * EXPERIENCE_SENIORITY_WEIGHT;
  const score = clamp(
    (yearsComponent + roleComponent + seniorityComponent) * 100,
    0,
    100
  );
  const missingYears = Math.max(requiredYears - resume.totalExperienceYears, 0);
  return {
    score,
    missingYears: Number(missingYears.toFixed(2)),
    seniorityMatch
  };
}
function keywordWeightOf(keyword, requiredSet, preferredSet, jdFrequencies) {
  const base = requiredSet.has(keyword) ? 3 : preferredSet.has(keyword) ? 2 : 1;
  const freqBonus = Math.min((jdFrequencies[keyword] ?? 1) - 1, 3) * 0.25;
  return base + freqBonus;
}
function scoreKeywords(resume, job, config, matchOptions) {
  const jobKeywordSet = new Set(
    job.keywords.map(
      (k) => normalizeSkill(k, config.skillAliases, matchOptions)
    )
  );
  if (jobKeywordSet.size === 0) {
    return {
      score: 100,
      matchedKeywords: [],
      missingKeywords: [],
      overusedKeywords: [],
      keywordsByCategory: emptyCategoryBuckets(),
      keywordWeights: []
    };
  }
  const resumeTokens = tokenize(resume.normalizedText).map(
    (t) => normalizeSkill(t, config.skillAliases, matchOptions)
  );
  const resumeTokenSet = new Set(resumeTokens);
  const resumeFrequencies = countFrequencies(resumeTokens);
  const requiredSet = new Set(job.requiredSkills);
  const preferredSet = new Set(job.preferredSkills);
  const jdFrequencies = countFrequencies(
    tokenize(job.normalizedText).map(
      (t) => normalizeSkill(t, config.skillAliases, matchOptions)
    )
  );
  const weightOf = (keyword) => keywordWeightOf(keyword, requiredSet, preferredSet, jdFrequencies);
  const matchedKeywords = [...jobKeywordSet].filter(
    (keyword) => resumeTokenSet.has(keyword)
  );
  const missingKeywords = [...jobKeywordSet].filter(
    (keyword) => !resumeTokenSet.has(keyword)
  );
  const totalWeight = [...jobKeywordSet].reduce(
    (sum, keyword) => sum + weightOf(keyword),
    0
  );
  const matchedWeight = matchedKeywords.reduce(
    (sum, keyword) => sum + weightOf(keyword),
    0
  );
  const score = clamp(matchedWeight / totalWeight * 100, 0, 100);
  const totalTokens = resumeTokens.length || 1;
  const overusedKeywords = matchedKeywords.filter((keyword) => {
    const density = (resumeFrequencies[keyword] ?? 0) / totalTokens;
    return density > config.keywordDensity.max;
  });
  const keywordsByCategory = emptyCategoryBuckets();
  for (const keyword of matchedKeywords) {
    keywordsByCategory[config.categoryIndex.get(keyword) ?? "technical"].matched.push(keyword);
  }
  for (const keyword of missingKeywords) {
    keywordsByCategory[config.categoryIndex.get(keyword) ?? "technical"].missing.push(keyword);
  }
  for (const bucket of Object.values(keywordsByCategory)) {
    bucket.matched.sort();
    bucket.missing.sort();
  }
  const keywordWeights = [...jobKeywordSet].map((term) => {
    const weight = Number(weightOf(term).toFixed(2));
    return {
      term,
      category: config.categoryIndex.get(term) ?? "technical",
      jdWeight: weight,
      resumeWeight: resumeFrequencies[term] ?? 0,
      importance: weight
    };
  }).sort((a, b) => a.term.localeCompare(b.term));
  return {
    score,
    matchedKeywords: unique(matchedKeywords).sort(),
    missingKeywords: unique(missingKeywords).sort(),
    overusedKeywords: unique(overusedKeywords).sort(),
    keywordsByCategory,
    keywordWeights
  };
}
function computePerSkillExperience(resume, config, matchOptions) {
  const bySkill = /* @__PURE__ */ new Map();
  for (const entry of resume.experience) {
    if (!entry.dates || entry.skills.length === 0) continue;
    const skillsInRole = normalizeSkills(
      entry.skills,
      config.skillAliases,
      matchOptions
    );
    for (const skill of skillsInRole) {
      const list = bySkill.get(skill) ?? [];
      list.push(entry.dates);
      bySkill.set(skill, list);
    }
  }
  return [...bySkill.entries()].map(([skill, dates]) => ({ skill, years: sumExperienceYears(dates) })).sort((a, b) => a.skill.localeCompare(b.skill));
}
function computeSkillExperienceGaps(resume, job, config, matchOptions, perSkillExperience) {
  if (job.skillExperienceRequirements.length === 0) return [];
  const resumeSkills = new Set(
    normalizeSkills(resume.skills, config.skillAliases, matchOptions)
  );
  const yearsBySkill = new Map(
    perSkillExperience.map((p) => [p.skill, p.years])
  );
  const gaps = [];
  for (const { skill, years } of job.skillExperienceRequirements) {
    if (!resumeSkills.has(skill)) continue;
    const resumeYears = yearsBySkill.get(skill) ?? 0;
    if (resumeYears < years) {
      gaps.push({ skill, requiredYears: years, resumeYears });
    }
  }
  return gaps.sort((a, b) => a.skill.localeCompare(b.skill));
}
function scoreEducation(resume, job) {
  if (job.educationRequirements.length === 0) {
    return 100;
  }
  const resumeDegreeLevels = extractDegreeLevels(
    resume.educationEntries.join(" ")
  );
  if (resumeDegreeLevels.length === 0) {
    return 0;
  }
  const resumeMaxRank = Math.max(
    ...resumeDegreeLevels.map((d) => DEGREE_RANK[d] ?? 0)
  );
  const perRequirementCredit = job.educationRequirements.map(
    (requirement) => {
      if (resumeDegreeLevels.includes(requirement)) return 1;
      const requiredRank = DEGREE_RANK[requirement] ?? 0;
      const diff = resumeMaxRank - requiredRank;
      if (diff >= 1) return 0.85;
      if (diff === 0) return 0.6;
      if (diff === -1) return 0.35;
      return 0;
    }
  );
  const avgCredit = perRequirementCredit.reduce((sum, credit) => sum + credit, 0) / perRequirementCredit.length;
  return clamp(avgCredit * 100, 0, 100);
}
function scoreParseability(formatting, contact, detectedSections) {
  let score = 100;
  const deductions = [];
  const deduct = (points, reason) => {
    score -= points;
    deductions.push({ reason, points });
  };
  if (formatting.hasTables) {
    deduct(
      20,
      "Table or columnar formatting detected \u2014 ATS parsers often misalign fields extracted from tables"
    );
  }
  if (formatting.hasMultiColumn) {
    deduct(
      20,
      "Multi-column layout detected \u2014 text may extract out of reading order in real ATS systems"
    );
  }
  if (formatting.hasSpecialChars) {
    deduct(
      10,
      "Special or control characters detected \u2014 likely icon fonts or a lossy text extraction"
    );
  }
  if (formatting.nonStandardBullets) {
    deduct(
      8,
      "Non-standard bullet characters detected \u2014 some ATS parsers won't recognize them as list items"
    );
  }
  if (formatting.likelyScanned) {
    deduct(
      30,
      "Resume text looks scanned or image-based with little extractable text"
    );
  }
  if (!contact?.email || !formatting.contactParseable) {
    deduct(15, "No parseable contact email detected");
  }
  if (detectedSections.length < 3) {
    deduct(10, "Fewer than 3 standard resume sections were detected");
  }
  return {
    score: clamp(score, 0, 100),
    report: {
      ...formatting,
      detectedSectionCount: detectedSections.length,
      deductions
    }
  };
}
function calculateScore(resume, job, config) {
  const matchOptions = {
    fuzzy: config.matching.fuzzy,
    maxDistance: config.matching.threshold
  };
  const skillsResult = scoreSkills(resume, job, config, matchOptions);
  const experienceResult = scoreExperience(resume, job, config);
  const keywordResult = scoreKeywords(resume, job, config, matchOptions);
  const educationScore = scoreEducation(resume, job);
  const parseabilityResult = scoreParseability(
    resume.formatting,
    resume.contact,
    resume.detectedSections
  );
  const breakdown = {
    skills: skillsResult.score,
    experience: experienceResult.score,
    keywords: keywordResult.score,
    parseability: parseabilityResult.score,
    education: educationScore
  };
  const weightedScore = breakdown.skills * config.weights.skills + breakdown.experience * config.weights.experience + breakdown.keywords * config.weights.keywords + breakdown.parseability * config.weights.parseability + breakdown.education * config.weights.education;
  const achievementStrength = {
    strong: resume.achievements.filter((a) => a.strength === "strong").length,
    weak: resume.achievements.filter((a) => a.strength === "weak").length
  };
  const { matched: matchedLanguages, missing: missingLanguages } = diffLanguages(resume.languages, job.requiredLanguages);
  const perSkillExperience = computePerSkillExperience(
    resume,
    config,
    matchOptions
  );
  const skillExperienceGaps = computeSkillExperienceGaps(
    resume,
    job,
    config,
    matchOptions,
    perSkillExperience
  );
  return {
    score: clamp(Number(weightedScore.toFixed(2)), 0, 100),
    breakdown,
    matchedSkills: skillsResult.matched,
    missingSkills: skillsResult.missing,
    matchedKeywords: keywordResult.matchedKeywords,
    missingKeywords: keywordResult.missingKeywords,
    overusedKeywords: keywordResult.overusedKeywords,
    keywordsByCategory: keywordResult.keywordsByCategory,
    keywordWeights: keywordResult.keywordWeights,
    achievementStrength,
    matchedLanguages,
    missingLanguages,
    skillExperienceGaps,
    suggestions: [],
    warnings: [],
    // detectedSections / parsedExperienceYears / experienceGap / experienceEntries: filled by index.ts
    experienceGap: experienceResult.missingYears,
    detectedSections: [],
    parsedExperienceYears: 0,
    experienceEntries: [],
    missingExperienceYears: experienceResult.missingYears,
    educationScore,
    parseabilityReport: parseabilityResult.report,
    employmentGaps: resume.employmentGaps,
    seniorityMatch: experienceResult.seniorityMatch,
    perSkillExperience
  };
}

// src/core/scoring/weights.ts
var DEFAULT_WEIGHTS = {
  skills: 0.25,
  experience: 0.2,
  keywords: 0.25,
  parseability: 0.2,
  education: 0.1
};
var DEFAULT_KEYWORD_DENSITY = {
  min: 25e-4,
  max: 0.04,
  overusePenalty: 5
};
var DEFAULT_SECTION_PENALTIES = {
  missingSummary: 4,
  missingExperience: 10,
  missingSkills: 8,
  missingEducation: 6,
  // Raised from 0 (warning-only) in v1 — a real ATS treats an unparseable contact email as a
  // near-knockout (no way to reach the candidate at all), so this now actually moves the score.
  missingContact: 12
};
function normalizeWeights(weights) {
  const total = weights.skills + weights.experience + weights.keywords + weights.parseability + weights.education;
  if (total === 0) {
    const equal = 1 / 5;
    return {
      skills: equal,
      experience: equal,
      keywords: equal,
      parseability: equal,
      education: equal,
      normalizedTotal: 1
    };
  }
  return {
    skills: weights.skills / total,
    experience: weights.experience / total,
    keywords: weights.keywords / total,
    parseability: weights.parseability / total,
    education: weights.education / total,
    normalizedTotal: 1
  };
}
function resolveConfig(config = {}) {
  const weights = {
    skills: config.weights?.skills ?? DEFAULT_WEIGHTS.skills,
    experience: config.weights?.experience ?? DEFAULT_WEIGHTS.experience,
    keywords: config.weights?.keywords ?? DEFAULT_WEIGHTS.keywords,
    parseability: config.weights?.parseability ?? DEFAULT_WEIGHTS.parseability,
    education: config.weights?.education ?? DEFAULT_WEIGHTS.education
  };
  const keywordRegistry = mergeKeywordRegistries(
    defaultKeywordRegistry,
    config.keywordRegistry ?? []
  );
  const resolved = {
    weights: normalizeWeights(weights),
    skillAliases: {
      ...deriveSkillAliases(keywordRegistry),
      ...config.skillAliases ?? {}
    },
    keywordRegistry,
    categoryIndex: buildCategoryIndex(keywordRegistry),
    profile: config.profile ?? softwareEngineerProfile,
    rules: config.rules ?? [],
    keywordDensity: config.keywordDensity ?? DEFAULT_KEYWORD_DENSITY,
    sectionPenalties: {
      ...DEFAULT_SECTION_PENALTIES,
      ...config.sectionPenalties ?? {}
    },
    allowPartialMatches: config.allowPartialMatches ?? true,
    // Fuzzy/stem matching is on by default in v2 (typos, word-form variants like "developing"
    // vs "develop", "ReactJS" vs "react") — callers who want v1's exact-match-only behavior can
    // override via config.matching = { fuzzy: false }.
    matching: {
      fuzzy: config.matching?.fuzzy ?? true,
      threshold: config.matching?.threshold
    },
    referenceDate: config.referenceDate ? new Date(config.referenceDate) : void 0
  };
  return resolved;
}

// src/core/suggestions/suggestion.engine.ts
function formatList(values, max = 6) {
  const uniqueValues = Array.from(new Set(values));
  const trimmed = uniqueValues.slice(0, max);
  return trimmed.join(", ") + (uniqueValues.length > max ? "..." : "");
}
function buildAliasReplacementSuggestions(resume, job, config) {
  const jobKeywordSet = new Set(
    job.keywords.map((k) => normalizeSkill(k, config.skillAliases))
  );
  const replacements = [];
  for (const token of unique(tokenize(resume.normalizedText))) {
    const canonical = normalizeSkill(token, config.skillAliases);
    const jdSurface = job.keywordSurfaceForms[canonical];
    if (jdSurface && jobKeywordSet.has(canonical) && jdSurface.toLowerCase() !== token.toLowerCase()) {
      replacements.push(
        `Replace "${token}" with "${jdSurface}" to match the job description's wording.`
      );
    }
  }
  return unique(replacements).slice(0, 5);
}
var SuggestionEngine = class {
  generate(input) {
    const suggestions = [];
    const warnings = [
      ...input.ruleWarnings,
      ...input.resume.warnings
    ];
    if (input.score.missingSkills.length > 0) {
      suggestions.push(
        `Highlight these required skills: ${formatList(input.score.missingSkills)}`
      );
    }
    if (input.score.missingKeywords.length > 0) {
      suggestions.push(
        `Incorporate job-specific keywords: ${formatList(input.score.missingKeywords)}`
      );
    }
    suggestions.push(
      ...buildAliasReplacementSuggestions(input.resume, input.job, input.config)
    );
    if (input.score.overusedKeywords.length > 0) {
      suggestions.push(
        `Avoid keyword stuffing for: ${formatList(input.score.overusedKeywords)}`
      );
    }
    if (input.score.missingExperienceYears > 0) {
      suggestions.push(
        `Clarify at least ${input.job.minExperienceYears ?? input.score.missingExperienceYears} years of relevant experience with quantified achievements.`
      );
    }
    if (input.job.educationRequirements.length > 0 && input.score.educationScore < 60) {
      suggestions.push(
        `State your education credentials matching: ${formatList(input.job.educationRequirements)}`
      );
    }
    if (input.resume.actionVerbs.length < 3) {
      suggestions.push(
        "Strengthen bullet points with impact verbs (led, built, improved, delivered)."
      );
    }
    if (input.resume.weakVerbs.length > 0) {
      suggestions.push(
        `Replace weak verbs (${formatList(input.resume.weakVerbs)}) with stronger ones (e.g. led, built, optimized).`
      );
    }
    if (input.score.missingLanguages.length > 0) {
      const formatted = input.score.missingLanguages.map((l) => l.level ? `${l.name} (${l.level})` : l.name).join(", ");
      suggestions.push(`Mention your proficiency in: ${formatted}`);
    }
    const weakAchievement = input.resume.achievements.find(
      (a) => a.strength === "weak"
    );
    if (weakAchievement) {
      suggestions.push(
        `Strengthen "${weakAchievement.text}" \u2014 add scope/metrics, e.g. "Built and maintained scalable services handling 500k+ requests/day."`
      );
    }
    if (input.resume.detectedSections.length < 2 && input.resume.raw.trim().length > 300) {
      suggestions.push(
        "Your resume may use a multi-column layout. Export as a single-column PDF or paste plain text \u2014 most ATS systems and this parser work best with a linear layout."
      );
    }
    if (!input.resume.contact?.email) {
      suggestions.push(
        "Add a clearly formatted email address near the top of your resume so ATS and recruiters can contact you."
      );
    }
    for (const gap of input.score.skillExperienceGaps) {
      suggestions.push(
        `The role asks for ${gap.requiredYears}+ years of ${gap.skill}; make that duration explicit in your experience section.`
      );
    }
    if (input.score.breakdown.parseability < 80) {
      for (const deduction of input.score.parseabilityReport.deductions) {
        suggestions.push(`Improve resume parseability: ${deduction.reason}.`);
      }
    }
    const GAP_THRESHOLD_MONTHS = 6;
    for (const gap of input.score.employmentGaps) {
      if (gap.months >= GAP_THRESHOLD_MONTHS) {
        suggestions.push(
          `Address the ${gap.months}-month employment gap after "${gap.afterRole}" \u2014 a brief explanation (upskilling, caregiving, freelance work, etc.) reassures recruiters.`
        );
      }
    }
    if (!input.score.seniorityMatch.met) {
      suggestions.push(
        `This role expects ${input.score.seniorityMatch.required} seniority, but your resume reads as ${input.score.seniorityMatch.resume}; emphasize scope/ownership that reflects the level the role expects.`
      );
    }
    return { suggestions, warnings };
  }
};

// src/llm/llm.budget.ts
var LLMBudgetManager = class {
  constructor(limits) {
    this.callCount = 0;
    this.totalTokensUsed = 0;
    this.limits = limits;
  }
  /**
   * Check if we can make a call with the given token estimate
   * Throws if budget would be exceeded
   */
  assertCanCall(requestedTokens) {
    if (this.callCount >= this.limits.maxCalls) {
      throw new Error(
        `LLM call limit exceeded: ${this.callCount}/${this.limits.maxCalls} calls used`
      );
    }
    if (requestedTokens > this.limits.maxTokensPerCall) {
      throw new Error(
        `Requested tokens ${requestedTokens} exceeds per-call limit ${this.limits.maxTokensPerCall}`
      );
    }
    if (this.totalTokensUsed + requestedTokens > this.limits.maxTotalTokens) {
      throw new Error(
        `Total token budget exceeded: ${this.totalTokensUsed + requestedTokens}/${this.limits.maxTotalTokens}`
      );
    }
  }
  /**
   * Record actual token usage from a completed call
   */
  recordUsage(tokensUsed) {
    this.callCount += 1;
    this.totalTokensUsed += tokensUsed;
  }
  /**
   * Get current budget state
   */
  getStats() {
    return {
      callsUsed: this.callCount,
      callsRemaining: Math.max(0, this.limits.maxCalls - this.callCount),
      tokensUsed: this.totalTokensUsed,
      tokensRemaining: Math.max(
        0,
        this.limits.maxTotalTokens - this.totalTokensUsed
      ),
      totalCalls: this.limits.maxCalls,
      totalTokens: this.limits.maxTotalTokens
    };
  }
  /**
   * Check if budget is exhausted
   */
  isExhausted() {
    return this.callCount >= this.limits.maxCalls || this.totalTokensUsed >= this.limits.maxTotalTokens;
  }
  /**
   * Reset budget (for testing)
   */
  reset() {
    this.callCount = 0;
    this.totalTokensUsed = 0;
  }
};

// src/llm/validation.ts
function validateJsonSchema(data, schema) {
  if (schema.type !== "object" || typeof data !== "object" || data === null)
    return false;
  const obj = data;
  if (schema.required) {
    for (const r of schema.required) {
      if (!(r in obj)) return false;
    }
  }
  if (schema.properties && typeof schema.properties === "object") {
    for (const [key, propSchema] of Object.entries(schema.properties)) {
      const value = obj[key];
      if (value === void 0) continue;
      if (propSchema == null) continue;
      const expectedType = propSchema.type;
      if (!expectedType) continue;
      switch (expectedType) {
        case "string":
          if (typeof value !== "string") return false;
          break;
        case "number":
          if (typeof value !== "number") return false;
          break;
        case "boolean":
          if (typeof value !== "boolean") return false;
          break;
        case "array":
          if (!Array.isArray(value)) return false;
          const items = propSchema.items;
          if (items && items.type && Array.isArray(value)) {
            const itemType = items.type;
            for (const item of value) {
              if (itemType === "string" && typeof item !== "string")
                return false;
              if (itemType === "number" && typeof item !== "number")
                return false;
              if (itemType === "object" && (typeof item !== "object" || item === null))
                return false;
            }
          }
          break;
        case "object":
          if (typeof value !== "object" || value === null) return false;
          break;
      }
    }
  }
  return true;
}

// src/llm/llm.manager.ts
var LLMManager = class {
  constructor(config) {
    this.warnings = [];
    this.config = config;
    this.client = config.client;
    this.budgetManager = new LLMBudgetManager(config.limits);
    this.timeoutMs = config.timeoutMs ?? 3e4;
  }
  /**
   * Structured call to LLM with timeout and budget protection
   */
  async callLLM(systemPrompt, userPrompt, schema, options = {}) {
    const onUnhandled = (reason) => {
      this.warnings.push(
        `Unhandled rejection during LLM call: ${String(reason)}`
      );
    };
    process.on("unhandledRejection", onUnhandled);
    let clientPromise = void 0;
    try {
      const estimatedTokens = this.estimateTokens(
        systemPrompt,
        userPrompt,
        options.requestedTokens
      );
      try {
        this.budgetManager.assertCanCall(estimatedTokens);
      } catch (e) {
        const msg = `LLM budget exhausted: ${e.message}`;
        this.warnings.push(msg);
        globalThis.setTimeout(
          () => process.removeListener("unhandledRejection", onUnhandled),
          100
        );
        return { success: false, fallback: true, error: msg };
      }
      if (!this.isValidJsonSchema(schema)) {
        const msg = "Invalid JSON schema provided";
        this.warnings.push(msg);
        globalThis.setTimeout(
          () => process.removeListener("unhandledRejection", onUnhandled),
          100
        );
        return { success: false, fallback: true, error: msg };
      }
      const strictUserPrompt = `${userPrompt}

Return ONLY valid JSON matching the schema below.
No explanations. No markdown. No additional text.`;
      clientPromise = this.client.createCompletion({
        model: options.useThinking ? this.config.models?.thinking || this.config.models?.default || "gpt-4o" : this.config.models?.default || "gpt-4o",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: strictUserPrompt }
        ],
        max_tokens: options.requestedTokens || 2e3,
        response_format: schema
      });
      void clientPromise.catch(() => {
      });
      const timeoutPromise = new Promise((_, reject) => {
        const id = globalThis.setTimeout(
          () => reject(new Error(`LLM call timeout after ${this.timeoutMs}ms`)),
          this.timeoutMs
        );
        void clientPromise.finally(() => globalThis.clearTimeout(id)).catch(() => {
        });
      });
      void timeoutPromise.catch(() => {
      });
      const response = await Promise.race([
        clientPromise,
        timeoutPromise
      ]);
      if (!response || !response.content) {
        const graceMs = Math.min(Math.max(this.timeoutMs * 2, 100), 500);
        try {
          await Promise.race([
            clientPromise.catch(() => {
            }),
            new Promise((r) => setTimeout(r, graceMs))
          ]);
        } catch {
        } finally {
          process.removeListener("unhandledRejection", onUnhandled);
        }
        return {
          success: false,
          fallback: true,
          error: "Empty response from LLM"
        };
      }
      let parsedContent;
      try {
        if (typeof response.content === "string") {
          parsedContent = JSON.parse(response.content);
        } else {
          parsedContent = response.content;
        }
      } catch (e) {
        const msg = `Invalid JSON in LLM response: ${e.message}`;
        this.warnings.push(msg);
        const graceMs = Math.min(Math.max(this.timeoutMs * 2, 100), 500);
        try {
          await Promise.race([
            clientPromise.catch(() => {
            }),
            new Promise((r) => setTimeout(r, graceMs))
          ]);
        } catch {
        } finally {
          process.removeListener("unhandledRejection", onUnhandled);
        }
        return { success: false, fallback: true, error: msg };
      }
      if (!this.validateAgainstSchema(parsedContent, schema)) {
        const msg = "LLM response does not match schema";
        this.warnings.push(msg);
        const graceMs = Math.min(Math.max(this.timeoutMs * 2, 100), 500);
        try {
          await Promise.race([
            clientPromise.catch(() => {
            }),
            new Promise((r) => setTimeout(r, graceMs))
          ]);
        } catch {
        } finally {
          process.removeListener("unhandledRejection", onUnhandled);
        }
        return { success: false, fallback: true, error: msg };
      }
      const tokensUsed = response.usage?.total_tokens || estimatedTokens;
      this.budgetManager.recordUsage(tokensUsed);
      process.removeListener("unhandledRejection", onUnhandled);
      return {
        success: true,
        fallback: false,
        data: parsedContent,
        tokensUsed
      };
    } catch (e) {
      const msg = `LLM call failed: ${e.message}`;
      this.warnings.push(msg);
      const graceMs = Math.min(Math.max(this.timeoutMs * 2, 100), 500);
      try {
        await Promise.race([
          clientPromise.catch(() => {
          }),
          new Promise((r) => setTimeout(r, graceMs))
        ]);
      } catch {
      } finally {
        process.removeListener("unhandledRejection", onUnhandled);
      }
      return { success: false, fallback: true, error: msg };
    }
  }
  /**
   * Get list of warnings from LLM operations
   */
  getWarnings() {
    return [...this.warnings];
  }
  /**
   * Get budget stats
   */
  getBudgetStats() {
    return this.budgetManager.getStats();
  }
  /**
   * Check if features are enabled
   */
  isFeatureEnabled(feature) {
    return this.config.enable?.[feature] === true;
  }
  // ============ Private helpers ============
  /**
   * Estimate tokens for a call (rough approximation)
   * 1 token ≈ 4 characters average
   */
  estimateTokens(systemPrompt, userPrompt, requestedTokens) {
    if (requestedTokens) {
      return requestedTokens;
    }
    const totalChars = systemPrompt.length + userPrompt.length;
    const estimatedInputTokens = Math.ceil(totalChars / 4);
    return estimatedInputTokens + Math.ceil(estimatedInputTokens / 2);
  }
  /**
   * Validate that schema looks like valid JSON schema
   */
  isValidJsonSchema(schema) {
    return schema && schema.type === "object" && !!(schema.properties || schema.required);
  }
  /**
   * Simple schema validation - check required fields exist
   */
  validateAgainstSchema(data, schema) {
    try {
      return validateJsonSchema(data, schema);
    } catch {
      if (typeof data !== "object" || data === null) {
        return false;
      }
      const obj = data;
      if (schema.required) {
        for (const field of schema.required) {
          if (!(field in obj)) {
            return false;
          }
        }
      }
      return true;
    }
  }
};

// src/llm/llm.schemas.ts
var skillNormalizationSchema = {
  type: "object",
  properties: {
    canonicalSkills: {
      type: "array",
      items: {
        type: "object",
        properties: {
          input: {
            type: "string",
            description: "Original skill name from input"
          },
          normalized: {
            type: "string",
            description: "Canonical/normalized skill name"
          },
          confidence: {
            type: "number",
            description: "Confidence score 0-1 that this is correct"
          }
        },
        required: ["input", "normalized"]
      },
      description: "Array of skill normalizations"
    }
  },
  required: ["canonicalSkills"]
};
var sectionClassificationSchema = {
  type: "object",
  properties: {
    sections: {
      type: "array",
      items: {
        type: "object",
        properties: {
          header: {
            type: "string",
            description: "The section header text"
          },
          classification: {
            type: "string",
            enum: [
              "summary",
              "experience",
              "skills",
              "education",
              "projects",
              "certifications",
              "other"
            ],
            description: "Classified section type"
          },
          confidence: {
            type: "number",
            description: "Confidence 0-1 in the classification"
          }
        },
        required: ["header", "classification"]
      },
      description: "Array of section classifications"
    }
  },
  required: ["sections"]
};
var suggestionEnhancementSchema = {
  type: "object",
  properties: {
    suggestions: {
      type: "array",
      items: {
        type: "object",
        properties: {
          original: {
            type: "string",
            description: "Original suggestion from deterministic engine"
          },
          enhanced: {
            type: "string",
            description: "Improved phrasing of the suggestion"
          },
          actionable: {
            type: "boolean",
            description: "Whether the suggestion is concrete and actionable"
          }
        },
        required: ["original", "enhanced"]
      },
      description: "Array of enhanced suggestions"
    }
  },
  required: ["suggestions"]
};
var jdClarificationSchema = {
  type: "object",
  properties: {
    implicitSkills: {
      type: "array",
      items: { type: "string" },
      description: "Skills implied but not explicitly mentioned"
    },
    implicitExperience: {
      type: "object",
      properties: {
        minYears: {
          type: "number",
          description: "Inferred minimum experience years"
        },
        domains: {
          type: "array",
          items: { type: "string" },
          description: "Industry domains implied"
        }
      },
      description: "Inferred experience requirements"
    },
    clarityScore: {
      type: "number",
      description: "0-1 score indicating JD clarity"
    }
  },
  required: ["implicitSkills", "clarityScore"]
};
var validationSchema = {
  type: "object",
  properties: {
    valid: {
      type: "boolean",
      description: "Whether the input is valid"
    },
    message: {
      type: "string",
      description: "Validation message"
    }
  },
  required: ["valid"]
};
var LLMSchemas = {
  skillNormalization: skillNormalizationSchema,
  sectionClassification: sectionClassificationSchema,
  suggestionEnhancement: suggestionEnhancementSchema,
  jdClarification: jdClarificationSchema,
  validation: validationSchema
};

// src/llm/llm.prompts.ts
var LLMPrompts = {
  /**
   * System prompt for skill normalization
   */
  skillNormalizationSystem: `You are a technical skill normalization expert.
Your task is to normalize and canonicalize technical skill names.
Handle aliases, abbreviations, and variations.
Be conservative - only group skills that are genuinely synonymous.
Return ONLY valid JSON.`,
  /**
   * User prompt for skill normalization
   */
  skillNormalizationUser: (skills) => `Normalize these skills:
${skills.map((s) => `- ${s}`).join("\n")}

Return the canonical names with confidence scores.`,
  /**
   * System prompt for section classification
   */
  sectionClassificationSystem: `You are a resume section classifier.
Classify ambiguous section headers into standard resume categories.
Be strict - if uncertain, classify as "other".
Provide confidence scores.
Return ONLY valid JSON.`,
  /**
   * User prompt for section classification
   */
  sectionClassificationUser: (headers) => `Classify these resume section headers:
${headers.map((h) => `- "${h}"`).join("\n")}

Use categories: summary, experience, skills, education, projects, certifications, other.`,
  /**
   * System prompt for suggestion enhancement
   */
  suggestionEnhancementSystem: `You are a resume advice expert.
Improve suggestions to be more actionable and specific.
Maintain the core message but make it more concrete.
Return ONLY valid JSON.`,
  /**
   * User prompt for suggestion enhancement
   * IMPORTANT: Includes strict JSON schema to ensure consistent output across all LLM providers
   */
  suggestionEnhancementUser: (suggestions) => `Enhance these suggestions for clarity and actionability:
${suggestions.map((s) => `- ${s}`).join("\n")}

Make them specific and measurable where possible.

CRITICAL: You MUST return ONLY valid JSON in this exact format (no markdown, no extra text):
{
  "suggestions": [
    {
      "original": "the original suggestion text",
      "enhanced": "your improved, more actionable version",
      "actionable": true
    }
  ]
}`,
  /**
   * System prompt for JD clarification
   */
  jdClarificationSystem: `You are a job description analyzer.
Extract implicit requirements not explicitly stated.
Be conservative - stick to reasonable inferences.
Rate the clarity of the job description.
Return ONLY valid JSON.`,
  /**
   * User prompt for JD clarification
   */
  jdClarificationUser: (jd) => `Analyze this job description for implicit requirements:

${jd}

What skills are implied but not explicitly mentioned?
What experience domains are indicated?
How clear is this job description (0-1)?`
};
function createPrompt(systemBase, userBuilder, input) {
  return {
    system: systemBase,
    user: userBuilder(input)
  };
}

// src/llm/llm.adapters.ts
function adaptSkillNormalizationResponse(data) {
  if (!data || typeof data !== "object") {
    return [];
  }
  const obj = data;
  const canonicalSkills = obj.canonicalSkills;
  if (!Array.isArray(canonicalSkills)) {
    return [];
  }
  const results = [];
  for (const item of canonicalSkills) {
    if (typeof item !== "object" || item === null) continue;
    const skill = item;
    const input = skill.input;
    const normalized = skill.normalized;
    const confidence = typeof skill.confidence === "number" ? skill.confidence : void 0;
    if (input && normalized) {
      results.push({ input, normalized, confidence });
    }
  }
  return results;
}
function adaptSectionClassificationResponse(data) {
  if (!data || typeof data !== "object") {
    return [];
  }
  const obj = data;
  const sections = obj.sections;
  if (!Array.isArray(sections)) {
    return [];
  }
  const results = [];
  for (const item of sections) {
    if (typeof item !== "object" || item === null) continue;
    const section = item;
    const header = section.header;
    const classification = section.classification;
    const confidence = typeof section.confidence === "number" ? section.confidence : void 0;
    if (header && classification) {
      results.push({ header, classification, confidence });
    }
  }
  return results;
}
function adaptSuggestionEnhancementResponse(data) {
  if (!data || typeof data !== "object") {
    return [];
  }
  const obj = data;
  const suggestions = obj.suggestions;
  if (!Array.isArray(suggestions)) {
    return [];
  }
  const results = [];
  for (const item of suggestions) {
    if (typeof item !== "object" || item === null) continue;
    const suggestion = item;
    const original = suggestion.original;
    const enhanced = suggestion.enhanced;
    const actionable = typeof suggestion.actionable === "boolean" ? suggestion.actionable : void 0;
    if (original && enhanced) {
      results.push({ original, enhanced, actionable });
    }
  }
  return results;
}
function adaptJdClarificationResponse(data) {
  if (!data || typeof data !== "object") {
    return { implicitSkills: [] };
  }
  const obj = data;
  const implicitSkills = Array.isArray(obj.implicitSkills) ? obj.implicitSkills.filter((s) => typeof s === "string") : [];
  const implicitExperience = obj.implicitExperience && typeof obj.implicitExperience === "object" ? obj.implicitExperience : void 0;
  const minYears = implicitExperience && typeof implicitExperience.minYears === "number" ? implicitExperience.minYears : void 0;
  const domains = implicitExperience && Array.isArray(implicitExperience.domains) ? implicitExperience.domains : void 0;
  const clarityScore = typeof obj.clarityScore === "number" ? obj.clarityScore : void 0;
  return {
    implicitSkills,
    implicitExperience: minYears || domains ? { minYears, domains } : void 0,
    clarityScore
  };
}
function safeExtractString(obj, key) {
  if (typeof obj !== "object" || obj === null) return void 0;
  const value = obj[key];
  return typeof value === "string" ? value : void 0;
}
function safeExtractArray(obj, key) {
  if (typeof obj !== "object" || obj === null) return [];
  const value = obj[key];
  return Array.isArray(value) ? value : [];
}
function safeExtractNumber(obj, key) {
  if (typeof obj !== "object" || obj === null) return void 0;
  const value = obj[key];
  return typeof value === "number" ? value : void 0;
}

// src/index.ts
function analyzeResume(input) {
  const resolvedConfig = resolveConfig(input.config ?? {});
  const parsedResume = parseResume(input.resumeText, resolvedConfig);
  const parsedJob = parseJobDescription(input.jobDescription, resolvedConfig);
  const scoring = calculateScore(parsedResume, parsedJob, resolvedConfig);
  const ruleEngine = new RuleEngine(resolvedConfig);
  const ruleResult = ruleEngine.evaluate({
    resume: parsedResume,
    job: parsedJob,
    breakdown: scoring.breakdown,
    matchedKeywords: scoring.matchedKeywords,
    overusedKeywords: scoring.overusedKeywords
  });
  const suggestionEngine = new SuggestionEngine();
  const suggestionResult = suggestionEngine.generate({
    resume: parsedResume,
    job: parsedJob,
    score: scoring,
    ruleWarnings: ruleResult.warnings,
    config: resolvedConfig
  });
  let suggestions = suggestionResult.suggestions;
  const llmWarnings = [];
  if (input.llm && suggestionResult.suggestions.length > 0) {
    const llmResult = enhanceSuggestionsWithLLM(
      input.llm,
      suggestionResult.suggestions
    );
    if (llmResult.success) {
      suggestions = llmResult.enhancedSuggestions || suggestions;
    }
    llmWarnings.push(...llmResult.warnings);
  }
  const finalScore = clamp(scoring.score - ruleResult.totalPenalty, 0, 100);
  return {
    score: finalScore,
    breakdown: scoring.breakdown,
    matchedSkills: scoring.matchedSkills,
    missingSkills: scoring.missingSkills,
    matchedKeywords: scoring.matchedKeywords,
    missingKeywords: scoring.missingKeywords,
    overusedKeywords: scoring.overusedKeywords,
    keywordsByCategory: scoring.keywordsByCategory,
    keywordWeights: scoring.keywordWeights,
    achievementStrength: scoring.achievementStrength,
    matchedLanguages: scoring.matchedLanguages,
    missingLanguages: scoring.missingLanguages,
    skillExperienceGaps: scoring.skillExperienceGaps,
    experienceGap: scoring.experienceGap,
    detectedSections: parsedResume.detectedSections,
    parsedExperienceYears: parsedResume.totalExperienceYears,
    experienceEntries: parsedResume.experience,
    parseabilityReport: scoring.parseabilityReport,
    employmentGaps: scoring.employmentGaps,
    seniorityMatch: scoring.seniorityMatch,
    perSkillExperience: scoring.perSkillExperience,
    suggestions,
    warnings: [...suggestionResult.warnings, ...llmWarnings]
  };
}
function enhanceSuggestionsWithLLM(config, _suggestions) {
  if (!config.enable?.suggestions) {
    return { success: false, warnings: [] };
  }
  const warnings = [];
  try {
    warnings.push(
      "LLM suggestion enhancement skipped - use async analyzeResumeAsync for LLM features"
    );
    return { success: false, warnings };
  } catch (e) {
    warnings.push(`Failed to enhance suggestions: ${e.message}`);
    return { success: false, warnings };
  }
}
async function analyzeResumeAsync(input) {
  const resolvedConfig = resolveConfig(input.config ?? {});
  const parsedResume = parseResume(input.resumeText, resolvedConfig);
  const parsedJob = parseJobDescription(input.jobDescription, resolvedConfig);
  const scoring = calculateScore(parsedResume, parsedJob, resolvedConfig);
  const ruleEngine = new RuleEngine(resolvedConfig);
  const ruleResult = ruleEngine.evaluate({
    resume: parsedResume,
    job: parsedJob,
    breakdown: scoring.breakdown,
    matchedKeywords: scoring.matchedKeywords,
    overusedKeywords: scoring.overusedKeywords
  });
  const suggestionEngine = new SuggestionEngine();
  const suggestionResult = suggestionEngine.generate({
    resume: parsedResume,
    job: parsedJob,
    score: scoring,
    ruleWarnings: ruleResult.warnings,
    config: resolvedConfig
  });
  let suggestions = suggestionResult.suggestions;
  const llmWarnings = [];
  if (input.llm && suggestionResult.suggestions.length > 0) {
    const llmResult = await enhanceSuggestionsWithLLMAsync(
      input.llm,
      suggestionResult.suggestions
    );
    if (llmResult.success) {
      suggestions = llmResult.enhancedSuggestions || suggestions;
    }
    llmWarnings.push(...llmResult.warnings);
  }
  const finalScore = clamp(scoring.score - ruleResult.totalPenalty, 0, 100);
  return {
    score: finalScore,
    breakdown: scoring.breakdown,
    matchedSkills: scoring.matchedSkills,
    missingSkills: scoring.missingSkills,
    matchedKeywords: scoring.matchedKeywords,
    missingKeywords: scoring.missingKeywords,
    overusedKeywords: scoring.overusedKeywords,
    keywordsByCategory: scoring.keywordsByCategory,
    keywordWeights: scoring.keywordWeights,
    achievementStrength: scoring.achievementStrength,
    matchedLanguages: scoring.matchedLanguages,
    missingLanguages: scoring.missingLanguages,
    skillExperienceGaps: scoring.skillExperienceGaps,
    experienceGap: scoring.experienceGap,
    detectedSections: parsedResume.detectedSections,
    parsedExperienceYears: parsedResume.totalExperienceYears,
    experienceEntries: parsedResume.experience,
    parseabilityReport: scoring.parseabilityReport,
    employmentGaps: scoring.employmentGaps,
    seniorityMatch: scoring.seniorityMatch,
    perSkillExperience: scoring.perSkillExperience,
    suggestions,
    warnings: [...suggestionResult.warnings, ...llmWarnings]
  };
}
async function enhanceSuggestionsWithLLMAsync(config, suggestions) {
  if (!config.enable?.suggestions) {
    return { success: false, warnings: [] };
  }
  const warnings = [];
  try {
    const llmManager = new LLMManager(config);
    const result = await llmManager.callLLM(
      LLMPrompts.suggestionEnhancementSystem,
      LLMPrompts.suggestionEnhancementUser(suggestions),
      LLMSchemas.suggestionEnhancement,
      { requestedTokens: 2e3 }
    );
    if (!result.success || !result.data) {
      if (result.error) {
        warnings.push(`LLM suggestion enhancement failed: ${result.error}`);
      }
      return {
        success: false,
        warnings: [...warnings, ...llmManager.getWarnings()]
      };
    }
    const enhanced = adaptSuggestionEnhancementResponse(result.data);
    const enhancedSuggestions = enhanced.filter((e) => e.actionable !== false).map((e) => e.enhanced);
    if (enhancedSuggestions.length === 0) {
      warnings.push("LLM returned no actionable enhanced suggestions");
      return {
        success: false,
        warnings: [...warnings, ...llmManager.getWarnings()]
      };
    }
    return {
      success: true,
      enhancedSuggestions,
      warnings: llmManager.getWarnings()
    };
  } catch (e) {
    warnings.push(
      `Unexpected error in LLM enhancement: ${e.message}`
    );
    return { success: false, warnings };
  }
}

export { LLMBudgetManager, LLMManager, LLMPrompts, LLMSchemas, adaptJdClarificationResponse, adaptSectionClassificationResponse, adaptSkillNormalizationResponse, adaptSuggestionEnhancementResponse, analyzeResume, analyzeResumeAsync, createPrompt, safeExtractArray, safeExtractNumber, safeExtractString };
//# sourceMappingURL=index.mjs.map
//# sourceMappingURL=index.mjs.map