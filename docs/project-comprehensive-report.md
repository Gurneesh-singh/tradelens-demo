# TradeLens Comprehensive Project Report

Last reviewed against the repository on 2026-11-25.

This document is the detailed technical and product onboarding reference for TradeLens. It is intended for new developers, collaborators, examiners, and future Codex tasks. It describes the implemented repository, not an aspirational product pitch. For shorter orientation, read `PROJECT.md`; for chronological decisions and verification evidence, read `docs/engineering-change-log.md`.

## 1. Executive summary and product purpose

TradeLens is a local-first trading decision journal for Indian market participants. It combines financial evidence—positions, fills, realised outcomes, and broker-imported records—with optional decision evidence such as entry plans and post-trade reflections.

The product is deliberately not a broker or order-entry terminal. Its purpose is to help a trader answer:

- What position did I take, and what was the financial outcome?
- Why did I enter, what did I expect, and what would invalidate the idea?
- After exit, did events and behaviour match the original plan?
- Which trades deserve review without forcing journal work for every imported broker row?

The current application is a single Next.js web application backed by a local SQLite-compatible LibSQL database. React renders the authenticated workspace. Next.js server actions authenticate mutations, domain modules validate inputs, persistence services enforce ownership and transactions, and checked-in SQL migrations evolve the database.

The implemented product includes local authentication, Actual and Simulation accounts, manual open/closed positions, Groww Stocks and options P&L import, duplicate-safe import history, analytics, review states, and a guided Journal with deterministic manual capture plus integrated Azure-assisted conversational capture. The AI path accepts typed evidence or bounded push-to-talk, performs server-side MAI transcription, can speak the exact app-controlled English prompt through Azure Speech, performs missing-field selection, bounded clarification, editable review, stage-aware selected-trade context, and explicit persistence of user-confirmed wording through the existing Journal service. Conversation Lab retains the same shared workflow as a developer testing surface. Market Replay has authenticated Upstox instrument search and one-minute playback, plus a separate one-day BTCUSDT one-second test source loaded by UTC hour; it has no persistent dataset or execution engine. Rulebook remains a bounded foundation. Continuous voice, realtime interruption, ThesisTrack, live order placement, and real broker execution are not implemented.

## 2. Target users and problems being solved

### Primary users

- Active Indian-market traders who need a private record of positions and reasoning.
- Traders importing Groww stock or options P&L workbooks who do not want to retype financial history.
- Learners who want to review decisions separately from profit and loss.
- A single local user or a small set of users sharing one installation, each with isolated records.

### Problems addressed

1. **Broker reports show outcomes but not decision context.** TradeLens stores financial records and decision evidence separately, then links them through a position.
2. **Manual journaling becomes busywork.** Imported positions are quiet by default; users opt selected positions into review or journaling.
3. **Spreadsheet imports can duplicate or distort records.** TradeLens uses deterministic workbook adapters, reconciliation, preview, exact identities, and transactions.
4. **Open and closed positions have different information.** Open positions omit exit facts and realised P&L; closing adds an exit fill and enables exit review.
5. **A discipline score can create false precision.** The current system records explicit review states and evidence. It does not invent a discipline score or rule assessment.
6. **Multiple local users need separation.** Every connected read and write is scoped through the authenticated user's accounts.

## 3. Product principles and financial-safety boundaries

### Product principles

- Financial evidence and decision evidence have different lifecycles and storage.
- Unknown data stays unknown. Missing execution times, charges, lot sizes, reasons, and rule outcomes are not guessed.
- Money is stored as integer paise to avoid floating-point rounding errors.
- Imported data is previewed and reconciled before persistence.
- Journaling is encouraged but does not block recording a position.
- A completed journal requires explicit user confirmation.
- Imported positions do not create review reminders until the user opts in.
- Server code, not the browser, decides ownership and persistence rules.

### Hard safety boundaries

TradeLens must not:

- Place or simulate real broker orders as if they were executed.
- Give personalised buy/sell advice.
- Invent prices, quantities, timestamps, charges, exchanges, P&L, journal answers, or rules.
- Use an LLM to silently map financial workbooks or alter financial records.
- Treat report-level charges as per-position charges when allocation is unknown.
- Claim that a rule was followed or violated before the Rulebook evidence workflow exists.
- Allow one signed-in user to read or modify another user's records.

## 4. Current implemented features

### Implemented and connected

- Username/password registration, login, logout, and seven-day local sessions.
- Scrypt password hashing with random salts; raw passwords are never stored.
- One Actual and one Simulation account created for each registered user.
- Manual stock and option positions with Long/Short direction.
- Open positions with entry-only facts and closed positions with entry and exit fills.
- Position review, edit, close, and correction flows; closed positions cannot be reopened.
- Exact paise calculations for manual realised P&L and allocated charges.
- Groww Stocks P&L `.xlsx` preview and import.
- Groww F&O P&L `.xlsx` preview and options import; futures are rejected.
- Reconciliation against Groww summary sheets.
- Direction review for ambiguous intraday or same-day lots.
- Deterministic duplicate detection, overlap handling, and import audit history.
- Search, status/side/source/instrument/date filters, sorting, and progressive scrolling.
- Calm Operations Workspace with horizontal two-level navigation.
- Analytics-only Overview with expectancy, average trades per week, review completion, weekly comparisons, outcome distribution, direction split, instrument split, and activity calendar.
- Dedicated Trades, Journal, Review Queue, Rulebook, and Market Replay sections.
- Phase 1 text-only guided Journal interview with drafts, explicit skips, resume, review, and confirmation.
- Integrated authenticated Azure-assisted Journal capture with strict structured output, runtime validation, multi-field extraction, deterministic required-field selection, bounded clarification, editable review, correction provenance, and explicit confirmed persistence. Conversation Lab retains the same component for testing.
- Bounded push-to-talk on the shared AI-assisted entry and exit flow, with a reusable browser voice transport, explicit turn states, browser-side WAV conversion, authenticated MAI-Transcribe server calls, conditional server-side Indic-to-Latin transliteration, editable transcripts, source provenance, and no raw-audio persistence.
- Controlled English question playback with an authenticated, ownership-scoped Azure Speech synthesis action, temporary browser audio, explicit Listen/Replay/Stop controls, deterministic prevention of microphone/audio overlap, and opt-in automatic playback of genuinely new unresolved prompts after the first explicit Listen action.
- Empty Linked Rulebook panel that does not fabricate rule evidence.

