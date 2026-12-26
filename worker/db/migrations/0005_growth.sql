-- Growth signals: public records that a company is likely to hire soon. See docs/fit.md#likely-to-hire-soon.
-- They sit beside governance and hiring fit and never change a score.
-- id: '<source>:<record id>', such as 'sec:0001234567-26-000001' or 'usaspending:CONT_AWD_...'.
-- match: 'exact' when the record's name equals the company's name after legal endings are removed,
-- 'name_only' when the company's name is one word, so a different company with that name could match.
CREATE TABLE growth (
  id            TEXT PRIMARY KEY,
  company_id    TEXT NOT NULL REFERENCES companies(id),
  kind          TEXT NOT NULL CHECK (kind IN ('raise', 'contract')),
  date          TEXT NOT NULL,
  amount        INTEGER,
  title         TEXT NOT NULL,
  url           TEXT NOT NULL,
  source        TEXT NOT NULL,
  match         TEXT NOT NULL CHECK (match IN ('exact', 'name_only')),
  added_at      TEXT NOT NULL,
  added_by      TEXT NOT NULL
);
CREATE INDEX growth_company ON growth(company_id, date);
CREATE INDEX growth_date ON growth(date);
CREATE INDEX roles_first_seen ON roles(first_seen);
