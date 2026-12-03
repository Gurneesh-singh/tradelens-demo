ALTER TABLE positions ADD COLUMN review_status TEXT NOT NULL DEFAULT 'pending'
  CHECK (review_status IN ('not_requested', 'pending', 'complete', 'skipped'));

-- Broker reports do not contain decision evidence. Imported positions remain
-- outside the review queue until the user deliberately opts one in.
UPDATE positions
SET review_status = 'not_requested'
WHERE EXISTS (
  SELECT 1
  FROM broker_import_rows
  WHERE broker_import_rows.position_id = positions.id
);

-- Preserve already completed manual review work during the migration.
UPDATE positions
SET review_status = 'complete'
WHERE review_status = 'pending'
  AND trim(entry_reason) <> ''
  AND (status = 'open' OR trim(reflection) <> '');

CREATE INDEX IF NOT EXISTS positions_account_review_idx
  ON positions(account_id, review_status, updated_at_utc);
