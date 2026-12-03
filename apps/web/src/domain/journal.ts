export const JOURNAL_QUESTION_VERSION = "journal-v1";
export const JOURNAL_MAX_ANSWER_LENGTH = 2_000;

export type JournalStage = "entry" | "exit";
export type JournalSessionStatus = "draft" | "confirmed";
export type JournalResponseStatus = "answered" | "skipped";

export type JournalQuestionKey =
  | "entry_reason_trigger"
  | "time_horizon"
  | "expected_scenario"
  | "invalidation_action"
  | "market_context"
  | "outcome"
  | "plan_adherence"
  | "changes_response"
  | "lesson_next_action";

export type JournalQuestion = {
  key: JournalQuestionKey;
  prompt: string;
  helper: string;
  placeholder: string;
  optional?: boolean;
};

export const ENTRY_JOURNAL_QUESTIONS: readonly JournalQuestion[] = [
  {
    key: "entry_reason_trigger",
    prompt: "What made you enter this trade?",
    helper: "Briefly mention both the trade idea and the specific trigger.",
    placeholder: "Example: The broader trend was positive and price reclaimed the opening range with volume.",
  },
  {
    key: "time_horizon",
    prompt: "What is the intended time horizon for this trade?",
    helper: "State the period you expect to hold or reassess the idea.",
    placeholder: "Example: Intraday, until the final hour; reassess if momentum fades earlier.",
  },
  {
    key: "expected_scenario",
    prompt: "What do you expect to happen within that time horizon?",
    helper: "Describe the market behaviour you expect, not a guaranteed outcome.",
    placeholder: "Example: I expect continuation above the breakout level and acceptance near the next resistance.",
  },
  {
    key: "invalidation_action",
    prompt: "What would prove the idea wrong, and what action will you take?",
    helper: "Record an observable invalidation condition and the planned response.",
    placeholder: "Example: A sustained move below the breakout level invalidates the idea; I will exit rather than average down.",
  },
  {
    key: "market_context",
    prompt: "Is any scheduled event or broader market condition affecting this trade?",
    helper: "Optional. You can answer No or skip this question.",
    placeholder: "Example: Weekly expiry and a central-bank announcement may increase volatility.",
    optional: true,
  },
] as const;

export const EXIT_JOURNAL_QUESTIONS: readonly JournalQuestion[] = [
  {
    key: "outcome",
    prompt: "What actually happened after you entered?",
    helper: "Describe the sequence in your own words; TradeLens already knows the prices and P&L.",
    placeholder: "Example: Price moved as expected initially, then reversed after failing to hold the breakout.",
  },
  {
    key: "plan_adherence",
    prompt: "Did you follow your original plan?",
    helper: "Explain whether it was followed, partly followed, or not followed.",
    placeholder: "Example: Partly followed—I respected the invalidation but exited later than planned.",
  },
  {
    key: "changes_response",
    prompt: "What changed during the trade, and how did you respond?",
    helper: "Focus on new information and the decision it caused.",
    placeholder: "Example: Volume weakened near resistance, so I reduced the position before the final exit.",
  },
  {
    key: "lesson_next_action",
    prompt: "What is the main lesson, and what should you repeat or avoid next time?",
    helper: "Keep the learning specific enough to use in a future review.",
    placeholder: "Example: Repeat waiting for confirmation; avoid moving the invalidation level after entry.",
  },
] as const;

export const questionsForStage = (stage: JournalStage): readonly JournalQuestion[] => stage === "entry" ? ENTRY_JOURNAL_QUESTIONS : EXIT_JOURNAL_QUESTIONS;

export type JournalAnswer = {
  questionKey: JournalQuestionKey;
  responseStatus: JournalResponseStatus;
  answerText: string | null;
};

export type JournalSessionRecord = {
  id: string;
  positionId: string;
  stage: JournalStage;
  status: JournalSessionStatus;
  questionVersion: string;
  currentStep: number;
  answers: JournalAnswer[];
  createdAtUtc: string;
  updatedAtUtc: string;
  confirmedAtUtc: string | null;
};

export type SaveJournalSessionInput = {
  positionId: string;
  stage: JournalStage;
  status: JournalSessionStatus;
  currentStep: number;
  answers: JournalAnswer[];
};

export class JournalValidationError extends Error {}

export function validateJournalSessionInput(input: SaveJournalSessionInput): SaveJournalSessionInput {
  if (!input || typeof input !== "object") throw new JournalValidationError("The journal draft is invalid.");
  if (typeof input.positionId !== "string" || input.positionId.length < 1 || input.positionId.length > 200) throw new JournalValidationError("The selected position is invalid.");
  if (input.stage !== "entry" && input.stage !== "exit") throw new JournalValidationError("The journal stage is invalid.");
  if (input.status !== "draft" && input.status !== "confirmed") throw new JournalValidationError("The journal status is invalid.");
  const questions = questionsForStage(input.stage);
  if (!Number.isInteger(input.currentStep) || input.currentStep < 0 || input.currentStep > questions.length) throw new JournalValidationError("The interview step is invalid.");
  if (!Array.isArray(input.answers) || input.answers.length > questions.length) throw new JournalValidationError("The journal answers are invalid.");
  const allowed = new Set(questions.map((question) => question.key));
  const seen = new Set<JournalQuestionKey>();
  const answers = input.answers.map((answer) => {
    if (!answer || !allowed.has(answer.questionKey) || seen.has(answer.questionKey)) throw new JournalValidationError("The journal contains an invalid or repeated answer.");
    seen.add(answer.questionKey);
    if (answer.responseStatus !== "answered" && answer.responseStatus !== "skipped") throw new JournalValidationError("The journal answer state is invalid.");
    const answerText = typeof answer.answerText === "string" ? answer.answerText.trim() : "";
    if (answerText.length > JOURNAL_MAX_ANSWER_LENGTH) throw new JournalValidationError(`Each answer must be ${JOURNAL_MAX_ANSWER_LENGTH.toLocaleString("en-IN")} characters or fewer.`);
    if (answer.responseStatus === "answered" && !answerText) throw new JournalValidationError("An answered question cannot be empty.");
    return { questionKey: answer.questionKey, responseStatus: answer.responseStatus, answerText: answer.responseStatus === "answered" ? answerText : null };
  });
  if (input.status === "confirmed" && answers.length !== questions.length) throw new JournalValidationError("Answer or skip every question before confirming the journal.");
  return { positionId: input.positionId, stage: input.stage, status: input.status, currentStep: input.currentStep, answers };
}
