# TradeLens Engineering Change Log

This is the canonical chronological record for the authentication-enabled TradeLens project. It complements `decisions.md`: that file describes the current architectural baseline, while this log explains what changed over time, why it changed, and how it was verified.

## Required workflow

1. Before implementation, add a **Proposed** entry and discuss material decisions with the project owner.
2. Do not modify application code until the proposal is explicitly approved.
3. After approval, mark the entry **Approved** and record the agreed scope.
4. After implementation, record the actual files, UI, data, schema, security, and compatibility impact.
5. Mark an entry **Verified** only after the relevant automated and manual checks pass.
6. Never erase history. Mark a replaced decision **Superseded** and link to its replacement.
7. The coding assistant owns keeping this log current; the project owner does not need to maintain it manually.

## Entry sizes

- **Short entry:** wording, styling, and small isolated bug fixes.
- **Full entry:** features, architecture, database, security, authentication, imports, and financial logic.

## Classification and status

Classifications: **New feature**, **Revision**, **Bug fix**, **Technical change**, **Documentation**, or **Experiment**.

Statuses: **Proposed**, **Approved**, **Implemented**, **Verified**, **Rejected**, or **Superseded**.

## Full entry template

### TL-CHANGE-XXXX - Short title

- **Date:** YYYY-MM-DD
- **Status:** Proposed / Approved / Implemented / Verified / Rejected / Superseded
- **Classification:** Entry classification
- **Requested outcome:** What the project needs.
- **Previous behaviour:** What existed before the change.
- **Proposed or implemented behaviour:** What will change or changed.
- **Before and after flow:** A compact data or user-flow comparison.
- **Reason for the approach:** Why this design was selected.
- **Alternatives considered:** Credible alternatives and why they were not selected.
- **Acceptance criteria:** Observable conditions that define completion.
- **Example:** One representative input and expected output.
- **Edge cases:** Important boundaries and failures.
- **User-visible impact:** What a user notices.
- **Technical impact:** Frontend, backend, domain, database, and dependencies.
- **Data and migration impact:** Existing-data safety and rollback requirements.
- **Security and privacy impact:** Ownership, uploads, credentials, and personal data.
- **Files affected:** Exact files after implementation; `None` while proposed.
- **Verification:** What each relevant test or check proves.
- **Known limitations and risks:** Unsupported or uncertain behaviour.
- **Technical debt and follow-up:** Deliberate shortcuts or later work.
- **Rollback or recovery:** How to reverse the change safely.
- **Learning note:** Beginner explanation of the main concept.
- **Study topics:** Search terms for independent learning.
- **Viva questions:** Likely questions with concise answers.
- **Approval record:** Who approved the approach and when.
- **Related entries:** Earlier or later change IDs.

---

## Change entries

### TL-CHANGE-0001 - Introduce the engineering change log

- **Date:** 2026-11-18
- **Status:** Verified
- **Classification:** Documentation
- **Requested outcome:** Maintain an understandable record of every future feature and technical revision, including its reasoning, alternatives, evidence, and learning material.
- **Previous behaviour:** `docs/decisions.md` recorded the current baseline, but there was no chronological, implementation-level learning record.
- **Implemented behaviour:** Added this separate log and established a proposal-to-verification workflow owned by the coding assistant.
- **Reason for the approach:** Markdown is local, readable in VS Code, easy to copy or version, and does not introduce an external service.
- **Alternatives considered:** Extending `decisions.md` would mix the current baseline with history. A spreadsheet is less suitable for detailed reasoning. An issue tracker adds an unnecessary online dependency at this stage.
- **User-visible impact:** No application behaviour changes.
- **Technical impact:** Documentation only.
- **Data and migration impact:** None.
- **Security and privacy impact:** Entries must not contain passwords, tokens, account identifiers, or unnecessary personal workbook data.
- **Files affected:** `docs/engineering-change-log.md`
- **Verification:** The canonical file exists in the latest authentication-enabled project.
- **Known limitations and risks:** The record is useful only if it is updated as part of every future change.
- **Rollback or recovery:** Removing it does not affect the application, although retaining the history is recommended.
- **Learning note:** An engineering decision record explains why a solution exists; a code diff primarily shows what changed.
- **Approval record:** Requested by the project owner on 2026-11-18.
- **Related entries:** None.

### TL-CHANGE-0002 - Add a Groww F&O report import adapter

- **Date:** 2026-11-18
- **Status:** Verified
- **Classification:** New feature and technical change
- **Requested outcome:** Import positions from a Groww F&O P&L workbook into the Actual trade log while preserving broker evidence and preventing duplicates.
- **Previous behaviour:** TradeLens imports Groww Stocks P&L workbooks but has no verified F&O adapter.
- **Implemented behaviour:** The upload now detects Groww Stocks versus F&O workbooks automatically. The F&O adapter parses underlying, expiry, strike, and Call/Put deterministically, imports individual `Trade Level` lots, and uses `Contract Level` only for reconciliation. Preview, direction review, duplicate protection, transactional save, history, ownership, and provenance remain shared.
- **Before and after flow:** Before: Groww Stocks workbook -> stock adapter -> shared import pipeline. After: either Stocks or F&O workbook -> matching adapter -> the same safety pipeline.
- **Reason for the approach:** A shared pipeline with report adapters avoids duplicating safety logic while keeping equity and derivative mappings explicit and independently testable.
- **Alternatives considered:** Duplicating the stock importer would create two safety flows to maintain. Importing `Contract Level` would merge separate lots. LLM interpretation would be non-deterministic. Treating the contract name as a stock symbol would lose derivative structure.
- **Acceptance criteria:** The supplied report previews 38 closed option lots; 19 same-day rows require direction; Trade Level reconciles exactly with Contract Level and report totals; confirmed rows import atomically; exact re-imports create no duplicates; existing stock imports continue to pass.
- **Example:** `NIFTY 03 NOV 26 22700 Call` becomes an option instrument with underlying `NIFTY`, expiry `2026-11-03`, strike `22700.00`, and type `Call`.
- **Edge cases:** Multi-word underlyings, repeated identical lots, a buy date before the report start, same-day direction ambiguity, missing times, missing order IDs, absent lot-size metadata, and report-level-only charges.
- **User-visible impact:** The import preview will identify F&O contracts and reuse Long/Short buttons for ambiguous same-day rows.
- **Technical impact:** Extended the Groww parser, import service, server-action messages, preview interface, history labels, tests, and Drizzle schema checks. Option instruments reuse the existing derivative columns. The importer creates new contracts with exchange and lot size explicitly unknown because the report supplies neither.
- **Data and migration impact:** Migration `0009` rebuilds only the instruments table constraint so option lot size may be unknown while underlying, expiry, strike, and option type remain mandatory. All existing rows are copied unchanged. Before and after the migration, the local database retained 4 users, 226 positions, 79 instruments, 439 fills, 3 imports, and 228 import rows, with zero foreign-key issues. Import writes remain atomic.
- **Security and privacy impact:** The workbook is untrusted input. Parsing remains server-side, bounded, and deterministic. Workbook content is treated as data, never instructions.
- **Files affected:** `apps/web/src/domain/imports/groww-pnl.ts`, `apps/web/src/domain/imports/groww-pnl.test.ts`, `apps/web/src/db/groww-import.ts`, `apps/web/src/db/groww-import.test.ts`, `apps/web/src/db/schema.ts`, `apps/web/src/app/actions.ts`, `apps/web/src/app/position-workspace.tsx`, and `apps/web/migrations/0009_allow_unknown_option_lot_size.sql`.
- **Verification:** Six parser tests include the supplied report and prove 38 realised lots, 26 contracts, 19 direction reviews, and exact reconciliation. Six import-service tests include all 38 real lots in an isolated database and prove atomic persistence, option fields, Short ordering, history type, and exact-repeat protection. The complete suite passes 36 tests across 7 files. ESLint, TypeScript, and the production build pass. The local server returns the authenticated screen. The real account was not populated during tests.
- **Known limitations and risks:** This sample proves realised options only. Futures and open F&O positions remain unsupported until representative reports are supplied. Execution times, order IDs, lot size, and per-position charges must not be invented.
- **Technical debt and follow-up:** Add futures and open-position variants only after sample-driven validation. An instrument master could supply lot size later.
- **Rollback or recovery:** Pre-change backup: `D:\tradelens-auth-copy-pre-fno-2026-11-18.zip`. Import failures roll back the complete batch. Restoring the backup returns code and data to the pre-F&O state.
- **Learning note:** An adapter translates an external format into a shared internal model, allowing one validated pipeline to serve multiple report formats.
- **Study topics:** Adapter pattern, validation pipelines, database transactions, idempotency, deterministic hashing, and integration tests.
- **Viva questions:** Why use Trade Level? It preserves individual lots. Why use Contract Level? It independently reconciles the detailed rows. Why no LLM? Financial mapping must be reproducible and testable.
- **Approval record:** The project owner approved implementation on 2026-11-18 after reviewing the mapping and direction policy. Verified on 2026-11-18.
- **Related entries:** Broker import checkpoints 4A-4C in `docs/decisions.md`.

### TL-CHANGE-0003 - Correct broker-imported Short execution ordering

- **Date:** 2026-11-18
- **Status:** Verified
- **Classification:** Bug fix and revision
- **Requested outcome:** Ensure a direction choice changes the economic meaning of the saved position, not only its Long/Short label.
- **Previous behaviour:** The stock importer stored Groww's Buy price as entry and Sell price as exit even when the user selected Short. That reversed the economic entry and exit for a Short position.
- **Implemented behaviour:** Long uses Buy as entry and Sell as exit. Short uses Sell as entry and Buy as exit. Side, price, and date are changed together inside the import transaction.
- **Before and after flow:** Before: choose Short -> label changed, executions stayed Buy then Sell. After: choose Short -> Sell becomes the entry fill and Buy becomes the exit fill.
- **Reason for the approach:** A Short position opens with a sale and closes with a purchase. Storing that order makes calculated gross P&L agree with the broker-reported result.
- **Alternatives considered:** Keeping broker columns unchanged and changing only the P&L formula was rejected because the position ledger would still describe the wrong executions. Storing direction only as a note was rejected because direction is domain data.
- **Acceptance criteria:** A sample with Buy at INR 100, Sell at INR 150, quantity 2, and direction Short stores entry INR 150, exit INR 100, and gross profit INR 100.
- **Example:** Groww Buy INR 100 and Sell INR 150 becomes Short entry INR 150 and exit INR 100.
- **Edge cases:** Date-only same-day trades preserve the date. Future multi-day Short reports will also swap their sell and buy dates. Open Groww stock holdings remain Long because the current holdings report represents purchased inventory.
- **User-visible impact:** Reviewed Short imports now show the correct entry, exit, and gross P&L in the position ledger.
- **Technical impact:** Centralised direction-to-execution normalization in the shared Groww import service.
- **Data and migration impact:** No existing positions were rewritten. The correction applies to future imports.
- **Security and privacy impact:** None beyond the existing authenticated owner boundary.
- **Files affected:** `apps/web/src/db/groww-import.ts` and `apps/web/src/db/groww-import.test.ts`.
- **Verification:** A focused database test proves entry price, exit price, direction, gross P&L, and broker-reported P&L. It is also included in the 36-test full suite.
- **Known limitations and risks:** Previously imported Short positions, if any, are not changed automatically because rewriting financial history requires explicit review.
- **Technical debt and follow-up:** Add a read-only audit for previously imported Short positions if real historical data contains them.
- **Rollback or recovery:** Reverting the import-service change restores the former behaviour; no schema rollback is involved.
- **Learning note:** Domain normalization converts broker-oriented Buy/Sell columns into position-oriented Entry/Exit values.
- **Study topics:** Long versus Short lifecycle, domain models, normalization, and regression testing.
- **Viva questions:** Why swap prices? A Short opens by selling. Why not change only P&L? The ledger and calculations must describe the same economic event.
- **Approval record:** Included as a necessary correctness edge case within the approved F&O importer scope on 2026-11-18.
- **Related entries:** TL-CHANGE-0002.

### TL-CHANGE-0004 - Upgrade the security-flagged Next.js version

- **Date:** 2026-11-18
- **Status:** Proposed
- **Classification:** Technical change and security maintenance
- **Requested outcome:** Move from the current Next.js version after the local production build reported a known security vulnerability.
- **Previous behaviour:** The application builds successfully on Next.js 16.4.3, but the framework prints a security upgrade recommendation.
- **Proposed behaviour:** Run the framework's security-focused upgrade assistant, review the dependency and source changes, and rerun all checks.
- **Reason for the approach:** Security dependency changes should be isolated from the completed F&O feature and verified independently.
- **Alternatives considered:** Ignoring the warning is not recommended. Performing the upgrade inside the F&O change was rejected because it would mix an unrelated framework migration with financial-import logic.
- **Files affected:** None yet.
- **Verification required:** Dependency audit, all tests, lint, TypeScript, production build, authentication flow, and import preview.
- **Known limitations and risks:** The active folder is not a Git checkout, so the upgrade would run in place after a separate backup unless the project is moved into Git.
- **Approval record:** Awaiting project-owner approval.
- **Related entries:** TL-CHANGE-0002.

### TL-CHANGE-0005 - Filter the trade log by instrument type

- **Date:** 2026-11-20
- **Status:** Verified
- **Classification:** Revision
- **Requested outcome:** Let users separate stock positions from option contracts in the Actual trade log.
- **Previous behaviour:** The log labels each row as Stock or Option, but both instrument types remain mixed together.
- **Implemented behaviour:** Added a compact Instrument control with All, Stocks, and Options choices alongside the existing log filters. Changing the selection resets the log to its first page.
- **Reason for the approach:** Filtering removes unrelated rows and answers the user's need more directly than sorting, while reusing the instrument type already stored on every position.
- **Alternatives considered:** A new database field is unnecessary because the information already exists. Sorting would only group rows and would not hide the unwanted instrument type. Separate stock and contract pages would duplicate the log workflow.
- **Acceptance criteria:** All shows every position, Stocks shows only stock positions, Options shows only option positions, and the control remains usable on smaller screens.
- **User-visible impact:** One additional trade-log filter; no change to imports, saved positions, or calculations.
- **Technical impact:** Added client-side React state, an instrument predicate in the existing memoized filter pipeline, accessible pressed states, and responsive segmented-control styling.
- **Data and migration impact:** None.
- **Security and privacy impact:** None; the filter operates on positions already authorized for the signed-in user.
- **Files affected:** `apps/web/src/app/position-workspace.tsx`, `apps/web/src/app/globals.css`, and `docs/engineering-change-log.md`.
- **Verification:** All 32 currently enabled tests across 7 files pass. ESLint and the standalone TypeScript check pass. The production build passes after the framework's required security-reminder retry. The local server continues to respond successfully on the active TradeLens port.
- **Rollback or recovery:** Remove the new filter state, predicate, control, and styling.
- **Learning note:** Filtering selects which records remain visible; sorting changes only their order.
- **Study topics:** React state, derived data with `useMemo`, accessible segmented controls, and responsive CSS Grid.
- **Viva questions:** Why not change the database? Instrument type is already persisted. Why filter instead of sort? Filtering can isolate one category completely.
- **Approval record:** Approved by the project owner on 2026-11-20.
- **Related entries:** TL-CHANGE-0002.

