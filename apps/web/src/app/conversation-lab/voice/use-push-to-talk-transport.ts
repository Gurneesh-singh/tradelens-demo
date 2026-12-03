"use client";

import { useEffect, useRef, useState } from "react";
import type { JournalStage } from "@/domain/journal";
import {
  transitionVoiceTurn,
  voiceTurnIsBusy,
  type VoiceTurnEvent,
  type VoiceTurnState,
} from "@/domain/voice-turn";
import { synthesizeConversationPrompt, transcribeConversationAudio } from "../actions";
import {
  MAX_VOICE_RECORDING_SECONDS,
  type VoiceTranscript,
  type VoiceTransport,
} from "./voice-transport";

const VOICE_SAMPLE_RATE = 16_000;

const base64AudioToUrl = (audioBase64: string, contentType: string): string => {
  const binary = atob(audioBase64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return URL.createObjectURL(new Blob([bytes], { type: contentType }));
};

const writeAscii = (view: DataView, offset: number, value: string) => {
  for (let index = 0; index < value.length; index += 1) view.setUint8(offset + index, value.charCodeAt(index));
};

const audioBufferToWav = (buffer: AudioBuffer): Blob => {
  const samples = buffer.getChannelData(0);
  const bytesPerSample = 2;
  const wav = new ArrayBuffer(44 + samples.length * bytesPerSample);
  const view = new DataView(wav);
  writeAscii(view, 0, "RIFF");
  view.setUint32(4, 36 + samples.length * bytesPerSample, true);
  writeAscii(view, 8, "WAVE");
  writeAscii(view, 12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, VOICE_SAMPLE_RATE, true);
  view.setUint32(28, VOICE_SAMPLE_RATE * bytesPerSample, true);
  view.setUint16(32, bytesPerSample, true);
  view.setUint16(34, 16, true);
  writeAscii(view, 36, "data");
  view.setUint32(40, samples.length * bytesPerSample, true);
  for (let index = 0; index < samples.length; index += 1) {
    const sample = Math.max(-1, Math.min(1, samples[index]));
    view.setInt16(44 + index * bytesPerSample, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
  }
  return new Blob([wav], { type: "audio/wav" });
};

const convertRecordingToWav = async (recording: Blob): Promise<Blob> => {
  const decodingContext = new AudioContext();
  try {
    const decoded = await decodingContext.decodeAudioData(await recording.arrayBuffer());
    const frameCount = Math.max(1, Math.ceil(decoded.duration * VOICE_SAMPLE_RATE));
    const resamplingContext = new OfflineAudioContext(1, frameCount, VOICE_SAMPLE_RATE);
    const source = resamplingContext.createBufferSource();
    source.buffer = decoded;
    source.connect(resamplingContext.destination);
    source.start();
    return audioBufferToWav(await resamplingContext.startRendering());
  } finally {
    await decodingContext.close();
  }
};

type PushToTalkOptions = {
  positionId: string;
  stage: JournalStage;
  onTranscript: (transcript: VoiceTranscript) => void;
};

export function usePushToTalkTransport({ positionId, stage, onTranscript }: PushToTalkOptions): VoiceTransport {
  const [state, setState] = useState<VoiceTurnState>("idle");
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [lastSpokenText, setLastSpokenText] = useState<string | null>(null);
  const [lastSpeechAttemptText, setLastSpeechAttemptText] = useState<string | null>(null);
  const [automaticPlaybackEnabled, setAutomaticPlaybackEnabled] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const onTranscriptRef = useRef(onTranscript);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const operationRef = useRef(0);

  useEffect(() => {
    onTranscriptRef.current = onTranscript;
  }, [onTranscript]);

  const move = (event: VoiceTurnEvent) => setState((current) => transitionVoiceTurn(current, event));

  const releaseResources = () => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    if (intervalRef.current) clearInterval(intervalRef.current);
    timeoutRef.current = null;
    intervalRef.current = null;
    mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
    mediaStreamRef.current = null;
    mediaRecorderRef.current = null;
    setSeconds(0);
  };

  const releaseAudio = () => {
    if (audioRef.current) {
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
  };

  const reset = () => {
    operationRef.current += 1;
    const recorder = mediaRecorderRef.current;
    if (recorder?.state === "recording") {
      recorder.onstop = null;
      recorder.stop();
    }
    audioChunksRef.current = [];
    releaseResources();
    releaseAudio();
    setLastSpokenText(null);
    setLastSpeechAttemptText(null);
    setAutomaticPlaybackEnabled(false);
    setError("");
    setMessage("");
    setState("idle");
  };

  useEffect(() => () => {
    operationRef.current += 1;
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    if (intervalRef.current) clearInterval(intervalRef.current);
    if (mediaRecorderRef.current?.state === "recording") {
      mediaRecorderRef.current.onstop = null;
      mediaRecorderRef.current.stop();
    }
    mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
    if (audioRef.current) {
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current.pause();
    }
    if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
  }, []);

  const processRecordedAudio = async (recording: Blob, operationId: number) => {
    try {
      const wav = await convertRecordingToWav(recording);
      const formData = new FormData();
      formData.append("positionId", positionId);
      formData.append("stage", stage);
      formData.append("audio", new File([wav], "journal-answer.wav", { type: "audio/wav" }));
      const result = await transcribeConversationAudio(formData);
      if (operationId !== operationRef.current) return;
      if (!result.ok) {
        setError(result.error);
        move("FAIL");
        return;
      }
      onTranscriptRef.current({ text: result.transcript, durationMilliseconds: result.durationMilliseconds });
      setMessage("Transcript ready. Review and correct it before sending it to the journal extractor.");
      move("TRANSCRIPTION_COMPLETE");
    } catch {
      if (operationId !== operationRef.current) return;
      setError("TradeLens could not prepare this browser recording. Check microphone access and try again.");
      move("FAIL");
    } finally {
      releaseResources();
    }
  };

  const playPreparedAudio = async () => {
    const audio = audioRef.current;
    if (!audio) {
      setError("The spoken question is not ready. Select Listen to question first.");
      move("FAIL");
      return;
    }
    setError("");
    setMessage("");
    move("START_SPEAKING");
    audio.currentTime = 0;
    try {
      await audio.play();
    } catch {
      setMessage("The question audio is ready, but the browser blocked automatic playback. Select Replay question.");
      move("FAIL");
    }
  };

  const speak = async (text: string) => {
    setError("");
    setMessage("");
    const operationId = operationRef.current + 1;
    operationRef.current = operationId;
    releaseAudio();
    setLastSpokenText(null);
    setLastSpeechAttemptText(text.trim());
    setAutomaticPlaybackEnabled(true);
    move("START_PROCESSING");
    try {
      const result = await synthesizeConversationPrompt({ positionId, stage, prompt: text });
      if (operationId !== operationRef.current) return;
      if (!result.ok) {
        setError(result.error);
        move("FAIL");
        return;
      }
      const audioUrl = base64AudioToUrl(result.audioBase64, result.contentType);
      const audio = new Audio(audioUrl);
      audioUrlRef.current = audioUrl;
      audioRef.current = audio;
      setLastSpokenText(text);
      audio.onended = () => {
        setMessage("Question finished. Start your voice answer when ready.");
        setState((current) => current === "speaking" ? transitionVoiceTurn(current, "STOP_SPEAKING") : current);
      };
      audio.onerror = () => {
        setError("The browser could not play the spoken question. Read it on screen or try Replay question.");
        setState((current) => current === "speaking" ? transitionVoiceTurn(current, "FAIL") : current);
      };
      move("START_SPEAKING");
      await audio.play();
    } catch {
      if (operationId !== operationRef.current) return;
      if (audioRef.current) {
        setMessage("The question audio is ready, but the browser blocked automatic playback. Select Replay question.");
      } else {
        setError("TradeLens could not prepare the spoken question. Read it on screen and try again.");
      }
      setState((current) => current === "processing" || current === "speaking"
        ? transitionVoiceTurn(current, "FAIL")
        : current);
    }
  };

  const stopSpeaking = () => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.pause();
    audio.currentTime = 0;
    setMessage("Playback stopped. Replay the question or start your voice answer.");
    setState((current) => current === "speaking" ? transitionVoiceTurn(current, "STOP_SPEAKING") : current);
  };

  const stopListening = () => {
    const recorder = mediaRecorderRef.current;
    if (!recorder || recorder.state !== "recording") return;
    move("STOP_LISTENING");
    recorder.stop();
  };

  const startListening = async () => {
    setError("");
    setMessage("");
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError("This browser does not support microphone recording. Use a current Edge or Chrome browser, or type the answer instead.");
      move("FAIL");
      return;
    }
    operationRef.current += 1;
    move("START_LISTENING");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      const preferredType = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"]
        .find((candidate) => MediaRecorder.isTypeSupported(candidate));
      const recorder = preferredType ? new MediaRecorder(stream, { mimeType: preferredType }) : new MediaRecorder(stream);
      mediaStreamRef.current = stream;
      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) audioChunksRef.current.push(event.data);
      };
      recorder.onerror = () => {
        recorder.onstop = null;
        setError("The browser could not continue recording. Check the selected microphone and try again.");
        audioChunksRef.current = [];
        releaseResources();
        move("FAIL");
      };
      recorder.onstop = () => {
        const operationId = operationRef.current;
        const recording = new Blob(audioChunksRef.current, { type: recorder.mimeType || "audio/webm" });
        audioChunksRef.current = [];
        mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
        void processRecordedAudio(recording, operationId);
      };
      recorder.start();
      setSeconds(0);
      intervalRef.current = setInterval(() => setSeconds((current) => current + 1), 1_000);
      timeoutRef.current = setTimeout(() => {
        if (recorder.state === "recording") {
          move("STOP_LISTENING");
          recorder.stop();
        }
      }, MAX_VOICE_RECORDING_SECONDS * 1_000);
    } catch {
      releaseResources();
      setError("Microphone access was not granted. Allow microphone access for 127.0.0.1 and try again.");
      move("FAIL");
    }
  };

  return {
    state,
    seconds,
    error,
    message,
    isBusy: voiceTurnIsBusy(state),
    lastSpokenText,
    lastSpeechAttemptText,
    automaticPlaybackEnabled,
    speak,
    stopSpeaking,
    replay: playPreparedAudio,
    startListening,
    stopListening,
    reset,
    clearMessage: () => setMessage(""),
  };
}