### Foundation-only or deferred

- Rulebook: navigation and honest empty/foundation states exist; rule definitions and assessments are not implemented.
- Market Replay: the authenticated screen searches the official Upstox catalogue, uses the selected `instrument_key` to request one bounded historical trading session, validates one-minute OHLCV rows, converts prices to integer paise, and reveals candles through deterministic Step, Play/Pause, Stop/reset, and 4× fast-forward controls. Chart-first and Research desk rearrange the same in-memory session; the OHLC candlestick chart has viewport zoom and fit controls. The summary, chart, and table receive only candles at or before the current cursor. Candle persistence, simulated orders, and execution logic are not implemented.
- Voice journal: the main Journal and testing lab support one bounded push-to-talk answer at a time through MAI-Transcribe-2 and controlled playback of the exact English question through Azure Speech. Microphone capture and prompt playback share a reusable transport interface and tested turn-state model rather than being embedded in the conversation screen. Hindi returned in Indic script is conditionally romanized by the configured Azure text model before display, while already-Latin transcripts bypass that extra call. Continuous listening and realtime interruption are not implemented.
- AI journal extraction is available in the main Journal and testing lab. Only final user-confirmed wording reaches the existing Journal service; basic local transcription and synthesis request limits exist, while durable distributed limits, cost dashboards, and detailed model-evidence persistence remain unimplemented.
- ThesisTrack: explicitly deferred from current scope.
- Live broker APIs, live prices, notifications, password recovery, email verification, MFA, deployment, and mobile clients are not implemented.

## 5. Journal feature status and behaviour

The Journal provides two capture modes over the same approved questions and persistence model: a deterministic Phase 1 interview and an AI-assisted conversation. Conversation Lab reuses the AI component as a developer testing surface. Both preserve application-controlled validation, ownership, confirmation, and saving; neither is an autonomous trading agent.

### AI-assisted Journal and Conversation Lab

- In Journal, a signed-in user selects one owned position and an entry or exit stage, then chooses manual or AI-assisted capture. Conversation Lab provides a separate testing route over the same AI workflow.
- A versioned builder supplies only the selected owned trade's bounded facts, current slot values, and latest response through a server-only Azure adapter.
- The same response field can be populated through a maximum 55-second microphone recording. Audio becomes mono WAV in the browser, crosses an authenticated ownership-checked server action, and is discarded after MAI transcription. The returned Hindi, English, or Hinglish transcript remains editable before GPT-5.1 sees it.
- Entry planning excludes exit execution and financial outcomes to prevent hindsight contamination. Exit review may include those facts and an available confirmed entry plan.
- Stop loss is never inferred. It appears only when explicitly supported by the trader's invalidation evidence.
- The lab displays “What the agent knew” so the model context is inspectable.
- GPT-5.1 returns every approved slot through strict JSON Schema structured output; TradeLens validates the result again before using it.
- When a required slot remains partial or missing, the same response may propose one focused clarification. Application code targets only the first unresolved required slot, rejects repeated prompts, caps clarification at three, and retains an explicit Skip path.
- Required evidence must resolve before review. Optional market context may remain empty.
- The trader can edit every extracted value. Changed text is marked as `user_correction` evidence.
- Review confirmation first remains in browser memory. A second explicit save action maps the final approved wording into the existing Journal session and answer tables; raw model output is never saved automatically.
- Confirmed sessions reload after refresh. A closed position with a saved entry plan can proceed directly to its exit review without reselecting the trade.
- Context construction, push-to-talk transcription, editable review, and explicit confirmed-journal persistence are implemented. Raw audio is not stored.

### Entry interview

1. Trade idea and specific entry trigger.
2. Intended time horizon.
3. Expected scenario within that horizon.
4. Invalidation condition and planned action.
5. Optional scheduled event or broader market context.

### Exit interview

1. What happened after entry.
2. Whether the original plan was followed.
3. What changed and how the trader responded.
4. Main lesson and what to repeat or avoid.

### Behaviour

- The user selects a position and an entry or exit stage.
- Exit review is available only for a closed position.
- One question is shown at a time.
- Each question is recorded as `answered` or `skipped`; skipped is not confused with unanswered.
- The user can move back, save a draft, continue later, and review a summary.
- All stage questions must be answered or explicitly skipped before confirmation.
- Confirmation is an explicit action; a confirmed session cannot be downgraded to draft.
- Editing a confirmed journal is allowed, but it remains confirmed when saved.
- Unsaved journal changes participate in the workspace navigation warning.
- Starting a journal can move an optional imported position into the review workflow.
- A closed review becomes complete only when both entry and exit journal stages are confirmed; an open review can complete after entry confirmation.
- No external service receives journal content in Phase 1.

## 6. Authentication, sessions, users, accounts, and ownership model

### Users and credentials

`src/auth.ts` normalises usernames to lowercase and stores them in the `users.email` column as a local pseudo-address. This is an implementation detail, not an email system. Display names are 2–50 characters; usernames are 3–30 characters using letters, numbers, dots, underscores, or hyphens; passwords are 6–128 characters.

Passwords are hashed with Node's `scryptSync`, a random 16-byte salt, and a 64-byte derived key. Verification uses `timingSafeEqual`.

### Sessions

- Login or registration generates a random 32-byte token.
- Only a SHA-256 hash of the token is stored in `sessions.id`.
- The raw token is held in the `tradelens_session` cookie.
- The cookie is `httpOnly`, `sameSite=lax`, path `/`, secure in production, and expires after seven days.
- Logout deletes the server-side session and cookie.
- `getCurrentUser` joins a non-expired session to its user.
- `requireUser` is the mutation guard used by connected server actions.

