-- The saved profile, for docs/plan-launch-jointlc.md phase 1. One row per account, written only when the person
-- turns on "Save my profile to my account". body is JSON in schema/saved-profile.schema.json: the mission, what
-- the person wants and how long they can search. It never holds resume text or stories.
CREATE TABLE saved_profiles (
  account_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  saved_at TEXT NOT NULL
);
