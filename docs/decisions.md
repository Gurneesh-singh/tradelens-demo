# TradeLens Engineering Decisions

Updated 27 October 2026. These decisions establish the implementation baseline. A decision can be revised when a feasibility result or user choice materially changes the project.

## Accepted baseline

| Area | Decision | Reason | Revisit trigger |
|---|---|---|---|
| Architecture | One Next.js App Router application with server components, route handlers, and domain modules | Smallest maintainable full-stack shape for one developer | A verified requirement cannot be served safely in one process |
| Language | Strict TypeScript | Shared domain types and safer financial logic | None expected |
| Runtime | Node.js 24 target; current Node.js 22 acceptable | Supported by the selected framework and current tooling | Framework support changes |
| UI | Desktop-first responsive interface using Tailwind CSS and accessible semantic HTML | Matches assessed scope without adding a component-library dependency | A repeated UI pattern justifies a focused component package |
| Database | Local SQLite-compatible database through libSQL and Drizzle ORM | Reproducible Windows demo without Docker or a separately installed service | Hosting or demonstrated concurrency requires PostgreSQL |
| Migrations | Ordered, checked-in SQL migrations applied by a small project script | Transparent and avoids the current migration CLI advisory chain | Schema complexity makes a mature migration runner clearly safer |
| Money | Store INR values as integer paise; never use binary floating point for authoritative money | Exact deterministic calculations | A source requires more than two decimal places; then add explicit scale metadata |
| Quantities | Integer units plus explicit option contract and lot metadata | Prevents silent unit conversion | A validated Groww export proves fractional quantities are required |
| Time | Store execution instants in UTC and preserve source timezone/values | Repeatable scheduling and broker-import interpretation | Representative source data requires additional exchange fields |
| Authentication | Local email/password accounts with Argon2id hashes and opaque server-side sessions | No external identity dependency; supports owner-boundary tests | Authentication milestone review or hosting changes |
| Private files | Application-controlled local storage with database ownership metadata | Fits local assessment and owner-scoping requirements | Hosting requires object storage |
| AI | Provider adapter with deterministic fixtures first; no provider or paid plan selected | Core manual workflows remain demonstrable and testable | User approves a provider, budget, and credential workflow |
| Market data | Versioned dataset adapter; start with validated local samples | Avoids committing to unverified API coverage or cost | A provider proves required stock and expired-option coverage |
| Testing | Vitest for domain/service fixtures; Playwright later for the connected browser acceptance flow | Fast calculation feedback plus end-to-end evidence | None expected |
| Deployment | Local-only until the assessed flow works | Hosting is deferred in the PRD | User requests hosting after core acceptance |

## Financial policy started but not closed

- Authoritative calculations use integer paise and integer quantities.
- Gross realised P&L for a matched long quantity is `(exit - entry) x quantity`.
- Gross realised P&L for a matched short quantity is `(entry - exit) x quantity`.
- Net realised P&L subtracts recorded charges allocated to the match.
- Missing opening cost remains unresolved; the system must not invent it.
- Open valuations remain separate from realised results.

The matching method for repeated entries and partial exits is deliberately not selected yet. It must be chosen with representative Groww data and independently known long, short, partial-exit, and charge-allocation fixtures.

## Checkpoint 3A position lifecycle

- The active trade record is a position master linked to ordered entry and exit fills. The model permits additional fills later without pretending that partial-exit matching has already been decided.
- An open position contains an entry fill and has no realised P&L. Closing it adds the exit fill and calculates realised P&L from exact paise values.
- Manual Evaluation 1 records can be corrected in place transactionally. A closed position can be corrected but cannot be reopened in this checkpoint.
- Clicking a log row opens a review view; a separate small Edit action opens the editor directly. Every mutation requires an explicit save, and unsaved navigation is guarded.
- The legacy completed-trade table remains as migration history; its existing rows are backfilled into the position model.

## Checkpoint 3B evaluation interface

- Normal dashboard text and controls use a readable 13–14px baseline; smaller sizes are reserved for supporting labels.
- User-facing account terminology is consistently Actual and Simulation. Manual positions are created in Actual; Simulation is reserved for automatically captured Market Replay executions.
- Start replay is visible in the Simulation view, but it is labelled as an unavailable later workflow and does not create records before the replay engine exists.
- Placeholder discipline scores, statuses, and rule percentages are hidden until a real evidence-based assessment engine is implemented. The dashboard shows only counts derived from saved positions and their recorded evidence.

## Broker import checkpoint 4A

