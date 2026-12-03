"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import type { JournalAgentContext } from "@/domain/journal-agent-context";
import type { PositionRecord } from "@/domain/trades/position";
import { shouldAutoSpeakPrompt } from "@/domain/voice-turn";
import {
  JOURNAL_BROAD_PROMPTS,
  JOURNAL_CONVERSATION_MAX_CLARIFICATIONS,
  createEmptyJournalConversation,
  isJournalSlotResolved,
  journalConversationReadyForReview,
  nextUnresolvedJournalQuestion,
  nextUnresolvedJournalSlot,
  slotDefinitionsForStage,
  type JournalConversationSnapshot,
  type JournalEvidenceSource,
} from "@/domain/journal-conversation";
import {
  questionsForStage,
  type JournalQuestionKey,
  type JournalSessionRecord,
  type JournalStage,
} from "@/domain/journal";
import { extractConversationTurn, saveConfirmedConversation } from "./actions";
import { VoiceControls } from "./voice/voice-controls";
import { usePushToTalkTransport } from "./voice/use-push-to-talk-transport";

export type ConversationLabPosition = {
  id: string;
  label: string;
  status: "open" | "closed";
  account: "actual" | "simulation";
};

export type ConversationLabClientProps = {
  positions: ConversationLabPosition[];
  initialJournals: JournalSessionRecord[];
  embedded?: boolean;
  initialPositionId?: string;
  initialStage?: JournalStage;
  onJournalSaved?: (journal: JournalSessionRecord, position: PositionRecord) => void;
  onStageChange?: (stage: JournalStage) => void;
  onDirtyChange?: (dirty: boolean) => void;
  onExit?: () => void;
};

type ConversationLabPhase = "interview" | "review" | "confirmed";
type ReviewValues = Partial<Record<JournalQuestionKey, string>>;

const reviewValuesFor = (snapshot: JournalConversationSnapshot): ReviewValues =>
  Object.fromEntries(snapshot.slots.map((slot) => [slot.questionKey, slot.value ?? ""])) as ReviewValues;

const sessionFor = (journals: JournalSessionRecord[], positionId: string, stage: JournalStage) =>
  journals.find((journal) => journal.positionId === positionId && journal.stage === stage);

const stageForPosition = (position: ConversationLabPosition | null, journals: JournalSessionRecord[]): JournalStage => {
  if (!position || position.status !== "closed") return "entry";
  const entry = sessionFor(journals, position.id, "entry");
  const exit = sessionFor(journals, position.id, "exit");
  return entry?.status === "confirmed" && exit?.status !== "confirmed" ? "exit" : "entry";
};

const conversationFromSession = (stage: JournalStage, session?: JournalSessionRecord): JournalConversationSnapshot => {
  const empty = createEmptyJournalConversation(stage);
  if (!session) return empty;
  return {
    ...empty,
    slots: empty.slots.map((slot) => {
      const saved = session.answers.find((answer) => answer.questionKey === slot.questionKey);
      if (!saved) return slot;
      return saved.responseStatus === "skipped"
        ? { ...slot, state: "skipped" as const }
        : { ...slot, state: "complete" as const, value: saved.answerText };
    }),
  };
};

const formatPaise = (value: number | null): string => value === null
  ? "Unknown"
  : new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(value / 100);