There is no session refresh rotation, password reset, email verification, MFA, or account administration yet.

### Accounts and ownership

Registration creates two accounts transactionally:

- `actual`: manual and broker-imported real-history records.
- `simulation`: reserved for Market Replay records.

The ownership chain is:

```text
user -> account -> position -> position_fills -> fills
                         -> journal_sessions -> journal_answers
              -> broker_imports -> broker_import_rows -> position
```

Connected reads and writes join positions or imports through accounts and require `accounts.user_id = authenticatedUser.id`. The browser never supplies a trusted owner ID.

## 7. Stocks and F&O import workflows

Both import paths accept only original Groww `.xlsx` files up to 2 MB. Preview and import independently reparse the workbook on the server; the final write does not trust browser preview state.

### Common flow

```text
Select workbook
  -> authenticate user
  -> enforce extension and size
  -> parse bounded workbook
  -> identify Stocks or F&O adapter
  -> validate rows and report period
  -> reconcile Trade Level against summary sheet
  -> inspect existing import identities
  -> preview Add / Update / Skip / Conflict
  -> collect required Long/Short choices
  -> reparse and revalidate on import
  -> one write transaction
  -> refresh positions and import history
```

### Stocks adapter

- Requires `Trade Level` and `Scrip Level` sheets.
- Reads realised and unrealised Trade Level lots.
- Uses Scrip Level only to reconcile quantities, values, and P&L.
- Stocks are identified by ISIN when available.
- Open rows become open positions; realised rows become closed positions.
- Date-only report precision is preserved and shown as date-only.
- Ambiguous intraday rows require an explicit Long or Short selection.

### F&O adapter

- Requires `Trade Level` and `Contract Level` sheets.
- Parses options into underlying, expiry, strike in paise, and call/put type.
- Reconciles Trade Level option lots against Contract Level totals.
- Same-day lots that cannot be safely ordered require a Long/Short selection.
- Futures rows or non-zero futures totals cause a hard rejection; they are not silently dropped.
- The workbook does not provide a trusted lot size, so imported option lot size remains unknown rather than invented.

### Charges and reported P&L

Groww reports expose charges at report level, not reliably per lot. Imported fills therefore keep `charges_paise` null. A position may keep Groww's reported P&L for honest display, while the import history records report-level charges. The UI labels that limitation instead of presenting a fabricated net result.

## 8. Position lifecycle and review workflow

### Manual lifecycle

1. A validated position creates a `positions` row and one entry `fills` row.
2. A closed position also creates an exit fill.
3. Long positions use buy entry/sell exit; short positions use sell entry/buy exit.
4. Manual charges are required; confirmed zero is entered as `0`.
5. Closing an open position adds the exit fill and recalculates result data.
6. Editing updates the linked entry/exit fills and position in one transaction.
7. A closed position cannot be reopened in the current checkpoint.

### Imported lifecycle

- New report rows create positions with `review_status = not_requested`.
- An overlapping later report can close one matching imported open position.
- More than one matching open candidate is a conflict and blocks automatic merge.
- Exact repeats are skipped.

### Review states

- `not_requested`: imported position remains quiet.
- `pending`: review is requested but required evidence is incomplete.
- `complete`: expected evidence is confirmed for the current position state.
- `skipped`: user deliberately dismissed the review; it may be restored.

Manual legacy reason/reflection fields remain for compatibility and position editing. The guided Journal is the newer structured evidence model. They are not automatically merged.

## 9. Main UI areas and navigation

The authenticated application uses one Next.js route and client-side workspace view state rather than separate URL routes for every section.

- **Overview:** analytics only; no full trade table.
- **Trades:** operational log, filters, progressive scrolling, subtle chronological month grouping, import/history actions, row review, editing, and journal actions.
- **Journal:** searchable position list, read-only trade facts, entry/exit stage cards, structured evidence preview, manual interview or shared AI-assisted conversation, bounded clarifications, editable review, explicit confirmation and save, and Linked Rulebook placeholder.
- **Review Queue:** pending, skipped, optional, and completed review states.
- **Rulebook:** bounded foundation; does not claim implemented assessments.
- **Market Replay:** Upstox-backed instrument search and one-minute deterministic playback with Chart-first and Research desk layouts beneath the unchanged site navigation. A real OHLC candlestick chart, zoom/fit controls, attached playback controls, revealed-only progress and metrics, and a collapsible recent-candles table share one session state. The current milestone reads, validates, and progressively reveals data only and has no execution engine.
- **Import Groww:** upload, reconciliation results, row plan, direction classification, and final import.
- **Import History:** audit of committed Groww files and their add/update/skip counts.
- **Position Detail:** financial facts, source metadata, review state, journal shortcut, edit, and close action.
- **Record/Edit Position:** manual position form with validation and explicit save/cancel behaviour.
- **Authentication:** sign-in and new-account interface shown when no valid session exists.

The design direction is the Calm Operations Workspace: restrained neutrals, compact information density, two-level horizontal navigation, progressive disclosure, and green/red reserved for known financial gain/loss.

## 10. Complete architecture and request flow

### Runtime layers

```text
Browser
  React client components
    PositionWorkspace / section components / JournalWorkspace
      Next.js server actions
        requireUser authentication guard
          domain validation and deterministic parsers
            persistence services and write transactions
              @libsql/client + local SQLite-compatible database
```

### Initial page load

```text
GET /
  -> src/app/page.tsx waits for request connection
  -> getCurrentUser reads and validates session cookie
  -> unauthenticated: render AuthScreen
  -> authenticated: load Actual positions, Simulation positions,
     import history, and journal sessions in parallel
  -> pass authorised records to PositionWorkspace
```

### Mutation flow

```text
React event
  -> server action in src/app/actions.ts or auth-actions.ts
  -> requireUser (except registration/login)
  -> validate input
  -> ownership-scoped DB service
  -> transaction for multi-row changes
  -> reload safe typed record
  -> revalidate root path
  -> update client state / display bounded error
```

### Push-to-talk request flow

