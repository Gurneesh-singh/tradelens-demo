import {
  questionsForStage,
  type JournalQuestionKey,
  type JournalStage,
} from "./journal";

export const JOURNAL_CONVERSATION_SCHEMA_VERSION = "journal-conversation-v2";
export const JOURNAL_CONVERSATION_MAX_INPUT_LENGTH = 4_000;
export const JOURNAL_CONVERSATION_MAX_EVIDENCE_LENGTH = 1_000;
export const JOURNAL_CONVERSATION_MAX_CLARIFICATIONS = 3;
export const JOURNAL_CONVERSATION_MAX_CLARIFICATION_LENGTH = 500;

export type JournalSlotState =
  | "missing"
  | "partial"
  | "complete"
  | "explicit_none"
  | "skipped";

export type JournalEvidenceSource =
  | "typed"
  | "voice_transcript"
  | "user_correction";

export type JournalSlotEvidence = {
  turnId: string;
  source: JournalEvidenceSource;
  excerpt: string;
};

export type JournalConversationSlot = {
  questionKey: JournalQuestionKey;
  state: JournalSlotState;
  value: string | null;
  evidence: JournalSlotEvidence[];
  clarifications: string[];
};

export type JournalSlotDefinition = {
  questionKey: JournalQuestionKey;
  stage: JournalStage;
  required: boolean;
  allowsExplicitNone: boolean;
};

export type JournalConversationSnapshot = {
  schemaVersion: typeof JOURNAL_CONVERSATION_SCHEMA_VERSION;
  stage: JournalStage;
  slots: JournalConversationSlot[];
};

export const JOURNAL_BROAD_PROMPTS: Readonly<Record<JournalStage, string>> = {
  entry: "Tell me about this trade in your own words. Include whatever you remember about why you entered, your intended time horizon, what you expected, what would prove the idea wrong, and any important event or market condition.",
  exit: "Tell me how this trade played out in your own words. Include what happened, whether you followed the original plan, what changed and how you responded, and the main lesson you would repeat or avoid next time.",
};

const definitionsForStage = (stage: JournalStage): readonly JournalSlotDefinition[] =>
  questionsForStage(stage).map((question) => ({
    questionKey: question.key,
    stage,
    required: question.optional !== true,
    allowsExplicitNone: question.key === "market_context",
  }));

export const ENTRY_JOURNAL_SLOT_DEFINITIONS = definitionsForStage("entry");
export const EXIT_JOURNAL_SLOT_DEFINITIONS = definitionsForStage("exit");

export const slotDefinitionsForStage = (
  stage: JournalStage,
): readonly JournalSlotDefinition[] =>
  stage === "entry"
    ? ENTRY_JOURNAL_SLOT_DEFINITIONS
    : EXIT_JOURNAL_SLOT_DEFINITIONS;

export const createEmptyJournalConversation = (
  stage: JournalStage,
): JournalConversationSnapshot => ({
  schemaVersion: JOURNAL_CONVERSATION_SCHEMA_VERSION,
  stage,
  slots: slotDefinitionsForStage(stage).map((definition) => ({
    questionKey: definition.questionKey,
    state: "missing",
    value: null,
    evidence: [],
    clarifications: [],
  })),
});

const resolvedStates: readonly JournalSlotState[] = [
  "complete",
  "explicit_none",
  "skipped",
];

export const isJournalSlotResolved = (
  slot: JournalConversationSlot,
  definition: JournalSlotDefinition,
): boolean => {
  if (!resolvedStates.includes(slot.state)) return false;
  if (slot.state === "explicit_none") return definition.allowsExplicitNone;
  return true;
};

export const nextUnresolvedJournalQuestion = (
  snapshot: JournalConversationSnapshot,
) => {
  const definitions = slotDefinitionsForStage(snapshot.stage);
  const unresolved = definitions.find((definition) => {
    if (!definition.required) return false;
    const slot = snapshot.slots.find((candidate) => candidate.questionKey === definition.questionKey);
    return !slot || !isJournalSlotResolved(slot, definition);
  });
  if (!unresolved) return null;
  return questionsForStage(snapshot.stage).find((question) => question.key === unresolved.questionKey) ?? null;
};

export const nextUnresolvedJournalSlot = (
  snapshot: JournalConversationSnapshot,
): JournalConversationSlot | null => {
  const question = nextUnresolvedJournalQuestion(snapshot);
  return question ? snapshot.slots.find((slot) => slot.questionKey === question.key) ?? null : null;
};

export type AppendJournalClarificationResult = {
  conversation: JournalConversationSnapshot;
  appended: boolean;
  limitReached: boolean;
};

export function appendJournalClarification(
  snapshot: JournalConversationSnapshot,
  questionKey: JournalQuestionKey,
  rawPrompt: string,
): AppendJournalClarificationResult {
  const target = nextUnresolvedJournalSlot(snapshot);
  if (!target || target.questionKey !== questionKey) return { conversation: snapshot, appended: false, limitReached: false };
  if (target.clarifications.length >= JOURNAL_CONVERSATION_MAX_CLARIFICATIONS) return { conversation: snapshot, appended: false, limitReached: true };
  const prompt = rawPrompt.trim();
  if (!prompt || prompt.length > JOURNAL_CONVERSATION_MAX_CLARIFICATION_LENGTH) return { conversation: snapshot, appended: false, limitReached: false };
  const normalised = prompt.toLowerCase().replace(/\s+/g, " ");
  if (target.clarifications.some((item) => item.toLowerCase().replace(/\s+/g, " ").trim() === normalised)) {
    return { conversation: snapshot, appended: false, limitReached: false };
  }
  return {
    conversation: {
      ...snapshot,
      slots: snapshot.slots.map((slot) => slot.questionKey === questionKey
        ? { ...slot, clarifications: [...slot.clarifications, prompt] }
        : slot),
    },
    appended: true,
    limitReached: false,
  };
}

export const journalConversationReadyForReview = (
  snapshot: JournalConversationSnapshot,
): boolean => nextUnresolvedJournalQuestion(snapshot) === null;
