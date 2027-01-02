// One copy of a large answer for every Cloudflare location, in D1. When several requests need an answer that is not
// there, one makes it and the others wait for the copy. A copy costs a few rows to read, not the whole table.
const PART_CHARS = 450_000; // At most 3 bytes a character, so a part stays under the 2 MB limit of a D1 row.
// A request that stops halfway blocks the others for LOCK_MS. Then one of them takes over. The free plan allows
// 50 queries a request, and each turn takes two, so TURNS leaves room for the queries that make the answer.
const LOCK_MS = 4_000;
const WAIT_MS = 400;
const TURNS = 16;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Cut text into parts, never between the two halves of one character.
export function splitText(text, size = PART_CHARS) {
  const out = [];
  for (let i = 0; i < text.length;) {
    let end = Math.min(text.length, i + size);
    const c = text.charCodeAt(end - 1);
    if (end < text.length && end - i > 1 && c >= 0xd800 && c <= 0xdbff) end--;
    out.push(text.slice(i, end));
    i = end;
  }
  return out;
}

async function readCopy(db, path) {
  const now = Date.now();
  const rows = (await db.prepare("SELECT body, expires_at FROM shared_reads WHERE path = ? AND expires_at > ? ORDER BY part").bind(path, now).all()).results;
  return rows.length ? { text: rows.map((r) => r.body).join(""), seconds: Math.max(1, Math.floor((rows[0].expires_at - now) / 1000)) } : null;
}

// Take the lock when it is free or too old. True for one request at a time.
async function takeLock(db, path, token) {
  const now = Date.now();
  return !!(await db.prepare(`INSERT INTO shared_locks (path, token, until) VALUES (?, ?, ?)
    ON CONFLICT(path) DO UPDATE SET token = excluded.token, until = excluded.until WHERE shared_locks.until <= ? RETURNING path`)
    .bind(path, token, now + LOCK_MS, now).first());
}

const freeLock = (db, path, token) => db.prepare("DELETE FROM shared_locks WHERE path = ? AND token = ?").bind(path, token);

// The copy and the lock change together, so a request that gets the lock next finds the copy. Old copies go too.
async function keepCopy(db, path, token, { text, next = null }, seconds) {
  const now = Date.now();
  await db.batch([
    db.prepare("DELETE FROM shared_reads WHERE path = ? OR expires_at <= ?").bind(path, now),
    ...splitText(text).map((body, part) => db.prepare("INSERT INTO shared_reads (path, part, body, next, expires_at) VALUES (?, ?, ?, ?, ?)")
      .bind(path, part, body, part ? null : next, now + seconds * 1000)),
    freeLock(db, path, token),
  ]);
}

// True when a kept page names this path as the page after it. A made-up cursor is in no kept page, so it stores nothing.
export async function isNextPage(db, path) {
  try {
    return !!(await db.prepare("SELECT 1 AS yes FROM shared_reads WHERE next = ? AND expires_at > ? LIMIT 1").bind(path, Date.now()).first());
  } catch { return false; }
}

// make() returns { text, next }. Returns { text, seconds }, where seconds is how long the answer stays good.
// If the tables are missing or the wait runs out, the request makes its own answer.
export async function sharedRead(db, path, seconds, make, { wait = sleep } = {}) {
  const token = crypto.randomUUID();
  let mine = false;
  try {
    for (let turn = 0; turn < TURNS && !mine; turn++) {
      if (turn) await wait(WAIT_MS);
      const copy = await readCopy(db, path);
      if (copy) return copy;
      mine = await takeLock(db, path, token);
    }
    // The request before this one can finish between the read and the lock.
    const copy = mine && await readCopy(db, path);
    if (copy) {
      await freeLock(db, path, token).run();
      return copy;
    }
  } catch (e) { console.error("shared read", path, String(e)); }
  let made;
  try { made = await make(); } catch (e) {
    if (mine) await freeLock(db, path, token).run().catch(() => {});
    throw e;
  }
  if (mine) await keepCopy(db, path, token, made, seconds).catch((e) => console.error("shared copy", path, String(e)));
  return { text: made.text, seconds };
}