- The first supported broker document is Groww's Stocks P&L `.xlsx` workbook with `Trade Level` and `Scrip Level` sheets. Parsing is deterministic; no LLM participates in financial mapping or validation.
- `Trade Level` rows are broker-reported matched position lots rather than raw exchange fills. Realised rows preview as closed positions. Unrealised rows preview as open positions, and their closing price remains a valuation snapshot rather than an exit.
- `Scrip Level` is a reconciliation control and is never imported as another set of positions. The preview also reconciles realised/unrealised summary P&L and the report-level charge breakdown.
- The source provides dates without execution times, stock name plus ISIN rather than a dependable exchange symbol, and charges only at report level. The importer must preserve those unknowns rather than inventing times, symbols, or zero per-position charges.
- Intraday rows require direction confirmation because buy and sell dates without execution order cannot prove long versus short direction.
- Identical row content is not sufficient evidence of duplication. Occurrence-aware row fingerprints and report reconciliation preserve legitimate identical lots, while file and row fingerprints prevent repeat and overlapping imports.
- Checkpoint 4A established the preview. Checkpoint 4B reparses the original workbook on the server, requires every ambiguous intraday direction, and writes the confirmed set in one database transaction.
- Import batches retain broker, file hash, file name, reporting period, row outcomes, total file charges, and import time. Groww instruments use ISIN as their stable identity; the broker-provided stock name is retained for display and the exchange remains explicitly unspecified.
- Groww dates are stored with date-only precision. Reported P&L is retained, but net P&L remains unavailable until charges are known at position level; file-level charges are not distributed by guesswork.
- An exact repeated file adds nothing. Exact rows in overlapping reports are skipped, and a uniquely matching imported open position is closed in place when a later report supplies its exit. Ambiguous multiple open matches block the entire transaction.

## Broker import checkpoint 4C

- The upload preview now compares every parsed Groww lot with the import audit tables before saving. It labels each row as Add new, Update open, Skip existing, or Conflict, while the commit path reparses and rechecks the original workbook independently.
- Exact files are recognized by their file hash. Overlapping files use occurrence-aware row fingerprints so legitimate identical lots remain separate, while repeated lots are skipped.
- Import history exposes file name, report period, import time, source row count, added, updated, skipped, and report-level charges. It is an audit view, not a deletion or rollback control.
- Position review shows broker provenance, ISIN, source file and row, report period, imported time, execution precision, unavailable exchange, and file-level charge limitations without inventing missing values.
- The Actual trade log supports search by instrument, symbol, or ISIN; status, side, source, and date filters; deterministic sorting; and ten-row pagination.

## Review queue workflow

- Review evidence remains optional at save time. A missing reason or reflection never blocks a manual position from being recorded.
- Manual positions enter the review queue when required evidence is missing. An open position is complete when it has an entry reason; a closed position requires both an entry reason and a reflection.
- Groww-imported positions default to `Review not requested`, so bulk imports do not create hundreds of misleading attention items. A user can opt an imported position into the queue later.
- `Skipped` is an explicit, retained, and reversible review state. It is not treated as completed evidence or as a discipline violation.
- Evidence changes recalculate a tracked position's review state. Closing a previously complete open position returns it to pending until a reflection is recorded.
- Unrelated edits preserve `Review not requested` and `Skipped`; a Groww open-to-closed update also remains outside the queue unless the user opted in.
- Review workflow state is separate from future evidence-based discipline assessment.

## Broker import checkpoint 5A - Groww F&O realised options

- The Groww upload automatically distinguishes Stocks P&L reports from F&O P&L reports by their required summary sheet. Mapping remains deterministic and server-side.
- F&O `Trade Level` rows become individual closed option lots. `Contract Level` is a terminal reconciliation control and is not imported as another set of positions.
- Option contract names are parsed from the right into underlying, expiry, strike, and Call/Put, so multi-word underlyings remain supportable.
- Same-day option lots require Long or Short confirmation. Multi-day Buy-before-Sell lots are Long; a future Sell-before-Buy lot can be inferred as Short.
- A Short import stores Sell as entry and Buy as exit. This corrects the earlier stock-import behaviour that changed only the direction label.
- Quantity is stored exactly as broker-reported units. Lot size, exchange, times, order IDs, and per-position charges remain unknown rather than inferred.
- The existing option columns are reused. Migration `0009` permits an unknown option lot size while retaining mandatory underlying, expiry, strike, and option type.
- Futures and open F&O positions remain unsupported until representative workbooks are supplied. A report containing futures is rejected instead of partially imported.

## Confirmed product rules carried into implementation

- Actual and simulated accounts are distinct at the database boundary.
- Missing rule evidence is unassessed, not compliant or violated.
- Discipline scoring is separate from profitability.
- AI explains verified values and never owns financial calculations.
- Thesis and setup revisions are immutable once linked to activity.
- Replay fast-forward processes every intermediate candle.
- An ambiguous already-open stop/target candle executes the stop first and records the ambiguity.
- Uploaded document content is evidence, never an instruction to the application.

## Decisions still requiring evidence or user input

| Decision | Needed before | Required evidence/input |
|---|---|---|
| Groww F&O workbook format and mapping | Options import adapter implementation | One representative F&O export |
| Per-position charge allocation | Net imported P&L | Order-history evidence or a broker export that assigns charges to fills |
| Replay provider and supported catalogue | Replay implementation commitment | Aligned stock, underlying, and expired-option samples with usage rights |
| Fill, gap, funding, margin, and expiry rules | Replay engine acceptance | Small deterministic execution prototype and explicit expiry choice |
| AI provider, model, and spend limits | Real AI integration | Approved budget and representative usage estimate |
| Final review timezone and catch-up limits | Automatic reviews | User timezone preference and bounded local scheduling policy |
| Delivery calendar and fallback order | Scope commitment | Actual deadline and weekly availability |
