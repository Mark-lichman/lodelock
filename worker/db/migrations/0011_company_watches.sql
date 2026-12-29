-- Request a company (docs/plan-launch-jointlc.md, phase 2). A signed-in member who asked to hear when a company is scored.
-- notified_at is set once the Worker hands the lodelock-scored event to the CRM. The CRM sends the email.
CREATE TABLE company_watches (
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  notified_at TEXT,
  PRIMARY KEY (company_id, account_id)
);
CREATE INDEX company_watches_open ON company_watches (company_id, notified_at);
