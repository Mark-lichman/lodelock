// Stale check: a signal is stale when its newest source was read more than a year ago.
// The weekly update writes `stale_since` on stale signals and removes it once someone rechecks.

export const STALE_DAYS = 365;

// The newest `accessed` date among a signal's sources and its events' sources, or null.
export function newestAccess(signal) {
  const dates = [
    ...(signal.sources ?? []).map((s) => s.accessed),
    ...(signal.events ?? []).flatMap((e) => (e.sources ?? []).map((s) => s.accessed)),
  ].filter(Boolean).sort();
  return dates.at(-1) ?? null;
}

// Signals with status unknown have no sources to age, so the check skips them.
export function staleChanges(company, today) {
  const cutoff = new Date(today.getTime() - STALE_DAYS * 86_400_000).toISOString().slice(0, 10);
  const todayIso = today.toISOString().slice(0, 10);
  const changes = [];
  for (const [key, s] of Object.entries(company.signals ?? {})) {
    const newest = newestAccess(s);
    if (!newest) continue;
    const stale = newest < cutoff;
    if (stale && !s.stale_since) changes.push({ key, action: "mark", date: todayIso, newest });
    if (!stale && s.stale_since) changes.push({ key, action: "clear", newest });
  }
  return changes;
}

// Apply changes to the YAML text by line, so comments and layout stay as they are.
export function applyStale(text, changes) {
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = text.split(/\r?\n/);
  const start = lines.indexOf("signals:");
  for (const ch of changes) {
    const head = lines.findIndex((l, i) => i > start && l === `  ${ch.key}:`);
    if (head < 0) throw new Error(`no ${ch.key} signal`);
    let end = lines.findIndex((l, i) => i > head && /^  \S/.test(l));
    if (end < 0) end = lines.length;
    const existing = lines.findIndex((l, i) => i > head && i < end && l.startsWith("    stale_since:"));
    if (existing >= 0) lines.splice(existing, 1);
    if (ch.action === "mark") {
      const status = lines.findIndex((l, i) => i > head && i < end && l.startsWith("    status:"));
      lines.splice(status + 1, 0, `    stale_since: ${ch.date}`);
    }
  }
  return lines.join(eol);
}
