-- The match page's large answers, kept once for every Cloudflare location. The edge cache is separate per location, and
-- it does not hold back requests that arrive together, so each one read the whole database. See worker/db/shared.js.
-- Public data only. Every row can be deleted at any time: the next request makes it again.
CREATE TABLE shared_reads (
  path TEXT NOT NULL,
  part INTEGER NOT NULL,      -- a D1 row holds at most 2 MB, so a long answer takes several rows
  body TEXT NOT NULL,
  next TEXT,                  -- the path of the page after this one, on part 0
  expires_at INTEGER NOT NULL, -- milliseconds
  PRIMARY KEY (path, part)
);
-- The one request that makes an answer now. The others wait for it.
CREATE TABLE shared_locks (
  path TEXT PRIMARY KEY,
  token TEXT NOT NULL,
  until INTEGER NOT NULL      -- milliseconds
);
