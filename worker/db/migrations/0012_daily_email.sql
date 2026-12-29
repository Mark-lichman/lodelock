-- The daily job email (docs/plan-launch-jointlc.md, phase 3). daily_on is the member's "Email me new roles that fit".
-- daily_sent_on is the last day the cron handled the account. daily_sent keeps each role an account got, for 60 days,
-- so a role goes out once.
ALTER TABLE accounts ADD COLUMN daily_on INTEGER NOT NULL DEFAULT 0;
ALTER TABLE accounts ADD COLUMN daily_sent_on TEXT;
CREATE TABLE daily_sent (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  role_id TEXT NOT NULL,
  sent_on TEXT NOT NULL,
  PRIMARY KEY (account_id, role_id)
);
CREATE INDEX daily_sent_on ON daily_sent (sent_on);