```text
Browser microphone (maximum 55 seconds)
  -> browser converts compressed recording to 16 kHz mono WAV
  -> authenticated server action validates user, owned position, stage, size, and local request window
  -> server-only Azure Speech adapter sends clean-mode MAI-Transcribe request with trading phrase hints
  -> validated transcript returns to the existing editable response field
  -> user corrects transcript and explicitly submits it to the existing GPT-5.1 extractor
  -> existing review, confirmation, and Journal save boundaries remain unchanged
```

No audio file is written to local storage or the database. Azure Speech and Azure OpenAI are separate provider calls with separate server-only credentials.

### Controlled spoken-question flow

```text
App-controlled English question
  -> authenticated server action validates user, owned position, stage, length, and local request window
  -> server-only Azure Speech REST adapter generates en-IN-NeerjaNeural MP3 audio
  -> browser creates a temporary object URL and plays only that exact question
  -> transport remains in speaking state and disables microphone recording
  -> playback ends or the user stops it; only then can push-to-talk begin
```

The first explicit Listen action arms automatic playback for later unresolved prompts in that interview. A pure guard suppresses playback when the interview is inactive, review is ready, audio is busy, or that prompt was already attempted. Reset clears the opt-in. Generated prompt audio is kept only in browser memory, revoked on replacement/reset/unmount, and never becomes journal evidence.

### Why no public REST API

The browser and server are part of one Next.js application. Authenticated server actions provide the current internal mutation boundary without maintaining a separate public HTTP API. A REST or other external API should be introduced only for a real external consumer such as a mobile client, broker webhook, or integration—not merely to add architectural layers.

## 11. Repository and directory map

```text
repository root/
  AGENTS.md                         Durable cross-project agent rules
  PROJECT.md                        Concise product and architecture overview
  README.md                         Original repository introduction
  docs/
    project-comprehensive-report.md This report
    codex-onboarding-prompt-template.md Reusable task handoff prompt
    engineering-change-log.md       Chronological decisions and verification
    decisions.md                    Earlier architectural decisions
    requirements-traceability.md    Earlier requirement mapping
    TradeLens_Technical_Architecture_Flowcharts.md Architecture diagrams
  apps/web/
    AGENTS.md                       Next.js-version-specific agent instructions
    .env.example                    Safe local database, Azure, and Upstox placeholders
    package.json                    Scripts and dependencies
    migrations/                     Ordered SQL migrations 0001–0010
    scripts/migrate.mjs             Idempotent migration runner
    data/                            Ignored local database location
    src/
      auth.ts                       Passwords, sessions, current-user guard
      app/                           Next.js page, actions, screens, styles
      db/                            Persistence services and Drizzle schema
      domain/                        Validation, calculations, workbook parsing
      server/                        Server-only Azure and Upstox provider adapters
```

Local `node_modules`, `.next`, databases, backups, environment files, logs, and broker workbooks are not source and must not be committed.

## 12. Important source files and their responsibilities

| File | Responsibility |
|---|---|
| `apps/web/src/app/page.tsx` | Authenticates initial request; loads authorised positions, imports, and journals. |
| `apps/web/src/app/position-workspace.tsx` | Main client workspace, navigation state, position forms/details, Groww preview/import/history. |
| `apps/web/src/app/workspace-sections.tsx` | Overview analytics, Trades/Review/Rulebook/Replay section views; also contains a legacy Journal component that is no longer the connected Journal. |
| `apps/web/src/app/journal-workspace.tsx` | Current guided Journal interview, draft, review, confirmation, and Rulebook placeholder UI. |
| `apps/web/src/app/conversation-lab/conversation-lab-client.tsx` | Shared typed/voice AI-assisted capture, slot progress, clarification, editable review, and explicit save interface used by Journal and the lab. |
| `apps/web/src/app/conversation-lab/actions.ts` | Authenticated ownership-checked conversation extraction, voice transcription, and confirmed Journal save actions. |
| `apps/web/src/app/upstox-replay-panel.tsx` | Upstox instrument search, date selection, two Replay layouts, validated in-memory session summary, revealed-only candlestick chart, zoom and playback controls, and candle table. |
| `apps/web/src/app/binance-replay-panel.tsx` | Separate BTCUSDT one-second test interface, UTC-hour selection, revealed-only chart and controls. |
| `apps/web/src/app/replay-actions.ts` | Authenticated, rate-bounded instrument-search and historical-candle server actions with no persistence. |
| `apps/web/src/app/binance-replay-actions.ts` | Authenticated, rate-bounded loading of one validated hour from the bundled BTC archive. |
| `apps/web/src/app/actions.ts` | Authenticated position, review, journal, and Groww server actions. |
| `apps/web/src/app/auth-actions.ts` | Registration, login, and logout server actions. |
| `apps/web/src/app/auth-screen.tsx` | Authentication UI. |
| `apps/web/src/app/globals.css` | Calm Operations design system and responsive styles. |
| `apps/web/src/auth.ts` | Username rules, scrypt hashes, session issuance, cookie handling, and `requireUser`. |
| `apps/web/src/db/client.ts` | LibSQL client and Drizzle connection; uses `DATABASE_URL`. |
| `apps/web/src/db/schema.ts` | Typed Drizzle declarations for core, position, and journal tables. Broker import audit tables currently live in SQL migrations/raw query services rather than this Drizzle schema. |
| `apps/web/src/db/positions.ts` | Ownership-scoped position reads/writes, fills, review state, and transactions. |
| `apps/web/src/db/journals.ts` | Ownership-scoped journal loading and transactional draft/confirmation persistence. |
| `apps/web/src/db/groww-import.ts` | Import inspection, identities, overlap plans, transactions, and history. |
| `apps/web/src/domain/trades/position.ts` | Position types and server-side validation. |
| `apps/web/src/domain/trades/realised-pnl.ts` | Exact Long/Short realised P&L calculation and INR formatting. |
| `apps/web/src/domain/imports/groww-pnl.ts` | Bounded deterministic Stocks/F&O workbook adapters and reconciliation. |
| `apps/web/src/domain/journal.ts` | Versioned questions, journal types, answer limits, and validation. |
| `apps/web/src/domain/journal-conversation.ts` | Versioned conversational slot states, evidence provenance, readiness, and clarification limits. |
| `apps/web/src/domain/voice-transcription.ts` | Provider-boundary validation, endpoint construction, MAI clean-mode request definition, trading phrase hints, and response parsing. |
| `apps/web/src/domain/voice-synthesis.ts` | English prompt validation, regional Azure Speech endpoint construction, voice restriction, SSML escaping, and output bounds. |
| `apps/web/src/domain/upstox-market-data.ts` | Provider-independent Replay candle shape plus Upstox query, key, date, instrument-result, and OHLCV validation. |
| `apps/web/src/domain/replay-playback.ts` | Pure cursor, completion, bounded-step, and visible-prefix rules that prevent future-candle exposure. |
| `apps/web/src/domain/binance-replay.ts` | Strict one-day UTC timestamp, fixed-point USDT OHLC, and BTC-volume validation for the supplied archive. |
| `apps/web/src/server/azure-journal-extractor.ts` | Server-only GPT-5.1 structured extraction adapter. |
| `apps/web/src/server/azure-speech-transcriber.ts` | Server-only MAI-Transcribe multipart adapter; reusable Speech key never reaches the browser. |
| `apps/web/src/server/azure-speech-synthesizer.ts` | Server-only Azure Speech SSML adapter for controlled English question playback. |
| `apps/web/src/server/upstox-market-data.ts` | Server-only Upstox Analytics Token, fixed API URLs, instrument search, historical requests, and provider error mapping. |
| `apps/web/src/server/binance-replay.ts` | Server-only integrity check, bounded decompression and one-hour slicing of the bundled Binance spot archive. |
| `apps/web/data/replay/BTCUSDT-1s-2026-11-30.zip` | User-supplied public Binance spot archive for one fixed UTC day; no personal trade records. |
| `apps/web/scripts/migrate.mjs` | Applies unapplied SQL files in lexical order and records them in `_migrations`. |

