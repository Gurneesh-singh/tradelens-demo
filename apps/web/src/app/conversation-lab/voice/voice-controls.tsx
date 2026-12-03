"use client";

import { MAX_VOICE_RECORDING_SECONDS, type VoiceTransport } from "./voice-transport";

type VoiceControlsProps = {
  transport: VoiceTransport;
  disabled: boolean;
  prompt: string;
};

export function VoiceControls({ transport, disabled, prompt }: VoiceControlsProps) {
  const listening = transport.state === "listening";
  const transcribing = transport.state === "transcribing";
  const processing = transport.state === "processing";
  const speaking = transport.state === "speaking";
  const canReplay = transport.lastSpokenText === prompt;
  return (
    <div className={`conversation-voice-capture status-${transport.state}`}>
      <div>
        <strong>{listening
          ? `Recording ${transport.seconds}s / ${MAX_VOICE_RECORDING_SECONDS}s`
          : transcribing
            ? "Transcribing securely with Azure Speech"
            : processing
              ? "Preparing the spoken question"
              : speaking
                ? "Agent is speaking"
            : transport.state === "error"
              ? "Voice answer needs attention"
              : transport.automaticPlaybackEnabled
                ? "Spoken follow-ups are on"
                : "Speak instead of typing"}</strong>
        <span>{transport.state === "idle" || transport.state === "error"
          ? transport.automaticPlaybackEnabled
            ? "Each new clarification will play automatically. Recording still starts only when you choose Start voice answer."
            : "Listen once to enable spoken follow-ups. Recordings are transcribed on the server and never saved as audio files."
          : listening
            ? "Speak naturally, then stop when your answer is complete."
            : speaking
              ? "The microphone stays off until playback finishes or you stop it."
              : "Keep this page open while TradeLens prepares the audio or transcript."}</span>
      </div>
      <div className="voice-action-group">
        {speaking
          ? <button type="button" className="voice-stop-button" onClick={transport.stopSpeaking}>Stop speaking</button>
          : <button type="button" className="voice-listen-button" disabled={disabled || transport.isBusy} onClick={() => canReplay ? transport.replay() : transport.speak(prompt)}>{processing ? "Preparing..." : canReplay ? "Replay question" : "Listen to question"}</button>}
        {listening
          ? <button type="button" className="voice-stop-button" onClick={transport.stopListening}>Stop and transcribe</button>
          : <button type="button" className="voice-start-button" disabled={disabled || transport.isBusy} onClick={transport.startListening}>{transcribing ? "Transcribing..." : "Start voice answer"}</button>}
      </div>
    </div>
  );
}
