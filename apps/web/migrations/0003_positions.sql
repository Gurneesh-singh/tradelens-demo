CREATE TABLE IF NOT EXISTS positions (
  id TEXT PRIMARY KEY NOT NULL,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  instrument_id TEXT NOT NULL REFERENCES instruments(id) ON DELETE RESTRICT,
  direction TEXT NOT NULL CHECK (direction IN ('long', 'short')),
  status TEXT NOT NULL CHECK (status IN ('open', 'closed')),
  entry_reason TEXT NOT NULL DEFAULT '',
  reflection TEXT NOT NULL DEFAULT '',
  discipline_status TEXT NOT NULL DEFAULT 'unassessed' CHECK (discipline_status IN ('followed', 'review', 'unassessed')),
  created_at_utc TEXT NOT NULL,
  updated_at_utc TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS positions_account_status_idx ON positions(account_id, status, updated_at_utc);
CREATE INDEX IF NOT EXISTS positions_instrument_idx ON positions(instrument_id);

CREATE TABLE IF NOT EXISTS position_fills (
  position_id TEXT NOT NULL REFERENCES positions(id) ON DELETE CASCADE,
  fill_id TEXT NOT NULL UNIQUE REFERENCES fills(id) ON DELETE RESTRICT,
  role TEXT NOT NULL CHECK (role IN ('entry', 'exit')),
  sequence INTEGER NOT NULL CHECK (sequence >= 0),
  PRIMARY KEY (position_id, fill_id),
  UNIQUE (position_id, role, sequence)
);

CREATE INDEX IF NOT EXISTS position_fills_position_role_idx ON position_fills(position_id, role, sequence);

INSERT OR IGNORE INTO positions
  (id, account_id, instrument_id, direction, status, entry_reason, reflection, discipline_status, created_at_utc, updated_at_utc)
SELECT
  id, account_id, instrument_id, direction, 'closed', entry_reason, reflection, discipline_status, created_at_utc, created_at_utc
FROM completed_trades;

INSERT OR IGNORE INTO position_fills (position_id, fill_id, role, sequence)
SELECT id, entry_fill_id, 'entry', 0 FROM completed_trades;

INSERT OR IGNORE INTO position_fills (position_id, fill_id, role, sequence)
SELECT id, exit_fill_id, 'exit', 0 FROM completed_trades;
