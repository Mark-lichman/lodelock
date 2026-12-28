// The story bank: the four to eight stories a person tells in every interview. The plan picks the ones whose tags
// match the company, and each draft note cites one. Runs in the browser and in Node (tests). No network calls.
// The stories stay in the profile file. See docs/profile.md#your-top-stories and docs/plan-interview-strategy.md.

export const STORY_FIELDS = ["title", "proves", "customer", "decision", "number", "result"];
export const STORY_LIMITS = { title: 60, proves: 200, customer: 100, decision: 200, number: 200, result: 200 };
export const STORY_LABELS = {
  title: "Title", proves: "What it proves", customer: "Customer", decision: "Your decision", number: "The number", result: "Result", tags: "Tags",
};
export const STORY_MIN = 4;
export const STORY_MAX = 8;
// A plan names two or three stories: enough to fit the company, few enough to tell well.
export const STORY_PICK = 3;
export const TAG_MAX = 8;
export const TAG_LEN = 40;

const clip = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const norm = (s) => ` ${String(s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;

// The same rules as the stories part of schema/profile.schema.json, with plain messages.
// Every story names a customer, the person's own decision, a real number and a result.
export function checkStories(stories) {
  const errs = [];
  const bad = (path, message) => errs.push({ path, message });
  if (!Array.isArray(stories) || stories.length > STORY_MAX) return [{ path: "stories", message: `Stories: at most ${STORY_MAX}.` }];
  const titles = new Set();
  stories.forEach((s, i) => {
    const at = `stories[${i}]`;
    const name = typeof s?.title === "string" && s.title.trim() ? `"${s.title.trim()}"` : `Story ${i + 1}`;
    if (!s || typeof s !== "object" || Array.isArray(s)) return bad(at, `${name} is not a story.`);
    for (const f of STORY_FIELDS) {
      const v = s[f];
      if (typeof v !== "string" || !v.trim()) bad(`${at}.${f}`, `${name} needs ${STORY_LABELS[f].toLowerCase()}.`);
      else if (v.length > STORY_LIMITS[f]) bad(`${at}.${f}`, `${name}: ${STORY_LABELS[f].toLowerCase()} is longer than ${STORY_LIMITS[f]} characters.`);
    }
    if (typeof s.number === "string" && s.number.trim() && !/\d/.test(s.number)) bad(`${at}.number`, `${name}: the number needs a real figure, such as "from 3 days to 1 hour".`);
    if (!Array.isArray(s.tags) || !s.tags.length || s.tags.length > TAG_MAX || !s.tags.every((t) => typeof t === "string" && t.trim() && t.length <= TAG_LEN)) {
      bad(`${at}.tags`, `${name} needs 1 to ${TAG_MAX} tags, each at most ${TAG_LEN} characters.`);
    }
    for (const k of Object.keys(s)) if (![...STORY_FIELDS, "tags"].includes(k)) bad(`${at}.${k}`, `"${k}" is not a story field.`);
    const key = norm(s.title);
    if (key.trim() && titles.has(key)) bad(`${at}.title`, `Two stories share the title ${name}. The tracker counts stories by title.`);
    titles.add(key);
  });
  return errs;
}

// A note for the profile page, not an error: the bank works best with four to eight stories.
export function storyHint(stories) {
  const n = Array.isArray(stories) ? stories.length : 0;
  if (n >= STORY_MIN) return null;
  return n ? `You have ${n} ${n === 1 ? "story" : "stories"}. Add ${STORY_MIN - n} more, so each plan has stories to choose from.` : "No stories yet. Add four to eight, so every plan and message leads with one.";
}

// Everything the plan knows about the company, as one lowercase text with spaces around each word.
export function companyText({ company, roles = [], target = null }) {
  const c = company ?? {};
  return norm([
    c.name, c.mission,
    ...Object.values(c.signals ?? {}).flatMap((s) => [s?.value, s?.summary, ...(s?.tags ?? [])]),
    ...(roles ?? []).filter((r) => !r.closed_at).map((r) => `${r.title ?? ""} ${r.function ?? ""}`),
    target?.role, target?.team,
  ].filter(Boolean).join(" "));
}

// True if the tag's words appear in the text as whole words. "health care" and "healthcare" are different tags.
// A tag also matches its plural, so "clinic" matches "clinics".
export function tagHit(tag, text) {
  const t = norm(tag);
  if (!t.trim()) return false;
  return text.includes(t) || text.includes(`${t.slice(0, -1)}s `);
}

// The stories for one plan: the ones whose tags match the company, most matched tags first, profile order on a tie.
// A plan names at least two stories when the person has two. If fewer match, the first stories in the profile fill in.
export function pickStories(stories, ctx, n = STORY_PICK) {
  const list = (Array.isArray(stories) ? stories : []).filter((s) => s && typeof s.title === "string" && s.title.trim());
  const text = companyText(ctx ?? {});
  const scored = list.map((s, i) => ({ s, i, matched: (s.tags ?? []).filter((t) => tagHit(t, text)) }))
    .sort((a, b) => b.matched.length - a.matched.length || a.i - b.i);
  const picked = scored.filter((x) => x.matched.length).slice(0, n);
  for (const x of scored) if (picked.length < Math.min(2, list.length) && !picked.includes(x)) picked.push(x);
  return picked.map(({ s, matched }) => ({
    ...Object.fromEntries(STORY_FIELDS.map((f) => [f, clip(s[f], STORY_LIMITS[f])])),
    matched: matched.map((t) => clip(t, TAG_LEN)),
  }));
}

const lowerFirst = (s) => (/^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);

// One sentence that cites a story by its title, for a draft note.
export function storySentence(story) {
  const number = lowerFirst(clip(story.number, 200).replace(/[.!?]+$/, ""));
  return `One example: ${clip(story.title, 60)}, for ${clip(story.customer, 100)}, where ${number}.`;
}

// True if a note names the story's title.
export const cites = (text, story) => !!story?.title && norm(text).includes(norm(story.title));

// The story a note cites, from a plan's stories. Null if it cites none.
export const citedStory = (text, stories) => (stories ?? []).find((s) => cites(text, s)) ?? null;

// --- Narratives (tactic 5: lead with your strongest domain) ---
// A narrative is the one line a person leads with, such as "Healthcare product leader", with the resume version
// that tells it. The plan picks the narrative whose tags match the company best.
export const NARRATIVE_MAX = 3;
export const NARRATIVE_LIMITS = { label: 60, pitch: 200, resume_version: 60 };

export function checkNarratives(list) {
  const errs = [];
  const bad = (path, message) => errs.push({ path, message });
  if (!Array.isArray(list) || list.length > NARRATIVE_MAX) return [{ path: "narratives", message: `Narratives: at most ${NARRATIVE_MAX}.` }];
  list.forEach((n, i) => {
    const at = `narratives[${i}]`;
    const name = typeof n?.label === "string" && n.label.trim() ? `"${n.label.trim()}"` : `Narrative ${i + 1}`;
    if (!n || typeof n !== "object" || Array.isArray(n)) return bad(at, `${name} is not a narrative.`);
    for (const f of ["label", "pitch"]) {
      if (typeof n[f] !== "string" || !n[f].trim()) bad(`${at}.${f}`, `${name} needs ${f === "label" ? "a label" : "a one-line pitch"}.`);
      else if (n[f].length > NARRATIVE_LIMITS[f]) bad(`${at}.${f}`, `${name}: the ${f} is longer than ${NARRATIVE_LIMITS[f]} characters.`);
    }
    if (n.resume_version !== undefined && (typeof n.resume_version !== "string" || n.resume_version.length > 60)) bad(`${at}.resume_version`, `${name}: the resume version is at most 60 characters.`);
    if (!Array.isArray(n.tags) || !n.tags.length || n.tags.length > TAG_MAX || !n.tags.every((t) => typeof t === "string" && t.trim() && t.length <= TAG_LEN)) {
      bad(`${at}.tags`, `${name} needs 1 to ${TAG_MAX} tags, each at most ${TAG_LEN} characters.`);
    }
    for (const k of Object.keys(n)) if (!["label", "pitch", "resume_version", "tags"].includes(k)) bad(`${at}.${k}`, `"${k}" is not a narrative field.`);
  });
  return errs;
}

// The narrative for one company: most matched tags first, profile order on a tie. With no match, the first one.
// When the person picked a role (ctx.target.picked_id), tags that match that role's title come first, and the
// company's other roles only break a tie. ctx.posting, when given, is that role's posting text.
export function pickNarrative(narratives, ctx) {
  const list = (Array.isArray(narratives) ? narratives : []).filter((n) => n && typeof n.label === "string" && n.label.trim());
  if (!list.length) return null;
  const c = ctx ?? {};
  const text = companyText(c);
  const picked = c.target?.picked_id ? (c.roles ?? []).find((r) => r.id === c.target.picked_id) : null;
  const roleText = picked ? norm([picked.title, picked.function, c.posting].filter(Boolean).join(" ")) : "";
  const best = list.map((n, i) => {
    const onRole = roleText ? (n.tags ?? []).filter((t) => tagHit(t, roleText)) : [];
    const onCompany = (n.tags ?? []).filter((t) => tagHit(t, text));
    return { n, i, onRole, onCompany, matched: onRole.length ? onRole : onCompany };
  }).sort((a, b) => b.onRole.length - a.onRole.length || b.onCompany.length - a.onCompany.length || a.i - b.i)[0];
  return {
    label: clip(best.n.label, 60), pitch: clip(best.n.pitch, 200),
    ...(clip(best.n.resume_version, 60) ? { resume_version: clip(best.n.resume_version, 60) } : {}),
    matched: best.matched.map((t) => clip(t, TAG_LEN)),
  };
}