### TL-CHANGE-0006 - Remove the duplicate import-history control

- **Date:** 2026-11-20
- **Status:** Verified
- **Classification:** Revision
- **Requested outcome:** Remove the overflowing Import history button from the filter bar because the Trade log header already provides the same navigation.
- **Previous behaviour:** Two controls opened the same import-history page; the filter-bar copy occupied an extra grid column and overflowed at the current desktop width.
- **Approved behaviour:** Keep the History button beside Import from Groww and remove only the duplicate filter-bar button and its unused layout rules.
- **Reason for the approach:** One clearly placed action avoids duplicate navigation and gives the filtering controls enough space.
- **Alternatives considered:** Moving the duplicate to a second line was rejected because it would preserve unnecessary UI. Shrinking every filter was rejected because it would reduce readability without addressing the duplication.
- **Acceptance criteria:** The filter bar stays within its card, import history remains accessible from the Trade log header, and no import or history functionality changes.
- **User-visible impact:** The duplicate button disappears and the filter bar no longer overflows.
- **Technical impact:** Small React markup and responsive CSS-grid cleanup.
- **Data and migration impact:** None.
- **Security and privacy impact:** None.
- **Files affected:** `apps/web/src/app/position-workspace.tsx`, `apps/web/src/app/globals.css`, and `docs/engineering-change-log.md`.
- **Verification:** All 32 currently enabled tests across 7 files pass. ESLint and the standalone TypeScript check pass. A source check confirms the duplicate filter-bar control and its CSS rules are absent, while the local TradeLens server continues to respond successfully.
- **Rollback or recovery:** Restore the removed button, grid column, and responsive class rules.
- **Learning note:** Removing duplicate controls is an information-architecture improvement, not merely a styling fix.
- **Study topics:** Information architecture, responsive CSS Grid, and UI affordances.
- **Viva questions:** Why remove instead of reposition? The same destination already has a clearer action in the Trade log header.
- **Approval record:** Approved by the project owner on 2026-11-20.
- **Related entries:** TL-CHANGE-0005.

### TL-CHANGE-0007 - Replace the sidebar prototype with the Calm Operations Workspace

- **Date:** 2026-11-22
- **Status:** Verified
- **Classification:** Site-wide user-interface revision
- **Requested outcome:** Redesign the authenticated TradeLens interface around the approved Google AI Studio direction while retaining the working position, authentication, Groww import, review-state, and database behaviour. ThesisTrack is explicitly outside this milestone.
- **Previous behaviour:** A permanent dark sidebar surrounds an Overview page that combines analytics, filters, the complete trade table, and review counts. Journal, Rulebook, Reviews, and Market Replay appear as disabled placeholders.
- **Implemented behaviour:** Added the calm, information-dense workspace with a two-level horizontal header. The utility row contains brand, global search, Actual/Simulation context, replay shortcut, review indicator, and profile controls. The section row provides working Overview, Trades, Journal, Review Queue, Rulebook, and Market Replay views. Overview is analytics-only; Trades owns the operational log and broker controls; Journal is richer but progressively disclosed; Review Queue explains pending work; Rulebook and Market Replay use restrained foundation screens that do not claim unavailable backend behaviour. Trade rows and trade detail expose direct journal actions. Existing record, edit, import, history, and review-state workflows remain functional.
- **Before and after flow:** Before: sidebar -> one combined dashboard -> detail or form. After: two-level header -> purpose-specific section -> existing detail/form/import workflow.
- **Reason for the approach:** It keeps frequently scanned information calm and legible, removes duplicate content from Overview, and creates a stable visual foundation for the later guided journal agent.
- **Alternatives considered:** Retaining the sidebar conflicts with the selected broker-style navigation. Copying the colourful Stitch layouts directly was rejected because repeated use would be visually dense. A styling-only reskin was rejected because the current information architecture mixes analytics, trade operations, and review tasks on one page.
- **Acceptance criteria:** No permanent left sidebar; all approved top navigation items open distinct views; Overview has no full trade table; Trades retains search, filters, pagination, import, history, review, and edit actions; Journal and Reviews use real authorised position data; existing financial values are not invented; ThesisTrack is absent; the app remains responsive and accessible; tests, lint, TypeScript, and production build pass.
- **Example:** A user opens Trades, filters to Options, opens a position, and can start its journal flow without returning to Overview.
- **Edge cases:** Empty accounts, missing per-position charges, date-only broker rows, imported reviews that were not requested, narrow screens, open positions without realised P&L, and planned modules without backend persistence.
- **User-visible impact:** The application changes from a sidebar prototype into a modern two-tier workspace with separate pages for analytics, records, journaling, review, rules, and practice.
- **Technical impact:** React view routing and derived client-side presentation are reorganised; the shared CSS design system is replaced. Server actions, domain calculations, database schema, and ownership boundaries remain unchanged.
- **Data and migration impact:** None. Existing users, positions, imports, and review states must remain untouched.
- **Security and privacy impact:** The UI continues to render only records loaded for the authenticated user. Search and view changes remain client-side over already-authorised records.
- **Files affected:** `apps/web/src/app/position-workspace.tsx`, `apps/web/src/app/workspace-sections.tsx`, `apps/web/src/app/globals.css`, and `docs/engineering-change-log.md`.
- **Verification:** All 32 automated tests across 7 files pass. ESLint and the standalone TypeScript check pass. The production build compiles, type-checks, prerenders all routes, and completes page optimisation. The development server responds with HTTP 200 on the active local port. The framework continues to report the separately logged Next.js security-upgrade recommendation.
- **Known limitations and risks:** Journal content remains based on existing reason/reflection fields until the later journal-agent data model is approved. Rulebook and Market Replay remain bounded UI foundations where backend behaviour does not yet exist.
- **Technical debt and follow-up:** Add the guided journal data model, text interview, Azure speech adapter, and AI extraction as separate approved changes.
- **Rollback or recovery:** Restore the previous workspace component and stylesheet; no database rollback is needed.
- **Learning note:** A design system defines reusable visual rules, while information architecture decides where information and actions belong. This milestone changes both without changing financial data.
- **Study topics:** Design systems, information architecture, React derived views, responsive navigation, progressive disclosure, and accessibility states.
- **Viva questions:** Why separate Overview and Trades? Overview supports monitoring while Trades supports record operations. Why avoid a styling-only change? The original page mixed tasks that have different user goals. Why no database migration? This milestone reorganises existing authorised data rather than changing its shape.
- **Approval record:** Approved by the project owner on 2026-11-22 after the Google AI Studio and Stitch mockups were compared. ThesisTrack was removed from this milestone by explicit request.
- **Related entries:** TL-CHANGE-0005 and TL-CHANGE-0006.

### TL-CHANGE-0008 - Expand the Overview analytics hierarchy

- **Date:** 2026-11-22
- **Status:** Verified
- **Classification:** User-interface and deterministic analytics revision
- **Requested outcome:** Bring the remaining approved Google AI Studio analytics into Overview: average trades per week, expectancy, review completion, current-versus-previous-week P&L, win/loss distribution, direction split, instrument split, and clearer daily and six-week performance charts.
- **Previous behaviour:** Overview shows five summary values, one six-week P&L chart, a count-only activity calendar, instrument counts, and review readiness.
- **Implemented behaviour:** The top summary now includes average trades per week, expectancy, and review completion. A primary Monday-to-Sunday chart shows current-week daily realised P&L and compares current, previous, and absolute weekly change. A separate six-week chart follows it. Supporting panels show win/loss/breakeven distribution, a 28-day performance calendar, long/short split, stock/option split, and review readiness. Known profit uses green, known loss uses red, and missing or activity-only outcomes stay neutral.
- **Reason for the approach:** Financial colour must encode actual outcomes rather than decoration. Separating daily current-week performance from six-week comparison makes short-term movement and broader context readable without combining different time scales.
- **Alternatives considered:** A single overloaded chart was rejected because daily and weekly values use different units of comparison. Blue performance bars were rejected because the user selected conventional green/red financial meaning. Treating unreviewed imports as incomplete reviews was rejected because those reviews were never requested.
- **Acceptance criteria:** All requested metrics and splits render from authorised position data; expectancy uses known closed results only; review completion excludes `not_requested`; daily and weekly charts use green/red only for known signed P&L; empty denominators show a clear unavailable or zero state; no database values are changed.
- **Data and migration impact:** None.
- **Security and privacy impact:** Calculations operate only on positions already loaded for the authenticated user.
- **Files affected:** `apps/web/src/app/workspace-sections.tsx`, `apps/web/src/app/globals.css`, and `docs/engineering-change-log.md`.
- **Verification:** All 32 automated tests across 7 files pass. ESLint and the standalone TypeScript check pass. The production build compiles, type-checks, prerenders all routes, and completes page optimisation after the framework's required security-reminder retry. The local development server continues to respond successfully. The separately logged Next.js security upgrade recommendation remains outstanding.
- **Known limitations and risks:** Broker rows with report-level charges may use Groww-reported P&L because per-position net P&L is unavailable; the UI continues to label known-result calculations honestly.
- **Learning note:** Derived analytics are calculated views of existing data. They should document denominators and missing-data policy so a polished chart does not imply false precision.
- **Study topics:** Derived metrics, expectancy, time-series bucketing, denominator policy, and semantic colour.
- **Viva questions:** Why exclude optional imports from review completion? No review was requested. Why separate daily and weekly charts? They answer different questions and have different aggregation levels.
- **Approval record:** Approved by the project owner on 2026-11-22 and verified on 2026-11-22.
- **Related entries:** TL-CHANGE-0007.

### TL-CHANGE-0009 - Add the Phase 1 guided journal interview

- **Date:** 2026-11-23
- **Status:** Verified
- **Classification:** New feature, database migration, and user-interface revision
- **Requested outcome:** Replace the Journal mockup with a real text-only guided interview that supports entry planning, post-exit reflection, drafts, skipped answers, confirmation, and an empty Linked Rulebook area for later integration.
- **Previous behaviour:** Journal displays the legacy entry reason and reflection fields in a richer mockup, but it has no interview state, structured answers, draft persistence, confirmation workflow, or dedicated journal schema.
- **Approved behaviour:** A trader selects a position and answers one question at a time. Entry and exit interviews are separate, versioned sessions. Each answer is explicitly answered or skipped. The user can move backward, save a draft, resume later, review an editable summary, and confirm before the journal is treated as complete. Exit review is available only for closed positions. A Linked Rulebook panel remains empty and states that rule evidence will be connected in a later milestone.
- **Entry questions:** Combined trade idea and trigger; intended time horizon; expected outcome within that horizon; invalidation and planned action; optional event or broader market context.
- **Exit questions:** What happened; whether the plan was followed; what changed and how the trader responded; the main lesson and what to repeat or avoid.
- **Reason for the approach:** Versioned session and answer tables preserve a clear distinction between drafts and confirmed evidence, represent Skip explicitly, and can later accept speech transcripts and schema-validated AI extraction without changing financial position rows.
- **Alternatives considered:** Adding many journal columns directly to `positions` was rejected because it couples evolving interview questions to the financial ledger. Saving a single prose blob was rejected because it cannot support structured review or Rulebook evidence. Calling Azure or an LLM in Phase 1 was rejected because the deterministic text flow must be proven first.
- **Acceptance criteria:** Ownership-scoped entry and exit sessions; exit is rejected for open positions; every answer is answered or skipped; draft and confirmed states are distinct; confirmation is explicit; navigation warns about unsaved interview changes; imported positions remain optional until the user begins a journal; no Rulebook result is fabricated; migration, ownership, transition, lint, TypeScript, test, and production-build checks pass.
- **Data and migration impact:** Add `journal_sessions` and `journal_answers` with foreign keys, uniqueness, checks, timestamps, stage, status, question version, current step, and explicit answer state. Existing positions and legacy reason/reflection fields remain unchanged.
- **Security and privacy impact:** Every server action re-authenticates, validates bounded text, and proves position ownership. The browser cannot choose the record owner. No external service or model receives journal content in Phase 1.
- **Files affected:** `AGENTS.md`, `PROJECT.md`, `apps/web/migrations/0010_journal_interviews.sql`, `apps/web/src/domain/journal.ts`, `apps/web/src/domain/journal.test.ts`, `apps/web/src/db/schema.ts`, `apps/web/src/db/journals.ts`, `apps/web/src/db/journals.test.ts`, `apps/web/src/app/actions.ts`, `apps/web/src/app/page.tsx`, `apps/web/src/app/position-workspace.tsx`, `apps/web/src/app/journal-workspace.tsx`, `apps/web/src/app/workspace-sections.tsx`, `apps/web/src/app/globals.css`, and `docs/engineering-change-log.md`.
- **Verification:** All 40 automated tests across 9 files pass, including draft/resume, explicit skip, confirmation, closed-only exit review, owner isolation, and review-state transitions. ESLint, standalone TypeScript, and the production build pass. Migration `0010` was applied after creating a database backup. The active database retains 4 users, 8 accounts, 266 positions, 519 fills, 105 instruments, and 4 broker imports; the new journal tables begin empty and foreign-key checks report zero issues. The local development server responds successfully on the active TradeLens port. The separately logged Next.js security upgrade recommendation remains outstanding.
- **Known limitations and risks:** Phase 1 is text-only. Rulebook linking, voice recording, transcription, AI extraction, and adaptive follow-ups remain out of scope.
- **Rollback or recovery:** Pre-migration backup: `D:\tradelens-auth-copy\backups\tradelens-pre-journal-2026-11-23.db`. Drop the two new journal tables and revert the Journal UI and actions, or restore the backup. No financial record requires reversal.
- **Learning note:** A workflow state machine separates draft work from confirmed evidence; a versioned question model lets the interview evolve without changing the trade ledger.
- **Study topics:** Relational modelling, state machines, database constraints, authenticated server actions, controlled React forms, and explicit confirmation patterns.
- **Viva questions:** Why separate journal tables from positions? Financial facts and evolving decision evidence have different lifecycles. Why store skipped answers? Empty text alone cannot distinguish unanswered from deliberately skipped. Why no AI yet? The deterministic workflow and data contract must be verified before adding probabilistic interpretation.
- **Approval record:** Approved by the project owner on 2026-11-23 after the entry and exit question set was finalised; verified on 2026-11-23.
- **Related entries:** TL-CHANGE-0007 and TL-CHANGE-0008.