function AgentContextPanel({ context }: { context: JournalAgentContext }) {
  const invalidation = context.currentJournalEvidence.find((item) => item.questionKey === "invalidation_action")?.value ?? null;
  const outcome = context.financialOutcome?.netPnlPaise ?? context.financialOutcome?.brokerReportedPnlPaise ?? null;
  const outcomeLabel = context.financialOutcome?.netPnlPaise !== null && context.financialOutcome?.netPnlPaise !== undefined
    ? "Calculated net P&L"
    : context.financialOutcome?.brokerReportedPnlPaise !== null && context.financialOutcome?.brokerReportedPnlPaise !== undefined
      ? "Broker-reported P&L"
      : "Outcome";
  const optionContract = context.instrument.kind === "option"
    ? [context.instrument.underlying, context.instrument.expiry, context.instrument.strikePaise === null ? null : formatPaise(context.instrument.strikePaise), context.instrument.optionType?.toUpperCase()].filter(Boolean).join(" · ")
    : null;

  return (
    <section className="conversation-lab-card conversation-context-card">
      <div className="conversation-context-heading">
        <div><p className="eyebrow">WHAT THE AGENT KNEW</p><h2>{context.instrument.displayName ?? context.instrument.symbol}</h2></div>
        <span>{context.schemaVersion}</span>
      </div>
      <div className="conversation-context-grid">
        <article><small>Instrument</small><strong>{context.instrument.kind === "option" ? optionContract : `${context.instrument.symbol} · ${context.instrument.exchange}`}</strong><p>{context.position.direction} · {context.position.quantity.toLocaleString("en-IN")} · {context.position.status} · {context.position.account}</p></article>
        <article><small>Entry execution</small><strong>{formatPaise(context.entryExecution.pricePaise)}</strong><p>{context.entryExecution.executedAtUtc} · {context.entryExecution.timePrecision === "date" ? "date only" : "time recorded"}</p></article>
        <article><small>Exit and outcome</small><strong>{context.stage === "entry" ? "Withheld during entry planning" : `${formatPaise(context.exitExecution?.pricePaise ?? null)} exit`}</strong><p>{context.stage === "entry" ? "Prevents hindsight from influencing the original plan." : `${outcomeLabel}: ${formatPaise(outcome)} / Charges: ${formatPaise(context.financialOutcome?.chargesPaise ?? null)}`}</p></article>
        <article><small>Trader plan</small><strong>{invalidation ? "Explicit invalidation or exit evidence" : "No numeric stop inferred"}</strong><p>{invalidation ?? "A stop loss is included only when the trader explicitly states it."}</p></article>
        {context.stage === "exit" ? <article><small>Original entry plan</small><strong>{context.confirmedEntryPlan ? `${context.confirmedEntryPlan.answers.length} confirmed answers` : "Not available"}</strong><p>{context.confirmedEntryPlan ? "Loaded from the confirmed Phase 1 entry journal." : "The agent will not invent the missing original plan."}</p></article> : null}
        <article><small>Data boundaries</small><strong>{context.dataQuality.unknownFields.length} unknown fields preserved</strong><p>No live price, news, other positions, inferred stop loss, or broker source-file details.</p></article>
      </div>
    </section>
  );
}

