import { containsNonLatinIndicScript } from "./voice-transcription";

export const VOICE_SYNTHESIS_MAX_TEXT_LENGTH = 500;
export const VOICE_SYNTHESIS_MAX_AUDIO_BYTES = 2 * 1024 * 1024;
export const DEFAULT_JOURNAL_VOICE = "en-IN-NeerjaNeural";
export const VOICE_SYNTHESIS_OUTPUT_FORMAT = "audio-24khz-48kbitrate-mono-mp3";

export class VoiceSynthesisValidationError extends Error {}

export function validateSynthesisPrompt(rawText: string): string {
  const text = rawText.trim();
  if (!text || text.length > VOICE_SYNTHESIS_MAX_TEXT_LENGTH) {
    throw new VoiceSynthesisValidationError(`Keep spoken prompts between 1 and ${VOICE_SYNTHESIS_MAX_TEXT_LENGTH} characters.`);
  }
  if (containsNonLatinIndicScript(text)) {
    throw new VoiceSynthesisValidationError("Agent questions must be in English using Latin script.");
  }
  if (/\p{Cc}/u.test(text)) {
    throw new VoiceSynthesisValidationError("The spoken prompt contains unsupported control characters.");
  }
  return text;
}

export function buildSpeechSynthesisUrl(rawRegion: string): string {
  const region = rawRegion.trim().toLowerCase();
  if (!region || !/^[a-z0-9-]+$/.test(region)) {
    throw new VoiceSynthesisValidationError("The Azure Speech region is invalid.");
  }
  return `https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`;
}

function escapeSsml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

export function buildJournalPromptSsml(rawText: string, rawVoice = DEFAULT_JOURNAL_VOICE): string {
  const text = validateSynthesisPrompt(rawText);
  const voice = rawVoice.trim();
  if (!/^en-IN-[A-Za-z0-9:]+Neural$/.test(voice)) {
    throw new VoiceSynthesisValidationError("Configure a supported English (India) Azure neural voice.");
  }
  return `<speak version="1.0" xml:lang="en-IN"><voice name="${escapeSsml(voice)}">${escapeSsml(text)}</voice></speak>`;
}