## 13. Database schema, migrations, and important relationships

### Main tables

- `users`: local identity, display name, password hash.
- `sessions`: hashed session token ID, user, expiry, creation time.
- `accounts`: owner, Actual/Simulation kind, INR currency.
- `instruments`: stock or option identity and derivative metadata.
- `fills`: buy/sell execution facts, integer paise, precision, source.
- `positions`: Long/Short, open/closed, legacy notes, review state, optional reported P&L.
- `position_fills`: links entry/exit fills to a position in sequence.
- `broker_imports`: file-level Groww audit, hash, period, counts, report-level charges.
- `broker_import_rows`: stable row identity, entry identity, source row, position, outcome.
- `journal_sessions`: one entry and one exit session per position, draft/confirmed status, version, current step.
- `journal_answers`: explicit answered/skipped response per question key.
- `completed_trades`: legacy pre-position model retained for compatibility and tests; current connected workflows use `positions`.
- `_migrations`: applied migration names and timestamps.

### Important constraints

- Accounts cascade with users; positions cascade with accounts.
- Instruments are restricted from deletion while referenced.
- Each fill belongs to only one position link.
- Each position has unique role/sequence fill links.
- ISIN is unique when present.
- Fill source identifiers are unique per account/source when present.
- Broker file hash is unique per account/broker.
- Broker row key is unique per account/broker.
- Journal session is unique per position/stage.
- Journal answer is unique per session/question.
- Check constraints restrict enums, positive quantities, non-negative prices, stages, statuses, and answer consistency.

### Migration history

1. `0001_foundation.sql`: users, accounts, instruments, fills.
2. `0002_completed_trades.sql`: first paired-fill trade model.
3. `0003_positions.sql`: open/closed position model and migration from completed trades.
4. `0004_groww_imports.sql`: import audit, ISIN/display fields, date precision, reported P&L.
5. `0005_remove_demo_positions.sql`: removes four original seed positions.
6. `0006_review_queue.sql`: explicit review states; imports default quiet.
7. `0007_auth_sessions.sql`: sessions.
8. `0008_legacy_demo_login.sql`: legacy local-account compatibility migration; it must not be treated as a credential source.
9. `0009_allow_unknown_option_lot_size.sql`: permits unknown imported option lot size.
10. `0010_journal_interviews.sql`: structured journal sessions and answers.

## 14. Journal state model and confirmation flow

```text
No session
  -> begin stage
Draft
  -> answer or explicitly skip questions
  -> save and resume any time
  -> review summary
Confirmed
  -> may be edited and reconfirmed
  -> cannot return to Draft
```

The stage is `entry` or `exit`; the status is `draft` or `confirmed`. `question_version = journal-v1` records which prompt contract produced the answers. `current_step` supports resume. `confirmed_at_utc` must be null for drafts and non-null for confirmed sessions.

Validation occurs in three places:

1. React controls the interview experience.
2. `validateJournalSessionInput` checks type, stage, status, ownership-independent content rules, allowed keys, duplicates, answer length, and completeness.
3. The SQL schema enforces stage/status enums, answer keys, explicit answer state, uniqueness, and foreign keys.

The database service then proves the position belongs to the authenticated user, blocks exit review for open positions, applies session and answer changes in one transaction, recalculates review status, commits, and reloads the saved authorised session.

## 15. Validation, transactions, idempotency, and duplicate handling

### Validation

- Client controls improve usability but are not trusted.
- Server actions bound upload type/size and JSON direction choices.
- Domain validators normalise symbols, dates, times, money, quantities, journal responses, and workbook cells.
- Manual INR values become integer paise.
- Workbook dimensions and formats are bounded; unexpected formats fail closed.

### Transactions

- Registration creates user and both accounts atomically.
- Position create/edit writes position, instrument, fills, and links atomically.
- Groww import writes file audit, rows, positions, fills, and outcomes atomically.
- Journal save replaces the stage answer set, updates the session, and updates review status atomically.
- Errors roll back the whole write so partially updated financial histories are not left behind.

