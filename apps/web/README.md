# TradeLens web app

Local-first trading journal and decision-support workspace. The current milestone establishes the application shell, database foundation, and exact realised P&L calculation. Dashboard figures are synthetic preview data.

## Requirements

- Node.js 24 LTS (Node.js 22.13+ is also supported)
- npm

## Run locally

```powershell
Copy-Item .env.example .env.local
npm install
npm run db:migrate
npm run dev
```

Open <http://127.0.0.1:3000>.

The default database is stored at `data/tradelens.db` and is ignored by Git.

## Quality checks

```powershell
npm run lint
npm run test
npm run build
```

## Current scope

- Responsive dashboard shell with clearly labelled synthetic data
- SQLite/libSQL schema for users, actual/simulation accounts, instruments, and fills
- Idempotent checked-in SQL migration runner
- Integer-paise realised P&L domain calculation with long, short, and charge test coverage

Authentication, manual entry, Groww import, analytics, replay, rulebook, reviews, and AI workflows are subsequent milestones. See the repository-level `docs/decisions.md` and `docs/requirements-traceability.md` for the authoritative implementation baseline.