export function ConversationLabClient({ positions, initialJournals, embedded = false, initialPositionId, initialStage, onJournalSaved, onStageChange, onDirtyChange, onExit }: ConversationLabClientProps) {
  const firstPosition = positions.find((position) => position.id === initialPositionId) ?? positions[0] ?? null;
  const firstStage = initialStage ?? stageForPosition(firstPosition, initialJournals);
  const firstSession = firstPosition ? sessionFor(initialJournals, firstPosition.id, firstStage) : undefined;
  const firstConversation = conversationFromSession(firstStage, firstSession);
  const [positionId, setPositionId] = useState(firstPosition?.id ?? "");
  const selected = positions.find((position) => position.id === positionId) ?? null;
  const [stage, setStage] = useState<JournalStage>(firstStage);
  const [conversation, setConversation] = useState<JournalConversationSnapshot>(firstConversation);
  const [prompt, setPrompt] = useState(JOURNAL_BROAD_PROMPTS[firstStage]);
  const [traderResponse, setTraderResponse] = useState("");
  const [responseSource, setResponseSource] = useState<JournalEvidenceSource>("typed");
  const [error, setError] = useState("");
  const [readyForReview, setReadyForReview] = useState(journalConversationReadyForReview(firstConversation));
  const [phase, setPhase] = useState<ConversationLabPhase>(firstSession?.status === "confirmed" && !embedded ? "confirmed" : "interview");
  const [reviewValues, setReviewValues] = useState<ReviewValues>(() => reviewValuesFor(firstConversation));
  const [reviewError, setReviewError] = useState("");
  const [agentContext, setAgentContext] = useState<JournalAgentContext | null>(null);
  const [savedSessions, setSavedSessions] = useState(initialJournals);
  const [savedJournal, setSavedJournal] = useState<JournalSessionRecord | null>(firstSession?.status === "confirmed" ? firstSession : null);
  const [saveError, setSaveError] = useState("");
  const [saveMessage, setSaveMessage] = useState(firstSession?.status === "confirmed" ? "This confirmed journal was loaded from the database." : "");
  const [clarificationLimitReached, setClarificationLimitReached] = useState(false);
  const [hasUnsavedWork, setHasUnsavedWork] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [isSaving, startSaving] = useTransition();
  const voice = usePushToTalkTransport({
    positionId,
    stage,
    onTranscript: ({ text }) => {
      const existing = traderResponse.trim();
      setTraderResponse(existing ? `${existing}\n${text}` : text);
      setResponseSource(existing ? "user_correction" : "voice_transcript");
      setHasUnsavedWork(true);
    },
  });
  const speakRef = useRef(voice.speak);

  useEffect(() => {
    speakRef.current = voice.speak;
  }, [voice.speak]);

  useEffect(() => {
    if (!shouldAutoSpeakPrompt({
      enabled: voice.automaticPlaybackEnabled,
      interviewActive: phase === "interview",
      readyForReview,
      busy: voice.isBusy,
      prompt,
      lastSpeechAttemptText: voice.lastSpeechAttemptText,
    })) return;
    void speakRef.current(prompt);
  }, [phase, prompt, readyForReview, voice.automaticPlaybackEnabled, voice.isBusy, voice.lastSpeechAttemptText]);

  useEffect(() => {
    onDirtyChange?.(hasUnsavedWork || Boolean(traderResponse.trim()));
    return () => onDirtyChange?.(false);
  }, [hasUnsavedWork, onDirtyChange, traderResponse]);

  const definitions = useMemo(() => slotDefinitionsForStage(stage), [stage]);
  const questions = useMemo(() => new Map(questionsForStage(stage).map((question) => [question.key, question])), [stage]);
  const requiredCount = definitions.filter((definition) => definition.required).length;
  const resolvedRequiredCount = definitions.filter((definition) => {
    if (!definition.required) return false;
    const slot = conversation.slots.find((candidate) => candidate.questionKey === definition.questionKey);
    return slot ? isJournalSlotResolved(slot, definition) : false;
  }).length;

  const reset = (nextStage = stage, nextPositionId = positionId, loadSaved = true) => {
    voice.reset();
    const existing = loadSaved ? sessionFor(savedSessions, nextPositionId, nextStage) : undefined;
    const nextConversation = conversationFromSession(nextStage, existing);
    setStage(nextStage);
    setPositionId(nextPositionId);
    setConversation(nextConversation);
    setPrompt(JOURNAL_BROAD_PROMPTS[nextStage]);
    setTraderResponse("");
    setResponseSource("typed");
    setError("");
    setReadyForReview(journalConversationReadyForReview(nextConversation));
    setPhase(existing?.status === "confirmed" ? "confirmed" : "interview");
    setReviewValues(reviewValuesFor(nextConversation));
    setReviewError("");
    setAgentContext(null);
    setSavedJournal(existing?.status === "confirmed" ? existing : null);
    setSaveError("");
    setSaveMessage(existing?.status === "confirmed" ? "This confirmed journal was loaded from the database." : "");
    setClarificationLimitReached(false);
    setHasUnsavedWork(false);
  };

  const submit = () => {
    setError("");
    startTransition(async () => {
      const result = await extractConversationTurn({ positionId, stage, traderResponse, conversation, evidenceSource: responseSource });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setConversation(result.conversation);
      setAgentContext(result.context);
      setPrompt(result.nextPrompt ?? (result.clarificationLimitReached
        ? "Clarification limit reached for this topic. Give one final direct answer or skip it to continue."
        : "All required fields are resolved. Review the extracted evidence below; nothing has been saved."));
      setReadyForReview(result.readyForReview);
      setClarificationLimitReached(result.clarificationLimitReached);
      setTraderResponse("");
      setResponseSource("typed");
      voice.clearMessage();
      setHasUnsavedWork(true);
      if (result.readyForReview) {
        setReviewValues(reviewValuesFor(result.conversation));
        setReviewError("");
        setPhase("review");
      }
    });
  };

  const skipCurrentTopic = () => {
    const unresolved = nextUnresolvedJournalSlot(conversation);
    if (!unresolved) return;
    const updated: JournalConversationSnapshot = {
      ...conversation,
      slots: conversation.slots.map((slot) => slot.questionKey === unresolved.questionKey
        ? { ...slot, state: "skipped" as const, value: null }
        : slot),
    };
    const ready = journalConversationReadyForReview(updated);
    setConversation(updated);
    setHasUnsavedWork(true);
    setReadyForReview(ready);
    setClarificationLimitReached(false);
    setTraderResponse("");
    setResponseSource("typed");
    voice.clearMessage();
    if (ready) {
      setReviewValues(reviewValuesFor(updated));
      setReviewError("");
      setPhase("review");
      return;
    }
    setPrompt(nextUnresolvedJournalQuestion(updated)?.prompt ?? JOURNAL_BROAD_PROMPTS[stage]);
  };

  const beginReview = () => {
    if (!readyForReview) return;
    setReviewValues(reviewValuesFor(conversation));
    setReviewError("");
    setPhase("review");
  };

  const confirmReview = () => {
    const missingRequired = definitions.find((definition) => {
      if (!definition.required) return false;
      const slot = conversation.slots.find((candidate) => candidate.questionKey === definition.questionKey);
      const editedValue = reviewValues[definition.questionKey]?.trim() ?? "";
      return !editedValue && slot?.state !== "skipped";
    });
    if (missingRequired) {
      setReviewError("Required answers cannot be empty. Add an answer or return to the conversation and explicitly skip that topic.");
      return;
    }

    const correctionId = `review-${crypto.randomUUID()}`;
    const corrected: JournalConversationSnapshot = {
      ...conversation,
      slots: conversation.slots.map((slot) => {
        const definition = definitions.find((candidate) => candidate.questionKey === slot.questionKey);
        const editedValue = reviewValues[slot.questionKey]?.trim() ?? "";
        if (!editedValue) {
          if (slot.state === "skipped" || slot.state === "explicit_none") return slot;
          return definition?.required ? slot : { ...slot, state: "skipped" as const, value: null };
        }
        if (editedValue === slot.value && slot.state !== "partial") return slot;
        if (editedValue === slot.value) return { ...slot, state: "complete" as const };
        return {
          ...slot,
          state: "complete" as const,
          value: editedValue,
          evidence: [
            ...slot.evidence,
            {
              turnId: correctionId,
              source: "user_correction" as const,
              excerpt: editedValue.slice(0, 1_000),
            },
          ],
        };
      }),
    };
    setConversation(corrected);
    setHasUnsavedWork(true);
    setReviewError("");
    setSavedJournal(null);
    setSaveError("");
    setSaveMessage("");
    setPhase("confirmed");
  };

  const saveConfirmed = () => {
    setSaveError("");
    startSaving(async () => {
      const result = await saveConfirmedConversation({ positionId, stage, conversation });
      if (!result.ok) {
        setSaveError(result.error);
        return;
      }
      setSavedSessions((current) => [result.journal, ...current.filter((item) => !(item.positionId === result.journal.positionId && item.stage === result.journal.stage))]);
      setSavedJournal(result.journal);
      setSaveMessage(result.message);
      setHasUnsavedWork(false);
      onJournalSaved?.(result.journal, result.position);
      if (embedded) onExit?.();
    });
  };

  const changePosition = (nextPositionId: string) => {
    const nextPosition = positions.find((position) => position.id === nextPositionId);
    reset(stageForPosition(nextPosition ?? null, savedSessions), nextPositionId);
  };

  if (!positions.length) {
    return <main className={embedded ? "conversation-embedded" : "conversation-lab-shell"}><section className="conversation-lab-card"><h1>Conversation Lab</h1><p>Record or import a position before testing the journal extractor.</p></section></main>;
  }

  return (
    <main className={embedded ? "conversation-embedded" : "conversation-lab-shell"}>
      {!embedded ? <header className="conversation-lab-header">
        <div><Link href="/">TL&nbsp; TradeLens</Link><span>Text and voice capture experiment</span></div>
        <Link href="/">Return to workspace</Link>
      </header> : null}

      {!embedded ? <section className="conversation-lab-intro">
        <p className="eyebrow">AZURE CONVERSATION LAB</p>
        <h1>Describe the trade once. Fill only what the evidence supports.</h1>
        <p>This authenticated lab transcribes a bounded voice answer or accepts typed evidence, then sends the editable text to the server-side Azure extractor. It saves only after review, confirmation, and a separate explicit save.</p>
      </section> : (
        <section className="journal-summary-heading conversation-integrated-heading">
          <div><p className="eyebrow">AI-ASSISTED {stage === "entry" ? "ENTRY PLAN" : "EXIT REVIEW"}</p><h3>Describe the trade naturally</h3><p>TradeLens will structure only what your words support, then ask about unresolved required evidence.</p></div>
          <button type="button" className="secondary-action" disabled={voice.isBusy} onClick={onExit}>Back to journal summary</button>
        </section>
      )}

      {!embedded ? <section className="conversation-lab-card conversation-lab-controls">
        <label>
          Position
          <select value={positionId} disabled={phase !== "interview" || voice.isBusy} onChange={(event) => changePosition(event.target.value)}>
            {positions.map((position) => <option key={position.id} value={position.id}>{position.label} · {position.account}</option>)}
          </select>
        </label>
        <div className="conversation-stage-control" aria-label="Journal stage">
          <button type="button" className={stage === "entry" ? "active" : ""} disabled={phase !== "interview" || voice.isBusy} onClick={() => reset("entry")}>Entry plan</button>
          <button type="button" className={stage === "exit" ? "active" : ""} disabled={selected?.status !== "closed" || phase !== "interview" || voice.isBusy} onClick={() => reset("exit")}>Exit review</button>
        </div>
        <button type="button" className="quiet-button" disabled={voice.isBusy} onClick={() => reset(stage, positionId, false)}>Reset conversation</button>
      </section> : null}

      {agentContext ? <AgentContextPanel context={agentContext} /> : (
        <section className="conversation-lab-card conversation-context-empty">
          <p className="eyebrow">AGENT CONTEXT</p>
          <p>TradeLens will build and display the bounded, stage-aware context with the first extraction. Nothing from other positions is included.</p>
        </section>
      )}

      {phase === "interview" ? (
        <>
          <section className="conversation-lab-grid">
            <div className="conversation-lab-card conversation-turn-card">
              <p className="eyebrow">CURRENT PROMPT</p>
              <h2>{prompt}</h2>
              <VoiceControls transport={voice} disabled={isPending || !positionId} prompt={prompt} />
              <textarea
                value={traderResponse}
                disabled={voice.isBusy || isPending}
                onChange={(event) => {
                  setTraderResponse(event.target.value);
                  if (responseSource === "voice_transcript") setResponseSource("user_correction");
                }}
                maxLength={4_000}
                placeholder="Type naturally, or record an answer above. One response can cover several fields."
              />
              {voice.message ? <p className="conversation-voice-message" role="status">{voice.message}</p> : null}
              {voice.error ? <p className="conversation-lab-error" role="alert">{voice.error}</p> : null}
              {error ? <p className="conversation-lab-error" role="alert">{error}</p> : null}
              {clarificationLimitReached ? <p className="conversation-clarification-limit" role="status">Three clarifications have been used for this topic. Keep the supported partial evidence and skip it, or type a final direct answer; TradeLens will not ask another clarification.</p> : null}
              <div className="conversation-turn-footer">
                <span>{traderResponse.length.toLocaleString("en-IN")} / 4,000 · Nothing is saved</span>
                {nextUnresolvedJournalSlot(conversation) ? <button type="button" className="quiet-button" disabled={isPending} onClick={skipCurrentTopic}>Skip current topic</button> : null}
                <button type="button" className="primary-button" disabled={isPending || voice.isBusy || !traderResponse.trim() || !positionId} onClick={submit}>{isPending ? "Extracting…" : "Extract with Azure"}</button>
              </div>
            </div>

            <aside className="conversation-lab-card conversation-progress">
              <p className="eyebrow">REQUIRED EVIDENCE</p>
              <strong>{resolvedRequiredCount} of {requiredCount}</strong>
              <p>{readyForReview ? "Required fields are resolved. Optional context can remain empty." : "TradeLens will ask only about the next unresolved required field."}</p>
              {readyForReview ? <button type="button" className="primary-button conversation-review-cta" onClick={beginReview}>Review extracted draft</button> : null}
            </aside>
          </section>

          <section className="conversation-slot-grid">
            {conversation.slots.map((slot) => {
              const question = questions.get(slot.questionKey);
              const definition = definitions.find((item) => item.questionKey === slot.questionKey);
              return (
                <article key={slot.questionKey} className={`conversation-slot-card state-${slot.state}`}>
                  <header><span>{slot.state.replace("_", " ")}</span>{definition?.required ? <b>Required</b> : <b>Optional</b>}</header>
                  <h3>{question?.prompt}</h3>
                  <p>{slot.value ?? (slot.state === "explicit_none" ? "No relevant event or broader condition stated." : "No supported evidence yet.")}</p>
                  {slot.evidence.length ? <small>Evidence: <q>{slot.evidence.at(-1)?.excerpt}</q></small> : null}
                  {slot.clarifications.length ? <small>Clarifications used: {slot.clarifications.length} of {JOURNAL_CONVERSATION_MAX_CLARIFICATIONS}</small> : null}
                </article>
              );
            })}
          </section>
        </>
      ) : null}

      {phase === "review" ? (
        <section className="conversation-lab-card conversation-review-card">
          <div className="conversation-review-heading">
            <div>
              <p className="eyebrow">REVIEW BEFORE CONFIRMING</p>
              <h2>Edit the structured draft</h2>
              <p>Correct wording where needed. This review confirms the draft in memory; the next screen requires a separate explicit save to Journal.</p>
            </div>
            <span>{stage === "entry" ? "Entry plan" : "Exit review"}</span>
          </div>
          <div className="conversation-review-grid">
            {conversation.slots.map((slot) => {
              const question = questions.get(slot.questionKey);
              const definition = definitions.find((item) => item.questionKey === slot.questionKey);
              return (
                <label key={slot.questionKey} className="conversation-review-field">
                  <span>{question?.prompt}<b>{definition?.required ? "Required" : "Optional"}</b></span>
                  <textarea
                    value={reviewValues[slot.questionKey] ?? ""}
                    maxLength={2_000}
                    placeholder={slot.state === "skipped" ? "This topic was explicitly skipped. Type here to restore it." : definition?.required ? "Required answer" : "Optional context may stay empty."}
                    onChange={(event) => { setReviewValues((current) => ({ ...current, [slot.questionKey]: event.target.value })); setHasUnsavedWork(true); }}
                  />
                  <small>{slot.state === "explicit_none" ? "The trader explicitly stated that no relevant event or condition applies." : `${(reviewValues[slot.questionKey] ?? "").length.toLocaleString("en-IN")} / 2,000`}</small>
                </label>
              );
            })}
          </div>
          {reviewError ? <p className="conversation-lab-error" role="alert">{reviewError}</p> : null}
          <div className="conversation-review-actions">
            <button type="button" className="quiet-button" onClick={() => setPhase("interview")}>Back to conversation</button>
            <button type="button" className="primary-button" onClick={confirmReview}>Confirm reviewed draft</button>
          </div>
        </section>
      ) : null}

      {phase === "confirmed" ? (
        <>
          <section className="conversation-lab-card conversation-confirmed-card" aria-live="polite">
            <p className="eyebrow">{savedJournal ? "SAVED TO JOURNAL" : "REVIEWED AND READY TO SAVE"}</p>
            <h2>{savedJournal ? `${stage === "entry" ? "Entry plan" : "Exit review"} saved for this trade.` : "The structured draft is confirmed, but not saved yet."}</h2>
            <p>{savedJournal ? "This confirmed journal is stored against the selected position and will remain available after refresh." : "Press Save confirmed journal to cross the persistence boundary. Until then, refreshing or resetting discards this draft."}</p>
            {saveMessage ? <p className="conversation-save-message" role="status">{saveMessage}</p> : null}
            {saveError ? <p className="conversation-lab-error" role="alert">{saveError}</p> : null}
            <div className="conversation-review-actions">
              <button type="button" className="quiet-button" onClick={() => setPhase("review")}>Edit confirmed draft</button>
              {!savedJournal ? <button type="button" className="primary-button" disabled={isSaving} onClick={saveConfirmed}>{isSaving ? "Saving journal..." : "Save confirmed journal"}</button> : null}
              {savedJournal && stage === "entry" && selected?.status === "closed" ? <button type="button" className="primary-button" onClick={() => embedded && onStageChange ? onStageChange("exit") : reset("exit", positionId, false)}>Start AI-assisted exit review for this trade</button> : null}
              {savedJournal ? <button type="button" className="quiet-button" onClick={() => reset(stage, positionId, false)}>Start a fresh {stage === "entry" ? "entry" : "exit"} conversation</button> : null}
            </div>
          </section>
          <section className="conversation-slot-grid conversation-confirmed-summary">
            {conversation.slots.map((slot) => {
              const question = questions.get(slot.questionKey);
              const definition = definitions.find((item) => item.questionKey === slot.questionKey);
              return (
                <article key={slot.questionKey} className={`conversation-slot-card state-${slot.state}`}>
                  <header><span>{slot.state.replace("_", " ")}</span>{definition?.required ? <b>Required</b> : <b>Optional</b>}</header>
                  <h3>{question?.prompt}</h3>
                  <p>{slot.value ?? (slot.state === "explicit_none" ? "No relevant event or broader condition stated." : "Skipped by the trader.")}</p>
                </article>
              );
            })}
          </section>
        </>
      ) : null}
    </main>
  );
}