### Import identities and idempotency

- Full file bytes receive a SHA-256 hash for exact-file protection.
- A row identity includes status, instrument identity, quantity, dates, prices, and reported P&L.
- An occurrence counter distinguishes legitimate identical lots in the same workbook.
- A hashed `row_key` prevents exact lot duplicates across overlapping reports.
- A separate entry identity matches a later closed row to one earlier open imported position.
- Exact repeats skip; one open match updates; multiple matches conflict and require intervention.
- The final import repeats checks inside the transaction, so preview alone cannot authorise a stale write.

## 16. Security and privacy controls

### Implemented controls

- Scrypt password hashing with per-password random salt.
- Timing-safe password comparison.
- Random session tokens; only hashes are stored server-side.
- HTTP-only, SameSite=Lax session cookies; Secure in production.
- Expiring server-side sessions and explicit logout deletion.
- Authenticated server actions for connected private mutations.
- Ownership joins through `accounts.user_id` for positions, journals, and imports.
- File type and 2 MB size limits for Groww reports.
- Deterministic parsing instead of model-based financial interpretation.
- Parameterised SQL queries.
- Server-only modules for auth and database clients.
- Local databases, backups, `.env` files, dependencies, and build outputs are ignored by Git.
- Financial records and confirmed Journal storage remain local. When AI-assisted capture is used in Journal or Conversation Lab, the server sends the selected owned trade's bounded facts, existing slot values, and the current trader response to the configured Azure OpenAI deployment. Credentials remain server-side.
- Push-to-talk transcription requires authentication and a position owned by the current user. The browser converts a maximum 55-second answer to mono WAV, the server enforces a 2 MB limit and a basic per-user request window, and only the server calls Azure Speech. Raw audio is held only for the request and is never written to the application database or local disk.

### Security limitations and follow-up

- Azure Speech has a basic in-memory per-user request limit. Authentication, Azure OpenAI extraction, and public application traffic still lack durable distributed rate limiting; there is also no account lockout, CSRF token beyond SameSite/server-action protections, MFA, password recovery, or session-management UI.
- Sessions are not rotated after use and expired sessions are not automatically purged.
- The current Next.js version reports a security-upgrade recommendation; upgrade separately with a backup and full verification.
- The legacy inactive `saveCompletedTrade` compatibility action does not use the current `requireUser` ownership pattern. It is not used by the connected page and should be removed or secured before reuse.
- This is a local prototype, not yet hardened for public multi-tenant deployment.

## 17. Environment configuration and local setup

### Requirements

- Node.js compatible with the installed Next.js release. The repository README recommends Node 24 LTS or Node 22.13+; the current verification environment uses Node 20.18.0.
- npm.
- A writable local directory for `apps/web/data`.

### Setup

From `apps/web`:

```powershell
Copy-Item .env.example .env.local
npm ci
npm run db:migrate
npm run dev
```

The example configuration is:

```text
DATABASE_URL=file:./data/tradelens.db

# Optional AI-assisted Journal and Conversation Lab; real values belong in .env.local.
AZURE_OPENAI_ENDPOINT=https://YOUR-RESOURCE-NAME.openai.azure.com
AZURE_OPENAI_API_KEY=
AZURE_OPENAI_DEPLOYMENT=

# Optional push-to-talk transcription and controlled question playback; real values belong in .env.local.
AZURE_SPEECH_ENDPOINT=https://YOUR-SPEECH-RESOURCE.cognitiveservices.azure.com
AZURE_SPEECH_KEY=
AZURE_SPEECH_TRANSCRIPTION_MODEL=MAI-Transcribe-2
# Required for regional Azure Speech text-to-speech. Example: centralindia
AZURE_SPEECH_REGION=
# Optional; defaults to this English (India) neural voice.
AZURE_SPEECH_VOICE=en-IN-NeerjaNeural

# Optional free Upstox instrument search and one-minute historical candles.
# Keep the read-only one-year Analytics Token in .env.local only.
UPSTOX_ANALYTICS_TOKEN=
```

Open the URL printed by Next.js. The default is commonly `http://127.0.0.1:3000`; another port may be selected if that port is occupied.

Do not commit `.env.local` or the generated database. A new database starts empty; register a local account through the UI.

## 18. Commands for development, migration, testing, building, and verification

Run commands from `apps/web`.

```powershell
# Install exact locked dependencies
npm ci

# Apply unapplied checked-in migrations
npm run db:migrate

# Development server
npm run dev

# ESLint
npm run lint

# Standalone TypeScript check
npx tsc --noEmit

# Relevant journal, voice, and market-data contract tests
npx vitest run src/domain/journal.test.ts src/domain/journal-conversation.test.ts src/domain/voice-transcription.test.ts src/db/journals.test.ts
npx vitest run src/domain/upstox-market-data.test.ts
npx vitest run src/domain/replay-playback.test.ts
npx vitest run src/domain/binance-replay.test.ts
npx vitest run src/server/binance-replay.test.ts

# Complete Vitest suite
npm test

# Production build with telemetry disabled
$env:NEXT_TELEMETRY_DISABLED='1'; npm run build

# Production server after a successful build
npm start
```

The current Next.js build may stop once to show its known security reminder. Retry only in the already documented manner; do not upgrade Next.js as part of an unrelated task.

## 19. Test coverage and verification strategy

The suite uses Vitest and currently covers 17 test files and 73 tests.

### Domain tests

- Long/Short realised P&L, charges, integer requirements, INR formatting.
- Manual position validation, open/closed exit rules, exact paise.
- Legacy completed-trade validation.
- Journal answer normalisation, explicit confirmation completeness, stage key isolation.
- Groww Stocks parsing, reconciliation, identical lots, sheet rejection.
- Groww F&O parsing, contract reconciliation, same-day direction, futures rejection.
- Upstox instrument-query, instrument-result, historical-candle, date, integer-paise, timestamp, duplicate, and OHLC validation.
- Deterministic Replay cursor start, bounded advance, completion, empty-data handling, and visible-prefix isolation.
- Supplied BTCUSDT archive day length, exact UTC alignment, fixed-point USDT prices, BTC volume, invalid rows, and one-hour slicing.

