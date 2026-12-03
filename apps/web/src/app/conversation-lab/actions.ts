"use server";

import { revalidatePath } from "next/cache";
import { requireUser, AuthError } from "@/auth";
import { client } from "@/db/client";
import { listJournalSessions, saveJournalSession } from "@/db/journals";
import { getPosition } from "@/db/positions";
import type { PositionRecord } from "@/domain/trades/position";
import { buildJournalAgentContext, type JournalAgentContext } from "@/domain/journal-agent-context";
import {
  JOURNAL_CONVERSATION_MAX_INPUT_LENGTH,
  JOURNAL_CONVERSATION_MAX_EVIDENCE_LENGTH,
  JOURNAL_CONVERSATION_MAX_CLARIFICATIONS,
  JOURNAL_CONVERSATION_MAX_CLARIFICATION_LENGTH,
  JOURNAL_CONVERSATION_SCHEMA_VERSION,
  journalConversationReadyForReview,
  nextUnresolvedJournalQuestion,
  slotDefinitionsForStage,
  type JournalConversationSnapshot,
  type JournalEvidenceSource,
  type JournalSlotState,
} from "@/domain/journal-conversation";
import { JournalValidationError, type JournalAnswer, type JournalQuestionKey, type JournalSessionRecord, type JournalStage } from "@/domain/journal";
import { AzureJournalExtractionError, extractJournalConversation } from "@/server/azure-journal-extractor";
import { AzureSpeechTranscriptionError, transcribeJournalAudio } from "@/server/azure-speech-transcriber";
import { AzureTranscriptNormalizationError } from "@/server/azure-transcript-normalizer";
import { VoiceTranscriptionValidationError } from "@/domain/voice-transcription";
import { AzureSpeechSynthesisError, synthesizeJournalPrompt } from "@/server/azure-speech-synthesizer";
import { VoiceSynthesisValidationError } from "@/domain/voice-synthesis";

export type ConversationLabActionResult =
  | { ok: true; conversation: JournalConversationSnapshot; context: JournalAgentContext; nextPrompt: string | null; readyForReview: boolean; clarificationLimitReached: boolean }
  | { ok: false; error: string };

export type SaveConfirmedConversationResult =
  | { ok: true; journal: JournalSessionRecord; position: PositionRecord; message: string }
  | { ok: false; error: string };

export type TranscribeConversationAudioResult =
  | { ok: true; transcript: string; durationMilliseconds: number | null }
  | { ok: false; error: string };

export type SynthesizeConversationPromptResult =
  | { ok: true; audioBase64: string; contentType: "audio/mpeg"; voice: string }
  | { ok: false; error: string };

class ConversationLabValidationError extends Error {}

const VOICE_RATE_LIMIT_WINDOW_MS = 10 * 60 * 1_000;
const VOICE_RATE_LIMIT_REQUESTS = 20;
const voiceRequestsByUser = new Map<string, number[]>();
const SPEECH_RATE_LIMIT_REQUESTS = 30;
const speechRequestsByUser = new Map<string, number[]>();

function consumeVoiceRequest(userId: string): void {
  const now = Date.now();
  const recent = (voiceRequestsByUser.get(userId) ?? []).filter((timestamp) => now - timestamp < VOICE_RATE_LIMIT_WINDOW_MS);
  if (recent.length >= VOICE_RATE_LIMIT_REQUESTS) {
    throw new ConversationLabValidationError("Voice transcription is temporarily limited. Wait a few minutes before recording another answer.");
  }
  voiceRequestsByUser.set(userId, [...recent, now]);
}

function consumeSpeechRequest(userId: string): void {
  const now = Date.now();
  const recent = (speechRequestsByUser.get(userId) ?? []).filter((timestamp) => now - timestamp < VOICE_RATE_LIMIT_WINDOW_MS);
  if (recent.length >= SPEECH_RATE_LIMIT_REQUESTS) {
    throw new ConversationLabValidationError("Spoken questions are temporarily limited. Read the question on screen or wait a few minutes.");
  }
  speechRequestsByUser.set(userId, [...recent, now]);
}

