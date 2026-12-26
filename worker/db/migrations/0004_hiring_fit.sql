-- Phase 5: hiring fit. See docs/fit.md.
-- boards.checked_at: when the Worker last read the board's live job list (ISO time). The live check closes roles
-- the board no longer lists, before a page shows them as open.
ALTER TABLE boards ADD COLUMN checked_at TEXT;
-- The posting text of a role, read from the company's job board for the keyword check. Kept 6 hours.
-- It holds the company's public posting only: the resume is checked in the browser and never sent.
CREATE TABLE postings (
  role_id       TEXT PRIMARY KEY REFERENCES roles(id),
  status        TEXT NOT NULL CHECK (status IN ('ok', 'gone', 'empty')),
  text          TEXT,
  fetched_at    TEXT NOT NULL
);
CREATE INDEX roles_seen ON roles(last_seen);
CREATE INDEX boards_checked ON boards(checked_at);