### TL-CHANGE-0010 - Add comprehensive project and Codex onboarding documentation

- **Date:** 2026-11-23
- **Status:** Verified
- **Classification:** Documentation and collaboration workflow revision
- **Requested outcome:** Create one repository-grounded report that can onboard developers, collaborators, examiners, and Codex tasks; create a reusable future-task prompt; align concise project and agent guidance with the completed Journal milestone.
- **Previous behaviour:** `PROJECT.md` gives a concise overview and the engineering log records chronological decisions, but no single document maps the complete implemented product, request flows, schema, setup, tests, risks, troubleshooting, study topics, and collaboration rules. There is no reusable local/Cloud Codex onboarding prompt.
- **Implemented behaviour:** Added `docs/project-comprehensive-report.md` with the current product, architecture, database, Journal, import, security, setup, verification, risk, learning, and collaborator guidance. Added `docs/codex-onboarding-prompt-template.md` with fill-in scope and delivery fields plus repository, ownership, financial-correctness, confirmation, verification, and safe Git instructions. Updated `PROJECT.md` only where Journal status and documentation navigation were incomplete. Updated root `AGENTS.md` with a concise required reading and documentation-maintenance rule. The framework-generated `apps/web/AGENTS.md` remains unchanged.
- **Reason for the approach:** `PROJECT.md` should stay concise, the engineering log should stay chronological, and the comprehensive report should hold durable depth. A separate prompt template avoids copying project internals into each future task while ensuring agents inspect the code rather than trusting the report blindly.
- **Alternatives considered:** Expanding `AGENTS.md` into a full manual was rejected because agent instructions should remain short and actionable. Replacing the engineering log was rejected because historical rationale and verification are distinct from current-state onboarding. Documenting planned features as implemented was rejected.
- **Data and migration impact:** None.
- **Security and privacy impact:** No credentials, personal broker reports, local database records, secrets, or private backup contents are included. The report explicitly documents safe handling rules.
- **Files affected:** `AGENTS.md`, `PROJECT.md`, `docs/project-comprehensive-report.md`, `docs/codex-onboarding-prompt-template.md`, and `docs/engineering-change-log.md`.
- **Verification:** ESLint passes. Standalone TypeScript checking passes. The focused Journal run passes 8 tests across 2 files. The complete Vitest suite passes 40 tests across 9 files. The production build compiles, type-checks, prerenders, and completes after the documented one-time Next.js security-reminder retry; no framework upgrade was performed. The documentation contains all requested sections and prompt requirements, `git diff --check` reports no whitespace errors, and the repository safety review found no credentials, personal broker files, databases, logs, dependency folders, build outputs, or temporary files among the intended changes. Commit, push, and remote synchronization are reported in the task handoff rather than embedded as mutable repository state.
- **Rollback or recovery:** Revert this documentation-only commit; no database or runtime rollback is required.
- **Learning note:** Good project documentation separates current state, historical decisions, and durable working rules so each audience gets the correct level of detail.
- **Study topics:** Architecture decision records, onboarding documentation, threat-aware developer guides, verification checklists, and safe Git collaboration.
- **Viva questions:** Why keep three documents? `PROJECT.md` orients quickly, the comprehensive report explains the current system, and the engineering log preserves why it evolved. Why tell future agents to inspect code? Documentation can lag; repository evidence remains authoritative.
- **Approval record:** Requested directly by the project owner on 2026-11-23.
- **Related entries:** TL-CHANGE-0009.

### TL-CHANGE-0011 - Define the conversational journal slot contract

- **Date:** 2026-11-24
- **Status:** Implemented
- **Classification:** Technical change
- **Requested outcome:** Establish the canonical data contract for a future schema-guided journal conversation before adding Azure, a Conversation Lab, voice, or persistence changes.
- **Previous behaviour:** Phase 1 stores one explicit answer or skip for each approved entry or exit question, but there is no in-memory contract for extracting several answers from one natural response or tracking incomplete evidence.
- **Approved behaviour:** Keep the existing approved question registry authoritative and add a versioned conversation-slot contract that maps those keys to entry and exit slots. Each slot records `missing`, `partial`, `complete`, `explicit_none`, or `skipped`, plus user-provided evidence and its source. The optional market-context slot alone permits an explicit “none” answer. No model, endpoint, UI, migration, or database write is added in this milestone.
- **Reason for the approach:** A stable contract lets the next milestone add Azure extraction without coupling the interface, orchestrator, or confirmed Journal storage directly to one model provider.
- **Alternatives considered:** Duplicating question definitions in an agent module was rejected because wording and keys could drift. Adding extraction state to the database now was rejected because the Conversation Lab has not yet proven what must persist. Reusing only the Phase 1 answered/skipped states was rejected because conversational extraction must distinguish absent, partial, complete, and explicit-none evidence.
- **Acceptance criteria:** All nine approved question keys map exactly once to a stage-specific slot; the original prompts remain unchanged; empty stage snapshots can be constructed deterministically; evidence types distinguish typed input, voice transcript, and user correction; no runtime or persistence behaviour changes.
- **Data and migration impact:** None.
- **Security and privacy impact:** No external service is called and no journal text leaves the application. The contract contains no credentials or personal records.
- **Files affected:** `apps/web/src/domain/journal-conversation.ts` and `docs/engineering-change-log.md`.
- **Verification:** Full lint, TypeScript, and test verification is deliberately deferred to the later combined milestone at the project owner's request. This milestone receives only source and diff inspection.
- **Known limitations and risks:** The contract does not yet validate Azure JSON, choose follow-ups, render a lab, or save confirmed answers.
- **Rollback or recovery:** Remove the new domain file and this entry; no database rollback is required.
- **Learning note:** A data contract defines the shape and meaning shared by the UI, model adapter, and orchestrator without letting any one layer control the others.
- **Study topics:** TypeScript discriminated unions, schema-guided extraction, state machines, evidence provenance, and provider adapters.
- **Viva questions:** Why are `partial` and `missing` separate? Partial means the trader supplied relevant but insufficient evidence; missing means none was found. Why keep questions in the existing Journal module? It prevents the deterministic and AI-assisted flows from drifting apart.
- **Approval record:** Approved by the project owner on 2026-11-24 with combined verification deferred for token efficiency.
- **Related entries:** TL-CHANGE-0009 and TL-CHANGE-0010.

### TL-CHANGE-0012 - Add an Azure-backed text Conversation Lab

- **Date:** 2026-11-24
- **Status:** Implemented
- **Classification:** Experiment and new feature
- **Requested outcome:** Prove that one natural-language response can populate several approved Journal slots and identify only the remaining gaps before voice is added.
- **Previous behaviour:** Phase 1 asks one deterministic question at a time. The conversational slot contract exists, but no lab, model adapter, or multi-field extraction flow uses it.
- **Approved behaviour:** Add a separate authenticated Conversation Lab. A user selects an owned trade and entry or exit stage, answers one broad text prompt, and a server-only Azure text-model adapter returns strict structured output. TradeLens validates and merges the result, displays complete/partial/missing/explicit-none/skipped slots, and chooses the next unresolved approved question. Everything remains in browser memory; no Journal row is created or updated.
- **Reason for the approach:** A text-only lab isolates extraction quality from microphone, transcription, persistence, and the main Journal UI. Azure remains behind a narrow adapter so later transport or model changes do not rewrite the workflow.
- **Alternatives considered:** Reintroducing the collaborator's realtime agent was rejected because its workflow and turn-taking were unreliable. Browser-side Azure calls were rejected because they expose reusable credentials. Keyword extraction was rejected as the real implementation because it cannot reliably understand arbitrary explanations.
- **Acceptance criteria:** Server-side authentication and position ownership; selected-trade-only context; strict schema output and runtime validation; no credential returned to the browser; no database writes; entry and exit stage support; broad prompt plus deterministic missing-field prompt; clear configuration and model errors.
- **Data and migration impact:** None. Conversation state is intentionally in memory only.
- **Security and privacy impact:** Azure credentials remain in `.env.local`; the server sends only the selected trade's bounded facts, current slot values, and current user response. The model cannot call tools or write to the database.
- **Files affected:** `apps/web/.env.example`, `apps/web/src/domain/journal-conversation.ts`, `apps/web/src/server/azure-journal-extractor.ts`, `apps/web/src/app/conversation-lab/page.tsx`, `apps/web/src/app/conversation-lab/actions.ts`, `apps/web/src/app/conversation-lab/conversation-lab-client.tsx`, `apps/web/src/app/globals.css`, and `docs/engineering-change-log.md`.
- **Verification:** The separate route compiles and responds locally. The project owner verified a real GPT-5.1 extraction that resolved all five entry slots from one broad response, then verified missing-field selection with an intentionally incomplete response. Strict output, evidence display, and server-side Azure configuration worked in the local lab. Full lint, tests, and build remain deferred to the later combined verification at the project owner's request.
- **Known limitations and risks:** Editable confirmation, persistence, voice, rate limits, and spend controls remain later milestones. This lab is an extraction experiment rather than a production agent.
- **Rollback or recovery:** Remove the Conversation Lab route, Azure adapter, environment placeholders, and scoped styles. No database rollback is required.
- **Learning note:** Structured output constrains response shape, while application validation and orchestration still decide whether the content is safe and useful.
- **Study topics:** Azure OpenAI v1 API, structured outputs, JSON Schema, server actions, provider adapters, prompt injection boundaries, and in-memory state.
- **Viva questions:** Why keep the key server-side? Browser code can be inspected and copied. Why validate strict JSON again? Schema adherence does not enforce product rules such as allowed keys, ownership, or evidence meaning.
- **Approval record:** Approved by the project owner on 2026-11-24; Git work and combined verification were explicitly deferred.
- **Related entries:** TL-CHANGE-0009 and TL-CHANGE-0011.

### TL-CHANGE-0013 - Add editable review and in-memory confirmation to Conversation Lab

- **Date:** 2026-11-24
- **Status:** Implemented
- **Classification:** Experimental workflow milestone
- **Requested outcome:** Let the trader review and correct Azure-extracted journal fields, then explicitly confirm the structured draft before the future context-builder milestone.
- **Previous behaviour:** Conversation Lab displayed extracted slots and the next missing question, but it had no editable review step or confirmation state. The optional market-context slot also prevented review when left unanswered despite being defined as optional.
- **Implemented behaviour:** Once all required slots are resolved and no clarification remains, the lab automatically opens an editable review screen. Each approved field can be corrected, changed text is recorded as `user_correction` evidence, optional context may remain empty, and confirmation produces an in-memory confirmed summary. The user can return to the conversation, edit the confirmed draft, reset, or start another run. The interface repeatedly states that no Journal database record is created or changed.
- **Reason for the approach:** Human confirmation must remain a distinct boundary between probabilistic extraction and trusted journal evidence. Keeping this milestone in memory proves the interaction before context building or persistence adds a larger security and data-lifecycle surface.
- **Alternatives considered:** Automatically saving once every slot was complete was rejected because model output must never become journal evidence without review. Editing the database-backed Phase 1 Journal directly was rejected because the Conversation Lab is still experimental. Making optional market context block confirmation was rejected because it contradicts the approved question contract.
- **Acceptance criteria:** Review is available only after all required slots resolve; every extracted value is editable; corrections retain provenance; required answers cannot be silently cleared; optional context can remain empty; confirmation is explicit and visibly non-persistent; reset and edit-again paths work; no database or migration changes.
- **Data and migration impact:** None. Interview, review, and confirmed states remain in browser memory only.
- **Security and privacy impact:** No new external request or credential flow is introduced. The confirmed draft is not sent to a database or exposed outside the authenticated lab.
- **Files affected:** `apps/web/.env.example`, `apps/web/src/domain/journal-conversation.ts`, `apps/web/src/app/conversation-lab/actions.ts`, `apps/web/src/app/conversation-lab/conversation-lab-client.tsx`, `apps/web/src/app/globals.css`, and `docs/engineering-change-log.md`.
- **Verification:** Standalone TypeScript checking passes after making the already runtime-validated evidence-source union explicit. The authenticated local Conversation Lab responds with HTTP 200 after recompilation. After a development-server restart, the served stylesheet contains the review card and grid rules that were missing from the stale browser bundle. Full lint, Vitest, security checks, and production build remain deferred to the agreed combined verification milestone.
- **Known limitations and risks:** Confirmation disappears on refresh because persistence is intentionally absent. The next context-builder milestone must consume only the confirmed in-memory snapshot and must not broaden the selected-trade context without approval.
- **Rollback or recovery:** Revert the review UI, optional-slot readiness adjustment, styles, and this log entry. No data rollback is necessary.
- **Learning note:** A confirmation boundary is more than a button: it separates model-generated drafts from user-approved evidence and makes provenance explicit.
- **Study topics:** Human-in-the-loop systems, React state machines, provenance, optimistic versus persistent state, and validation boundaries.
- **Viva questions:** Why confirm before saving? Structured output guarantees shape, not truth or user agreement. Why is optional market context allowed to stay empty? Optional evidence must not block a valid entry plan. Why keep confirmation in memory first? It lets the team verify the workflow before changing persistent journal data.
- **Approval record:** Approved directly by the project owner on 2026-11-24; combined verification remains deferred for token efficiency.
- **Related entries:** TL-CHANGE-0011 and TL-CHANGE-0012.

