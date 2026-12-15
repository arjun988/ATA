"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getSpeechRecognition, type RecognitionLike } from "@/lib/speech-recognition";
import { toSpeechLocale } from "@/lib/language";

type Capture = {
  engine: RecognitionLike;
  text: string;
  timer?: ReturnType<typeof setTimeout>;
  stopping: boolean;
  readAfterStop?: string;
};

const failures: Record<string, string> = {
  "not-allowed": "Microphone access was denied. Check browser permissions or continue typing.",
  "service-not-allowed": "This browser has blocked dictation. You can still type.",
  "audio-capture": "No microphone is available. Connect one or type your answer.",
  "language-not-supported": "This language is unavailable. Try another dictation language or type.",
  "network": "The speech service lost its connection. Check the captured wording before continuing.",
  "no-speech": "No speech detected. Try again or type your answer.",
};

function detach(capture: Capture) {
  clearTimeout(capture.timer);
  const engine = capture.engine;
  engine.onstart = engine.onresult = engine.onerror = engine.onend = null;
  try { if (engine.abort) engine.abort(); else engine.stop(); } catch { /* Already ended. */ }
}

// One browser utterance or one capture at a time. Never restart the mic from a callback.
export function useHearingSpeech(challenge: string | null) {
  const [enabled, setEnabled] = useState(false);
  const [canListen, setCanListen] = useState(false), [canSpeak, setCanSpeak] = useState(false);
  const [state, setState] = useState<"idle" | "starting" | "listening" | "stopping" | "speaking">("idle");
  const [error, setError] = useState(""), [draft, setDraft] = useState("");
  const [interruption, setInterruption] = useState<string | null>(null);
  const mic = useRef<Capture | null>(null);
  const speaker = useRef<SpeechSynthesisUtterance | null>(null);
  const playbackTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const silence = useCallback(() => {
    const utterance = speaker.current;
    if (!utterance) return;
    speaker.current = null;
    clearTimeout(playbackTimer.current);
    utterance.onend = utterance.onerror = null;
    window.speechSynthesis.cancel();
  }, []);

  const halt = useCallback(() => {
    silence();
    const current = mic.current;
    mic.current = null;
    if (current) detach(current);
    setState("idle");
  }, [silence]);

  useEffect(() => {
    setCanListen(!!getSpeechRecognition());
    setCanSpeak(!!window.speechSynthesis && typeof window.SpeechSynthesisUtterance === "function");
    const hide = () => { if (document.hidden) halt(); };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", halt);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", halt);
      silence();
      const current = mic.current;
      mic.current = null;
      if (current) detach(current);
    };
  }, [halt, silence]);

  const speak = useCallback((text: string) => {
    if (!enabled || !canSpeak || mic.current || document.hidden || !text) return;
    silence();
    setError("");
    try {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = "en-IN";
      utterance.rate = 0.95;
      const voices = window.speechSynthesis.getVoices().filter((v) => v.localService && /^en\b/i.test(v.lang));
      const local = voices.find((v) => v.lang === "en-IN") || voices[0];
      if (local) utterance.voice = local;
      speaker.current = utterance;
      const finish = (failed: boolean) => {
        if (speaker.current !== utterance) return;
        clearTimeout(playbackTimer.current);
        speaker.current = null;
        setState("idle");
        if (failed) setError("Playback stopped. You can read the prompt above or retry.");
      };
      utterance.onend = () => finish(false);
      utterance.onerror = () => finish(true);
      setState("speaking");
      playbackTimer.current = setTimeout(() => {
        if (speaker.current === utterance) { halt(); setError("Playback timed out. Try again or read the question."); }
      }, 120000);
      window.speechSynthesis.speak(utterance);
    } catch {
      halt(); setError("Question playback is unavailable. You can continue in text.");
    }
  }, [enabled, canSpeak, halt, silence]);

  const finishCapture = useCallback((current: Capture, problem?: string) => {
    if (mic.current !== current) return;
    mic.current = null;
    detach(current);
    setState("idle");
    if (problem) setError(problem);
    else if (current.readAfterStop) speak(current.readAfterStop);
    else if (!current.text) setError("No words captured. Try again or type your answer.");
  }, [speak]);

  const stop = useCallback((readAfterStop?: string) => {
    const current = mic.current;
    if (!current || current.stopping) return;
    current.stopping = true;
    current.readAfterStop = readAfterStop;
    clearTimeout(current.timer);
    setState("stopping");
    current.timer = setTimeout(() => finishCapture(current, "Dictation timed out while stopping. Check the captured words."), 2500);
    try { current.engine.stop(); }
    catch { finishCapture(current, "Dictation stopped. Check any captured words."); }
  }, [finishCapture]);

  const interrupt = useCallback(() => {
    if (!challenge || interruption) return;
    setInterruption(challenge);
    if (mic.current) stop(challenge);
    else speak(challenge);
  }, [challenge, interruption, speak, stop]);

  function start(language: string, interruptSeconds: number) {
    const Recognition = getSpeechRecognition();
    if (!enabled || !Recognition || mic.current || draft || document.hidden) return;
    silence();
    setError("");
    try {
      const engine = new Recognition();
      const current: Capture = { engine, text: "", stopping: false };
      mic.current = current;
      engine.lang = toSpeechLocale(language);
      engine.continuous = true;
      engine.interimResults = true;
      setState("starting");
      current.timer = setTimeout(() => finishCapture(current, "Microphone did not start. Check permissions or type instead."), 20000);
      engine.onstart = () => {
        if (mic.current !== current || current.stopping) return;
        clearTimeout(current.timer);
        setState("listening");
        const timed = challenge && !interruption && interruptSeconds > 0;
        current.timer = setTimeout(() => {
          if (mic.current !== current || current.stopping) return;
          if (timed) interrupt();
          else stop();
        }, timed ? interruptSeconds * 1000 : 120000);
      };
      engine.onresult = (event) => {
        if (mic.current !== current) return;
        // Replace the live hypothesis instead of appending repeated interim results.
        const words = Array.from(event.results, (result) => result[0]?.transcript?.trim() || "").filter(Boolean).join(" ");
        if (words) {
          current.text = words;
          setDraft(words);
          if (words.length >= 6000) stop();
        }
      };
      engine.onerror = (event) => finishCapture(current, failures[event.error] || "Dictation stopped. Review any captured text.");
      engine.onend = () => finishCapture(current);
      engine.start();
    } catch {
      halt(); setError("Could not start dictation. You can type your response.");
    }
  }

  function toggle(value: boolean) {
    halt(); setEnabled(value); setError("");
  }

  function resetTurn() {
    halt(); setDraft(""); setError(""); setInterruption(null);
  }

  const capturing = state === "starting" || state === "listening" || state === "stopping";
  return { enabled, toggle, canListen, canSpeak, state, capturing, error, draft, setDraft,
    interruption, interrupt, speak, start, stop, halt, resetTurn };
}
