// Role titles: the work a role does and its level. Shared by the Worker intake and the profile page.

// The work a role does, from its title. The first rule that matches wins.
const FUNCTION_RULES = [
  ["design", /\b(designer|design|ux|ui|user experience|user research(er)?)\b/i],
  ["data", /\b(data|analyst|analytics|business intelligence|bi)\b/i],
  ["research", /\b(research|researcher|scientist)\b/i],
  ["product", /\b(product (manager|management|owner|lead|director|officer)|head of product|vp,? product|chief product|group product|\bpm\b)\b/i],
  ["engineering", /\b(engineer|engineering|developer|programmer|sre|devops|architect|infrastructure|security|qa|test automation|firmware|platform|software|frontend|front-end|backend|back-end|full[- ]?stack|mobile|ios|android|machine learning|ml)\b/i],
];
export const FUNCTIONS = ["engineering", "product", "design", "data", "research", "other"];
export const LEVELS = ["junior", "mid", "senior", "staff", "lead", "director", "exec"];

export function classifyFunction(title) {
  for (const [fn, rx] of FUNCTION_RULES) if (rx.test(title)) return fn;
  return "other";
}

const LEVEL_RULES = [
  ["exec", /\b(chief|cto|ceo|cpo|coo|cfo|ciso|vp|vice president|svp|evp|president)\b/i],
  ["director", /\b(director|head of)\b/i],
  ["staff", /\b(staff|principal|distinguished|fellow)\b/i],
  ["lead", /\b(lead|supervisor|engineering manager|manager,? engineering|design manager|data science manager)\b/i],
  ["senior", /\b(senior|sr\.?|iii|level 3)\b/i],
  ["junior", /\b(junior|jr\.?|intern|internship|entry[- ]level|graduate|new grad|associate|apprentice|i)\b/i],
];

export function classifyLevel(title) {
  for (const [lvl, rx] of LEVEL_RULES) if (rx.test(title)) return lvl;
  return "mid";
}
