# TradeLens evaluator copy

This is a source-only snapshot of the current local TradeLens project. It was
prepared separately from the working project with fresh Git history. It does
not contain the owner's database, broker records, API keys, or local settings.

## What is implemented

- Authenticated trading workspace, broker import, analytics, and structured Journal
- AI-assisted entry and exit interviews with editable review and explicit save
- Optional voice transcription and spoken prompts when Azure is configured
- Market Replay with Upstox one-minute candles and a BTCUSDT one-second test source

The Rulebook and ThesisTrack are not finished. Replay does not place orders or
create simulated fills.

## Run locally

Use Node.js 24 LTS (or a current Node.js 22 release). In `apps/web`, copy
`.env.example` to `.env.local`, then run `npm ci`, `npm run db:migrate`, and
`npm run dev`. Open the local address printed by Next.js and create a new test
account. The database starts empty; no private trade records are included.

Azure and Upstox features require the evaluator's own credentials in
`.env.local`. Never commit that file. The BTCUSDT archive is also omitted; the
test source requires the public Binance daily spot `BTCUSDT` 1-second kline
archive for 2026-11-30 to be placed at
`apps/web/data/replay/BTCUSDT-1s-2026-11-30.zip`.

This is an evaluation snapshot, not a production deployment. The current
Next.js dependency still has a separately tracked security-upgrade reminder.
