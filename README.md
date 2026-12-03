# TradeLens

TradeLens is a local-first trading journal and review workspace for Indian stock and options traders. It connects trade records and performance analytics with the reasoning behind each decision.

## Current progress

- **Trade workspace.** Separate Actual and Simulation accounts, manual position tracking, Groww equity and F&O imports, and performance analytics.
- **Journal and reviews.** Guided entry plans and exit reviews, a review queue, and optional AI assistance that turns typed or spoken input into an editable draft for confirmation.
- **Market Replay.** Historical playback controls for one-minute Upstox candles and a one-second BTCUSDT dataset.

Rulebook assessments, ThesisTrack, and simulated order execution are still planned.

## Local setup

Use Node.js 24 LTS or Node.js 22.13+.

```powershell
cd apps/web
Copy-Item .env.example .env.local
npm ci
npm run db:migrate
npm run dev
```

Open the address printed by the dev server and select **New account**. The local database starts empty.

Manual trade tracking and journaling work with the default configuration. See the [web app guide](apps/web/README.md) for Azure, Upstox, and BTCUSDT Replay setup.

## Verification

```powershell
cd apps/web
npm run check
```

## Project documentation

- [Project overview and architecture](PROJECT.md)
- [Engineering change log](docs/engineering-change-log.md)
- [Product and engineering decisions](docs/decisions.md)
