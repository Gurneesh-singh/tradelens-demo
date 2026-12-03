ALTER TABLE instruments ADD COLUMN isin TEXT;
ALTER TABLE instruments ADD COLUMN display_name TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS instruments_isin_idx ON instruments(isin) WHERE isin IS NOT NULL;

ALTER TABLE fills ADD COLUMN executed_at_precision TEXT NOT NULL DEFAULT 'time'
  CHECK (executed_at_precision IN ('date', 'time'));

ALTER TABLE positions ADD COLUMN reported_pnl_paise INTEGER;

CREATE TABLE IF NOT EXISTS broker_imports (
  id TEXT PRIMARY KEY NOT NULL,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  broker TEXT NOT NULL CHECK (broker IN ('groww')),
  file_hash TEXT NOT NULL,
  file_name TEXT NOT NULL,
  report_from TEXT NOT NULL,
  report_to TEXT NOT NULL,
  source_rows INTEGER NOT NULL CHECK (source_rows >= 0),
  imported_positions INTEGER NOT NULL CHECK (imported_positions >= 0),
  updated_positions INTEGER NOT NULL CHECK (updated_positions >= 0),
  skipped_positions INTEGER NOT NULL CHECK (skipped_positions >= 0),
  total_charges_paise INTEGER NOT NULL CHECK (total_charges_paise >= 0),
  imported_at_utc TEXT NOT NULL,
  UNIQUE (account_id, broker, file_hash)
);

CREATE INDEX IF NOT EXISTS broker_imports_account_time_idx
  ON broker_imports(account_id, imported_at_utc);

CREATE TABLE IF NOT EXISTS broker_import_rows (
  id TEXT PRIMARY KEY NOT NULL,
  import_id TEXT NOT NULL REFERENCES broker_imports(id) ON DELETE CASCADE,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  broker TEXT NOT NULL CHECK (broker IN ('groww')),
  row_key TEXT NOT NULL,
  entry_key TEXT NOT NULL,
  source_row INTEGER NOT NULL CHECK (source_row > 0),
  position_id TEXT NOT NULL REFERENCES positions(id) ON DELETE RESTRICT,
  outcome TEXT NOT NULL CHECK (outcome IN ('created', 'closed_existing')),
  created_at_utc TEXT NOT NULL,
  UNIQUE (account_id, broker, row_key)
);

CREATE INDEX IF NOT EXISTS broker_import_rows_entry_idx
  ON broker_import_rows(account_id, broker, entry_key);
CREATE INDEX IF NOT EXISTS broker_import_rows_position_idx
  ON broker_import_rows(position_id);
