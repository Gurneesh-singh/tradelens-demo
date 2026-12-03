import { describe, expect, it } from "vitest";
import { shouldAutoSpeakPrompt, transitionVoiceTurn, voiceTurnIsBusy } from "./voice-turn";

describe("voice turn state", () => {
  it("runs the current push-to-talk lifecycle", () => {
    const listening = transitionVoiceTurn("idle", "START_LISTENING");
    const transcribing = transitionVoiceTurn(listening, "STOP_LISTENING");
    const idle = transitionVoiceTurn(transcribing, "TRANSCRIPTION_COMPLETE");
    expect([listening, transcribing, idle]).toEqual(["listening", "transcribing", "idle"]);
  });

  it("supports the future speaking and processing lifecycle", () => {
    expect(transitionVoiceTurn("idle", "START_SPEAKING")).toBe("speaking");
    expect(transitionVoiceTurn("speaking", "STOP_SPEAKING")).toBe("idle");
    expect(transitionVoiceTurn("processing", "START_SPEAKING")).toBe("speaking");
  });

  it("rejects unsafe overlapping activities", () => {
    expect(() => transitionVoiceTurn("speaking", "START_LISTENING")).toThrow(/cannot handle/);
    expect(() => transitionVoiceTurn("listening", "START_SPEAKING")).toThrow(/cannot handle/);
  });

  it("allows recovery after an error", () => {
    expect(transitionVoiceTurn("transcribing", "FAIL")).toBe("error");
    expect(transitionVoiceTurn("error", "START_LISTENING")).toBe("listening");
    expect(transitionVoiceTurn("error", "START_PROCESSING")).toBe("processing");
    expect(voiceTurnIsBusy("error")).toBe(false);
  });

  it("auto-speaks only a new unresolved interview prompt after voice is enabled", () => {
    const base = {
      enabled: true,
      interviewActive: true,
      readyForReview: false,
      busy: false,
      prompt: "What changed during the trade?",
      lastSpeechAttemptText: null,
    };
    expect(shouldAutoSpeakPrompt(base)).toBe(true);
    expect(shouldAutoSpeakPrompt({ ...base, enabled: false })).toBe(false);
    expect(shouldAutoSpeakPrompt({ ...base, busy: true })).toBe(false);
    expect(shouldAutoSpeakPrompt({ ...base, readyForReview: true })).toBe(false);
    expect(shouldAutoSpeakPrompt({ ...base, interviewActive: false })).toBe(false);
    expect(shouldAutoSpeakPrompt({ ...base, lastSpeechAttemptText: base.prompt })).toBe(false);
  });
});
