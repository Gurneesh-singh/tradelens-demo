export const VOICE_TRANSCRIPTION_MAX_AUDIO_BYTES = 2 * 1024 * 1024;
export const VOICE_TRANSCRIPTION_MAX_TEXT_LENGTH = 4_000;
export const VOICE_TRANSCRIPTION_API_VERSION = "2025-10-15";

export const TRADELENS_SPEECH_PHRASES = [
  "NIFTY",
  "BANKNIFTY",
  "FINNIFTY",
  "RELIANCE",
  "stop-loss",
  "breakout",
  "breakdown",
  "support",
  "resistance",
  "call option",
  "put option",
  "strike price",
  "expiry",
  "intraday",
  "swing trade",
  "risk-reward",
  "daily close",
  "trade thesis",
] as const;

export class VoiceTranscriptionValidationError extends Error {}

const NON_LATIN_INDIC_SCRIPT = /[\u0900-\u0D7F]/u;

export function containsNonLatinIndicScript(value: string): boolean {
  return NON_LATIN_INDIC_SCRIPT.test(value);
}

export function parseLatinTranscriptNormalization(value: unknown): string {
  if (!value || typeof value !== "object") {
    throw new VoiceTranscriptionValidationError("Azure returned an unreadable Latin-script transcript.");
  }
  const transcript = typeof (value as { latin_transcript?: unknown }).latin_transcript === "string"
    ? (value as { latin_transcript: string }).latin_transcript.trim()
    : "";
  if (!transcript || transcript.length > VOICE_TRANSCRIPTION_MAX_TEXT_LENGTH) {
    throw new VoiceTranscriptionValidationError("Azure returned an invalid Latin-script transcript.");
  }
  if (containsNonLatinIndicScript(transcript)) {
    throw new VoiceTranscriptionValidationError("Azure could not convert this transcript to Latin script. Try speaking again more slowly.");
  }
  return transcript;
}

export function buildSpeechTranscriptionUrl(rawEndpoint: string): string {
  let url: URL;
  try {
    url = new URL(rawEndpoint.trim());
  } catch {
    throw new VoiceTranscriptionValidationError("The Azure Speech endpoint is invalid.");
  }
  if (url.protocol !== "https:") {
    throw new VoiceTranscriptionValidationError("The Azure Speech endpoint must use HTTPS.");
  }
  if (!url.pathname.toLowerCase().includes("/speechtotext/transcriptions:transcribe")) {
    url.pathname = `${url.pathname.replace(/\/+$/, "")}/speechtotext/transcriptions:transcribe`;
  }
  if (!url.searchParams.has("api-version")) {
    url.searchParams.set("api-version", VOICE_TRANSCRIPTION_API_VERSION);
  }
  return url.toString();
}

export function buildMaiTranscriptionDefinition(model: string) {
  const normalisedModel = model.trim();
  if (!/^MAI-Transcribe-(?:2|1\.5)$/i.test(normalisedModel)) {
    throw new VoiceTranscriptionValidationError("Configure MAI-Transcribe-2 or MAI-Transcribe-1.5 for voice transcription.");
  }
  return {
    enhancedMode: {
      enabled: true,
      model: normalisedModel,
      modelOptions: {
        transcribeStyle: "clean",
        timestamps: "none",
      },
    },
    phraseList: {
      phrases: [...TRADELENS_SPEECH_PHRASES],
    },
    locales: [],
    profanityFilterMode: "Masked",
  };
}

export function validateVoiceAudio(input: { size: number; type: string }): void {
  if (!Number.isFinite(input.size) || input.size <= 44) {
    throw new VoiceTranscriptionValidationError("The recording is empty. Record an answer and try again.");
  }
  if (input.size > VOICE_TRANSCRIPTION_MAX_AUDIO_BYTES) {
    throw new VoiceTranscriptionValidationError("Keep each voice answer under 55 seconds.");
  }
  const mediaType = input.type.toLowerCase().split(";", 1)[0].trim();
  if (mediaType !== "audio/wav" && mediaType !== "audio/x-wav") {
    throw new VoiceTranscriptionValidationError("TradeLens accepts WAV voice recordings only.");
  }
}

export function parseSpeechTranscriptionResult(value: unknown): { transcript: string; durationMilliseconds: number | null } {
  if (!value || typeof value !== "object") {
    throw new VoiceTranscriptionValidationError("Azure Speech returned an unreadable transcription.");
  }
  const result = value as { combinedPhrases?: unknown; durationMilliseconds?: unknown };
  if (!Array.isArray(result.combinedPhrases)) {
    throw new VoiceTranscriptionValidationError("Azure Speech returned an unreadable transcription.");
  }
  const transcript = result.combinedPhrases
    .map((phrase) => phrase && typeof phrase === "object" && typeof (phrase as { text?: unknown }).text === "string"
      ? (phrase as { text: string }).text.trim()
      : "")
    .filter(Boolean)
    .join("\n")
    .trim();
  if (!transcript) {
    throw new VoiceTranscriptionValidationError("No speech was detected. Move closer to the microphone and try again.");
  }
  if (transcript.length > VOICE_TRANSCRIPTION_MAX_TEXT_LENGTH) {
    throw new VoiceTranscriptionValidationError("The transcript is too long. Record a shorter answer.");
  }
  const durationMilliseconds = typeof result.durationMilliseconds === "number" && Number.isFinite(result.durationMilliseconds)
    ? result.durationMilliseconds
    : null;
  return { transcript, durationMilliseconds };
}