### TL-CHANGE-0014 - Add a stage-aware selected-trade context builder

- **Date:** 2026-11-24
- **Status:** Implemented
- **Classification:** Experimental agent-context milestone
- **Requested outcome:** Give the Conversation Lab bounded facts about the selected stock or option, including execution details and financial outcome where appropriate, without adding another endpoint or allowing the model to inspect unrelated records.
- **Previous behaviour:** The Azure extractor received a small ad hoc position object. It did not have a versioned context contract, an explicit entry-versus-exit disclosure policy, confirmed original-plan evidence for exit review, or a user-visible account of what the model received.
- **Implemented behaviour:** Added a versioned context builder for exactly one authenticated, owned position. It supplies instrument identity, option contract details, direction, quantity, account, position status, and entry execution. Entry planning deliberately withholds exit execution and P&L. Exit review may include exit execution, charges, calculated or broker-reported outcome, and an existing confirmed entry journal when available. Current conversational evidence is included, while unknown fields remain explicit. Conversation Lab displays the same bounded context under “What the agent knew.”
- **Stop-loss rule:** No numeric stop loss is inferred from market or position data. A stop or invalidation appears only when the trader explicitly states it in the `invalidation_action` evidence.
- **Reason for the approach:** Stage-aware disclosure prevents hindsight from contaminating an entry plan and lets an exit review compare actual results with the trader’s original confirmed thinking. A visible context preview makes the AI boundary inspectable rather than hidden.
- **Alternatives considered:** Sending the complete position record was rejected because it includes irrelevant broker metadata and risks accidental disclosure. Including exit facts during entry planning was rejected because it changes the meaning of original decision evidence. Adding live price, news, or another API was rejected because this milestone uses trusted local facts only.
- **Acceptance criteria:** Context is versioned; ownership is checked before construction; only the selected position is included; entry and exit disclosure rules differ; missing facts stay unknown; stop loss is never invented; credentials, source filenames, broker rows, other positions, live market data, and legacy discipline fields are excluded; no database or migration changes occur.
- **Data and migration impact:** None. The context and confirmation remain request/browser memory only.
- **Security and privacy impact:** Authentication and ownership are enforced before context construction. Azure receives only the bounded context, current conversation snapshot, and current trader response. The permanent Azure key remains server-side.
- **Files affected:** `apps/web/src/domain/journal-agent-context.ts`, `apps/web/src/server/azure-journal-extractor.ts`, `apps/web/src/app/conversation-lab/actions.ts`, `apps/web/src/app/conversation-lab/conversation-lab-client.tsx`, `apps/web/src/app/globals.css`, and project documentation.
- **Verification:** Source and live-route inspection are used for this milestone. Full lint, TypeScript, Vitest, security, and production-build checks remain deferred to the agreed combined verification run after several local milestones.
- **Known limitations and risks:** The context is rebuilt on extraction requests and is not persisted. Confirmed entry-plan comparison depends on an existing confirmed Phase 1 entry session. No live market context, news, voice, or database save is included.
- **Rollback or recovery:** Remove the context builder and preview, restore the adapter’s prior bounded position payload, and remove this entry. No database rollback is necessary.
- **Learning note:** A context builder is an application security and semantics boundary: it decides what the model is allowed to know, not merely how data is formatted.
- **Study topics:** Least-privilege context, temporal leakage, hindsight bias, provenance, bounded contexts, and human-inspectable AI systems.
- **Viva questions:** Why hide exit facts during entry planning? They were not known when the decision was made. Why not infer a stop loss? A plausible guess is still false evidence. Why show the context in the UI? It lets users audit what influenced extraction.
- **Approval record:** Approved directly by the project owner on 2026-11-24; no additional endpoint and no immediate full verification batch were requested.
- **Related entries:** TL-CHANGE-0009, TL-CHANGE-0012, and TL-CHANGE-0013.

### TL-CHANGE-0015 - Persist explicitly confirmed Conversation Lab journals

- **Date:** 2026-11-24
- **Status:** Implemented
- **Classification:** Journal integration milestone
- **Requested outcome:** Stop losing a reviewed conversational journal on refresh and allow a closed trade to move directly from its saved entry plan to exit review without reselecting the position.
- **Previous behaviour:** Conversation Lab confirmation existed only in React memory. Refresh discarded it, and the confirmed screen offered no direct entry-to-exit transition.
- **Implemented behaviour:** After editable review, the lab still creates an in-memory confirmed draft first. A separate “Save confirmed journal” action then re-authenticates, validates the complete snapshot, maps its final wording to the existing Phase 1 Journal answer format, and saves through the existing transactional Journal service. Existing sessions load into the lab after refresh. After saving an entry plan for a closed position, the same screen offers “Start AI-assisted exit review for this trade,” which deliberately starts a fresh broad-response extractor instead of opening an older saved exit session.
- **Reason for the approach:** Reusing `journal_sessions`, `journal_answers`, validation, ownership checks, and the unique position-stage relationship avoids a second journal system. Keeping review confirmation separate from persistence prevents unreviewed model output from entering durable evidence.
- **Alternatives considered:** Adding new AI-specific journal tables was rejected because the existing schema already represents confirmed entry and exit answers. Automatically saving after Azure extraction was rejected because it removes the human confirmation boundary. A database migration for full extraction provenance was deferred because the current product needs final confirmed wording, while raw excerpts remain experimental lab state.
- **Acceptance criteria:** Authentication and ownership are rechecked on save; all approved questions map exactly once; required topics must be resolved or explicitly skipped; exit review remains closed-position-only; repeated saves update the unique position-stage session rather than duplicating it; refresh restores saved sessions; entry-to-exit transition needs no refresh; the real Journal page reads the same saved data.
- **Data and migration impact:** No migration. The existing Journal tables receive confirmed records through their established transaction and update the position review state consistently.
- **Security and privacy impact:** Azure cannot write to the database. Only the authenticated server action can persist the user-confirmed snapshot, and the existing ownership-scoped service controls the write.
- **Files affected:** `apps/web/src/app/conversation-lab/actions.ts`, `apps/web/src/app/conversation-lab/page.tsx`, `apps/web/src/app/conversation-lab/conversation-lab-client.tsx`, `apps/web/src/app/globals.css`, `PROJECT.md`, and project documentation.
- **Verification:** The development server recompiles the updated route and serves `/conversation-lab` successfully. Full lint, TypeScript, Vitest, security, and production-build checks remain deferred to the agreed combined verification batch.
- **Known limitations and risks:** Detailed Azure evidence excerpts and correction provenance are not persisted; only final user-confirmed answer text uses the Phase 1 schema. The assistant still lives in Conversation Lab rather than being embedded inside the main Journal interface. Voice, rate limits, and spend controls remain pending.
- **Rollback or recovery:** Remove the lab save action and saved-session loading. Existing Journal records created by an intentional user save remain valid Phase 1 records and do not require schema rollback.
- **Learning note:** Human confirmation and persistence are separate state transitions. A reviewed draft can be trustworthy enough to display without yet being authorised for durable storage.
- **Study topics:** Transactional persistence, idempotent upserts, authenticated server actions, human-in-the-loop confirmation, and state restoration.
- **Viva questions:** Why use two buttons? Confirm approves the draft; Save authorises durable storage. Why no new table? The Phase 1 model already represents one entry and one exit session per position. How are duplicates prevented? The database has a unique position-stage relationship and the service updates the existing session transactionally.
- **Approval record:** Approved directly by the project owner on 2026-11-24. Full verification remains deferred for token efficiency.
- **Related entries:** TL-CHANGE-0009, TL-CHANGE-0013, and TL-CHANGE-0014.

### TL-CHANGE-0016 - Add bounded adaptive clarification

- **Date:** 2026-11-24
- **Status:** Verified
- **Classification:** Conversational workflow revision
- **Requested outcome:** Let the assistant ask a useful follow-up when a required journal answer is incomplete, without creating an uncontrolled or repetitive question loop.
- **Previous behaviour:** Azure classified slots as complete, partial, missing, explicit-none, or skipped, but TradeLens could only repeat the approved base question for an unresolved field.
- **Implemented behaviour:** The existing strict Azure response now includes at most one proposed clarification targeted to a required field. TradeLens independently selects the first unresolved required slot, accepts only a matching bounded prompt, rejects duplicates, records temporary clarification history, and enforces a hard maximum of three. After the limit, the user can give a final direct answer or explicitly skip the topic. Optional market context never causes mandatory clarification.
- **Reason for the approach:** The model can phrase a natural question using the trader’s existing evidence, while deterministic application rules retain control of target, repetition, attempt count, readiness, and persistence.
- **Alternatives considered:** A separate clarification endpoint was rejected because the existing GPT-5.1 call can return extraction and one follow-up together. Unlimited model-led dialogue was rejected because it can loop, increase cost, and pressure the trader to invent an answer. Repeating only fixed prompts was rejected because it does not identify the missing detail.
- **Acceptance criteria:** Only the first unresolved required field can receive clarification; prompts are unique and bounded; no more than three are recorded per field; optional fields do not block review; Skip always remains available; clarification history stays in memory; only final reviewed wording can be persisted.
- **Data and migration impact:** None. Clarification history is part of the versioned in-memory conversation contract and is not stored in Journal tables.
- **Security and privacy impact:** No new endpoint, credential, model deployment, tool access, or database permission is introduced. The existing server-side Azure boundary remains unchanged.
- **Files affected:** `apps/web/src/domain/journal-conversation.ts`, `apps/web/src/domain/journal-conversation.test.ts`, `apps/web/src/domain/journal-agent-context.ts`, `apps/web/src/server/azure-journal-extractor.ts`, `apps/web/src/app/conversation-lab/actions.ts`, `apps/web/src/app/conversation-lab/conversation-lab-client.tsx`, `apps/web/src/app/globals.css`, `PROJECT.md`, and project documentation.
- **Verification:** ESLint and standalone TypeScript pass. The full Vitest suite passes 43 tests across 10 files, including new target, duplicate, cap, and optional-readiness coverage. The production build compiles, type-checks, prerenders both application routes, and completes after the documented one-time Next.js security-reminder retry. Hands-on Azure wording quality remains for project-owner review in Conversation Lab.
- **Known limitations and risks:** Clarification wording remains probabilistic and needs hands-on testing with vague, irrelevant, and mixed answers. The lab stores only the final confirmed answer, not its temporary clarification transcript.
- **Rollback or recovery:** Remove clarification fields from the in-memory contract and Azure schema, restore fixed missing-field prompts, and remove this entry. No database rollback is necessary.
- **Learning note:** An AI-generated question becomes safe only when deterministic code constrains what it may target, how often it may run, and what happens when it fails.
- **Study topics:** Bounded agents, structured outputs, retry ceilings, conversational state machines, prompt deduplication, and graceful degradation.
- **Viva questions:** Why cap clarifications? It prevents loops and controls cost. Why not clarify optional context? Optional evidence must not block completion. Who decides the target field? Application code, not the model.
- **Approval record:** Approved directly by the project owner on 2026-11-24.
- **Related entries:** TL-CHANGE-0012, TL-CHANGE-0013, and TL-CHANGE-0015.

### TL-CHANGE-0017 - Integrate AI-assisted capture into the main Journal

- **Date:** 2026-11-25
- **Status:** Verified
- **Classification:** Journal user-interface and workflow integration
- **Requested outcome:** Move the tested broad-response extraction, bounded clarification, editable review, and explicit save workflow into the real Journal while retaining the deterministic Phase 1 interview and the separate testing lab.
- **Previous behaviour:** The main Journal offered only the manual question-by-question interview. AI-assisted capture was available only through the standalone `/conversation-lab` route, even though confirmed lab drafts already used the same Journal database service.
- **Implemented behaviour:** The Journal summary now offers “Manual interview” and “AI-assisted conversation.” The AI option embeds the same shared component used by Conversation Lab, preselects the current owned position and entry/exit stage, displays bounded stage-aware context, extracts multiple answers, asks capped clarifications, opens editable review, and preserves the separate confirm-then-save boundary. A successful save updates the parent Journal answers, session list, position review state, and entry-to-exit navigation without a refresh, then returns to the normal Journal summary instead of stacking duplicate embedded success panels. Conversation Lab remains available as a developer testing surface.
- **Reason for the approach:** Sharing one component and one authenticated server action prevents the production Journal and testing lab from drifting. Retaining the manual interview provides a deterministic fallback when Azure is unavailable or a trader prefers direct entry.
- **Alternatives considered:** Linking users out to Conversation Lab was rejected because it would not be a genuine Journal integration and would fragment navigation. Copying the lab code into Journal was rejected because two implementations would diverge. Removing the manual flow was rejected because model availability must not block journaling.
- **Acceptance criteria:** The currently selected trade and stage are preselected; entry-stage context still withholds exit outcomes; exit review remains closed-position-only; required clarifications stay bounded; review and explicit save remain separate; only confirmed wording reaches existing Journal tables; the parent workspace updates immediately after save and returns to a clean saved summary; manual capture remains usable; no migration or additional endpoint is introduced.
- **Data and migration impact:** None. Both capture modes write through the existing unique position-stage Journal session and answer tables.
- **Security and privacy impact:** Existing authentication, ownership lookup, server-held Azure credentials, bounded context, validation, and explicit user confirmation remain unchanged. The model still has no direct database permission.
- **Files affected:** `AGENTS.md`, `PROJECT.md`, `apps/web/src/app/conversation-lab/actions.ts`, `apps/web/src/app/conversation-lab/conversation-lab-client.tsx`, `apps/web/src/app/journal-workspace.tsx`, `apps/web/src/app/position-workspace.tsx`, `apps/web/src/app/globals.css`, `docs/project-comprehensive-report.md`, and `docs/engineering-change-log.md`.
- **Verification:** ESLint and standalone TypeScript pass. The full Vitest suite passes 43 tests across 10 files. The production build compiles, type-checks, and prerenders both routes; its first run stops for the known Next.js security reminder and the documented unchanged retry succeeds. The live development server responds successfully on the active local port. `git diff --check` reports no whitespace errors beyond existing Windows line-ending notices.
- **Known limitations and risks:** The AI path requires the configured Azure deployment and has no rate limit or spending control yet. Voice is not implemented. Temporary evidence excerpts and clarification history stay in browser memory and are not persisted. Conversation Lab remains discoverable until a later cleanup decision.
- **Rollback or recovery:** Remove the AI capture button and embedded component props from Journal. The standalone lab and all previously confirmed Journal records remain valid; no database rollback is required.
- **Learning note:** A testing surface and a product surface can safely reuse the same workflow component when ownership, state synchronization, and persistence boundaries are explicit.
- **Study topics:** React component reuse, lifting state, human-in-the-loop AI, authenticated server actions, progressive enhancement, deterministic fallbacks, and bounded context.
- **Viva questions:** Why keep the manual interview? It remains usable without Azure and gives the user a deterministic choice. Why keep Conversation Lab? It isolates future experiments from the product interface while exercising the same implementation. Does Azure save journals? No; Azure returns a validated draft, while authenticated application code saves only after user review and explicit confirmation.
- **Approval record:** Approved directly by the project owner on 2026-11-25 after hands-on clarification testing.
- **Related entries:** TL-CHANGE-0009, TL-CHANGE-0015, and TL-CHANGE-0016.

