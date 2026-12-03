# TradeLens web app

The Next.js application for TradeLens. Local accounts, trades, and journal entries are stored in a local SQLite-compatible database by default.

## Requirements

- Node.js 24 LTS (Node.js 22.13+ is also supported)
- npm

## Run locally

```powershell
Copy-Item .env.example .env.local
npm ci
npm run db:migrate
npm run dev
```

Open the address printed by the dev server and select **New account**.

The default database is stored at `data/tradelens.db` and is ignored by Git.

## Optional integrations

Configure service credentials in `.env.local`. The variable names and defaults are listed in [`.env.example`](.env.example).

- **AI-assisted Journal.** Configure an Azure OpenAI text deployment for structured extraction. Azure Speech configuration enables push-to-talk transcription and spoken prompts.
- **Indian-market Replay.** Configure an Upstox Analytics token for authenticated instrument search and one-minute historical candles.
- **BTCUSDT Replay.** Place the Binance spot archive for 30 November 2026 at `data/replay/BTCUSDT-1s-2026-11-30.zip`. Replay loads one UTC hour at a time from that archive.

## Quality checks

```powershell
npm run lint
npm run test
npm run build
```

See the [project overview](../../PROJECT.md) for the current feature status.
