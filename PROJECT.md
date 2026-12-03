# TradeLens

TradeLens is a private trading decision journal for Indian market participants. It combines broker-imported evidence with optional planning and reflection so a trader can evaluate the quality of decisions, not only profit and loss.

## Product principles

1. **Financial evidence and decision evidence remain separate.** P&L describes the result; the journal describes the reasoning.
2. **Unknown values remain unknown.** The application does not fabricate times, charges, prices, explanations, rules, or scores.
3. **Reflection is encouraged without becoming compulsory busywork.** Imported positions are quiet by default; users choose which ones to journal.
4. **AI assists capture, not trading decisions.** The assistant may transcribe and structure the user's explanation, but it must not provide investment advice or save unconfirmed content. The transcript remains editable before extraction.
5. **Every user owns an isolated workspace.** Authentication, account ownership, and server-side checks protect private records.

## Current status

Implemented and working:

- Local username-and-password authentication with hashed passwords and sessions
- Separate Actual and Simulation accounts per user
- Open and closed positions with Long and Short direction
- Position review, correction, closure, and explicit save flows
- Groww Stocks and F&O Excel preview and import
- Deterministic validation, reconciliation, duplicate protection, import history, and transactional writes
- Stock/option filtering, search, sorting, dates, progressive scrolling, and source details
- Optional review-state workflow for imported positions
- Calm Operations Workspace with horizontal navigation
- Separate Overview, Trades, Journal, Review Queue, Rulebook, and Market Replay screens
- Overview analytics including expectancy, average trades per week, review completion, weekly comparisons, outcome distribution, direction split, and instrument split

Implemented but deliberately bounded areas:

- Journal supports the Phase 1 text interview, versioned entry and exit sessions, drafts, explicit skips, resume, editable confirmation, ownership checks, and review-state transitions.
- The main Journal offers both the deterministic Phase 1 interview and an AI-assisted conversation. The AI path accepts typed evidence or a bounded push-to-talk recording, transcribes audio through server-side MAI-Transcribe, converts detected Indic-script output to meaning-preserving Latin-script Hinglish through the configured Azure text model, then uses Azure OpenAI structured output to extract approved entry or exit fields, ask English-only bounded clarifications, support human edits, display selected-trade context, and save only after separate review, confirmation, and explicit persistence. Conversation Lab remains a testing surface.
- Rulebook has an honest empty foundation and no invented discipline score.
- Market Replay retains Upstox instrument search and validated one-minute Indian-market sessions. A separate BTCUSDT test source reads the supplied Binance spot archive for 30 November 2026 UTC and reveals one-second candles one UTC hour at a time. Both sources have Step, Play/Pause, Stop/reset, and 4× controls; future candles stay hidden from the chart, summary, and table. BTC prices are USDT, not INR. Replay does not yet persist sessions, simulate fills, or create positions.
- ThesisTrack is intentionally deferred.

Known maintenance item:

- The current Next.js version reports a security-upgrade recommendation. It should be handled as a separate backed-up change rather than mixed into a product feature.

## Technology stack

| Layer | Technology | Responsibility |
|---|---|---|
| Interface | React and TypeScript | Interactive screens, forms, filters, interview state |
| Application framework | Next.js | Rendering, authenticated server actions, application routing |
| Persistence | SQLite-compatible LibSQL | Local users, sessions, accounts, trades, imports, and review data |
| Database layer | Drizzle ORM | Typed schema, queries, constraints, and migrations |
| Styling | CSS | Calm Operations Workspace design system and responsive layouts |
| Assisted extraction | Azure OpenAI structured outputs | Bounded multi-field extraction in Journal, with Conversation Lab retained for testing |
| Testing | Vitest, ESLint, TypeScript, Next.js build | Behaviour, code quality, type safety, and production compilation |

The application currently uses authenticated Next.js server actions instead of a public REST API. This keeps the local full-stack application small. A REST or external API can be added later if mobile applications, broker webhooks, or third-party clients require one.

## Main request flow

```text
React screen
   -> authenticated Next.js server action
      -> server-side validation and ownership check
         -> domain or import service
            -> Drizzle transaction
               -> local LibSQL database
   <- safe typed result
React updates the authorised workspace
```

## Broker import flow

```text
Original Groww Excel report
   -> bounded server-side workbook parser
      -> detect Stocks or F&O adapter
         -> validate and normalise Trade Level rows
            -> reconcile against summary sheets
               -> preview adds / updates / skips / conflicts
                  -> user confirms ambiguous direction
                     -> revalidate on the server
                        -> transactional, duplicate-safe import
                           -> Actual trade log and import history
```

## Repository map

```text
tradelens-agent-rebuild/
  AGENTS.md                         Future coding-agent rules
  PROJECT.md                        This project overview
  docs/
    project-comprehensive-report.md Detailed product, architecture, schema, setup, and onboarding reference
    codex-onboarding-prompt-template.md Reusable local/Cloud Codex task prompt
    engineering-change-log.md       Decisions, alternatives, verification, learning notes
  apps/web/
    migrations/                     Versioned database migrations
    scripts/                        Local maintenance and migration scripts
    src/app/                        Next.js screens and server actions
    src/auth.ts                     Authentication and session boundary
    src/db/                         Drizzle schema and persistence services
    src/domain/                     Financial rules, validation, and import parsing
```

