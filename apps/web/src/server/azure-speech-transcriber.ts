import "server-only";

import {
  buildMaiTranscriptionDefinition,
  buildSpeechTranscriptionUrl,
  parseSpeechTranscriptionResult,
  validateVoiceAudio,
  VoiceTranscriptionValidationError,
} from "@/domain/voice-transcription";
import { AzureTranscriptNormalizationError, normalizeJournalTranscriptToLatin } from "@/server/azure-transcript-normalizer";

type AzureSpeechConfig = {
  endpoint: string;
  apiKey: string;
  model: string;
};

export class AzureSpeechTranscriptionError extends Error {}

function readConfig(): AzureSpeechConfig {
  const endpoint = process.env.AZURE_SPEECH_ENDPOINT?.trim() ?? "";
  const apiKey = process.env.AZURE_SPEECH_KEY?.trim() ?? "";
  const model = process.env.AZURE_SPEECH_TRANSCRIPTION_MODEL?.trim() || "MAI-Transcribe-2";
  if (!endpoint || !apiKey) {
    throw new AzureSpeechTranscriptionError("Azure Speech is not configured. Add the Speech endpoint and key to .env.local, then restart TradeLens.");
  }
  return { endpoint, apiKey, model };
}

function safeAzureErrorMessage(value: unknown): string | null {
  if (!value || typeof value !== "object") return null;
  const candidate = value as { message?: unknown; error?: { message?: unknown } };
  const message = typeof candidate.message === "string"
    ? candidate.message
    : typeof candidate.error?.message === "string"
      ? candidate.error.message
      : null;
  return message?.trim().slice(0, 240) || null;
}

export async function transcribeJournalAudio(audio: File): Promise<{ transcript: string; durationMilliseconds: number | null }> {
  try {
    validateVoiceAudio(audio);
    const config = readConfig();
    const formData = new FormData();
    formData.append("audio", audio, audio.name || "journal-answer.wav");
    formData.append("definition", JSON.stringify(buildMaiTranscriptionDefinition(config.model)));

    const response = await fetch(buildSpeechTranscriptionUrl(config.endpoint), {
      method: "POST",
      headers: { "Ocp-Apim-Subscription-Key": config.apiKey },
      body: formData,
      signal: AbortSignal.timeout(75_000),
    }).catch(() => {
      throw new AzureSpeechTranscriptionError("TradeLens could not reach Azure Speech. Check the local endpoint, network, and Speech resource, then try again.");
    });

    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const detail = safeAzureErrorMessage(payload);
      throw new AzureSpeechTranscriptionError(detail
        ? `Azure Speech rejected the recording: ${detail}`
        : `Azure Speech rejected the recording with status ${response.status}.`);
    }
    const parsed = parseSpeechTranscriptionResult(payload);
    return {
      ...parsed,
      transcript: await normalizeJournalTranscriptToLatin(parsed.transcript),
    };
  } catch (error) {
    if (error instanceof AzureSpeechTranscriptionError || error instanceof AzureTranscriptNormalizationError || error instanceof VoiceTranscriptionValidationError) throw error;
    throw new AzureSpeechTranscriptionError("TradeLens could not transcribe this recording. Try recording the answer again.");
  }
}