### TL-CHANGE-0018 - Simplify Overview performance charts and enrich the activity calendar

- **Date:** 2026-11-25
- **Status:** Implemented
- **Classification:** Overview user-interface revision
- **Requested outcome:** Remove the redundant current-week daily P&L chart, keep the weekly P&L chart, and show a small signed daily profit or loss value inside active calendar dates.
- **Previous behaviour:** Overview displayed both a Monday-to-Sunday current-week bar chart and a separate six-week bar chart. The 28-day calendar used colour and a small activity count but did not display the realised result.
- **Implemented behaviour:** The current-week daily chart and its comparison strip are removed. The six-week realised P&L chart becomes the primary performance chart. Calendar days with known realised results show compact values such as `+₹2K` or `−₹1.5K`; days with opening activity but no known realised result show neutral `Open` text.
- **Reason for the approach:** One weekly chart removes duplicate performance storytelling. Displaying the value directly in the calendar makes colour meaningful without requiring hover, while the neutral open-only state preserves the rule that unknown outcomes must not be invented.
- **Alternatives considered:** Showing zero P&L for open-only activity was rejected because no realised result exists. Keeping both charts was rejected by the project owner as redundant. Displaying full currency values in each cell was rejected because it would make the seven-column calendar unreadable.
- **Data and migration impact:** None. Existing deterministic `netPaise` or broker-reported P&L is aggregated by close date exactly as before.
- **Security and privacy impact:** None. The UI uses only positions already authorised and loaded for the current account.
- **Files affected:** `apps/web/src/app/workspace-sections.tsx`, `apps/web/src/app/globals.css`, and `docs/engineering-change-log.md`.
- **Verification:** Standalone TypeScript passes and the active local development route responds successfully. Full lint, Vitest, and production build are intentionally deferred until the agreed UI-change batch is complete.
- **Known limitations and risks:** The calendar shows realised P&L on the close date, not unrealised movement or entry-date attribution. Very large values are abbreviated using `K` and `L`.
- **Rollback or recovery:** Restore the removed current-week component and its CSS; no data rollback is required.
- **Learning note:** Information density improves when each visualization answers a distinct question. Compact-number formatting should preserve sign and currency while avoiding false precision.
- **Study topics:** Time-series aggregation, compact number formatting, semantic colour, data-density tradeoffs, and unknown-value handling.
- **Viva questions:** Why use close date for calendar P&L? Realised P&L becomes attributable when the position closes. Why show `Open` instead of zero? Zero would falsely claim a known realised result.
- **Approval record:** Approved directly by the project owner on 2026-11-25.
- **Related entries:** TL-CHANGE-0008.

### TL-CHANGE-0019 - Add progressive Trades scrolling and quiet month grouping

- **Date:** 2026-11-25
- **Status:** Implemented
- **Classification:** Trades user-interface revision
- **Requested outcome:** Replace twelve-row pagination with continuous browsing, add a subtle month/year break when chronology changes, and make Add/Open Journal actions easier to distinguish without introducing a visually different control style.
- **Previous behaviour:** The Trades page split results into numbered twelve-row pages. Rows had no chronological grouping, and the Journal action relied on legacy position text fields, so an existing structured Journal session could still look like an Add action.
- **Implemented behaviour:** The page initially renders 30 filtered trades and automatically reveals the next batch near the end of the list. Newest and oldest sorts show a quiet month/year divider; non-chronological sorts omit it. Journal actions retain the earlier simple text-button treatment after the first differentiation experiment was rejected during visual review. Their labels still show `Add to journal` or `Open journal`, and that status is derived from actual Journal sessions as well as compatible legacy fields.
- **Reason for the approach:** Progressive rendering feels continuous while avoiding the cost of mounting every row immediately. Month labels help orientation only when the ordering is chronological. The familiar text actions remain intentionally understated until a better Journal-action treatment is approved.
- **Alternatives considered:** Rendering every row at once was rejected because it scales poorly. Month dividers during name or P&L sorting were rejected because the groups would be misleading. Strongly different primary buttons were rejected because they would add visual noise to every row.
- **Data and migration impact:** None. Filtering and display remain client-side over the current user's authorised positions; no records are rewritten.
- **Security and privacy impact:** None. Journal availability is calculated only from already authorised Journal sessions supplied to the workspace.
- **Files affected:** `apps/web/src/app/workspace-sections.tsx`, `apps/web/src/app/position-workspace.tsx`, `apps/web/src/app/globals.css`, `PROJECT.md`, `docs/project-comprehensive-report.md`, and `docs/engineering-change-log.md`.
- **Verification:** Standalone TypeScript, ESLint, and the live route are checked for this UI batch item. Full Vitest and production build remain intentionally deferred until the agreed group of UI changes is complete.
- **Known limitations and risks:** This is client-side progressive rendering rather than server-side cursor pagination, so the authorised position collection is still loaded before scrolling. Month dividers appear only for newest/oldest sorts by design.
- **Rollback or recovery:** Restore page state and pagination controls and remove the observer and month rows. No data rollback is necessary.
- **Learning note:** Infinite scrolling and server-side pagination solve different problems: this implementation reduces rendered DOM size, while a future cursor API would also reduce transferred data.
- **Study topics:** Intersection Observer, progressive rendering, cursor pagination, chronological grouping, derived UI state, and accessible action labels.
- **Viva questions:** Why load in batches if all data is already present? It limits rendered rows and makes browsing continuous without changing the backend. Why hide month dividers for P&L sorting? The rows are no longer chronological, so month groups would misrepresent the order. How is Open Journal detected? From the owned Journal session collection, with legacy fields retained only for compatibility.
- **Approval record:** Approved directly by the project owner on 2026-11-25. Full verification remains deferred for the UI batch.
- **Related entries:** TL-CHANGE-0017 and TL-CHANGE-0018.

### TL-CHANGE-0020 - Restructure Journal around the approved calm research layout

- **Date:** 2026-11-25
- **Status:** Implemented
- **Classification:** Journal user-interface revision
- **Requested outcome:** Use the approved Google AI Studio mockup as visual inspiration for the real Journal while omitting fields TradeLens does not collect and retaining both AI-assisted and manual capture.
- **Previous behaviour:** Journal used a functional master-detail layout, but the selected trade had limited read-only context, the stage selector looked like ordinary tabs, the position list was not searchable, and the capture choices were visually detached from the research-workspace direction.
- **Implemented behaviour:** Journal now has a searchable position rail with entry/exit progress, a selected-trade header with known realised result, a read-only facts ledger for side, quantity, entry, exit, opened date, and charges, and two restrained Entry Plan/Exit Review stage cards. The current stage displays numbered evidence fields and a clear `Describe with AI` or `Fill manually` choice. A follow-up readability pass increases the position metadata, fact values, stage labels, question text, answers, and whitespace; questions use bold sentence case rather than small all-caps labels. Existing interview, clarification, review, confirmation, save, ownership, and Linked Rulebook behavior is unchanged.
- **Reason for the approach:** The mockup's strongest pattern is a quiet research record built around trade context and two review stages. Reusing it selectively improves hierarchy without pretending that unsupported setup tags, chart attachments, or rule assessments exist.
- **Alternatives considered:** Copying every mockup panel was rejected because TradeLens does not yet collect several of those fields. Replacing the two capture modes with a single AI action was rejected because the deterministic manual workflow remains an important fallback. Showing unknown P&L or charges as zero was rejected because it would create false financial evidence.
- **Data and migration impact:** None. The redesign reads existing positions and Journal sessions and does not change persistence.
- **Security and privacy impact:** None. Search operates only over positions and Journal answers already loaded for the authenticated owner. Azure receives no additional cross-position context.
- **Files affected:** `apps/web/src/app/journal-workspace.tsx`, `apps/web/src/app/globals.css`, `docs/project-comprehensive-report.md`, and `docs/engineering-change-log.md`.
- **Verification:** Standalone TypeScript, ESLint, and the live route are checked for this UI batch item. Full Vitest and production build remain deferred until the agreed group of UI changes is complete.
- **Known limitations and risks:** Search is client-side over the authorised loaded set. Setup categories, tags, chart snapshots, and Rulebook assessment controls remain absent until their data models are deliberately implemented.
- **Rollback or recovery:** Restore the earlier Journal list/header/tab markup and CSS. Journal records require no rollback.
- **Learning note:** A mockup is a design reference, not a data contract. Production UI should include only evidence the application genuinely owns.
- **Study topics:** Master-detail layouts, progressive disclosure, read-only context panels, derived status, human-in-the-loop AI, and truth-preserving UI.
- **Viva questions:** Why were mockup fields omitted? The database does not collect them, so displaying them would imply unsupported capability. Why keep both AI and manual capture? They share the same approved schema while providing resilience and user choice. Does the search query Azure? No; it filters the authenticated local data already loaded in the browser.
- **Approval record:** Approved directly by the project owner on 2026-11-25. Full verification remains deferred for the UI batch.
- **Related entries:** TL-CHANGE-0017 and TL-CHANGE-0019.

### TL-CHANGE-0021 - Add bounded MAI push-to-talk transcription

- **Date:** 2026-11-25
- **Status:** Automated verification complete; hands-on microphone/Azure review pending
- **Classification:** Guided Journal voice-input milestone
- **Requested outcome:** Let a trader answer the existing AI-assisted entry or exit prompt by speaking, while preserving the tested transcript-editing, structured extraction, clarification, review, confirmation, and explicit-save workflow.
- **Previous behaviour:** Journal and Conversation Lab accepted typed evidence only. Azure Speech configuration existed locally, but restarting the server could not expose a voice action because no microphone, audio conversion, server transcription adapter, or voice UI had been implemented.
- **Implemented behaviour:** The shared AI-assisted component now offers `Start voice answer`. The browser records at most 55 seconds, applies microphone noise/echo controls, converts the result to 16 kHz mono PCM WAV, and sends it through an authenticated server action. The server rechecks the owned position and valid stage, applies a 2 MB boundary and basic per-user request window, then calls MAI-Transcribe in clean multilingual mode with TradeLens phrase hints. The validated transcript appears in the existing response box for correction; it reaches GPT-5.1 only after explicit submission. Voice evidence and later user correction receive separate provenance. Raw audio is never written to disk or the database.
- **Reason for the approach:** Voice is treated as another bounded input method rather than a second autonomous agent. Reusing the established text workflow preserves ownership, deterministic slot readiness, clarification caps, review, fallback, and saving behaviour while isolating Azure Speech behind a server-only adapter.
- **Alternatives considered:** Direct browser-to-Azure calls were rejected because they expose the reusable Speech key. Continuous realtime speech was deferred because push-to-talk provides simpler turn boundaries and avoids echo/interruption bugs. Forwarding browser WebM directly was rejected because the documented MAI API accepts WAV, MP3, or FLAC; TradeLens therefore converts to WAV before upload. Persisting raw audio was rejected because this milestone needs only an editable transcript.
- **Acceptance criteria:** Voice is available for both entry and exit AI-assisted capture and for later clarification answers; microphone denial and unsupported browsers show bounded errors; recording stops manually or automatically by 55 seconds; only authenticated owners can transcribe against a position; reusable credentials never reach the browser; returned text remains editable; typed/manual fallbacks remain available; audio cannot save or modify Journal records directly.
- **Data and migration impact:** None. No table or migration changes. Confirmed wording continues through the existing Journal session and answer service.
- **Security and privacy impact:** Speech calls require the existing session and ownership lookup. Audio is size/time bounded, locally rate-limited, kept in request memory, and not logged or persisted. Azure Speech receives the audio; Azure OpenAI receives only the user-reviewed transcript and existing bounded trade context. The in-memory request limit is not a substitute for distributed production rate limiting.
- **Files affected:** `AGENTS.md`, `PROJECT.md`, `apps/web/.env.example`, `apps/web/src/app/conversation-lab/actions.ts`, `apps/web/src/app/conversation-lab/conversation-lab-client.tsx`, `apps/web/src/app/globals.css`, `apps/web/src/domain/voice-transcription.ts`, `apps/web/src/domain/voice-transcription.test.ts`, `apps/web/src/server/azure-journal-extractor.ts`, `apps/web/src/server/azure-speech-transcriber.ts`, `docs/project-comprehensive-report.md`, and `docs/engineering-change-log.md`.
- **Verification:** Standalone TypeScript and ESLint pass. The focused voice/journal run passes 8 tests across 2 files. The complete Vitest suite passes 48 tests across 11 files. The production build compiles, type-checks, and prerenders both routes; the first run stops for the known Next.js security reminder and the documented unchanged retry succeeds. Hands-on microphone permission, live MAI response quality, and browser interaction remain for project-owner review on the restarted local server.
- **Known limitations and risks:** This is push-to-talk, not continuous listening. Text-to-speech and spoken prompts are not implemented. The basic request limit is process-local and resets on restart. Browser audio decoding depends on current Web Audio and MediaRecorder support. Real-device testing is still required for Hindi/Hinglish, silence, noisy input, permission denial, and Azure configuration errors.
- **Rollback or recovery:** Restore `D:\tradelens-agent-rebuild-pre-voice-20261125`, or remove the voice controls, transcription action, Speech adapter, voice contract/test, and Speech environment placeholders. Existing Journal data requires no rollback.
- **Learning note:** A secure voice assistant can be built as a pipeline of narrow, inspectable stages: capture, bounded transcription, human correction, structured extraction, deterministic orchestration, review, and explicit persistence.
- **Study topics:** MediaRecorder, Web Audio resampling, PCM WAV encoding, multipart server actions, server-only secrets, speech-to-text adapters, human-in-the-loop AI, rate limiting, and evidence provenance.
- **Viva questions:** Why convert WebM to WAV? The documented MAI endpoint accepts WAV/MP3/FLAC, while browsers commonly record WebM. Why not call Azure from the browser? It would expose a reusable key. Can transcription save a journal? No; it only fills an editable response box. Why cap recordings and requests? It bounds upload size, latency, cost, and abuse.
- **Approval record:** The project owner approved implementation after creating a separate pre-voice backup and configuring the local Azure Speech endpoint/key/model.
- **Related entries:** TL-CHANGE-0012, TL-CHANGE-0016, TL-CHANGE-0017, and TL-CHANGE-0020.

