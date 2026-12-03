# TradeLens

TradeLens is a local-first desktop web application for Indian stock and options traders. It connects trade records, decision evidence, personal rules, reviews, investment theses, and historical practice while keeping financial results separate from discipline assessments.

## Repository layout

- `apps/web` - Next.js full-stack application
- `docs` - current engineering decisions and requirements traceability
- `transfer-pack` - imported planning evidence; intentionally excluded from Git

## Current milestone

Broker import checkpoint 4B adds a confirmed Groww Stocks P&L workflow. An Actual-account user can upload the original `.xlsx`, reconcile its Trade Level, Scrip Level, P&L and charge totals, confirm ambiguous intraday directions, and save closed and open lots transactionally. File and row fingerprints prevent duplicate imports, import history remains auditable, Groww dates retain date-only precision, and report-level charges are not falsely allocated to individual positions. Checkpoints 3A and 3B remain intact.

## Local setup

The project targets Node.js 24. A current Node.js 22 release also works.

```powershell
cd apps/web
Copy-Item .env.example .env.local
npm install
npm run db:migrate
npm run dev
```

Open `http://localhost:3000`.

## Verification

```powershell
cd apps/web
npm run check
```

The checked-in fixtures are deterministic. Paid AI services and market-data subscriptions are not required for development.
