export type VoiceTurnState =
  | "idle"
  | "listening"
  | "transcribing"
  | "processing"
  | "speaking"
  | "error";

export type VoiceTurnEvent =
  | "START_LISTENING"
  | "STOP_LISTENING"
  | "TRANSCRIPTION_COMPLETE"
  | "START_PROCESSING"
  | "PROCESSING_COMPLETE"
  | "START_SPEAKING"
  | "STOP_SPEAKING"
  | "FAIL"
  | "RESET";

export class VoiceTurnTransitionError extends Error {}

const transitions: Record<VoiceTurnState, Partial<Record<VoiceTurnEvent, VoiceTurnState>>> = {
  idle: {
    START_LISTENING: "listening",
    START_PROCESSING: "processing",
    START_SPEAKING: "speaking",
    FAIL: "error",
    RESET: "idle",
  },
  listening: {
    STOP_LISTENING: "transcribing",
    FAIL: "error",
    RESET: "idle",
  },
  transcribing: {
    TRANSCRIPTION_COMPLETE: "idle",
    FAIL: "error",
    RESET: "idle",
  },
  processing: {
    PROCESSING_COMPLETE: "idle",
    START_SPEAKING: "speaking",
    FAIL: "error",
    RESET: "idle",
  },
  speaking: {
    STOP_SPEAKING: "idle",
    FAIL: "error",
    RESET: "idle",
  },
  error: {
    START_LISTENING: "listening",
    START_PROCESSING: "processing",
    START_SPEAKING: "speaking",
    FAIL: "error",
    RESET: "idle",
  },
};

export function transitionVoiceTurn(state: VoiceTurnState, event: VoiceTurnEvent): VoiceTurnState {
  const next = transitions[state][event];
  if (!next) throw new VoiceTurnTransitionError(`Voice cannot handle ${event} while ${state}.`);
  return next;
}

export function voiceTurnIsBusy(state: VoiceTurnState): boolean {
  return state !== "idle" && state !== "error";
}

export function shouldAutoSpeakPrompt(input: {
  enabled: boolean;
  interviewActive: boolean;
  readyForReview: boolean;
  busy: boolean;
  prompt: string;
  lastSpeechAttemptText: string | null;
}): boolean {
  const prompt = input.prompt.trim();
  return input.enabled
    && input.interviewActive
    && !input.readyForReview
    && !input.busy
    && Boolean(prompt)
    && input.lastSpeechAttemptText !== prompt;
}