### Persistence/integration tests

- Actual/Simulation separation.
- User ownership isolation.
- Open creation, close transition, closed editing, no reopen.
- Manual review tracking, skip, and evidence transitions.
- Journal draft/resume, skipped answers, confirmation, closed-only exit, owner isolation, and two-stage review completion.
- Atomic Groww import, metadata, exact-repeat protection, required direction, short execution order, F&O import, and overlapping report behaviour.

Database tests create isolated temporary databases and run migrations rather than writing to the user's local database. Tests that use supplied real broker exports are conditional on those local files being present; synthetic workbook fixtures provide portable coverage.

### Verification layers

1. Relevant focused tests during implementation.
2. Full Vitest regression suite.
3. ESLint for code-quality issues.
4. Standalone TypeScript for type safety.
5. Next.js production build for framework integration and compilation.
6. Migration and foreign-key checks for schema milestones.
7. Manual browser review for visual and interaction behaviour. Automated Playwright coverage is intentionally not present yet.

## 20. Known limitations, maintenance items, and risks

- Next.js security upgrade recommendation remains unresolved and must be a separate change.
- No end-to-end browser automation; UI regressions depend partly on manual review.
- Rulebook remains an incomplete foundation. Market Replay has Upstox instrument discovery, deterministic in-memory one-minute playback, and a separate one-day BTCUSDT one-second test source. The BTC archive is fixed to 30 November 2026 UTC and is loaded one hour at a time; it is not an Indian-market or INR dataset. Replay persistence, seek/scrubbing, and simulated execution remain incomplete.
- The Upstox Analytics Token is read-only and long-lived but still needs secure rotation and must never enter client code or source control. Minute history begins in January 2022, some expired derivative access can depend on the provider plan, and the current process-local request limiter is not a distributed production control.
- Push-to-talk and controlled spoken-question playback are implemented, but continuous streaming, barge-in, and realtime interruption are not connected.
- The in-memory voice request limit is local to one application process and resets on restart. AI-assisted capture still lacks distributed rate limiting, spending controls, and automated browser end-to-end coverage. Temporary extraction evidence, clarification history, and raw voice audio are not persisted.
- Legacy reason/reflection fields and structured Journal coexist without automatic synchronisation.
- Legacy `completed_trades`, demo helpers, inactive demo components, and `LegacyJournalWorkspace` remain technical debt.
- `broker_imports` and `broker_import_rows` are not declared in the current Drizzle schema, although migrations and raw SQL services use them.
- The app uses one URL route with client-side section state; deep links and browser-history navigation for sections are limited.
- Groww adapter compatibility depends on known workbook headers and layouts.
- F&O futures are not supported.
- Imported exchange, execution time, per-lot charges, and lot size may remain unknown.
- No public deployment hardening, backup UI, data export, deletion workflow, audit actor trail, or disaster-recovery automation.
- The web-specific README describes an early milestone and is stale; use `PROJECT.md` and this report as current references.
- Analytics and the progressively rendered Trades list are derived in the client from authorised loaded positions; very large datasets may eventually need server-side cursor pagination and aggregation.

## 21. Current roadmap and sensible next milestones

Recommended order:

1. **Maintenance checkpoint:** back up, upgrade the flagged Next.js version, run the complete verification suite, and document the result.
2. **Journal usability review:** hands-on testing of drafts, confirmation, open/closed transitions, and narrow screens; add targeted fixes only.
3. **Voice usability review:** test English, Hindi, Hinglish, silence, denied permission, noisy audio, clarification answers, and transcript correction on supported browsers.
4. **Voice usability milestone:** test controlled playback plus push-to-talk on supported browsers, then decide whether realtime streaming and barge-in provide enough value to justify their added complexity.
5. **Rulebook:** user-defined rules and explicit followed/partly followed/not followed/unassessed evidence linked to confirmed journals.
6. **Browser tests:** Playwright coverage for authentication, manual position, Groww preview/import, and journal confirmation.
7. **Replay dataset persistence:** define provider provenance, immutable Upstox instrument identity, idempotent candle keys, cache/refresh rules, and trading-calendar behaviour before persisting validated sessions.
8. **Replay execution model:** define order types, fill policy, slippage, fees, market-hours behaviour, and the Simulation-only write path before enabling simulated orders or positions.
9. **Deployment hardening:** cloud database decision, secrets, backups, observability, distributed rate limiting, session administration, privacy policy, and threat review.

ThesisTrack remains deferred until explicitly brought back into scope.

## 22. Common failure scenarios and troubleshooting guidance

### App opens on an unexpected service or port

- Read the URL printed by `npm run dev`.
- Check whether another process already occupies 3000/3010.
- Stop only the confirmed conflicting development process; do not terminate unrelated services.

### Database or table missing

- Confirm the working directory is `apps/web`.
- Confirm `DATABASE_URL` is correct.
- Run `npm run db:migrate`.
- Do not manually create missing production tables instead of applying migrations.

### Login fails

- Usernames are lowercase-normalised and validated.
- Passwords cannot be recovered from hashes; register a separate test user rather than modifying hashes by hand.
- A missing/expired cookie requires signing in again.

### Import rejected

- Use the original `.xlsx`, not PDF/CSV/screenshot.
- Confirm the file is at most 2 MB.
- Stocks require Trade Level + Scrip Level; F&O requires Trade Level + Contract Level.
- Reconciliation mismatch, unknown layout, both summary types, or any futures content fails closed.
- Resolve every displayed Long/Short choice before import.

### Duplicate or overlapping report

- Exact file repeat should show no new positions.
- Exact row identities skip.
- One matching open position may be closed by the later report.
- Multiple matching opens produce a conflict; do not bypass it by deleting audit rows.

### Journal cannot confirm

- Answer or explicitly skip every question in that stage.
- Exit review requires a closed position.
- Confirm the position belongs to the signed-in user.
- A confirmed journal cannot be changed back to draft.

