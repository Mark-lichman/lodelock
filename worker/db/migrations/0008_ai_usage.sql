-- Token counts of each AI call, for open access phase 3: measure what each step costs before the search pass goes on sale.
-- A row holds the step, the model, who paid and four token counts. It holds no text from the request or the reply,
-- no key, no address and no account. GET /v1/usage turns the rows into a cost summary.
CREATE TABLE ai_usage (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  step TEXT NOT NULL CHECK (step IN ('read', 'plan', 'enrich')),
  payer TEXT NOT NULL CHECK (payer IN ('site', 'key')),
  model TEXT NOT NULL,
  input INTEGER NOT NULL DEFAULT 0,
  output INTEGER NOT NULL DEFAULT 0,
  cache_read INTEGER NOT NULL DEFAULT 0,
  cache_write INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX ai_usage_at ON ai_usage (at);