### TL-CHANGE-0022 - Normalize Hindi voice transcripts to Latin script

- **Date:** 2026-11-26
- **Status:** Automated verification complete; live Hindi/Hinglish browser review pending
- **Classification:** Voice transcript readability and language-control revision
- **Requested outcome:** Display Hindi speech as readable Latin-script Hinglish and keep every agent clarification in English.
- **Previous behaviour:** MAI-Transcribe-2 automatically detected Hindi and could return Devanagari text. Clarifications were normally English but the extraction prompt did not make that output-language boundary explicit.
- **Implemented behaviour:** TradeLens first accepts the MAI transcript unchanged. If an Indic-script character is detected, the server sends only that transcript to the already configured Azure text deployment with a strict one-field JSON schema and a lossless transliteration instruction. The result must contain no Indic script before it is returned to the editable response box. Already-Latin English or Hinglish bypasses the additional model call. The extraction prompt now requires concise English, Latin-script clarifications; a nonconforming model suggestion is discarded and the deterministic approved English fallback is used.
- **Reason for the approach:** Microsoft documents MAI-Transcribe-2 as multilingual but without custom prompting. A conditional post-transcription step therefore gives the requested script consistently while preserving MAI as the speech recognizer and avoiding extra cost for already-Latin output.
- **Alternatives considered:** Forcing `en-IN` recognition was rejected because it can reduce Hindi recognition quality and does not guarantee faithful romanization. Translating Hindi into English was rejected because it would change the trader's words. A handwritten character map was rejected because natural Hinglish spelling and mixed English terminology cannot be preserved reliably that way.
- **Data and migration impact:** None. The Latin-script transcript is still an editable in-memory draft; only separately reviewed and confirmed journal wording can be persisted through the existing Journal service.
- **Security and privacy impact:** No new credential is introduced. The configured server-side Azure text credentials are reused; keys remain server-only. For Indic output, Azure Speech receives audio and the Azure text deployment receives the resulting transcript. Raw audio remains unpersisted.
- **Known limitations and risks:** Romanization spelling is model-generated and can vary. The trader must review the transcript before extraction. Indic-script answers add one text-model request and therefore some latency and cost. This is transliteration, not translation or text-to-speech.
- **Files affected:** `apps/web/src/domain/voice-transcription.ts`, `apps/web/src/domain/voice-transcription.test.ts`, `apps/web/src/server/azure-transcript-normalizer.ts`, `apps/web/src/server/azure-speech-transcriber.ts`, `apps/web/src/server/azure-journal-extractor.ts`, `apps/web/src/app/conversation-lab/actions.ts`, `PROJECT.md`, `docs/project-comprehensive-report.md`, and `docs/engineering-change-log.md`.
- **Acceptance criteria:** Hindi voice input appears in Latin script before extraction; existing Latin transcripts are not rewritten; clarification prompts remain English; invalid normalization is rejected; typed/manual fallbacks and confirmation boundaries remain unchanged.
- **Verification:** Standalone TypeScript and ESLint pass. The focused voice/journal run passes 10 tests across 2 files. The complete Vitest suite passes 50 tests across 11 files. The production build compiles, type-checks, and prerenders both routes; its first run stops for the known Next.js security reminder and the documented unchanged retry succeeds. Live Hindi/Hinglish microphone review remains for the project owner.
- **Rollback or recovery:** Remove the conditional normalizer from the Speech adapter and the clarification-language constraint. No database rollback is required.
- **Learning note:** Speech recognition, transliteration, translation, and journal extraction are separate concerns. Keeping them as bounded stages makes language behaviour testable and prevents a readability request from silently altering evidence.
- **Study topics:** Transliteration versus translation, Unicode script detection, strict structured outputs, prompt-injection boundaries, conditional model routing, and human review.
- **Viva questions:** Why not prompt MAI directly? MAI-Transcribe-2 does not expose custom prompting. Why call GPT-5.1 only conditionally? It avoids rewriting or charging for transcripts already in Latin script. Can romanization save a journal? No; it only fills an editable draft, and explicit confirmation is still required.
- **Approval record:** Requested directly by the project owner after live Hindi voice testing on 2026-11-26.
- **Related entries:** TL-CHANGE-0016 and TL-CHANGE-0021.

### TL-CHANGE-0023 - Separate push-to-talk transport from Journal orchestration

- **Date:** 2026-11-26
- **Status:** Automated verification complete; hands-on microphone review pending
- **Classification:** Voice architecture refactor with no intended user-visible behaviour change
- **Requested outcome:** Introduce the reusable boundary needed for future text-to-speech and realtime voice without rebuilding the Journal questions, context, extraction, confirmation, or persistence workflow.
- **Previous behaviour:** `conversation-lab-client.tsx` directly owned MediaRecorder, microphone tracks, timers, browser audio decoding, WAV encoding, transcription calls, voice messages, and the Journal conversation interface. Its three-state voice flag was tied specifically to the current push-to-talk UI.
- **Implemented behaviour:** A pure domain state model now defines idle, listening, transcribing, processing, speaking, and error states and rejects unsafe overlaps. A `VoiceTransport` contract exposes bounded listen/stop/reset operations and observable status. The push-to-talk hook owns MediaRecorder, audio cleanup, the 55-second boundary, WAV conversion, and the existing authenticated transcription action. A separate controls component renders the existing Start/Stop experience. The shared Journal conversation component now consumes the transport rather than browser audio primitives.
- **Reason for the approach:** Journal orchestration should decide what question to ask and when to review or save; an audio transport should decide how speech is captured or played. Keeping those concerns separate allows a later realtime WebRTC transport to replace the current transport without replacing the validated Journal workflow.
- **Alternatives considered:** Adding TTS directly to the large conversation component was rejected because it would deepen coupling and make echo prevention and interruption handling harder. Building realtime audio immediately was deferred until the existing push-to-talk behaviour proves the boundary. A new autonomous agent framework was unnecessary because application code already owns the workflow correctly.
- **Data and migration impact:** None. No schema, migration, Journal record, question, context, extraction, or save behaviour changes.
- **Security and privacy impact:** No new endpoint or credential. Audio still uses the existing authenticated, ownership-scoped server action and is not persisted. Cleanup remains responsible for stopping microphone tracks on reset and unmount.
- **Known limitations and risks:** The new `speaking` and `processing` states are architectural preparation and are not yet driven by TTS. This milestone still requires real-browser microphone regression testing. Realtime streaming, interruption, and spoken prompts remain unimplemented.
- **Files affected:** `apps/web/src/domain/voice-turn.ts`, `apps/web/src/domain/voice-turn.test.ts`, `apps/web/src/app/conversation-lab/voice/voice-transport.ts`, `apps/web/src/app/conversation-lab/voice/use-push-to-talk-transport.ts`, `apps/web/src/app/conversation-lab/voice/voice-controls.tsx`, `apps/web/src/app/conversation-lab/conversation-lab-client.tsx`, `apps/web/src/app/globals.css`, `PROJECT.md`, `docs/project-comprehensive-report.md`, and `docs/engineering-change-log.md`.
- **Acceptance criteria:** Existing Start/Stop recording, 55-second stop, WAV conversion, transcription, Latin normalization, editable transcript, and typed fallback remain available; recording and future speaking cannot overlap in the state model; reset and unmount stop microphone resources; no database change occurs.
- **Verification:** ESLint and standalone TypeScript pass. Focused voice-state and transcription tests pass 11 tests across 2 files. The complete Vitest suite passes 54 tests across 12 files. The production build compiles, type-checks, and prerenders both routes; its first run stops for the known Next.js security reminder and the documented unchanged retry succeeds. Live microphone regression review remains for the project owner.
- **Rollback or recovery:** Move the recorder and WAV helpers back into `conversation-lab-client.tsx`, restore its local voice status, and remove the new voice transport and domain state files. No data rollback is required.
- **Learning note:** A transport boundary is a replaceable adapter: the Journal brain exchanges prompts and transcripts through a small contract while push-to-talk or future realtime audio handles the physical communication mechanism.
- **Study topics:** State machines, adapter pattern, React custom hooks, browser MediaRecorder, resource cleanup, separation of concerns, and dependency inversion.
- **Viva questions:** What remains unchanged? The questions, context, Azure transcription, extraction, confirmation, ownership, and persistence layers. Why model speaking before TTS exists? It defines the safe turn contract now and prevents future speaking/listening overlap. Is the state model an AI agent? No; it deterministically controls audio lifecycle only.
- **Approval record:** Approved directly by the project owner after reviewing the current and proposed directory structure.
- **Related entries:** TL-CHANGE-0021 and TL-CHANGE-0022.

### TL-CHANGE-0024 - Add controlled English question playback

- **Date:** 2026-11-26
- **Status:** Automated verification complete; hands-on audio review pending
- **Classification:** Guided Journal text-to-speech milestone
- **Requested outcome:** Let the trader hear each current Journal question in English before recording an answer, without introducing a separate model deployment or replacing the validated Journal workflow.
- **Previous behaviour:** The shared voice transport could capture and transcribe one push-to-talk answer but rendered every agent question as text only. The prepared `processing` and `speaking` states were not connected to audio synthesis.
- **Implemented behaviour:** The existing Azure Speech key and region now power a server-only SSML synthesis adapter using the English (India) `en-IN-NeerjaNeural` voice by default. The shared AI-assisted component exposes `Listen to question`, `Replay question`, and `Stop speaking`. TradeLens sends only the exact app-controlled English prompt, plays the returned MP3 from a temporary browser object URL, and keeps microphone recording disabled while processing or speaking. Audio is revoked when replaced, reset, or unmounted. Typed answers and silent push-to-talk remain available.
- **Reason for the approach:** Controlled playback adds the useful half of a spoken interview without handing question order to a realtime model. Reusing the Speech resource avoids another deployment, and extending the transport boundary preserves the existing context, extraction, clarification, review, confirmation, and persistence rules.
- **Alternatives considered:** Browser speech synthesis was rejected because voice quality and cross-browser consistency vary. A separate neural model deployment was unnecessary because Azure Speech already provides regional neural voices. Fully continuous realtime voice was deferred because it adds echo cancellation, barge-in, streaming credentials, and harder turn ownership before controlled playback has been validated.
- **Acceptance criteria:** Only exact English app prompts are synthesized; the server re-authenticates and proves position ownership; credentials never reach the browser; generated audio is bounded and temporary; speaking and recording cannot overlap; a user can stop or replay the prompt; synthesis failure leaves the visible question and typed/manual fallback usable; Journal persistence remains unchanged.
- **Data and migration impact:** None. No schema, migration, or Journal record changes.
- **Security and privacy impact:** The server validates prompt length/script, stage, ownership, voice, region, and response size and applies a process-local per-user request limit. Azure receives only the bounded prompt. The reusable key stays server-side, and generated audio is not logged or persisted. The local limiter is not a distributed production control.
- **Files affected:** `AGENTS.md`, `PROJECT.md`, `apps/web/.env.example`, `apps/web/src/domain/voice-synthesis.ts`, `apps/web/src/domain/voice-synthesis.test.ts`, `apps/web/src/domain/voice-turn.ts`, `apps/web/src/domain/voice-turn.test.ts`, `apps/web/src/server/azure-speech-synthesizer.ts`, `apps/web/src/app/conversation-lab/actions.ts`, `apps/web/src/app/conversation-lab/voice/voice-transport.ts`, `apps/web/src/app/conversation-lab/voice/use-push-to-talk-transport.ts`, `apps/web/src/app/conversation-lab/voice/voice-controls.tsx`, `apps/web/src/app/conversation-lab/conversation-lab-client.tsx`, `apps/web/src/app/globals.css`, `docs/project-comprehensive-report.md`, and `docs/engineering-change-log.md`.
- **Verification:** Focused synthesis and turn-state tests pass 7 tests across 2 files. Standalone TypeScript and ESLint pass. The complete Vitest suite passes 57 tests across 13 files. The production build compiles, type-checks, and prerenders both routes; its first run stops for the known Next.js security reminder and the documented unchanged retry succeeds. Live Listen/Replay/Stop and microphone handoff remain for project-owner review.
- **Known limitations and risks:** Playback is explicit rather than automatic so browsers permit audio predictably and the user retains control. This is turn-based push-to-talk, not continuous conversation; there is no barge-in or streaming audio. Real-browser voice quality, autoplay behaviour, Stop/Replay, and microphone regression still require hands-on review.
- **Rollback or recovery:** Remove the synthesis server action/adapter/domain module, remove playback methods from the transport and controls, and restore the prior text-plus-push-to-talk UI. No data rollback is required; the pre-voice backup remains available.
- **Learning note:** Text-to-speech is a transport concern, not an orchestration concern. The application chooses the exact safe question; the provider only renders it as sound.
- **Study topics:** SSML escaping, Azure Speech REST synthesis, temporary object URLs, browser autoplay policies, audio lifecycle cleanup, state machines, turn-taking, and least-privilege context.
- **Viva questions:** Why is no separate model required? Azure Speech exposes built-in neural voices through the existing regional resource. Why disable the microphone during playback? It prevents the agent's voice from becoming trader evidence. Does spoken audio save anything? No; only a separately reviewed and confirmed structured journal can persist.
- **Approval record:** Approved directly by the project owner after the voice transport boundary milestone.
- **Related entries:** TL-CHANGE-0021, TL-CHANGE-0022, and TL-CHANGE-0023.

