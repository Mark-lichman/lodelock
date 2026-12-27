-- Pages the Worker read from a company's own site, for open access phase 2.
-- GET /v1/companies/<id>/pages fills this table, and POST /v1/companies/<id>/candidates checks quotes against it,
-- so a person's own key can run enrichment without adding words the site does not say.
-- Public company pages only. Rows older than a day are replaced on the next read.
CREATE TABLE page_reads (
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  title TEXT NOT NULL,
  text TEXT NOT NULL,
  read_at TEXT NOT NULL,
  PRIMARY KEY (company_id, url)
);
