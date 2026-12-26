-- doubt: why a maintainer thinks a growth signal belongs to a different company with the same name, or NULL.
-- A signal with a doubt shows as a weak sign and does not raise the company in the order. See docs/fit.md#weak-signs.
ALTER TABLE growth ADD COLUMN doubt TEXT;
