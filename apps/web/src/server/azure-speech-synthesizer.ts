import "server-only";

import {
  buildJournalPromptSsml,
  buildSpeechSynthesisUrl,
  DEFAULT_JOURNAL_VOICE,
  VOICE_SYNTHESIS_MAX_AUDIO_BYTES,
  VOICE_SYNTHESIS_OUTPUT_FORMAT,
  VoiceSynthesisValidationError,
} from "@/domain/voice-synthesis";

type AzureSpeechSynthesisConfig = {
  apiKey: string;
  region: string;
  voice: string;
};

export class AzureSpeechSynthesisError extends Error {}

function readConfig(): AzureSpeechSynthesisConfig {
  const apiKey = process.env.AZURE_SPEECH_KEY?.trim() ?? "";
  const region = process.env.AZURE_SPEECH_REGION?.trim() ?? "";
  const voice = process.env.AZURE_SPEECH_VOICE?.trim() || DEFAULT_JOURNAL_VOICE;
  if (!apiKey || !region) {
    throw new AzureSpeechSynthesisError("Azure text-to-speech is not configured. Add the Speech key and region to .env.local, then restart TradeLens.");
  }
  return { apiKey, region, voice };
}

export async function synthesizeJournalPrompt(text: string): Promise<{ audioBase64: string; contentType: "audio/mpeg"; voice: string }> {
  try {
    const config = readConfig();
    const response = await fetch(buildSpeechSynthesisUrl(config.region), {
      method: "POST",
      headers: {
        "Ocp-Apim-Subscription-Key": config.apiKey,
        "Content-Type": "application/ssml+xml",
        "X-Microsoft-OutputFormat": VOICE_SYNTHESIS_OUTPUT_FORMAT,
        "User-Agent": "TradeLens-Journal",
      },
      body: buildJournalPromptSsml(text, config.voice),
      signal: AbortSignal.timeout(30_000),
    }).catch(() => {
      throw new AzureSpeechSynthesisError("TradeLens could not reach Azure text-to-speech. Check the Speech region and network, then try again.");
    });
    if (!response.ok) {
      throw new AzureSpeechSynthesisError(`Azure rejected speech synthesis with status ${response.status}. Check the Speech key, region, and voice.`);
    }
    const audio = new Uint8Array(await response.arrayBuffer());
    if (!audio.length || audio.length > VOICE_SYNTHESIS_MAX_AUDIO_BYTES) {
      throw new AzureSpeechSynthesisError("Azure returned an invalid or unexpectedly large spoken prompt.");
    }
    return {
      audioBase64: Buffer.from(audio).toString("base64"),
      contentType: "audio/mpeg",
      voice: config.voice,
    };
  } catch (error) {
    if (error instanceof AzureSpeechSynthesisError || error instanceof VoiceSynthesisValidationError) throw error;
    throw new AzureSpeechSynthesisError("TradeLens could not generate the spoken question. You can continue by reading it on screen.");
  }
}
