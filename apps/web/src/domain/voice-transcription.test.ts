import { describe, expect, it } from "vitest";
import {
  buildMaiTranscriptionDefinition,
  buildSpeechTranscriptionUrl,
  containsNonLatinIndicScript,
  parseLatinTranscriptNormalization,
  parseSpeechTranscriptionResult,
  validateVoiceAudio,
} from "./voice-transcription";

describe("voice transcription contract", () => {
  it("builds the MAI endpoint from a Speech resource base URL", () => {
    expect(buildSpeechTranscriptionUrl("https://example.cognitiveservices.azure.com/"))
      .toBe("https://example.cognitiveservices.azure.com/speechtotext/transcriptions:transcribe?api-version=2025-10-15");
  });

  it("preserves a complete call-service endpoint", () => {
    expect(buildSpeechTranscriptionUrl("https://example.cognitiveservices.azure.com/speechtotext/transcriptions:transcribe?api-version=2025-10-15"))
      .toBe("https://example.cognitiveservices.azure.com/speechtotext/transcriptions:transcribe?api-version=2025-10-15");
  });

  it("configures clean multilingual MAI transcription with trading phrases", () => {
    const definition = buildMaiTranscriptionDefinition("MAI-Transcribe-2");
    expect(definition.enhancedMode.modelOptions.transcribeStyle).toBe("clean");
    expect(definition.locales).toEqual([]);
    expect(definition.phraseList.phrases).toContain("daily close");
  });

  it("accepts a bounded WAV recording and rejects unsupported audio", () => {
    expect(() => validateVoiceAudio({ size: 1_024, type: "audio/wav" })).not.toThrow();
    expect(() => validateVoiceAudio({ size: 1_024, type: "audio/webm" })).toThrow(/WAV/);
  });

  it("parses the combined Azure transcript", () => {
    expect(parseSpeechTranscriptionResult({
      durationMilliseconds: 2_000,
      combinedPhrases: [{ text: "Reliance breakout" }, { text: "Daily close invalidation" }],
    })).toEqual({ transcript: "Reliance breakout\nDaily close invalidation", durationMilliseconds: 2_000 });
  });

  it("detects Indic-script text and accepts a Latin-script normalization", () => {
    expect(containsNonLatinIndicScript("मैंने Reliance liya")).toBe(true);
    expect(containsNonLatinIndicScript("Maine Reliance liya")).toBe(false);
    expect(parseLatinTranscriptNormalization({ latin_transcript: "Maine Reliance mein long position li" }))
      .toBe("Maine Reliance mein long position li");
  });

  it("rejects a normalization that still contains Indic script", () => {
    expect(() => parseLatinTranscriptNormalization({ latin_transcript: "मैंने Reliance liya" }))
      .toThrow(/Latin script/);
  });
});
