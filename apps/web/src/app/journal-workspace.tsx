"use client";

import { useEffect, useState, useTransition } from "react";
import type { PositionRecord } from "@/domain/trades/position";
import { formatInrFromPaise } from "@/domain/trades/realised-pnl";
import { ConversationLabClient, type ConversationLabPosition } from "./conversation-lab/conversation-lab-client";
import {
  JOURNAL_MAX_ANSWER_LENGTH,
  questionsForStage,
  type JournalAnswer,
  type JournalQuestion,
  type JournalQuestionKey,
  type JournalSessionRecord,
  type JournalStage,
  type SaveJournalSessionInput,
} from "@/domain/journal";

const positionName = (position: PositionRecord) => position.displayName ?? position.symbol;
const money = (paise: number) => formatInrFromPaise(paise);
const resultFor = (position: PositionRecord) => position.netPaise ?? position.reportedPnlPaise;
const positionDate = (position: PositionRecord) => position.entryTimePrecision === "date"
  ? new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }).format(new Date(`${position.openedAtUtc.slice(0, 10)}T00:00:00+05:30`))
  : new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kolkata" }).format(new Date(position.openedAtUtc));

type DraftAnswer = { responseStatus: "unanswered" | "answered" | "skipped"; answerText: string };

function draftFromSession(stage: JournalStage, session: JournalSessionRecord | undefined): Record<JournalQuestionKey, DraftAnswer> {
  const result = {} as Record<JournalQuestionKey, DraftAnswer>;
  for (const question of questionsForStage(stage)) {
    const saved = session?.answers.find((answer) => answer.questionKey === question.key);
    result[question.key] = saved
      ? { responseStatus: saved.responseStatus, answerText: saved.answerText ?? "" }
      : { responseStatus: "unanswered", answerText: "" };
  }
  return result;
}