function isState(value: unknown): value is JournalSlotState {
  return value === "missing" || value === "partial" || value === "complete" || value === "explicit_none" || value === "skipped";
}

function validateSnapshot(value: unknown, stage: JournalStage): JournalConversationSnapshot {
  if (!value || typeof value !== "object") throw new ConversationLabValidationError("The conversation state is invalid.");
  const candidate = value as { schemaVersion?: unknown; stage?: unknown; slots?: unknown };
  if (candidate.schemaVersion !== JOURNAL_CONVERSATION_SCHEMA_VERSION || candidate.stage !== stage || !Array.isArray(candidate.slots)) throw new ConversationLabValidationError("The conversation state is invalid.");
  const definitions = slotDefinitionsForStage(stage);
  const allowed = new Map(definitions.map((definition) => [definition.questionKey, definition]));
  const seen = new Set<string>();
  const slots = candidate.slots.map((value) => {
    if (!value || typeof value !== "object") throw new ConversationLabValidationError("The conversation contains an invalid slot.");
    const slot = value as Record<string, unknown>;
    const questionKey = slot.questionKey;
    const definition = typeof questionKey === "string" ? allowed.get(questionKey as JournalQuestionKey) : undefined;
    if (!definition || seen.has(questionKey as string) || !isState(slot.state)) throw new ConversationLabValidationError("The conversation contains an unexpected slot.");
    seen.add(questionKey as string);
    if (slot.state === "explicit_none" && !definition.allowsExplicitNone) throw new ConversationLabValidationError("The conversation contains an invalid empty state.");
    const answer = typeof slot.value === "string" ? slot.value.trim() : null;
    if ((slot.state === "complete" || slot.state === "partial") && !answer) throw new ConversationLabValidationError("The conversation contains an empty answer.");
    if ((answer?.length ?? 0) > 2_000) throw new ConversationLabValidationError("A conversation answer is too long.");
    if (!Array.isArray(slot.evidence) || slot.evidence.length > 20) throw new ConversationLabValidationError("The conversation contains invalid evidence.");
    const evidence = slot.evidence.map((item) => {
      if (!item || typeof item !== "object") throw new ConversationLabValidationError("The conversation contains invalid evidence.");
      const record = item as Record<string, unknown>;
      const turnId = typeof record.turnId === "string" ? record.turnId : "";
      const source = record.source;
      const excerpt = typeof record.excerpt === "string" ? record.excerpt.trim() : "";
      if (!turnId || turnId.length > 100 || (source !== "typed" && source !== "voice_transcript" && source !== "user_correction") || !excerpt || excerpt.length > JOURNAL_CONVERSATION_MAX_EVIDENCE_LENGTH) throw new ConversationLabValidationError("The conversation contains invalid evidence.");
      return { turnId, source: source as JournalEvidenceSource, excerpt };
    });
    if (!Array.isArray(slot.clarifications) || slot.clarifications.length > JOURNAL_CONVERSATION_MAX_CLARIFICATIONS) throw new ConversationLabValidationError("The conversation contains invalid clarification history.");
    const clarifications = slot.clarifications.map((item) => {
      const clarification = typeof item === "string" ? item.trim() : "";
      if (!clarification || clarification.length > JOURNAL_CONVERSATION_MAX_CLARIFICATION_LENGTH) throw new ConversationLabValidationError("The conversation contains an invalid clarification question.");
      return clarification;
    });
    return { questionKey: questionKey as JournalQuestionKey, state: slot.state, value: answer, evidence, clarifications };
  });
  if (slots.length !== definitions.length || seen.size !== definitions.length) throw new ConversationLabValidationError("The conversation is missing expected slots.");
  return { schemaVersion: JOURNAL_CONVERSATION_SCHEMA_VERSION, stage, slots };
}