### TL-CHANGE-0025 - Automatically speak new clarification prompts after opt-in

- **Date:** 2026-11-26
- **Status:** Automated verification complete; hands-on review pending
- **Classification:** Voice interview usability refinement
- **Requested outcome:** Remove the repeated Listen click for every clarification without changing push-to-talk, editable transcription, review, confirmation, or saving behaviour.
- **Previous behaviour:** Each current question could be spoken, stopped, and replayed, but every newly generated clarification required another explicit Listen click.
- **Implemented behaviour:** The first explicit Listen action now enables automatic playback for subsequent genuinely new unresolved prompts during that interview. A deterministic guard requires an active interview, unresolved review state, idle/error-free transport availability, a non-empty prompt, and a prompt not already attempted. Reset disables automatic playback. Recording remains explicitly user-started, and Replay remains available when browser autoplay is blocked.
- **Reason for the approach:** The first Listen click supplies clear user intent and the browser interaction needed for audio. Retaining explicit recording and transcript submission preserves privacy and the human-review boundary while removing only repetitive question-playback clicks.
- **Alternatives considered:** Automatic audio on page load was rejected as surprising and commonly blocked by browser policy. Automatic microphone recording was rejected because it weakens consent and can capture ambient speech. Continuous realtime audio remains a separate future architecture choice.
- **Acceptance criteria:** The initial question remains user-started; after that, each new unresolved prompt is attempted once automatically; identical prompts, busy states, review screens, and resets do not trigger audio; failures do not loop; microphone start, transcript correction, extraction, confirmation, and persistence remain unchanged.
- **Data and migration impact:** None.
- **Security and privacy impact:** No new provider call, credential, context, or persistence path. Existing authentication, ownership, rate, prompt, and audio bounds remain in force.
- **Files affected:** `AGENTS.md`, `PROJECT.md`, `apps/web/src/domain/voice-turn.ts`, `apps/web/src/domain/voice-turn.test.ts`, `apps/web/src/app/conversation-lab/voice/voice-transport.ts`, `apps/web/src/app/conversation-lab/voice/use-push-to-talk-transport.ts`, `apps/web/src/app/conversation-lab/voice/voice-controls.tsx`, `apps/web/src/app/conversation-lab/conversation-lab-client.tsx`, `docs/project-comprehensive-report.md`, and `docs/engineering-change-log.md`.
- **Verification:** Focused turn-state and synthesis tests pass 8 tests across 2 files. Standalone TypeScript and ESLint pass. The complete Vitest suite passes 58 tests across 13 files. The production build compiles, type-checks, and prerenders both routes; its first run stops for the known Next.js security reminder and the documented unchanged retry succeeds. Live automatic clarification playback and browser autoplay fallback remain for project-owner review.
- **Known limitations and risks:** Browser autoplay policy can still block a later programmatic play; TradeLens then retains the prepared audio and presents Replay. This does not create continuous listening or automatic recording.
- **Rollback or recovery:** Remove the automatic-playback state and guard/effect while retaining controlled TTS and manual Listen/Replay. No data rollback is required.
- **Learning note:** Automation should remove repetition without erasing consent boundaries. A remembered opt-in plus idempotent prompt guard is safer than unbounded effects.
- **Study topics:** Browser autoplay policy, idempotent React effects, refs for async callbacks, finite-state guards, progressive automation, and privacy-preserving voice UX.
- **Viva questions:** Why does the first prompt still require a click? It establishes user intent and satisfies browser audio policy. Why track attempted rather than only successfully spoken prompts? It prevents a failed automatic request from looping. Does the microphone start automatically? No.
- **Approval record:** Approved directly by the project owner after reviewing the controlled TTS milestone.
- **Related entries:** TL-CHANGE-0023 and TL-CHANGE-0024.

### TL-CHANGE-0026 - Add a bounded DhanHQ one-minute Replay data preview

- **Date:** 2026-11-26
- **Status:** Automated verification complete; live DhanHQ credential review pending
- **Classification:** Market Replay provider-foundation milestone
- **Requested outcome:** Begin Market Replay with DhanHQ as the first historical Indian-market data provider.
- **Previous behaviour:** Market Replay showed a truthful empty placeholder. It had no market-data credential, provider adapter, candle contract, or dataset preview.
- **Implemented behaviour:** The authenticated Replay screen accepts an exact Dhan security ID, official exchange segment, compatible instrument type, and one historical trading date. An authenticated server action builds a fixed one-minute 09:15–15:30 request, applies a process-local request ceiling, and calls DhanHQ with a server-only access token. TradeLens accepts either documented top-level or SDK-style wrapped arrays, requires aligned OHLCV/timestamp series, rejects duplicate timestamps and inconsistent candles, converts prices to integer paise, and displays only validated data in an in-memory summary, close-price chart, and recent-candle table. No candle, order, fill, position, or Journal record is saved.
- **Reason for the approach:** Proving one bounded provider request and deterministic validation isolates external-data risk before adding instrument search, long-term storage, a replay clock, or simulated execution. A single session is small enough to inspect and keeps Dhan’s 90-day maximum irrelevant to this milestone.
- **Alternatives considered:** Starting with WebSocket ticks was rejected because Market Replay first needs trustworthy historical sessions. Downloading and parsing the full Dhan instrument master in the same milestone was deferred to keep symbol mapping separate and auditable. Persisting candles immediately was rejected until provider identity, refresh, and duplicate rules are approved.
- **Acceptance criteria:** Only signed-in users can request data; the Dhan token remains server-only; unsupported enum combinations, future/out-of-range dates, malformed arrays, duplicate timestamps, invalid volume, and inconsistent OHLC fail visibly; unknown/empty data is not fabricated; prices use paise; the preview performs no write or order action.
- **Data and migration impact:** None. Candles remain in browser memory for the current screen only.
- **Security and privacy impact:** `DHAN_ACCESS_TOKEN` is read only by a `server-only` adapter, never returned or logged. Requests are authenticated by the existing TradeLens session and limited per process. The fixed HTTPS provider URL prevents user-controlled outbound destinations.
- **Files affected:** `AGENTS.md`, `PROJECT.md`, `apps/web/.env.example`, `apps/web/src/domain/dhan-market-data.ts`, `apps/web/src/domain/dhan-market-data.test.ts`, `apps/web/src/server/dhan-market-data.ts`, `apps/web/src/app/replay-actions.ts`, `apps/web/src/app/dhan-replay-panel.tsx`, `apps/web/src/app/workspace-sections.tsx`, `apps/web/src/app/position-workspace.tsx`, `apps/web/src/app/globals.css`, `docs/project-comprehensive-report.md`, and `docs/engineering-change-log.md`.
- **Verification:** All 5 focused Dhan contract tests pass. Standalone TypeScript and ESLint pass. The complete Vitest suite passes 63 tests across 14 files. The production build compiles, type-checks, and prerenders both routes; its first run stops for the known Next.js security reminder and the documented unchanged retry succeeds. Live provider review remains pending because it requires the project owner's current local Dhan token and active Data API plan.
- **Known limitations and risks:** The user must currently obtain the security ID from Dhan’s official CSV. The preview assumes the standard 09:15–15:30 Indian session and does not yet model special sessions. Dhan individual tokens normally expire after 24 hours. The request limiter resets with the application process. A line preview is not a candlestick playback engine.
- **Technical debt and follow-up:** Add official instrument-master search, provider-provenance persistence, idempotent candle identities, trading-calendar awareness, cache/refresh rules, and deterministic Simulation execution policy in separate reviewed milestones.
- **Rollback or recovery:** Remove the Dhan provider/action/domain/UI files, restore the previous Replay placeholder, and remove the environment entry and documentation updates. No database rollback is needed.
- **Learning note:** External market data should cross an anti-corruption boundary: provider-shaped column arrays are authenticated, bounded, validated, and converted into TradeLens-owned candles before the UI or future simulation can use them.
- **Study topics:** OHLCV invariants, epoch timestamps, integer money, provider adapters, server-only secrets, rate limiting, data provenance, idempotent time-series storage, and deterministic simulation.
- **Viva questions:** Why not trust the chart response directly? Aligned arrays and OHLC invariants can fail independently, and a simulator must not act on malformed financial data. Why use paise? Integer money avoids floating-point drift. Why no database migration yet? The milestone proves the source and contract before locking storage and refresh semantics into a schema.
- **Approval record:** Approved directly by the project owner after choosing DhanHQ as the first Market Replay source.

### TL-CHANGE-0027 - Replace the Replay provider with free Upstox Analytics data

- **Date:** 2026-11-26
- **Status:** Implemented, automatically verified, and provider connectivity verified
- **Classification:** Market Replay provider replacement and instrument-discovery milestone
- **Requested outcome:** Continue the Replay foundation with the free Upstox Analytics Token after deciding not to purchase DhanHQ Data API access.
- **Previous behaviour:** Replay required a paid DhanHQ data plan, a short-lived Dhan token, and a manually discovered numeric security ID. The preview had no integrated instrument search.
- **Implemented behaviour:** The authenticated Replay screen now searches Upstox's official instrument catalogue by symbol or company name, displays bounded official results, stores the chosen `instrument_key` only in client state, and loads one selected date through the Upstox V3 one-minute historical endpoint. TradeLens validates provider envelopes, instrument fields, key syntax, date limits, timestamp uniqueness, integer volume/open interest, positive prices, and OHLC consistency before converting prices to paise and rendering the in-memory summary, line chart, and recent-candle table. Search and candle actions have separate process-local request limits. No candle, order, fill, position, or Journal record is written.
- **Reason for the approach:** Official provider search removes error-prone security-ID lookup while preserving the existing anti-corruption boundary. Upstox's free read-only Analytics Token is a better fit for an exploratory historical Replay milestone than paid trading/data access.
- **Alternatives considered:** Keeping DhanHQ was rejected because its Data API plan adds recurring cost before Replay value is proven. Unofficial scraping and browser requests were rejected for reliability, licensing, secret-exposure, and financial-correctness reasons. WebSocket ticks remain deferred because this milestone needs bounded historical sessions, not live execution.
- **Acceptance criteria:** Only signed-in users can search or load data; the Analytics Token stays server-only; outbound URLs remain fixed; query, instrument, date, response size, timestamp, price, volume, and OHLC validation fail visibly; empty data is never fabricated; prices use paise; and Replay performs no write or broker action.
- **Data and migration impact:** None. Search results and candles remain in browser memory for the current screen only.
- **Security and privacy impact:** `UPSTOX_ANALYTICS_TOKEN` is read only inside a `server-only` adapter and is never returned, logged, or embedded in client code. Server actions require the existing TradeLens session. Fixed provider URLs and validated keys prevent arbitrary outbound requests. The local token was not opened or printed during implementation.
- **Files affected:** `PROJECT.md`, `apps/web/.env.example`, `apps/web/src/domain/upstox-market-data.ts`, `apps/web/src/domain/upstox-market-data.test.ts`, `apps/web/src/server/upstox-market-data.ts`, `apps/web/src/app/replay-actions.ts`, `apps/web/src/app/upstox-replay-panel.tsx`, `apps/web/src/app/workspace-sections.tsx`, `apps/web/src/app/globals.css`, `docs/project-comprehensive-report.md`, and `docs/engineering-change-log.md`. The retired Dhan provider files were removed.
- **Verification:** Six focused Upstox contract tests pass. Standalone TypeScript and ESLint pass. The complete Vitest suite passes 64 tests across 14 files. The production build compiles, type-checks, and prerenders both routes; its first run stops for the known Next.js security reminder and the documented unchanged retry succeeds. A live read-only search request returned HTTP 200, and a live historical request returned HTTP 200 with 375 one-minute candles. Neither verification printed the token or market records.
- **Known limitations and risks:** The preview is still a close-price line, not a candlestick playback engine. It has no persistent dataset, cache, trading calendar, provenance records, refresh policy, Step/Play clock, or simulated fills. Minute history starts in January 2022; access to some expired derivatives can depend on the Upstox plan. Process-local rate limits reset on restart and are not production distributed controls.
- **Technical debt and follow-up:** Define an immutable Replay dataset identity, provider provenance, candle uniqueness, trading-day metadata, cache/refresh policy, and retention rules before adding persistence. Then specify the deterministic clock, fills, fees, slippage, order types, and Simulation-only write boundary before enabling playback controls.
- **Rollback or recovery:** Restore the Dhan provider files from the prior recovery checkpoint or return Replay to its bounded placeholder, remove the Upstox environment placeholder, and revert the current documentation entry. No database rollback is needed.
- **Learning note:** Provider integration is safer when external records are first translated into a small TradeLens-owned contract and only then reach the UI or a future simulator.
- **Study topics:** Provider anti-corruption layers, authenticated server actions, server-only secrets, rate limiting, instrument identity, OHLCV invariants, integer money, time zones, idempotent time-series storage, and deterministic simulation.
- **Viva questions:** Why use `instrument_key` instead of a display symbol? Symbols can collide or change, while the provider key is the API's supported identity. Why validate candles after a successful HTTP response? Transport success does not prove financial consistency. Why not persist yet? Storage requires approved provenance, refresh, duplicate, and lifecycle rules.
- **Approval record:** Approved directly by the project owner after selecting Upstox as the free Replay data source and adding the local Analytics Token.
- **Related entries:** TL-CHANGE-0026.

### TL-CHANGE-0028 - Restore the visible Replay price line

- **Date:** 2026-11-26
- **Status:** Implemented
- **Classification:** Market Replay UI defect fix
- **Previous behaviour:** Upstox candles loaded and the Replay summary/table displayed valid values, but the chart showed only its grid and range labels.
- **Implemented behaviour:** The SVG polyline now uses the existing `--green-700` design token with an explicit width and rounded joins/caps.
- **Root cause:** The chart referenced an undefined `--navy` CSS variable, so the computed SVG stroke was invalid and the line was not painted.
- **Data, security, and financial impact:** None. Provider requests, validation, authentication, candles, and persistence boundaries are unchanged.
- **Verification:** The defect was reproduced from the project-owner screenshot and the CSS cascade confirmed that `--navy` was undefined while `--green-700` is declared globally. Automated checks are batched with the next application verification run because this change is CSS-only.
- **Rollback or recovery:** Restore the previous polyline rule. No data rollback is required.

