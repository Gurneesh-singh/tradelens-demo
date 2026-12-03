PRAGMA foreign_keys = OFF;

DROP TABLE IF EXISTS instruments_next;

CREATE TABLE instruments_next (
  id TEXT PRIMARY KEY NOT NULL,
  instrument_type TEXT NOT NULL CHECK (instrument_type IN ('stock', 'option')),
  exchange TEXT NOT NULL,
  symbol TEXT NOT NULL,
  underlying_symbol TEXT,
  expiry_date TEXT,
  strike_paise INTEGER,
  option_type TEXT CHECK (option_type IN ('call', 'put')),
  lot_size INTEGER CHECK (lot_size IS NULL OR lot_size > 0),
  created_at_utc TEXT NOT NULL,
  isin TEXT,
  display_name TEXT,
  CHECK (
    instrument_type = 'stock'
    OR (
      underlying_symbol IS NOT NULL
      AND expiry_date IS NOT NULL
      AND strike_paise IS NOT NULL
      AND option_type IS NOT NULL
    )
  )
);

INSERT INTO instruments_next (
  id, instrument_type, exchange, symbol, underlying_symbol, expiry_date,
  strike_paise, option_type, lot_size, created_at_utc, isin, display_name
)
SELECT
  id, instrument_type, exchange, symbol, underlying_symbol, expiry_date,
  strike_paise, option_type, lot_size, created_at_utc, isin, display_name
FROM instruments;

DROP TABLE instruments;
ALTER TABLE instruments_next RENAME TO instruments;

CREATE INDEX instruments_symbol_idx ON instruments(exchange, symbol);
CREATE UNIQUE INDEX instruments_isin_idx ON instruments(isin) WHERE isin IS NOT NULL;

PRAGMA foreign_keys = ON;
