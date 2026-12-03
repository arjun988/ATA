"use client";

import { useCallback, useRef, useState } from "react";
import type { VoiceState } from "@ata/shared-types";
import { api } from "@/lib/api";
import { nextSttLocale, toSpeechLocale } from "@/lib/language";

import { getSpeechRecognition, type RecognitionLike } from "@/lib/speech-recognition";

export function useVoiceSession({
  conversationId,
  language = "en",
  onConfirmedTranscript,
}: {
  conversationId?: string;
  /** Base language code like "en" or "hi" — oscillates after each turn */
  language?: string;
  onConfirmedTranscript?: (text: string) => void;
}) {
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [state, setState] = useState<VoiceState>("IDLE");
  const [transcript, setTranscript] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [speechLang, setSpeechLang] = useState(() => toSpeechLocale(language));
  const recognitionRef = useRef<RecognitionLike | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const speechLangRef = useRef(speechLang);

  const setOscillatingLang = useCallback((locale: string) => {
    speechLangRef.current = locale;
    setSpeechLang(locale);
  }, []);

  /** Call after each user/assistant turn so STT follows the conversation language. */
  const syncLanguageFromText = useCallback(
    (text: string, langHint?: string) => {
      const next = nextSttLocale(text, langHint || language, language);
      setOscillatingLang(next);
    },
    [language, setOscillatingLang],
  );

  const transition = useCallback(async (sid: string, event: string, text?: string) => {
    try {
      const updated = (await api.voiceTransition(sid, event, text)) as {
        state: VoiceState;
        transcript?: string;
      };
      setState(updated.state);
      if (updated.transcript) setTranscript(updated.transcript);
      return updated;
    } catch (e) {
      console.warn("voice transition failed", e);
      return null;
    }
  }, []);

  const ensureSession = useCallback(async () => {
    if (sessionIdRef.current) return sessionIdRef.current;
    try {
      const session = (await api.createVoiceSession({
        conversation_id: conversationId,
        language: speechLangRef.current.slice(0, 2),
        consent_given: true,
      })) as { id: string; state: VoiceState };
      sessionIdRef.current = session.id;
      setSessionId(session.id);
      setState(session.state);
      return session.id;
    } catch (e) {
      const localId = `local-${Date.now()}`;
      sessionIdRef.current = localId;
      setSessionId(localId);
      setState("IDLE");
      console.warn("voice session create failed; continuing locally", e);
      return localId;
    }
  }, [conversationId]);

  const start = useCallback(async () => {
    setError(null);
    try {
      const sid = await ensureSession();
      setState("RECORDING");
      if (!sid.startsWith("local-")) {
        await transition(sid, "start_recording");
      }

      const Recognition = getSpeechRecognition();
      if (!Recognition) {
        setError("Speech recognition unavailable in this browser. Please type instead.");
        setState("ERROR");
        if (!sid.startsWith("local-")) {
          await transition(sid, "error");
          await transition(sid, "reset");
        } else {
          setState("IDLE");
        }
        return;
      }

      const recognition = new Recognition();
      // Oscillating locale — never lock forever to hi-IN (forces Devanagari on English)
      recognition.lang = speechLangRef.current || "en-IN";
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.onresult = (event) => {
        const results = event.results as ArrayLike<{
          0: { transcript: string };
          isFinal?: boolean;
        }>;
        let interim = "";
        let finalText = "";
        for (let i = 0; i < results.length; i++) {
          const r = results[i];
          const piece = r?.[0]?.transcript || "";
          if (r?.isFinal) finalText += piece;
          else interim += piece;
        }
        const text = (finalText || interim).trim();
        setTranscript(text);
        if (finalText.trim()) {
          setState("AWAITING_CONFIRMATION");
          syncLanguageFromText(finalText.trim());
          void (async () => {
            if (!sid.startsWith("local-")) {
              await transition(sid, "stop_recording");
              await transition(sid, "transcript_ready", finalText.trim());
            }
          })();
        }
      };
      recognition.onerror = (event) => {
        if (event.error === "aborted" || event.error === "no-speech") {
          setState("IDLE");
          return;
        }
        setError(event.error || "Speech recognition failed. You can type instead.");
        setState("ERROR");
        if (!sid.startsWith("local-")) void transition(sid, "error");
      };
      recognition.onend = () => {
        // Some browsers end without a final flag — promote last transcript
        setTranscript((current) => {
          if (current.trim()) {
            setState((s) => (s === "RECORDING" || s === "TRANSCRIBING" ? "AWAITING_CONFIRMATION" : s));
            syncLanguageFromText(current.trim());
            if (!sid.startsWith("local-")) {
              void transition(sid, "stop_recording");
              void transition(sid, "transcript_ready", current.trim());
            }
          } else {
            setState((s) => (s === "RECORDING" ? "IDLE" : s));
          }
          return current;
        });
      };
      recognitionRef.current = recognition;
      recognition.start();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not start voice session");
      setState("ERROR");
    }
  }, [ensureSession, transition, syncLanguageFromText]);

  const stop = useCallback(async () => {
    recognitionRef.current?.stop();
  }, []);

  const confirm = useCallback(async () => {
    const sid = sessionIdRef.current;
    if (!transcript) return;
    setState("PROCESSING");
    syncLanguageFromText(transcript);
    if (sid && !sid.startsWith("local-")) {
      try {
        await api.confirmVoice(sid, transcript);
      } catch (e) {
        console.warn("voice confirm failed", e);
      }
    }
    onConfirmedTranscript?.(transcript);
    setState("IDLE");
  }, [transcript, onConfirmedTranscript, syncLanguageFromText]);

  const reject = useCallback(async () => {
    const sid = sessionIdRef.current;
    if (sid && !sid.startsWith("local-")) {
      await transition(sid, "reject");
    }
    setTranscript("");
    await start();
  }, [transition, start]);

  return {
    state,
    transcript,
    error,
    speechLang,
    start,
    stop,
    confirm,
    reject,
    sessionId,
    syncLanguageFromText,
  };
}
