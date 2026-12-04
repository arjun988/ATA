"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getSpeechRecognition, type RecognitionLike } from "@/lib/speech-recognition";
import { toSpeechLocale } from "@/lib/language";

export function useDiaryDictation({ enabled, language, onText }: {
  enabled: boolean; language: string; onText: (text: string) => void;
}) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [interim, setInterim] = useState("");
  const [error, setError] = useState("");
  const recognition = useRef<RecognitionLike | null>(null);
  const pending = useRef("");
  const callback = useRef(onText);
  callback.current = onText;
  const finishRef = useRef<(() => void) | null>(null);
  const stopTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stop = useCallback(() => {
    if (!recognition.current) return;
    setStopping(true);
    try { recognition.current.stop(); } catch { finishRef.current?.(); }
    if (stopTimer.current) clearTimeout(stopTimer.current);
    stopTimer.current = setTimeout(() => finishRef.current?.(), 1800);
  }, []);

  useEffect(() => {
    setSupported(!!getSpeechRecognition());
    const hide = () => { if (document.hidden) stop(); };
    document.addEventListener("visibilitychange", hide);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      if (stopTimer.current) clearTimeout(stopTimer.current);
      const current = recognition.current;
      recognition.current = null; finishRef.current = null;
      if (current) {
        current.onresult = null; current.onend = null; current.onerror = null;
        try { if (current.abort) current.abort(); else current.stop(); } catch { /* Already stopped. */ }
      }
    };
  }, [stop]);

  useEffect(() => { if (!enabled) stop(); }, [enabled, stop]);

  const start = useCallback(() => {
    if (!enabled || recognition.current) return;
    const Recognition = getSpeechRecognition();
    if (!Recognition) { setError("Dictation is unavailable in this browser. You can still type your debrief."); return; }
    setError(""); setInterim(""); pending.current = "";
    const current = new Recognition();
    const seen = new Set<number>();
    current.lang = toSpeechLocale(language); current.continuous = true; current.interimResults = true;
    recognition.current = current;
    const finish = () => {
      if (recognition.current !== current) return;
      if (stopTimer.current) clearTimeout(stopTimer.current);
      if (pending.current.trim()) callback.current(pending.current.trim());
      pending.current = ""; setInterim("");
      recognition.current = null; finishRef.current = null;
      current.onresult = null; current.onend = null; current.onerror = null;
      try { if (current.abort) current.abort(); else current.stop(); } catch { /* Already stopped. */ }
      setListening(false); setStopping(false);
    };
    finishRef.current = finish;
    current.onresult = (event) => {
      if (recognition.current !== current) return;
      const pieces: string[] = []; const partial: string[] = [];
      for (let i = 0; i < event.results.length; i++) {
        const result = event.results[i];
        const words = result?.[0]?.transcript?.trim() || "";
        if (result.isFinal) { if (!seen.has(i)) { seen.add(i); if (words) pieces.push(words); } }
        else if (words) partial.push(words);
      }
      pending.current = partial.join(" "); setInterim(pending.current);
      if (pieces.length) callback.current(pieces.join(" "));
    };
    current.onerror = (event) => {
      if (recognition.current !== current) return;
      const messages: Record<string, string> = {
        "not-allowed": "Microphone permission was denied. Allow it in your browser settings, or type instead.",
        "service-not-allowed": "Speech recognition is blocked by this browser or its settings.",
        "audio-capture": "No microphone is available. Connect one or type your debrief.",
        "network": "Speech recognition lost its connection. Captured text has been kept; you can retry.",
        "no-speech": "No speech was detected. You can try again or type instead.",
      };
      if (event.error !== "aborted") setError(messages[event.error] || "Dictation stopped. Captured text has been kept.");
      finish();
    };
    current.onend = finish;
    try { setListening(true); current.start(); }
    catch { finish(); setError("Could not start the microphone. You can still type your debrief."); }
  }, [enabled, language]);

  return { supported, listening, stopping, interim, error, start, stop };
}