### Build stops with security reminder

- Record the reminder and retry only as documented.
- Do not silently upgrade dependencies in the current task.

### Windows permission/cache error

- Stop the relevant dev/build process that owns `.next` or TypeScript cache files.
- Retry the check. Do not delete the project or local database.

### Tests try to use a personal workbook

- Real-workbook tests are optional and environment-dependent.
- Never add personal workbook paths or contents to source. Synthetic fixtures must remain the portable baseline.

## 23. Beginner-friendly explanation of how the system works

Think of TradeLens as three connected layers:

1. **The screen:** React shows buttons, forms, tables, charts, and the Journal interview.
2. **The trusted middle:** Next.js runs server actions. It checks who is signed in and validates what the user sent.
3. **The notebook:** LibSQL stores users, positions, fills, imports, and journal answers. Drizzle describes much of the database shape, while SQL migrations create and evolve it.

When a user records a position, the screen sends the form to a server action. The server validates prices and times, finds the user's Actual account, and saves the position and fills together. If anything fails, the transaction rolls back.

When a user imports Groww, TradeLens first reads the Excel workbook without saving. It compares detailed rows with Groww's summary and shows what would be new, repeated, updated, or conflicting. Only after confirmation does the server repeat the checks and write everything together.

When a user journals a position, the financial row is not rewritten with a large text blob. A separate journal session stores the interview stage and draft/confirmed status. Separate answer rows store each explicit answer or skip. Push-to-talk transcription now feeds that same reviewed-answer path without changing the financial ledger.

## 24. Technical concepts the project demonstrates

- Full-stack React with Next.js server rendering and server actions.
- Authentication versus authorisation.
- Password hashing, session tokens, and secure cookies.
- Relational modelling, foreign keys, uniqueness, indexes, and check constraints.
- Versioned SQL migrations.
- Transactional multi-table writes and rollback.
- Exact monetary arithmetic with integer minor units.
- State machines for position, review, and journal lifecycles.
- Adapter-style parsing for two broker workbook formats.
- Deterministic reconciliation and idempotency keys.
- Occurrence-aware duplicate handling.
- Progressive disclosure and information architecture.
- Domain validation separate from UI presentation.
- Unit and database integration testing with isolated databases.
- Explicit unknown-data policy and safety boundaries for financial software.

## 25. Suggested study topics and likely viva/interview questions

### Study topics

- React state, controlled inputs, derived values, and `useMemo`.
- Next.js server components versus client components and server actions.
- Authentication versus authorisation.
- Password hashing: salts, scrypt, timing-safe comparison.
- Cookies and session storage.
- SQLite/LibSQL, Drizzle ORM, raw SQL, foreign keys, indexes, and transactions.
- ACID properties and rollback.
- Integer money representation.
- Database migrations and backward compatibility.
- Idempotency, hashes, fingerprints, and duplicate detection.
- State machines and multi-step form design.
- File upload validation and deterministic Excel parsing.
- Testing pyramid: unit, integration, build, and end-to-end tests.
- Browser audio capture, WAV encoding, server-only Speech-to-Text, and schema-validated LLM output.

### Likely questions with short answers

**Why use React and Next.js together?** React builds interactive components; Next.js supplies routing/rendering, server actions, and the server runtime around React.

**Why no REST API?** The current browser and server are one Next.js application. Server actions are sufficient until an external client needs a stable public API.

**Why store paise instead of decimal rupees?** Integer arithmetic avoids floating-point rounding errors.

**What is Drizzle doing?** It provides typed schema/query support. Some mature import tables still use parameterised raw SQL and should eventually be added to the schema.

**How is user isolation enforced?** Private queries join records through accounts and require the authenticated user ID server-side.

**Why preview imports?** Financial imports need reconciliation, ambiguity resolution, and duplicate planning before any database write.

**How are duplicate trades detected?** File hashes block exact repeats; row fingerprints plus occurrence numbers preserve legitimate identical lots; entry fingerprints upgrade an open import to closed.

**Why transactions?** A multi-table change either finishes completely or rolls back, preventing partial financial records.

**Why separate positions and fills?** A position describes lifecycle/direction; fills preserve entry/exit execution facts and support future multi-fill expansion.

**Why separate journal tables?** Interview questions and draft state evolve independently from financial facts.

**Why save skipped answers?** It distinguishes a deliberate choice from a question never reached.

**Why is the first agent phase text-only?** It proves the workflow, state, ownership, and confirmation contract before adding probabilistic or external services.

**Can AI save journal answers directly?** No. Future AI output must be shown, validated, corrected, and explicitly confirmed before the application saves it.

**What is not production-ready?** Public deployment security, recovery, distributed rate limiting, cloud storage, external integrations, Rulebook, Replay, continuous spoken conversation, and end-to-end tests.

## 26. Guidance for future Codex agents and human collaborators

Before material implementation work:

1. Confirm the repository identity and active branch; do not edit an older fallback copy.
2. Read root `AGENTS.md`, relevant nested `AGENTS.md`, `PROJECT.md`, this report, and `docs/engineering-change-log.md`.
3. Inspect Git status and preserve unrelated/user-owned work.
4. Inspect the current implementation and tests instead of trusting this document alone; code can evolve.
5. Discuss material feature, schema, financial, or workflow changes before coding.
6. Add/update an engineering change-log entry with rationale, alternatives, data impact, rollback, learning notes, and verification.
7. Preserve financial truth, unknown-value semantics, authenticated ownership, and explicit journal confirmation.
8. Use checked-in migrations for schema changes and isolated databases for write tests.
9. Never add secrets, databases, backups, logs, personal reports, or generated dependency/build folders to Git.
10. Run relevant tests, full Vitest, ESLint, TypeScript, and production build for application changes.
11. Inspect the complete diff and staged files before commit.
12. Fetch and integrate remote changes without force-pushing, resets, or discarding work.
13. Report actual verification, commit/push state, limitations, and uncommitted files honestly.

For a ready-to-paste task handoff, use `docs/codex-onboarding-prompt-template.md`.