export async function extractConversationTurn(input: {
  positionId: string;
  stage: JournalStage;
  traderResponse: string;
  conversation: JournalConversationSnapshot;
  evidenceSource?: JournalEvidenceSource;
}): Promise<ConversationLabActionResult> {
  try {
    const user = await requireUser();
    if (!input || typeof input !== "object") throw new ConversationLabValidationError("Submit a valid conversation turn.");
    const positionId = typeof input.positionId === "string" ? input.positionId.trim() : "";
    const stage = input.stage;
    const traderResponse = typeof input.traderResponse === "string" ? input.traderResponse.trim() : "";
    const evidenceSource = input.evidenceSource === "voice_transcript" || input.evidenceSource === "user_correction" ? input.evidenceSource : "typed";
    if (!positionId || positionId.length > 200) throw new ConversationLabValidationError("Choose a valid position.");
    if (stage !== "entry" && stage !== "exit") throw new ConversationLabValidationError("Choose entry planning or exit review.");
    if (!traderResponse || traderResponse.length > JOURNAL_CONVERSATION_MAX_INPUT_LENGTH) throw new ConversationLabValidationError(`Keep each response between 1 and ${JOURNAL_CONVERSATION_MAX_INPUT_LENGTH.toLocaleString("en-IN")} characters.`);
    const conversation = validateSnapshot(input.conversation, stage);
    const position = await getPosition(client, positionId, user.id);
    if (!position) throw new ConversationLabValidationError("That position is not available in your workspace.");
    if (stage === "exit" && position.status !== "closed") throw new ConversationLabValidationError("Exit review is available only after the position is closed.");
    const confirmedEntrySession = stage === "exit"
      ? (await listJournalSessions(client, user.id)).find((session) => session.positionId === position.id && session.stage === "entry" && session.status === "confirmed") ?? null
      : null;
    const context = buildJournalAgentContext({ position, stage, conversation, confirmedEntrySession });
    const extraction = await extractJournalConversation({ context, stage, traderResponse, current: conversation, evidenceSource });
    const updated = extraction.conversation;
    const nextQuestion = nextUnresolvedJournalQuestion(updated);
    return {
      ok: true,
      conversation: updated,
      context: buildJournalAgentContext({ position, stage, conversation: updated, confirmedEntrySession }),
      nextPrompt: extraction.nextClarification ?? nextQuestion?.prompt ?? null,
      readyForReview: journalConversationReadyForReview(updated),
      clarificationLimitReached: extraction.clarificationLimitReached,
    };
  } catch (error) {
    if (error instanceof AzureJournalExtractionError || error instanceof AuthError || error instanceof ConversationLabValidationError) return { ok: false, error: error.message };
    return { ok: false, error: "TradeLens could not process that response." };
  }
}

export async function transcribeConversationAudio(formData: FormData): Promise<TranscribeConversationAudioResult> {
  try {
    const user = await requireUser();
    const positionIdValue = formData.get("positionId");
    const stageValue = formData.get("stage");
    const audio = formData.get("audio");
    const positionId = typeof positionIdValue === "string" ? positionIdValue.trim() : "";
    if (!positionId || positionId.length > 200) throw new ConversationLabValidationError("Choose a valid position before recording.");
    if (stageValue !== "entry" && stageValue !== "exit") throw new ConversationLabValidationError("Choose entry planning or exit review before recording.");
    if (!(audio instanceof File)) throw new ConversationLabValidationError("Record a voice answer before requesting transcription.");
    const position = await getPosition(client, positionId, user.id);
    if (!position) throw new ConversationLabValidationError("That position is not available in your workspace.");
    if (stageValue === "exit" && position.status !== "closed") throw new ConversationLabValidationError("Exit review is available only after the position is closed.");
    consumeVoiceRequest(user.id);
    const result = await transcribeJournalAudio(audio);
    return { ok: true, transcript: result.transcript, durationMilliseconds: result.durationMilliseconds };
  } catch (error) {
    if (error instanceof AzureSpeechTranscriptionError || error instanceof AzureTranscriptNormalizationError || error instanceof VoiceTranscriptionValidationError || error instanceof AuthError || error instanceof ConversationLabValidationError) {
      return { ok: false, error: error.message };
    }
    return { ok: false, error: "TradeLens could not transcribe that recording." };
  }
}

