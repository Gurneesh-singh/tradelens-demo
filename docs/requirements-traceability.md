# TradeLens Requirements Traceability

Baseline dated 24 October 2026. “Started” means repository work exists; it does not mean the requirement is accepted.

## Functional requirements

| ID | Requirement | Current evidence | Status |
|---|---|---|---|
| FR01 | Identity and owner-scoped actual/simulation accounts | Foundational account schema distinguishes both account kinds | Started |
| FR02 | Manual stock/options trade entry | Open/closed position form, review view, direct editing, close action, server validation, and position/fill persistence | Started |
| FR03 | Validated Groww report importers | Strict Stocks and realised-options F&O parsers, Scrip/Contract reconciliation, direction review, pre-import row outcomes, transactional Actual-log commit, visible typed import history and provenance, and duplicate protection | Started |
| FR04 | Journal prompts, notes, tags, and manual strategy groups | Optional reason/reflection evidence and explicit pending, complete, skipped, and not-requested review states; notes, tags, and strategy groups remain pending | Started |
| FR05 | Defined performance dashboard | Dashboard visual shell and tested realised-P&L primitive | Started |
| FR06 | Versioned personal rulebook and capital-based limits | No schema or UI | Not started |
| FR07 | Evidence-based followed/violated/unassessed outcomes | No implementation | Not started |
| FR08 | Explained equal-weight discipline score | Visual placeholder only | Not started |
| FR09 | Daily, weekly, and on-demand reviews | No implementation | Not started |
| FR10 | Reviews grounded in backend-verified values | Provider-adapter decision only | Not started |
| FR11 | User-approved measurable goals | Visual placeholder only | Not started |
| FR12 | Investment ideas and future entries | No implementation | Not started |
| FR13 | Reusable trading setups | Dashboard shell references setup workflow | Not started |
| FR14 | Immutable revisions and private evidence | Decision recorded; no implementation | Not started |
| FR15 | Conditional cited document analysis | Attachment-only fallback retained | Not started |
| FR16 | Chosen/random historical sessions with provenance | Dataset-adapter decision only | Blocked on data sample |
| FR17 | Step/play/pause/fast-forward/resume without future data | No implementation | Not started |
| FR18 | Simulated market/limit/cancel/stop/target orders | No implementation | Not started |
| FR19 | Conditional long/short single-option, underlying, multi-day, margin | No implementation | Blocked on data and policy |
| FR20 | Replay journal integration under simulation accounts | Simulation view reserves replay for automatic capture and disables manual entry; replay engine still absent | Started |

## Non-functional requirements

| ID | Requirement | Current evidence | Status |
|---|---|---|---|
| NFR01 | Ownership checks and secure sessions | Owner foreign keys planned; authentication not implemented | Started |
| NFR02 | Safe uploads and server-only credentials | Server-side `.xlsx` parsing, extension and 2 MB size limits, bounded sheets, and no workbook-content execution | Started |
| NFR03 | Accessible forms and useful UI states | Semantic position form, keyboard-accessible rows, explicit save/cancel, validation, unsaved-change warning, import outcomes, responsive trade-log controls, and reversible review-queue actions | Started |
| NFR04 | Readable desktop UI and genuine progress | Responsive 13–14px interface removes unsupported scores and labels unavailable replay work honestly | Started |
| NFR05 | Idempotent import/review/resume processing | Groww file and occurrence-aware row fingerprints, unique source identifiers, atomic commits, exact re-import tests, and tested review-state transitions that preserve skipped/not-requested states across unrelated edits | Started |
| NFR06 | Clean setup, migrations, environment example, and seed data | Setup, environment example, and first migration exist; seed pending | Started |

## Acceptance criteria

| ID | Acceptance evidence | Current status |
|---|---|---|
| AC01 | Cross-user private-record denial | Not run |
| AC02 | Groww preview, correction, commit, and idempotent re-import | Real Groww workbook preview and isolated commit verified; direction correction, pre-import Add/Update/Skip/Conflict planning, visible history, and exact re-import protection tested |
| AC03 | INR 80 long fixture, short cases, and charge allocation | Unit fixture implemented; broader matching pending |
| AC04 | Grouping preserves totals and partial fills do not inflate trade count | Not run |
| AC05 | Four templates, unknown evidence, and capital versions | Not run |
| AC06 | 80/100 equal-weight example with visible coverage | Not run |
| AC07 | Earlier linked thesis revision remains unchanged | Not run |
| AC08 | Grounded reviews, goal approval gate, and provider failure path | Not run |
| AC09 | Cited document answers and visible insufficient-evidence states | Not run |
| AC10 | No replay future leak, selection, resume, and account separation | Not run |
| AC11 | Versioned execution rules and labelled stop-first ambiguity | Not run |
| AC12 | Step/fast-forward equivalence and enabled conditional fixtures | Not run |
| AC13 | Clean local seeded connected flow | Checkpoint 3A browser flow verified locally; broader acceptance remains pending | Started |
