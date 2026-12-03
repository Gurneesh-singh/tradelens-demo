import type { VoiceTurnState } from "@/domain/voice-turn";

export const MAX_VOICE_RECORDING_SECONDS = 55;

export type VoiceTranscript = {
  text: string;
  durationMilliseconds: number | null;
};

export type VoiceTransport = {
  state: VoiceTurnState;
  seconds: number;
  error: string;
  message: string;
  isBusy: boolean;
  lastSpokenText: string | null;
  lastSpeechAttemptText: string | null;
  automaticPlaybackEnabled: boolean;
  speak: (text: string) => Promise<void>;
  stopSpeaking: () => void;
  replay: () => Promise<void>;
  startListening: () => Promise<void>;
  stopListening: () => void;
  reset: () => void;
  clearMessage: () => void;
};
