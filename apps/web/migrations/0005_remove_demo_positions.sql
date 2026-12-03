DELETE FROM position_fills
WHERE position_id IN (
  'seed-trade-reliance',
  'seed-trade-nifty-option',
  'seed-trade-hdfcbank',
  'seed-trade-banknifty-option'
);

DELETE FROM positions
WHERE id IN (
  'seed-trade-reliance',
  'seed-trade-nifty-option',
  'seed-trade-hdfcbank',
  'seed-trade-banknifty-option'
);

DELETE FROM completed_trades
WHERE id IN (
  'seed-trade-reliance',
  'seed-trade-nifty-option',
  'seed-trade-hdfcbank',
  'seed-trade-banknifty-option'
);

DELETE FROM fills
WHERE source = 'seed'
  AND id IN (
    'seed-trade-reliance-entry', 'seed-trade-reliance-exit',
    'seed-trade-nifty-option-entry', 'seed-trade-nifty-option-exit',
    'seed-trade-hdfcbank-entry', 'seed-trade-hdfcbank-exit',
    'seed-trade-banknifty-option-entry', 'seed-trade-banknifty-option-exit'
  );
