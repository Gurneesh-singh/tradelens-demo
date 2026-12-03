# TradeLens agent guide

This is the active TradeLens project. The older `D:\tradelens-codex` folder is a fallback and must not be modified unless the project owner explicitly requests it.

## Where to work

- Application: `apps/web`
- Database schema: `apps/web/src/db/schema.ts`
- Server actions: `apps/web/src/app/actions.ts`
- Main authenticated workspace: `apps/web/src/app/position-workspace.tsx`
- Purpose-specific screens: `apps/web/src/app/workspace-sections.tsx`
- Shared styles: `apps/web/src/app/globals.css`
- Engineering record: `docs/engineering-change-log.md`

Run application commands from `apps/web`.

## Product purpose

TradeLens is a private decision-journal and review workspace for Indian traders. It records positions, imports broker evidence, captures the reasoning behind decisions, and supports later reflection. It must not place real orders, give investment advice, invent market data, or fabricate discipline insights.

## Required working process

1. Before material implementation, read `PROJECT.md`, `docs/project-comprehensive-report.md`, `docs/engineering-change-log.md`, and every applicable nested `AGENTS.md`.
2. Discuss any material feature, schema change, or workflow change with the project owner before implementation.
3. Add or update an entry in `docs/engineering-change-log.md`. Record the request, previous behaviour, chosen approach, meaningful alternatives, risks, data impact, acceptance criteria, verification, and a beginner-friendly learning note.
4. Inspect Git status and the current implementation before editing. Preserve unrelated and user-owned changes.
5. Implement the smallest coherent change that satisfies the approved scope.
6. Verify in proportion to risk. At minimum run lint, TypeScript, relevant tests, the complete Vitest suite, and a production build for application changes.
7. Update the detailed documentation when behaviour, architecture, setup, risks, or verification changes, then record actual files and results in the change log.
8. Explain the completed work twice: first in beginner-friendly language, then with the relevant technical concepts, limitations, likely viva questions, and suggested study topics.

## Data and financial correctness

- Never invent execution times, prices, charges, broker identifiers, lot sizes, exchanges, P&L, reasons, reflections, or rule assessments.
- Keep unknown data explicitly unknown.
- Use deterministic parsing and validation for financial imports. Do not use an LLM to silently map or modify financial data.
- Import detailed Trade Level rows and use summary sheets only for reconciliation unless an approved adapter specifies otherwise.
- Preserve legitimate identical broker lots with occurrence-aware identities.
- Keep imports idempotent, auditable, ownership-scoped, and atomic.
- Long and Short execution ordering must describe the economic position correctly.
- Imported positions remain outside review reminders unless the user explicitly opts in.
- Manual positions may enter the review queue, but missing journal evidence must not block position recording.

## Authentication and ownership

- All user-owned reads and writes must be scoped to the authenticated user.
- Server actions must call the existing authentication guard before accessing private records.
- Never trust a client-supplied user, account, position, or import owner identifier.
- Passwords must remain hashed; sessions and secrets must never be logged or returned to the browser.
- Do not add credentials, tokens, personal reports, database files, or private backups to source documentation.

## Architecture conventions

- Stack: Next.js, React, TypeScript, SQLite-compatible LibSQL, Drizzle ORM, CSS, and Vitest.
- Use React for interactive client state and Next.js server actions for authenticated mutations.
- Keep domain calculations deterministic and separate from presentation components.
- Use Drizzle schema and migrations for persistent model changes. Never patch the local database manually as a substitute for a migration.
- Preserve server-side validation even when the interface validates the same field.
- The application currently uses server actions rather than a public REST API. Add an API layer only when an external consumer creates a real need.
- Read the Next.js instructions in `apps/web/AGENTS.md` and the relevant installed Next.js documentation before changing framework-specific behaviour.

## User-interface direction

- Follow the approved Calm Operations Workspace: two-level horizontal navigation, restrained neutral palette, compact information density, and clear separation of Overview, Trades, Journal, Review Queue, Rulebook, and Market Replay.
- Overview is analytics-only; the complete operational table belongs in Trades.
- Green and red are reserved for known positive and negative financial outcomes. Unknown states stay neutral.
- Prefer progressive disclosure to large forms or permanently dense panels.
- Keep keyboard access, labels, empty states, loading states, errors, and smaller screens usable.
- ThesisTrack is outside the current scope until explicitly approved.

## Guided journal assistant boundaries

The database-backed Phase 1 text interview is implemented. The main Journal now also offers an AI-assisted conversation that reuses the authenticated Conversation Lab's strict Azure extraction, bounded clarification, editable review, and explicit save path. Both surfaces support bounded push-to-talk through server-side MAI-Transcribe and controlled English question playback through server-side Azure Speech synthesis. Neither surface is an autonomous trading agent; continuous listening and realtime interruption remain later milestones.

- Application code controls the question sequence, validation, ownership, and saving.
- The user must review and confirm a structured summary before anything is persisted.
- Never give buy/sell advice or infer missing reasoning.
- Treat model output as an editable draft. Only application code controls slot definitions, readiness, ownership, confirmation, and any future persistence.
- Keep Azure credentials server-side. Send only the selected owned trade and bounded conversation evidence; never expose reusable keys to the browser.
- During entry planning, never send exit execution or outcome facts to the model. During exit review, include the original entry plan only when it is confirmed and owned by the same user.
- Never infer a numeric stop loss. Treat it as known only when the trader explicitly supplied it as invalidation or exit evidence.
- Keep the manual Phase 1 interview available as a deterministic fallback. Both Journal surfaces must reuse the same questions, context contract, ownership checks, confirmation boundary, and Journal persistence service.
- Voice transcription must remain authenticated, ownership-scoped, size/time bounded, rate-limited, server-key-only, editable before extraction, and unable to write directly to the database.
- Spoken prompts must use the exact app-controlled English question, remain ownership-scoped and rate-limited, and never overlap microphone recording.
- Automatic spoken follow-ups are armed only after the user explicitly plays a question; do not turn reset, review, or page load into surprise audio, and never retry a failed prompt in a loop.

## Market Replay boundaries

- Historical market data is untrusted external financial input. Fetch it server-side, validate aligned timestamps and OHLCV series deterministically, and keep the provider credential out of the browser and logs.
- Never fabricate, repair, interpolate, or silently deduplicate candles. Empty or malformed provider data must fail visibly.
- Keep replay data, orders, fills, P&L, and positions inside Simulation. A market-data preview must not place broker orders or create simulated executions.
- Use integer paise internally for INR Replay prices. Document the provider, interval, requested session, persistence policy, and execution assumptions before adding playback or orders.
- For non-INR Replay sources, preserve the actual quote currency and an exact fixed-point scale; never present USDT prices as INR or paise.

## Verification commands

From `apps/web`:

```powershell
npm run lint
npx tsc --noEmit
npm test
$env:NEXT_TELEMETRY_DISABLED='1'; npm run build
```

The current Next.js version may stop the first production build to show a known security-upgrade reminder. Record the warning honestly and perform only the required retry. Do not mix the framework upgrade into an unrelated feature without separate approval and a backup.

## Safety and recovery

- Preserve the active local database and existing users, positions, fills, instruments, imports, and review states.
- Use isolated test databases for write-path tests.
- Back up before risky migrations or dependency upgrades.
- Do not publish, deploy, contact external services, delete records, or rewrite financial history unless explicitly requested.
- Prefer recoverable changes and state the rollback path in the engineering log.