export function JournalWorkspace({ positions, journals, selected, onSelect, onReview, onSave, onAgentSaved, onDirtyChange }: {
  positions: PositionRecord[];
  journals: JournalSessionRecord[];
  selected: PositionRecord | null;
  onSelect: (position: PositionRecord) => void;
  onReview: (position: PositionRecord) => void;
  onSave: (input: SaveJournalSessionInput) => Promise<{ ok: boolean; message: string }>;
  onAgentSaved: (journal: JournalSessionRecord, position: PositionRecord) => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const active = selected && positions.some((position) => position.id === selected.id) ? selected : positions[0] ?? null;
  const activeSessions = active ? journals.filter((journal) => journal.positionId === active.id) : [];
  const suggestedStage: JournalStage = active?.status === "closed" && activeSessions.some((item) => item.stage === "entry" && item.status === "confirmed") ? "exit" : "entry";
  const suggestedSession = activeSessions.find((item) => item.stage === suggestedStage);
  const [stage, setStage] = useState<JournalStage>(suggestedStage);
  const [mode, setMode] = useState<"summary" | "interview" | "confirm" | "agent">("summary");
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<Record<JournalQuestionKey, DraftAnswer>>(() => draftFromSession(suggestedStage, suggestedSession));
  const [baseline, setBaseline] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [agentDirty, setAgentDirty] = useState(false);
  const [listSearch, setListSearch] = useState("");
  const [isSaving, startSaving] = useTransition();
  const session = activeSessions.find((item) => item.stage === stage);
  const questions = questionsForStage(stage);
  const serialised = JSON.stringify({ stage, step, answers });
  const manualDirty = mode !== "summary" && mode !== "agent" && baseline !== "" && baseline !== serialised;
  const dirty = manualDirty || agentDirty;
  const listQuery = listSearch.trim().toLowerCase();
  const listedPositions = positions.filter((position) => {
    if (!listQuery) return true;
    const journalText = sessionsFor(position.id).flatMap((item) => item.answers.map((answer) => answer.answerText ?? ""));
    return [positionName(position), position.symbol, position.instrument, ...journalText]
      .some((value) => value.toLowerCase().includes(listQuery));
  });
  const activeResult = active ? resultFor(active) : null;

  useEffect(() => {
    onDirtyChange(dirty);
    return () => onDirtyChange(false);
  }, [dirty, onDirtyChange]);

  function sessionsFor(positionId: string) {
    return journals.filter((journal) => journal.positionId === positionId);
  }

  function selectPosition(position: PositionRecord) {
    if (dirty && !window.confirm("Discard the unsaved journal changes?")) return;
    onSelect(position);
  }

  function chooseStage(nextStage: JournalStage) {
    if (!active || nextStage === stage || (nextStage === "exit" && active.status !== "closed")) return;
    if (dirty && !window.confirm("Discard the unsaved journal changes?")) return;
    const nextSession = activeSessions.find((item) => item.stage === nextStage);
    const nextAnswers = draftFromSession(nextStage, nextSession);
    const nextStep = Math.max(0, Math.min(nextSession?.currentStep ?? 0, questionsForStage(nextStage).length - 1));
    setStage(nextStage);
    setAnswers(nextAnswers);
    setStep(nextStep);
    setBaseline(JSON.stringify({ stage: nextStage, step: nextStep, answers: nextAnswers }));
    setMode("summary");
    setAgentDirty(false);
    setMessage("");
    setError("");
  }

  function beginInterview(index = session?.currentStep ?? 0) {
    const nextStep = Math.min(index, questions.length - 1);
    setStep(nextStep);
    setMode("interview");
    setMessage("");
    setError("");
    setBaseline(JSON.stringify({ stage, step: nextStep, answers }));
  }

  function beginAgentInterview() {
    setMode("agent");
    setAgentDirty(false);
    setMessage("");
    setError("");
  }

  function acceptAgentSave(journal: JournalSessionRecord, position: PositionRecord) {
    const nextAnswers = draftFromSession(journal.stage, journal);
    setAnswers(nextAnswers);
    setStep(Math.max(0, Math.min(journal.currentStep, questionsForStage(journal.stage).length - 1)));
    setBaseline(JSON.stringify({ stage: journal.stage, step: journal.currentStep, answers: nextAnswers }));
    setMessage(journal.stage === "entry" ? "AI-assisted entry plan saved to Journal." : "AI-assisted exit review saved to Journal.");
    setAgentDirty(false);
    onAgentSaved(journal, position);
  }

  function updateAnswer(value: string) {
    const key = questions[step].key;
    setAnswers((current) => ({ ...current, [key]: { responseStatus: value.trim() ? "answered" : "unanswered", answerText: value } }));
  }

  function skipQuestion() {
    const key = questions[step].key;
    setAnswers((current) => ({ ...current, [key]: { responseStatus: "skipped", answerText: "" } }));
    if (step < questions.length - 1) setStep(step + 1); else setMode("confirm");
  }

  function nextQuestion() {
    if (answers[questions[step].key].responseStatus === "unanswered") {
      setError("Answer this question or choose Skip.");
      return;
    }
    setError("");
    if (step < questions.length - 1) setStep(step + 1); else setMode("confirm");
  }

  function save(status: "draft" | "confirmed") {
    if (!active) return;
    const savedAnswers: JournalAnswer[] = questions.flatMap((question) => {
      const answer = answers[question.key];
      return answer.responseStatus === "unanswered" ? [] : [{ questionKey: question.key, responseStatus: answer.responseStatus, answerText: answer.responseStatus === "answered" ? answer.answerText : null }];
    });
    if (status === "confirmed" && savedAnswers.length !== questions.length) {
      setError("Answer or skip every question before confirming the journal.");
      return;
    }
    startSaving(async () => {
      const result = await onSave({ positionId: active.id, stage, status, currentStep: status === "confirmed" ? questions.length : step, answers: savedAnswers });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setMessage(result.message);
      setMode("summary");
      setBaseline(JSON.stringify({ stage, step, answers }));
      setError("");
    });
  }

  const answeredCount = questions.filter((question) => answers[question.key]?.responseStatus !== "unanswered").length;
  return <main className="page-canvas journal-page">
    <div className="page-heading calm-heading"><div><p className="section-kicker">Decision journal</p><h1>Journal</h1><p>A guided plan and review linked to the position that produced it.</p></div><span className="quiet-badge">Manual + AI-assisted</span></div>
    <div className="journal-layout">
      <aside className="journal-list"><div className="journal-list-heading"><div><strong>Journal positions</strong><span>{listedPositions.length} of {positions.length}</span></div><label className="journal-list-search"><span className="sr-only">Search journal positions</span><input type="search" value={listSearch} placeholder="Search symbol or journal text" onChange={(event) => setListSearch(event.target.value)} /></label></div><div className="journal-list-items">{positions.length === 0 ? <div className="empty-panel"><strong>No positions yet</strong><p>Record or import a position before starting a journal.</p></div> : listedPositions.length === 0 ? <div className="empty-panel"><strong>No matching positions</strong><p>Try another symbol or phrase from a saved journal.</p></div> : listedPositions.map((position) => {
        const positionSessions = sessionsFor(position.id);
        const entrySession = positionSessions.find((item) => item.stage === "entry");
        const exitSession = positionSessions.find((item) => item.stage === "exit");
        const confirmed = positionSessions.filter((item) => item.status === "confirmed").length;
        const draft = positionSessions.some((item) => item.status === "draft");
        const complete = confirmed === (position.status === "closed" ? 2 : 1);
        return <button className={active?.id === position.id ? "active" : ""} type="button" key={position.id} onClick={() => selectPosition(position)}><span><span className="journal-list-title"><strong>{positionName(position)}</strong><i>{position.instrument === "option" ? "OPT" : "EQ"}</i></span><small>{positionDate(position)} · {position.status}</small><em>Entry {entrySession?.status ?? "not started"} · Exit {position.status === "open" ? "after close" : exitSession?.status ?? "not started"}</em></span><b className={complete ? "complete" : "pending"}>{draft ? "Draft" : complete ? "Complete" : confirmed > 0 ? "In progress" : "Not started"}</b></button>;
      })}</div></aside>
      <section className="journal-editor">{active ? <>
        <div className="journal-entry-header"><div><div className="journal-title-line"><h2>{positionName(active)}</h2><span>{active.instrument === "option" ? "OPT" : "EQ"}</span><span className={`position-status status-${active.status}`}>{active.status}</span></div><p>Journal linked to this {active.source === "groww" ? "Groww-imported" : active.source} position · {active.account} workspace</p></div><div className="journal-header-result"><span>Net realised P&amp;L</span><strong className={activeResult === null ? "muted-result" : activeResult >= 0 ? "positive" : "negative"}>{active.status === "open" ? "Open" : activeResult === null ? "Not available" : money(activeResult)}</strong><button className="secondary-action" type="button" onClick={() => onReview(active)}>Trade details</button></div></div>
        <dl className="journal-facts-bar"><div><dt>Side</dt><dd className="capitalize">{active.direction}</dd></div><div><dt>Quantity</dt><dd>{active.quantity}</dd></div><div><dt>Entry</dt><dd>{money(active.entryPricePaise)}</dd></div><div><dt>Exit</dt><dd>{active.exitPricePaise === null ? "Open" : money(active.exitPricePaise)}</dd></div><div><dt>Opened</dt><dd>{positionDate(active)}</dd></div><div><dt>Charges</dt><dd>{active.chargesPaise === null ? "Not recorded" : money(active.chargesPaise)}</dd></div></dl>
        <div className="journal-stage-tabs" role="tablist" aria-label="Journal stage"><button className={stage === "entry" ? "active" : ""} type="button" role="tab" aria-selected={stage === "entry"} onClick={() => chooseStage("entry")}><span>01</span><div><strong>Entry plan</strong><em>Thesis, expectation and invalidation</em></div><small>{activeSessions.find((item) => item.stage === "entry")?.status ?? "Not started"}</small></button><button className={stage === "exit" ? "active" : ""} type="button" role="tab" aria-selected={stage === "exit"} disabled={active.status === "open"} onClick={() => chooseStage("exit")}><span>02</span><div><strong>Exit review</strong><em>Execution audit and learning</em></div><small>{active.status === "open" ? "Available after close" : activeSessions.find((item) => item.stage === "exit")?.status ?? "Not started"}</small></button></div>
        {message && <div className="success-strip" role="status"><span aria-hidden="true">✓</span>{message}</div>}
        {error && <div className="form-error journal-error" role="alert"><strong>Journal not saved</strong><span>{error}</span></div>}
        {mode === "agent" ? <ConversationLabClient
          key={`${active.id}:${stage}:${session?.updatedAtUtc ?? "new"}`}
          positions={[{ id: active.id, label: `${positionName(active)} · ${active.direction} · ${active.status}`, status: active.status, account: active.account } satisfies ConversationLabPosition]}
          initialJournals={activeSessions}
          embedded
          initialPositionId={active.id}
          initialStage={stage}
          onJournalSaved={acceptAgentSave}
          onStageChange={chooseStage}
          onDirtyChange={setAgentDirty}
          onExit={() => { setAgentDirty(false); setMode("summary"); }}
        /> : mode === "summary" ? <JournalSummary questions={questions} answers={answers} session={session} onBegin={beginInterview} onBeginAgent={beginAgentInterview} /> : mode === "interview" ? <section className="journal-interview"><div className="interview-progress"><span>Question {step + 1} of {questions.length}</span><progress value={step + 1} max={questions.length} /><strong>{answeredCount} answered or skipped</strong></div><div className="interview-question"><p className="section-kicker">{stage === "entry" ? "Entry plan" : "Exit review"}</p><h3>{questions[step].prompt}</h3><p>{questions[step].helper}</p><textarea autoFocus rows={7} maxLength={JOURNAL_MAX_ANSWER_LENGTH} placeholder={questions[step].placeholder} value={answers[questions[step].key].answerText} onChange={(event) => updateAnswer(event.target.value)} /><div className="answer-meta"><span>{answers[questions[step].key].responseStatus === "skipped" ? "Skipped" : `${answers[questions[step].key].answerText.length} / ${JOURNAL_MAX_ANSWER_LENGTH}`}</span>{answers[questions[step].key].responseStatus === "skipped" && <button type="button" onClick={() => updateAnswer("")}>Answer instead</button>}</div></div><div className="interview-actions"><button className="secondary-action" type="button" disabled={step === 0} onClick={() => setStep(step - 1)}>Back</button><button className="secondary-action" type="button" onClick={skipQuestion}>Skip</button>{session?.status !== "confirmed" && <button className="secondary-action" type="button" disabled={isSaving} onClick={() => save("draft")}>{isSaving ? "Saving…" : "Save draft"}</button>}<button className="primary-action" type="button" onClick={nextQuestion}>{step === questions.length - 1 ? "Review answers" : "Next"}</button></div></section> : <section className="journal-confirm"><div className="confirm-heading"><p className="section-kicker">Confirmation</p><h3>Review before saving</h3><p>Edit any answer or return to its question. Nothing is confirmed until you press Confirm journal.</p></div><div className="confirm-answer-list">{questions.map((question, index) => <article key={question.key}><div><span>{String(index + 1).padStart(2, "0")}</span><strong>{question.prompt}</strong><button type="button" onClick={() => beginInterview(index)}>Edit</button></div><p className={answers[question.key].responseStatus === "skipped" ? "skipped-answer" : ""}>{answers[question.key].responseStatus === "skipped" ? "Skipped deliberately" : answers[question.key].answerText || "No answer yet"}</p></article>)}</div><div className="interview-actions"><button className="secondary-action" type="button" onClick={() => setMode("interview")}>Back</button>{session?.status !== "confirmed" && <button className="secondary-action" type="button" disabled={isSaving} onClick={() => save("draft")}>{isSaving ? "Saving…" : "Save draft"}</button>}<button className="primary-action" type="button" disabled={isSaving || answeredCount !== questions.length} onClick={() => save("confirmed")}>{isSaving ? "Confirming…" : "Confirm journal"}</button></div></section>}
        <section className="linked-rulebook-placeholder"><div><p className="section-kicker">Linked Rulebook</p><h3>No rule assessment yet</h3><p>When the Rulebook milestone is implemented, this area will show which user-defined rules applied and whether confirmed journal evidence marked them followed, violated, or unassessed.</p></div><span>Future integration</span></section>
      </> : <div className="empty-panel large"><strong>Select a position</strong><p>Choose a position to start or resume its guided journal.</p></div>}</section>
    </div>
  </main>;
}

function JournalSummary({ questions, answers, session, onBegin, onBeginAgent }: { questions: readonly JournalQuestion[]; answers: Record<JournalQuestionKey, DraftAnswer>; session: JournalSessionRecord | undefined; onBegin: (index?: number) => void; onBeginAgent: () => void }) {
  return <section className="journal-summary"><div className="journal-summary-heading"><div><p className="section-kicker">{session?.status === "confirmed" ? "Confirmed evidence" : session?.status === "draft" ? "Saved draft" : "Current stage"}</p><h3>{session?.status === "confirmed" ? "Structured journal evidence" : session?.status === "draft" ? "Continue this journal" : "Choose how to capture this stage"}</h3><p>{session?.status === "confirmed" ? "These answers are saved against this position and can be revised deliberately." : "Speak or type one natural description with AI assistance, or answer each approved question manually."}</p></div><div className="journal-summary-actions"><button className="secondary-action" type="button" onClick={() => onBegin()}>{session?.status === "confirmed" ? "Edit manually" : session?.status === "draft" ? "Continue manually" : "Fill manually"}</button><button className="primary-action journal-ai-action" type="button" onClick={onBeginAgent}>{session?.status === "confirmed" ? "Revise with AI" : "Describe with AI"}</button></div></div><dl className="journal-answer-preview">{questions.map((question, index) => <div key={question.key}><dt><span>{String(index + 1).padStart(2, "0")}</span>{question.prompt}</dt><dd className={answers[question.key].responseStatus === "skipped" ? "skipped-answer" : ""}>{answers[question.key].responseStatus === "skipped" ? "Skipped deliberately" : answers[question.key].answerText || "Not answered yet"}</dd></div>)}</dl></section>;
}
