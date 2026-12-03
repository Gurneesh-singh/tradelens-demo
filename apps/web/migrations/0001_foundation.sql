PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY NOT NULL,
  email TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at_utc TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('actual', 'simulation')),
  base_currency TEXT NOT NULL DEFAULT 'INR' CHECK (base_currency = 'INR'),
  created_at_utc TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS accounts_user_id_idx ON accounts(user_id);

CREATE TABLE IF NOT EXISTS instruments (
  id TEXT PRIMARY KEY NOT NULL,
  instrument_type TEXT NOT NULL CHECK (instrument_type IN ('stock', 'option')),
  exchange TEXT NOT NULL,
  symbol TEXT NOT NULL,
  underlying_symbol TEXT,
  expiry_date TEXT,
  strike_paise INTEGER,
  option_type TEXT CHECK (option_type IN ('call', 'put')),
  lot_size INTEGER,
  created_at_utc TEXT NOT NULL,
  CHECK (instrument_type = 'stock' OR (underlying_symbol IS NOT NULL AND expiry_date IS NOT NULL AND strike_paise IS NOT NULL AND option_type IS NOT NULL AND lot_size IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS instruments_symbol_idx ON instruments(exchange, symbol);

CREATE TABLE IF NOT EXISTS fills (
  id TEXT PRIMARY KEY NOT NULL,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  instrument_id TEXT NOT NULL REFERENCES instruments(id) ON DELETE RESTRICT,
  side TEXT NOT NULL CHECK (side IN ('buy', 'sell')),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  price_paise INTEGER NOT NULL CHECK (price_paise >= 0),
  charges_paise INTEGER CHECK (charges_paise IS NULL OR charges_paise >= 0),
  executed_at_utc TEXT NOT NULL,
  source_timezone TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('manual', 'groww', 'replay', 'seed')),
  source_identifier TEXT,
  created_at_utc TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS fills_account_time_idx ON fills(account_id, executed_at_utc);
CREATE INDEX IF NOT EXISTS fills_instrument_idx ON fills(instrument_id);
CREATE UNIQUE INDEX IF NOT EXISTS fills_source_identity_idx ON fills(account_id, source, source_identifier) WHERE source_identifier IS NOT NULL;