### TL-CHANGE-0029 - Add deterministic in-memory Replay controls

- **Date:** 2026-11-26
- **Status:** Implemented and automatically verified
- **Classification:** Market Replay clock milestone
- **Requested outcome:** Make Step, Play, Stop, and Fast-forward functional after a validated Upstox session is loaded.
- **Previous behaviour:** The chart displayed the complete loaded session immediately and all playback buttons were disabled.
- **Implemented behaviour:** A loaded session starts at its first candle. Step reveals exactly one later candle. Play/Pause advances at 1×, Fast-forward advances at 4× and can be paused, and Stop resets to the first candle. Reaching the final candle ends effective playback and allows Replay from the beginning. The chart keeps the full session's horizontal time scale while receiving only the revealed prefix; the summary and recent-candle table also use only that prefix. A current-candle marker, revealed/total count, IST time, speed, and playback state make progress visible.
- **Reason for the approach:** A pure cursor and visible-prefix boundary establishes deterministic time progression without mixing market data with orders, fills, or persistence. It also prevents accidental look-ahead bias in the current UI.
- **Acceptance criteria:** No future OHLCV value reaches the rendered summary, chart, or table; Step is bounded; automatic playback stops effectively at the final candle; Stop is deterministic; search, date, instrument changes, and reload clear the previous clock; and no database or broker action occurs.
- **Data and migration impact:** None. Candles and playback state remain in browser memory.
- **Security and financial impact:** Provider authentication and request validation are unchanged. This milestone cannot place orders or create Actual/Simulation positions. Preventing future-candle rendering reduces look-ahead bias but does not yet make the feature a complete trading simulator.
- **Files affected:** `PROJECT.md`, `apps/web/src/domain/replay-playback.ts`, `apps/web/src/domain/replay-playback.test.ts`, `apps/web/src/app/upstox-replay-panel.tsx`, `apps/web/src/app/globals.css`, `docs/project-comprehensive-report.md`, and `docs/engineering-change-log.md`.
- **Verification:** Focused Replay tests pass 10 tests across 2 files. Standalone TypeScript and ESLint pass. The complete Vitest suite passes 68 tests across 15 files. The production build compiles, type-checks, and prerenders both routes; its first run stops for the known Next.js security reminder and the documented unchanged retry succeeds.
- **Known limitations and risks:** Playback timing uses browser intervals and is suitable for practice UI, not exchange-time precision. The chart is a close-price line rather than OHLC candlesticks. There is no seek control, persistence, background resume, order model, fill engine, fee/slippage model, or simulated P&L.
- **Rollback or recovery:** Remove the clock domain/test, restore full-session rendering, and disable the controls. No data rollback is required.
- **Learning note:** A simulator should reveal a deterministic prefix of immutable market data; the execution model can then consume the same cursor without accessing the future suffix.
- **Study topics:** Deterministic state machines, interval cleanup, look-ahead bias, cursor-based projection, pure-domain testing, browser scheduling, and simulation boundaries.
- **Viva questions:** Why slice the dataset before rendering instead of hiding the line visually? Hidden DOM data can still leak future values to summaries or later features. Why keep execution separate? Fill and fee rules need explicit financial-policy approval and stronger tests.
- **Approval record:** Approved directly by the project owner after verifying the Upstox dataset and visible chart.
- **Related entries:** TL-CHANGE-0027 and TL-CHANGE-0028.

### TL-CHANGE-0030 - Adapt Market Replay to the chart-first design reference

- **Date:** 2026-12-02
- **Status:** Implemented; automated verification complete, browser review pending
- **Classification:** Replay interface revision
- **Requested outcome:** Use the owner's `D:\learn\new.html` mockup as design inspiration while retaining the existing TradeLens visual language and working features.
- **Previous behaviour:** Instrument search, chart, table, playback controls, and data notes were packed into a narrow left stage beside a tall information rail.
- **Implemented behaviour:** The real Upstox Replay now gives the chart full width, connects playback and revealed-only progress directly below it, shows the latest revealed candle and dataset boundary in quieter panels, and collapses the recent-candles table until needed. The shared header, provider search, date input, one-minute interval, and existing controls remain. Mock-only demo identity, fictional candles, unsupported intervals, and unimplemented zoom or execution controls were not copied.
- **Data, security, and financial impact:** None. No database migration, new provider call, order, fill, or Journal write. Progress and every displayed market value derive only from the revealed prefix.
- **Files affected:** `apps/web/src/app/upstox-replay-panel.tsx`, `apps/web/src/app/globals.css`, `docs/project-comprehensive-report.md`, and this log.
- **Verification:** ESLint and standalone TypeScript pass. The complete Vitest suite passes all 68 tests across 15 files, including the Replay tests. The production build compiles, type-checks, and prerenders successfully after the documented one-time retry for the existing Next.js security reminder. The owner's first screenshot showed new markup with an old CSS bundle; restarting the verified local dev server on port 3011 restored the matching CSS. A read-only check of the served stylesheet confirms the new layout and chart-header rules are present. Refreshed browser visual review remains pending.
- **Known limitations and risks:** The chart still renders the validated close-price line rather than OHLC candlesticks. Browser-width and keyboard review are needed for the updated composition.
- **Rollback or recovery:** Revert this component's layout-only markup and the Replay CSS block. No data rollback is needed.
- **Learning note:** A mockup can guide information hierarchy without becoming the source of truth for implemented capabilities or data.
- **Study topics:** Responsive CSS grid, progressive disclosure, semantic `<details>`, accessible progress indicators, and look-ahead bias.
- **Viva questions:** Why not copy the mockup wholesale? It contains fictional data and controls not supported by the current provider or application. Why use the revealed prefix for metrics? To prevent future information from leaking into a replay session.
- **Approval record:** Requested directly by the project owner.

### TL-CHANGE-0031 - Use the approved Replay mockup with two live layouts

- **Date:** 2026-12-02
- **Status:** Implemented; local visual review pending
- **Classification:** Replay interface revision
- **Requested outcome:** Make everything below TradeLens's existing navigation closely follow `D:\learn\new.html`, with only Chart-first and Research desk selectable.
- **Previous behaviour:** A first-pass chart-first adaptation retained the old oversized form, close-price line, and simplified information hierarchy; the owner did not like the result.
- **Approved approach:** Rebuild the Replay body around the mockup's compact layout switcher, session bar, connected chart/playback stage, revealed-candle and session metrics, data-details panel, and collapsible table. Keep the existing site header/navigation, authenticated Upstox instrument search, one-minute data, validated paise values, and in-memory playback controls. Do not copy fictional candles, a demo identity, fake dates, unsupported intervals, or simulated executions.
- **Data and security impact:** No migration, provider change, or new write path. All chart and metric values must derive from the visible candle prefix, and the Upstox token remains server-only.
- **Acceptance criteria:** Both layouts switch without losing the loaded session; chart controls work with revealed candles only; mobile layout remains usable; playback and error/empty states remain truthful; keyboard controls and labels work; tests, lint, TypeScript, and build pass.
- **Implemented behaviour:** The existing TradeLens header/navigation is unchanged. The Replay body now has a compact Chart-first/Research desk switch, session selection, a validated OHLC candlestick chart with zoom/fit controls, attached Step/Play/4×/Stop controls, revealed-only progress and metrics, a read-only data panel, and a collapsible candle table. Switching layouts does not clear provider selection or playback position. Only one-minute Upstox data is offered.
- **Files:** `apps/web/src/app/upstox-replay-panel.tsx`, `apps/web/src/app/globals.css`, `PROJECT.md`, and this log.
- **Verification:** ESLint, standalone TypeScript, and all 68 Vitest tests across 15 files pass. Production build compiles, type-checks, and prerenders after the documented unchanged retry for the existing Next.js security reminder. Signed-in browser visual review of both layouts remains pending.
- **Known limitations:** Zoom changes the number of revealed candles shown; it does not expose future candles. The Replay dataset remains in memory, with no simulated orders or saved sessions. The current Next.js version still has a security-upgrade recommendation.
- **Rollback:** Restore the prior Replay component and remove only the new Replay-specific CSS. No data rollback needed.
- **Learning note:** The design mockup is a presentation specification; the live application must bind it to validated data and honest capabilities.
- **Approval record:** The owner explicitly requested the two-layout mockup implementation on 2026-12-02.

### TL-CHANGE-0032 - Add the supplied one-day BTCUSDT Replay source

- **Date:** 2026-12-03
- **Status:** Implemented locally; browser review pending
- **Classification:** Market Replay dataset prototype
- **Requested outcome:** Leave Upstox data and its workflow intact, add the supplied BTC data for one day, and test it before adding more data.
- **Previous behaviour:** Replay offered only authenticated Upstox instrument discovery and one-minute Indian-market sessions.
- **Chosen approach:** Add a separate BTCUSDT source selector and panel. Bundle only the user-provided 30 November 2026 Binance spot one-second archive. Verify its SHA-256, ZIP structure, 86,400 UTC-aligned rows, OHLC consistency, fixed-point USDT prices, and BTC volume server-side. Return only the chosen 3,600-second UTC hour to the browser for bounded playback. Keep Upstox source code and credential flow unchanged.
- **Alternatives considered:** Sending all 86,400 candles to the browser would create a large response and an unreadable chart. Mixing BTC into Upstox's INR candle model would mislabel currency and volume. Fetching more Binance days is deferred until this day is reviewed.
- **Data and security impact:** The only new data is the public supplied market archive at `apps/web/data/replay/BTCUSDT-1s-2026-11-30.zip`. No secret, broker report, database migration, order, fill, position, or Journal write. BTC prices are exact 1e-8 USDT units, never paise; timestamps are UTC; source requests require a signed-in user and have a process-local limit.
- **Acceptance criteria:** Upstox still loads as before; BTC source loads each selected UTC hour from the one supplied day; Step/Play/4x/Stop reveal only past and current seconds; incorrect or absent archive fails visibly; all BTC price and volume labels use correct units.
- **Files:** `AGENTS.md`, `PROJECT.md`, `apps/web/data/replay/BTCUSDT-1s-2026-11-30.zip`, `apps/web/src/domain/binance-replay.ts`, `apps/web/src/domain/binance-replay.test.ts`, `apps/web/src/server/binance-replay.ts`, `apps/web/src/server/binance-replay.test.ts`, `apps/web/src/app/binance-replay-actions.ts`, `apps/web/src/app/binance-replay-panel.tsx`, `apps/web/src/app/workspace-sections.tsx`, `apps/web/src/app/globals.css`, `docs/project-comprehensive-report.md`, and this log.
- **Verification:** Focused BTC parser and server-loader tests pass (5 tests); standalone TypeScript and ESLint pass. The complete Vitest suite passes 73 tests across 17 files, including the unchanged Upstox tests. The production build compiled, type-checked, and prerendered; its first run stopped at the existing Next.js security reminder, and the documented unchanged retry succeeded. The local app returned HTTP 200. Signed-in browser interaction remains for the project owner to review.
- **Known limitations:** Only one bundled UTC day is available; the browser loads one hour at a time. No continuous cross-hour playback, dataset persistence, INR conversion, simulated executions, or cloud file packaging is implemented. The server parses the day once per process; source-specific request limits are process-local.
- **Rollback:** Remove only the BTC archive, panel, action, parser, server loader, test, source-switch markup and CSS, then revert these documentation lines. Upstox and the database need no rollback.
- **Learning note:** A provider boundary must preserve market, currency, volume unit, timestamp grain, provenance, and validation independently of the UI chart.
- **Viva questions:** Why one hour at a time? It bounds response size and DOM rendering while keeping every loaded candle genuinely one second. Why not reuse INR paise? BTCUSDT is quoted in USDT; changing its unit would misrepresent the data.
- **Approval record:** Requested directly by the project owner, who asked to test this supplied day before adding more data.

### TL-CHANGE-0033 - Restore the Replay source selector styling

- **Date:** 2026-12-03
- **Status:** Implemented locally; browser visual review pending
- **Classification:** Market Replay UI defect fix
- **Requested outcome:** Fix the unstyled, cramped Upstox/BTC source choices shown above Market Replay.
- **Previous behaviour:** The source selector used new CSS class names outside the Replay page. In the owner's screenshot its labels appeared as adjacent plain text, flush against the left edge.
- **Chosen approach:** Reuse the existing tested `replay-view-switch` button styling and put it in a narrow, page-aligned source row. Restart the local development server so the current markup and stylesheet are served together.
- **Alternatives considered:** Rebuilding the header or changing either data provider would expand scope without addressing the stylesheet mismatch.
- **Data and security impact:** None. No market data, authentication, storage, database, or provider action changed.
- **Acceptance criteria:** Both source choices have clear boundaries, spacing, selected state, keyboard-focusable buttons, and alignment with the Replay content; switching still shows the same Upstox and BTC panels.
- **Files:** `apps/web/src/app/workspace-sections.tsx`, `apps/web/src/app/globals.css`, and this log.
- **Verification:** ESLint, standalone TypeScript, and all 73 Vitest tests pass. The production build compiled, type-checked, and prerendered; its first run stopped at the known Next.js security reminder and the unchanged retry succeeded. After restarting the local dev server on port 3011, a read-only HTTP check returned 200 and confirmed the served stylesheet contains both the source-row and reused button styles. Signed-in browser visual review remains for the owner.
- **Known limitation:** Switching data sources still resets the in-memory panel; no dataset is persisted.
- **Rollback:** Restore the previous source selector markup and styles. No data rollback is needed.
- **Learning note:** Reusing a proven component style reduces the chance that new markup appears unstyled when a local browser temporarily holds an older stylesheet.
- **Viva question:** Why not change the BTC or Upstox code? The defect is in shared presentation, not in data parsing or provider behavior.
- **Approval record:** The owner supplied the screenshot and explicitly requested the fix.

### TL-CHANGE-0034 - Refresh the project documentation

- **Date:** 2026-12-03
- **Classification:** Documentation
- **Previous behaviour:** The main README and web app guide described older milestones, while a separate setup guide carried the current feature list.
- **Approach:** Document the current feature status and quick start in the root README. Keep optional provider and dataset configuration in the web app guide, consolidating the separate setup guide.
- **Verification:** Checked setup commands against the application scripts and configuration names against the example environment file.
- **Learning note:** A project README is the entry point for running the current application. The engineering log preserves the sequence of changes.
