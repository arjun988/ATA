"use client";

import { FormEvent, KeyboardEvent, useEffect, useRef, useState } from "react";
import { ArrowUp, Copy, Loader2, Mic, Square, Volume2, VolumeX } from "lucide-react";
import type { Message } from "@ata/shared-types";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useTts } from "@/hooks/use-tts";
import { useVoiceSession } from "@/hooks/use-voice-session";
import { SourceChip } from "@/components/chat/citation-card";
import { Markdown } from "@/components/chat/markdown";
import { detectClientLanguage, toSpeechLocale } from "@/lib/language";
import { getAutoSpeak, notifyConversationsChanged, setAutoSpeakPref } from "@/lib/events";
import styles from "./talk-experience.module.css";

export function TalkExperience({
  conversationId,
  caseId,
  onConversationCreated,
  embedded = false,
}: {
  conversationId?: string;
  caseId?: string;
  onConversationCreated?: (id: string) => void;
  /** Keep the current matter route when used beside a document. */
  embedded?: boolean;
}) {
  const { user } = useAuth();
  const [id, setId] = useState(conversationId);
  const [linkedCaseId, setLinkedCaseId] = useState<string | undefined>(caseId);
  const [caseTitle, setCaseTitle] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [title, setTitle] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [opening, setOpening] = useState(Boolean(conversationId));
  const [error, setError] = useState<string | null>(null);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [activeLang, setActiveLang] = useState(user?.preferred_language || "en");
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const { speak, stop, speaking } = useTts();

  const voice = useVoiceSession({
    conversationId: id,
    language: activeLang,
    onConfirmedTranscript: (text) => {
      void send(text);
    },
  });

  useEffect(() => setAutoSpeak(getAutoSpeak()), []);

  useEffect(() => {
    if (!speaking) setSpeakingId(null);
  }, [speaking]);

  useEffect(() => {
    const cid = linkedCaseId || caseId;
    if (!cid) {
      setCaseTitle(null);
      return;
    }
    void api
      .getCase(cid)
      .then((c) => setCaseTitle(c.title))
      .catch(() => setCaseTitle(null));
  }, [linkedCaseId, caseId]);

  useEffect(() => {
    if (!conversationId) return;
    setOpening(true);
    void api
      .getConversation(conversationId)
      .then((d) => {
        setMessages(d.messages);
        setTitle(d.title);
        if (d.case_id) setLinkedCaseId(d.case_id);
        const last = [...d.messages].reverse().find((m) => m.language || m.content);
        if (last) {
          const lang = last.language || detectClientLanguage(last.content, activeLang);
          setActiveLang(lang);
          voice.syncLanguageFromText(last.content, lang);
        }
      })
      .catch(() => setError("Could not open this conversation."))
      .finally(() => setOpening(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [messages, loading, voice.transcript]);

  useEffect(() => {
    if (voice.state === "AWAITING_CONFIRMATION" && voice.transcript) {
      const t = setTimeout(() => void voice.confirm(), 350);
      return () => clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voice.state, voice.transcript]);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [input]);

  async function ensureConversation(firstText: string) {
    if (id) return id;
    const conv = await api.createConversation(
      "citizen",
      activeLang || user?.preferred_language || "en",
      firstText.slice(0, 60),
      linkedCaseId || caseId,
    );
    setId(conv.id);
    if (conv.case_id) setLinkedCaseId(conv.case_id);
    onConversationCreated?.(conv.id);
    const caseQ = conv.case_id || linkedCaseId || caseId;
    if (!embedded) window.history.replaceState(null, "", `/talk?c=${conv.id}${caseQ ? `&case=${caseQ}` : ""}`);
    return conv.id;
  }

  async function send(text: string) {
    const content = text.trim();
    if (!content || loading || opening) return;
    stop();
    setError(null);
    setLoading(true);
    setInput("");

    const turnLang = detectClientLanguage(content, activeLang);
    setActiveLang(turnLang);
    voice.syncLanguageFromText(content, turnLang);

    const optimistic: Message = {
      id: `tmp-${Date.now()}`,
      role: "user",
      content,
      language: turnLang,
      created_at: new Date().toISOString(),
    };
    setMessages((m) => [...m, optimistic]);
    try {
      const convId = await ensureConversation(content);
      const reply = await api.sendMessage(convId, content, turnLang);
      const replyLang = reply.language || detectClientLanguage(reply.content, turnLang);
      setActiveLang(replyLang);
      voice.syncLanguageFromText(reply.content, replyLang);
      setMessages((m) => [...m.filter((x) => x.id !== optimistic.id), { ...optimistic, id: `u-${Date.now()}` }, reply]);
      if (!title) setTitle(content.slice(0, 60));
      notifyConversationsChanged();
      if (autoSpeak) {
        setSpeakingId(reply.id);
        void speak(reply.content, toSpeechLocale(replyLang));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
      setMessages((m) => m.filter((x) => x.id !== optimistic.id));
      setInput(content);
    } finally {
      setLoading(false);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void send(input);
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void send(input);
    }
  }

  function speakMessage(m: Message) {
    if (speakingId === m.id) {
      stop();
      setSpeakingId(null);
      return;
    }
    stop();
    setSpeakingId(m.id);
    void speak(m.content, toSpeechLocale(m.language || detectClientLanguage(m.content, activeLang)));
  }

  const recording = voice.state === "RECORDING" || voice.state === "TRANSCRIBING";
  const voiceBusy = opening || loading || voice.state === "PROCESSING" || voice.state === "AWAITING_CONFIRMATION";
  const statusLabel = recording ? "Listening" : voiceBusy ? "Processing" : speaking ? "Speaking" : error || voice.error ? "Error" : "Ready";

  function onVoiceClick() {
    if (speaking) {
      stop();
      setSpeakingId(null);
      return;
    }
    if (recording) {
      void voice.stop();
      return;
    }
    void voice.start();
  }

  return (
    <div className={embedded ? styles.experience + " " + styles.embedded : styles.experience}>
      {!embedded && (
        <header className={styles.header}>
          <div>
            <p className={styles.context}>{caseTitle ? "Matter / " + caseTitle : "Conversations"}</p>
            <h1>{title || "New conversation"}</h1>
          </div>
        </header>
      )}
      <div ref={scrollRef} className={styles.scrollArea} role="region" aria-label="Conversation messages" tabIndex={0}>
        <div className={styles.document}>
          {opening && <p className={styles.processing} role="status"><Loader2 size={16} className={styles.spinner} aria-hidden="true" />Opening conversation…</p>}
          {!opening && messages.length === 0 && !error && (
            <div className={styles.empty}>
              <h2>{embedded ? "Ask about this matter" : "Begin with a question"}</h2>
              <p>{embedded ? "Your conversation stays linked to this matter. Ask a question or use voice below." : "Describe your situation or question. You can type, or use voice where your browser supports it."}</p>
            </div>
          )}
          {messages.map((message) => (
            <article key={message.id} className={message.role === "user" ? styles.userMessage : styles.answer}>
              <div className={styles.messageHeading}>
                <h2>{message.role === "user" ? "You" : "A.T.A."}</h2>
                {message.structured?.kind === "clarification" && <span>Clarification</span>}
              </div>
              <div className={styles.messageBody}>
                {message.role === "user" ? <p className={styles.userText}>{message.content}</p> : <Markdown text={message.content} />}
              </div>
              {message.role !== "user" && (
                <>
                  {typeof message.structured?.uncertainty === "string" && message.structured.uncertainty.trim() && (
                    <p className={styles.uncertainty}>{message.structured.uncertainty}</p>
                  )}
                  {message.citations && message.citations.length > 0 && (
                    <div className={styles.sources}>
                      <p>Sources</p>
                      <div>{message.citations.map((citation, index) => <SourceChip key={citation.source_url + "-" + index} citation={citation} index={index} />)}</div>
                    </div>
                  )}
                  {typeof message.structured?.details === "string" && message.structured.details.trim() && (
                    <details className={styles.details}>
                      <summary>Full explanation</summary>
                      <div className={styles.messageBody}><Markdown text={message.structured.details} /></div>
                    </details>
                  )}
                  <div className={styles.messageActions}>
                    <button type="button" onClick={() => speakMessage(message)}>
                      {speakingId === message.id ? <Square size={14} aria-hidden="true" /> : <Volume2 size={15} aria-hidden="true" />}
                      {speakingId === message.id ? "Stop reading" : "Read aloud"}
                    </button>
                    <button type="button" onClick={() => void navigator.clipboard?.writeText(message.content)}><Copy size={14} aria-hidden="true" />Copy</button>
                  </div>
                </>
              )}
            </article>
          ))}
          {loading && <p className={styles.processing} role="status"><Loader2 size={16} className={styles.spinner} aria-hidden="true" />Preparing a response…</p>}
        </div>
      </div>
      <div className={styles.composerDock}>
        <div className={styles.composerInner}>
          {(error || voice.error) && <p className={styles.error} role="alert">{error || voice.error}</p>}
          {voice.transcript && (
            <details className={styles.transcript} open={recording || voice.state === "AWAITING_CONFIRMATION" || undefined}>
              <summary>{recording ? "Live transcript" : "Last voice transcript"}</summary>
              <p>{voice.transcript}</p>
            </details>
          )}
          <form onSubmit={onSubmit} className={styles.composer}>
            <label className={styles.visuallyHidden} htmlFor={embedded ? "matter-conversation-input" : "conversation-input"}>Your message</label>
            <textarea
              id={embedded ? "matter-conversation-input" : "conversation-input"}
              ref={inputRef} rows={2} value={input}
              onChange={(event) => setInput(event.target.value)} onKeyDown={onKeyDown}
              placeholder={embedded ? "Ask a question about this matter…" : "Write your question…"}
            />
            <button type="submit" disabled={opening || loading || !input.trim()} aria-label="Send message" className={styles.sendButton}><ArrowUp size={19} aria-hidden="true" /></button>
          </form>
          <div className={styles.voiceDock}>
            <div className={styles.voiceControls}>
              <button type="button" onClick={onVoiceClick} disabled={voiceBusy && !recording && !speaking} aria-label={speaking ? "Stop reading aloud" : recording ? "Stop listening" : "Start voice input"} aria-pressed={recording} className={recording || speaking ? styles.voiceActive : undefined}>
                {recording || speaking ? <Square size={14} aria-hidden="true" /> : <Mic size={16} aria-hidden="true" />}
                {speaking ? "Stop audio" : recording ? "Stop" : "Voice"}
              </button>
              <span className={styles.status} role="status" aria-live="polite">{statusLabel}</span>
            </div>
            <button
              type="button" aria-pressed={autoSpeak}
              aria-label={autoSpeak ? "Turn automatic spoken replies off" : "Turn automatic spoken replies on"}
              onClick={() => {
                if (speaking) stop();
                setAutoSpeak((value) => { setAutoSpeakPref(!value); return !value; });
              }}
            >
              {autoSpeak ? <Volume2 size={16} aria-hidden="true" /> : <VolumeX size={16} aria-hidden="true" />}
              <span>Read replies {autoSpeak ? "on" : "off"}</span>
            </button>
          </div>
          <p className={styles.notice}>General legal information. Review sources before relying on an answer.</p>
        </div>
      </div>
    </div>
  );
}