export async function synthesizeConversationPrompt(input: {
  positionId: string;
  stage: JournalStage;
  prompt: string;
}): Promise<SynthesizeConversationPromptResult> {
  try {
    const user = await requireUser();
    const positionId = typeof input?.positionId === "string" ? input.positionId.trim() : "";
    const stage = input?.stage;
    const prompt = typeof input?.prompt === "string" ? input.prompt : "";
    if (!positionId || positionId.length > 200) throw new ConversationLabValidationError("Choose a valid position before playing a question.");
    if (stage !== "entry" && stage !== "exit") throw new ConversationLabValidationError("Choose entry planning or exit review before playing a question.");
    const position = await getPosition(client, positionId, user.id);
    if (!position) throw new ConversationLabValidationError("That position is not available in your workspace.");
    if (stage === "exit" && position.status !== "closed") throw new ConversationLabValidationError("Exit review is available only after the position is closed.");
    consumeSpeechRequest(user.id);
    const result = await synthesizeJournalPrompt(prompt);
    return { ok: true, ...result };
  } catch (error) {
    if (error instanceof AzureSpeechSynthesisError || error instanceof VoiceSynthesisValidationError || error instanceof AuthError || error instanceof ConversationLabValidationError) {
      return { ok: false, error: error.message };
    }
    return { ok: false, error: "TradeLens could not generate the spoken question. You can continue by reading it on screen." };
  }
}

export async function saveConfirmedConversation(input: {
  positionId: string;
  stage: JournalStage;
  conversation: JournalConversationSnapshot;
}): Promise<SaveConfirmedConversationResult> {
  try {
    const user = await requireUser();
    const positionId = typeof input?.positionId === "string" ? input.positionId.trim() : "";
    const stage = input?.stage;
    if (!positionId || positionId.length > 200) throw new ConversationLabValidationError("Choose a valid position.");
    if (stage !== "entry" && stage !== "exit") throw new ConversationLabValidationError("Choose entry planning or exit review.");
    const conversation = validateSnapshot(input.conversation, stage);
    if (!journalConversationReadyForReview(conversation)) throw new ConversationLabValidationError("Resolve or explicitly skip every required topic before saving.");

    const answers: JournalAnswer[] = conversation.slots.map((slot) => {
      if (slot.state === "skipped" || slot.state === "missing") {
        return { questionKey: slot.questionKey, responseStatus: "skipped", answerText: null };
      }
      if (slot.state === "explicit_none") {
        const explicitAnswer = slot.evidence.at(-1)?.excerpt.trim();
        if (!explicitAnswer) throw new ConversationLabValidationError("The explicit no-context answer is missing its supporting words.");
        return { questionKey: slot.questionKey, responseStatus: "answered", answerText: explicitAnswer };
      }
      const answerText = slot.value?.trim() ?? "";
      if (!answerText) throw new ConversationLabValidationError("A confirmed answer is empty.");
      return { questionKey: slot.questionKey, responseStatus: "answered", answerText };
    });

    const journal = await saveJournalSession(client, {
      positionId,
      stage,
      status: "confirmed",
      currentStep: conversation.slots.length,
      answers,
    }, user.id);
    const position = await getPosition(client, positionId, user.id);
    if (!position) throw new ConversationLabValidationError("The linked position could not be reloaded.");
    revalidatePath("/");
    revalidatePath("/conversation-lab");
    return { ok: true, journal, position, message: stage === "entry" ? "Entry plan saved to Journal." : "Exit review saved to Journal." };
  } catch (error) {
    if (error instanceof AzureJournalExtractionError || error instanceof AuthError || error instanceof ConversationLabValidationError || error instanceof JournalValidationError) {
      return { ok: false, error: error.message };
    }
    return { ok: false, error: "TradeLens could not save this confirmed journal. Your answers remain on screen." };
  }
}