The older `D:\tradelens-codex` folder is the fallback project. Current guided-agent rebuilding happens in `D:\tradelens-agent-rebuild`; its separate backup remains untouched.

## Proposed guided journal assistant

The assistant is a guided capture workflow, not an autonomous trading agent.

### Entry interview

1. What made you enter this trade? Briefly mention both the trade idea and the specific trigger.
2. What is the intended time horizon for this trade?
3. What do you expect to happen within that time horizon?
4. What would prove the idea wrong, and what action will you take if that happens?

Optional context question: Is any scheduled event or broader market condition affecting this trade? The trader may answer “No” or skip it without creating an incomplete journal.

### Exit interview

1. What actually happened after you entered?
2. Did you follow your original plan?
3. What changed during the trade, and how did you respond?
4. What is the main lesson, and what should you repeat or avoid next time?

The default interview should remain short. Optional clarification questions should appear only when needed.

## Agent implementation roadmap

### Phase 1 — text interview and confirmation (implemented)

- Ask one fixed question at a time.
- Support Skip, Back, Save draft, Continue later, and Cancel.
- Store structured entry-plan and exit-review drafts against the authorised position.
- Show an editable summary.
- Persist a confirmed journal only after explicit user approval.
- Keep imported positions optional.

### Phase 2 - push-to-talk transcription (implemented)

- Record one answer at a time with a 55-second client limit.
- Route browser microphone capture through a reusable push-to-talk transport and an explicit voice-turn state model, keeping audio mechanics separate from Journal orchestration so a future realtime transport can reuse the same workflow.
- Convert browser audio to a bounded mono WAV and transcribe through an authenticated, ownership-scoped MAI-Transcribe server action.
- Display the transcript in the existing editable response field before extraction or saving.
- Preserve Latin-script speech unchanged; when MAI returns Hindi in an Indic script, transliterate it to Latin-script Hinglish without translating or summarising it.
- Keep reusable Azure credentials server-side, apply a basic per-user request limit, and never write temporary audio to disk.
- Speak the exact app-controlled English question through the same server-side Azure Speech resource, with explicit Listen/Replay controls and no microphone overlap. The first explicit Listen action enables later unresolved clarification prompts to play automatically for that interview; reset disables that behaviour. Generated prompt audio stays temporary and is never written to the database.

### Phase 3 - structured AI extraction (implemented in Journal and testing lab)

- The main Journal and Conversation Lab share one component that converts broad typed responses into a strict schema, preserves evidence excerpts in memory, identifies unresolved required slots, and requires editable confirmation.
- For an incomplete required answer, GPT-5.1 proposes one focused clarification in the same structured response. TradeLens permits at most three unique clarifications for that field and always offers an explicit Skip path; optional context never triggers required clarification.
- A versioned context builder supplies only the selected owned trade, stage-appropriate execution facts, current evidence, and an available confirmed entry plan. Entry planning deliberately excludes exit facts and P&L.
- A separate explicit save action maps the final confirmed wording into the existing Journal tables. Saved sessions reload after refresh, and a closed trade can move directly from its saved entry plan to exit review.
- Stop loss is never inferred; it exists in context only when the trader explicitly states invalidation or exit evidence.
- Never infer missing reasoning or give trading advice.
- Model credentials stay on the server. Confirmed Journal persistence, basic in-memory voice request limits, and controlled text-to-speech are implemented; durable multi-instance rate limits, spending dashboards, continuous voice, and interruption remain pending.

### Phase 4 — post-trade review and Rulebook evidence

- Reuse the original entry plan after closing.
- Compare what happened with the confirmed plan.
- Record followed, partly followed, not followed, or unassessed from explicit user evidence.
- Allow confirmed lessons to propose—never silently create—Rulebook changes.

## Phase 1 acceptance criteria

- A signed-in user can begin an entry or exit interview only for a position they own.
- The interview does not ask for trade facts already stored by TradeLens.
- Navigation does not lose answers accidentally.
- Drafts can be resumed, edited, cancelled, or confirmed.
- Nothing is saved as a completed journal before confirmation.
- Open positions do not require exit-review answers.
- Imported positions do not enter reminders unless the user opts in.
- Empty and skipped answers remain explicit; no text is invented.
- Ownership, migration, transition, and isolated-database tests pass.

## Learning path

Useful topics for understanding the current and next milestones:

- Relational data modelling and foreign keys
- State machines and multi-step forms
- Draft versus confirmed records
- Server actions and server-side validation
- Authentication versus authorisation
- Database transactions and ownership-scoped queries
- Schema validation for model output
- Least-privilege, stage-aware AI context and hindsight prevention
- Speech-to-text architecture and temporary-file security

## Engineering record

Every meaningful feature or technical revision is documented in `docs/engineering-change-log.md`. Each entry explains what changed, why that approach was selected, alternatives, data impact, risks, verification, rollback, study topics, and likely viva questions.

For full developer, collaborator, examiner, or Codex onboarding, read `docs/project-comprehensive-report.md` after this file.
