-- Accounts and the search pass, for open access phase 4. See docs/search-pass.md.
-- An account is a member email that proved itself through a sign-in link. The CRM is the record of who paid:
-- pass_until is a copy of the CRM's lodelock_pass_until date, read at sign-in and on "Check again".
CREATE TABLE accounts (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  pass_until TEXT,
  pass_checked_at TEXT,
  created_at TEXT NOT NULL
);

-- One-time sign-in links. Only the SHA-256 of each token is kept. A token lasts 30 minutes and works once.
CREATE TABLE signin_tokens (
  hash TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT
);
CREATE INDEX signin_tokens_email ON signin_tokens (email, expires_at);

-- A pass holder's calls count against the pass caps. ok = 0 marks a reply the step rejected: it does not count.
ALTER TABLE ai_usage ADD COLUMN account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL;
ALTER TABLE ai_usage ADD COLUMN ok INTEGER NOT NULL DEFAULT 1;
CREATE INDEX ai_usage_account ON ai_usage (account_id, step, at);
