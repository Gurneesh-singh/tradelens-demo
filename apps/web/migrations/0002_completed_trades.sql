CREATE TABLE IF NOT EXISTS completed_trades (
  id TEXT PRIMARY KEY NOT NULL,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  instrument_id TEXT NOT NULL REFERENCES instruments(id) ON DELETE RESTRICT,
  entry_fill_id TEXT NOT NULL UNIQUE REFERENCES fills(id) ON DELETE RESTRICT,
  exit_fill_id TEXT NOT NULL UNIQUE REFERENCES fills(id) ON DELETE RESTRICT,
  direction TEXT NOT NULL CHECK (direction IN ('long', 'short')),
  entry_reason TEXT NOT NULL DEFAULT '',
  reflection TEXT NOT NULL DEFAULT '',
  discipline_status TEXT NOT NULL DEFAULT 'unassessed' CHECK (discipline_status IN ('followed', 'review', 'unassessed')),
  created_at_utc TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS completed_trades_account_exit_idx ON completed_trades(account_id, exit_fill_id);
CREATE INDEX IF NOT EXISTS completed_trades_instrument_idx ON completed_trades(instrument_id);
