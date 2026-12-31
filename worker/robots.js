// robots.txt as RFC 9309 defines it. The group that names us beats the "*" group, the longest matching rule wins,
// Allow wins a tie, "*" matches any characters and a final "$" marks the end of the path.
const OURS = /lodelock/i;

// The rules that apply to us: [{ allow, path }].
export function robotsRules(robots) {
  const groups = [];
  let inAgents = false;
  for (const raw of String(robots).replace(/^\uFEFF/, "").split(/\r\n|\r|\n/)) {
    const m = /^([a-z-]+)\s*:\s*(.*)$/i.exec(raw.replace(/#.*/, "").trim());
    if (!m) continue;
    const field = m[1].toLowerCase();
    const value = m[2].trim();
    if (field === "user-agent") {
      if (!inAgents) groups.push({ agents: [], rules: [] });
      inAgents = true;
      groups.at(-1).agents.push(value);
    } else if (field === "allow" || field === "disallow") {
      inAgents = false;
      if (value && groups.length) groups.at(-1).rules.push({ allow: field === "allow", path: value });
    }
  }
  const ours = groups.filter((g) => g.agents.some((a) => OURS.test(a)));
  return (ours.length ? ours : groups.filter((g) => g.agents.includes("*"))).flatMap((g) => g.rules);
}

// Whether a rule matches a path. Plain searches, not a regular expression, so a hostile file cannot stall the Worker.
function matches(rule, path) {
  const atEnd = rule.endsWith("$");
  const [first, ...rest] = (atEnd ? rule.slice(0, -1) : rule).split("*");
  if (!path.startsWith(first)) return false;
  let at = first.length;
  if (!rest.length) return !atEnd || at === path.length;
  const last = atEnd ? rest.pop() : "";
  for (const part of rest) {
    const i = path.indexOf(part, at);
    if (i < 0) return false;
    at = i + part.length;
  }
  return path.length - last.length >= at && path.endsWith(last);
}

export function robotsAllow(path, rules) {
  let best = null;
  for (const r of rules) {
    if (!matches(r.path, path)) continue;
    if (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow)) best = r;
  }
  return !best || best.allow;
}
