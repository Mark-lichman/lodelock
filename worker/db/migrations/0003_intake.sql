-- Phase 3: scout intake. See docs/database.md#intake.
-- intake.sender is the writer ("scout:<name>") or "ip:<hash>" for a sender with no key. The rate limit counts it.
ALTER TABLE intake ADD COLUMN sender TEXT;
CREATE INDEX intake_sender ON intake(sender, received_at);
-- The enrichment queue: 'queued' when a company arrives, then 'done' or 'failed'.
ALTER TABLE companies ADD COLUMN enrich_state TEXT;
ALTER TABLE companies ADD COLUMN enriched_at TEXT;
CREATE INDEX companies_enrich ON companies(enrich_state, created_at);
CREATE INDEX boards_company ON boards(company_id);
