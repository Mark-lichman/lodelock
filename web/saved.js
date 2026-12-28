// The saved profile (docs/plan-launch-jointlc.md, phase 1). A signed-in person can save the mission, what they want
// and how long they can search to their account, so a new device picks them up after sign-in.
// It never saves the resume text, the summary, skills, experience, stories or narratives: those stay in the browser.
import { emptyProfile, PROFILE_FORMAT } from "./profile.js";
import { MISSION_FORMAT } from "./mission.js";

export const SAVED_FORMAT = "lodelock-saved/1";
export const SAVED_MAX_BYTES = 24000;
export const OPT_KEY = "lodelock_save_profile";
// The parts of a profile that leave the browser. Everything else stays local.
export const SAVED_PARTS = ["mission", "want", "search"];

// A mission file the pages accept can leave out fields that buildMission always writes, such as a hand-made or older file.
// The saved copy fills them in with the empty values buildMission uses, so it passes schema/mission.schema.json.
export function fullMission(m, now = new Date()) {
  return {
    format: MISSION_FORMAT, created: m.created ?? now.toISOString().slice(0, 10), source: m.source ?? "own", persona: m.persona ?? null,
    roles: m.roles ?? [], own_words: m.own_words ?? {}, answers: m.answers ?? {}, weights: m.weights ?? {}, stances: m.stances ?? {},
    ownership: m.ownership ?? { prefer: [], avoid: [] }, dealbreakers: m.dealbreakers ?? [],
  };
}

// The saved copy for a mission and a profile, or null without a mission.
export function toSaved({ mission, profile = null, now = new Date() }) {
  if (mission?.format !== MISSION_FORMAT) return null;
  const p = profile?.format === PROFILE_FORMAT ? profile : null;
  return {
    format: SAVED_FORMAT, saved_at: now.toISOString(), mission: fullMission(mission, now),
    ...(p?.want?.titles?.length ? { want: p.want } : {}),
    ...(p?.search ? { search: p.search } : {}),
  };
}

// The mission and profile to put in this browser from a saved copy. The browser's own profile keeps its resume,
// stories and narratives: only want and search come from the account.
export function fromSaved(saved, localProfile = null, today = new Date()) {
  if (saved?.format !== SAVED_FORMAT || !saved.mission) return null;
  const base = localProfile?.format === PROFILE_FORMAT ? localProfile : emptyProfile(today);
  const profile = saved.want || saved.search
    ? { ...base, ...(saved.want ? { want: saved.want } : {}), ...(saved.search ? { search: saved.search } : {}) }
    : localProfile;
  return { mission: saved.mission, profile };
}

// True when the browser already holds the same mission, want and search as the saved copy.
export function sameAsSaved(saved, mission, profile) {
  const here = toSaved({ mission, profile, now: new Date(`${saved?.mission?.created ?? "2000-01-01"}T12:00:00Z`) });
  if (!here || !saved) return false;
  return SAVED_PARTS.every((k) => JSON.stringify(here[k] ?? null) === JSON.stringify(saved[k] ?? null));
}
