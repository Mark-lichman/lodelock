-- Lodelock public database, first version. See docs/design/database.md and docs/database.md.
-- Text columns that hold lists or objects store JSON.

CREATE TABLE companies (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  legal_name    TEXT,
  country       TEXT NOT NULL,
  website       TEXT,
  size_band     TEXT,
  review        TEXT NOT NULL CHECK (review IN ('unreviewed', 'reviewed', 'hidden')),
  depth         TEXT NOT NULL CHECK (depth IN ('full', 'partial', 'light', 'none')),
  identifiers   TEXT,
  extra         TEXT,               -- headquarters, founded, founders, mission_statement, in_incorruptible
  last_reviewed TEXT,
  created_at    TEXT NOT NULL,
  reviewed_at   TEXT
);

CREATE TABLE boards (
  company_id    TEXT NOT NULL REFERENCES companies(id),
  ats           TEXT NOT NULL,
  board         TEXT NOT NULL,
  last_ok       TEXT,
  PRIMARY KEY (ats, board)
);

CREATE TABLE signals (
  company_id    TEXT NOT NULL REFERENCES companies(id),
  signal        TEXT NOT NULL,
  ord           INTEGER NOT NULL,   -- order in the company file
  value         TEXT,
  tags          TEXT,
  status        TEXT NOT NULL CHECK (status IN ('verified', 'claimed', 'extracted', 'unknown')),
  tier          TEXT,               -- best evidence kind behind the signal
  summary       TEXT,
  stale_since   TEXT,
  searched      TEXT,
  open_questions TEXT,
  events        TEXT,               -- layoffs only: the events, each with its own sources
  PRIMARY KEY (company_id, signal)
);

CREATE TABLE evidence (
  id            TEXT PRIMARY KEY,
  company_id    TEXT NOT NULL REFERENCES companies(id),
  signal        TEXT NOT NULL,
  ord           INTEGER NOT NULL,   -- order in the signal's source list
  tags          TEXT,
  kind          TEXT NOT NULL CHECK (kind IN ('primary', 'company', 'leader', 'secondary', 'inferred')),
  url           TEXT,
  title         TEXT,
  publisher     TEXT,
  speaker       TEXT,
  published     TEXT,
  accessed      TEXT NOT NULL,
  quote         TEXT,
  derived_from  TEXT,
  roles_touched TEXT,
  added_by      TEXT NOT NULL,
  status        TEXT NOT NULL CHECK (status IN ('extracted', 'claimed', 'verified', 'rejected'))
);
CREATE INDEX evidence_company ON evidence(company_id, signal, ord);

CREATE TABLE roles (
  id            TEXT PRIMARY KEY,   -- '<ats>:<board>:<job id>'
  company_id    TEXT NOT NULL REFERENCES companies(id),
  title         TEXT NOT NULL,
  function      TEXT NOT NULL,
  level         TEXT,
  location      TEXT,
  remote        INTEGER,
  pay_min       INTEGER,
  pay_max       INTEGER,
  url           TEXT NOT NULL,
  first_seen    TEXT NOT NULL,
  last_seen     TEXT NOT NULL,
  closed_at     TEXT
);
CREATE INDEX roles_company ON roles(company_id, closed_at);

CREATE TABLE intake (
  id            TEXT PRIMARY KEY,
  received_at   TEXT NOT NULL,
  source        TEXT NOT NULL,
  payload       TEXT NOT NULL,
  state         TEXT NOT NULL CHECK (state IN ('queued', 'accepted', 'merged', 'rejected')),
  reason        TEXT,
  company_id    TEXT
);

-- Append-only. The Worker never runs UPDATE or DELETE on this table, and the triggers refuse both.
CREATE TABLE changes (
  seq           INTEGER PRIMARY KEY AUTOINCREMENT,
  at            TEXT NOT NULL,
  writer        TEXT NOT NULL,
  table_name    TEXT NOT NULL,
  row_key       TEXT NOT NULL,
  before        TEXT,
  after         TEXT,
  reason        TEXT
);
CREATE TRIGGER changes_no_update BEFORE UPDATE ON changes BEGIN SELECT RAISE(ABORT, 'changes is append-only'); END;
CREATE TRIGGER changes_no_delete BEFORE DELETE ON changes BEGIN SELECT RAISE(ABORT, 'changes is append-only'); END;
