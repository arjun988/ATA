"use client";

import { useState } from "react";
import { Mic, Pause, Square, Volume2 } from "lucide-react";
import type { HearingSession } from "@ata/shared-types";
import type { useHearingSpeech } from "./use-hearing-speech";
import { ErrorNotice } from "@/components/vault/vault-common";
import common from "@/components/vault/vault.module.css";
import styles from "./hearing.module.css";

export function SpokenPractice({ session, voice, disabled, answer, append }: {
  session: HearingSession; voice: ReturnType<typeof useHearingSpeech>; disabled: boolean;
  answer: string; append: (value: string) => void;
}) {
  const [language, setLanguage] = useState("en"), [delay, setDelay] = useState(0);
  const { enabled, state, capturing, draft, interruption } = voice;
  const role = session.mode === "bench" ? "Bench" : "Opposing counsel";
  const combined = [answer.trimEnd(), draft.trim()].filter(Boolean).join("\n\n");
  const overflow = combined.length - 6000;
  const playing = state === "speaking";
  const canInterrupt = !!session.next_interruption && !interruption;

  return <section className={styles.voice} aria-label="Spoken practice">
    <div className={styles.voiceHead}>
      <label className={common.check}>
        <input type="checkbox" checked={enabled} disabled={disabled} onChange={(e) => voice.toggle(e.target.checked)}
          aria-describedby="speech-disclosure" />Enable browser speech
      </label>
      <span className={common.muted} role="status">{!enabled ? "Off" : state === "starting" ? "Starting microphone…" :
        state === "listening" ? "Listening…" : state === "stopping" ? "Finishing dictation…" : playing ? "Reading aloud…" : "Mic off"}</span>
    </div>
    <p id="speech-disclosure" className={common.muted}>Your browser may send audio or prompt text to its speech service. Use only with approved material. A.T.A. saves the response you submit and receives no audio.</p>
    {enabled && <>
      {voice.canListen ? <div className={styles.speechOptions}>
        <label className={common.field}>Dictation language
          <select className={common.select} disabled={disabled || capturing} value={language} onChange={(e) => setLanguage(e.target.value)}>
            <option value="en">English (India)</option><option value="hi">हिन्दी</option><option value="mr">मराठी</option>
          </select>
        </label>
        {canInterrupt && <label className={common.field}>{role} interruption
          <select className={common.select} value={delay} disabled={disabled || capturing} onChange={(e) => setDelay(Number(e.target.value))}>
            <option value={0}>On request</option><option value={20}>After 20 seconds</option><option value={40}>After 40 seconds</option>
          </select>
        </label>}
      </div> : <p className={common.muted}>Dictation is unavailable in this browser. You can still type.</p>}
      {!voice.canSpeak && <p className={common.muted}>Read-aloud is unavailable. Questions and interruptions will appear as text.</p>}
      <div className={common.actions}>
        {voice.canSpeak && (playing ?
          <button className={common.button} onClick={voice.halt}><Square size={14} />Stop playback</button> :
          <button className={common.button} disabled={disabled || capturing} onClick={() => voice.speak(session.next_question || "")}>
            <Volume2 size={16} />Read question
          </button>)}
        {voice.canListen && (capturing ?
          <button className={common.primary} onClick={() => state === "listening" ? voice.stop() : voice.halt()}>
            <Square size={14} />{state === "listening" ? "Stop dictation" : "Stop now"}
          </button> :
          <button className={common.primary} disabled={disabled || !!draft} onClick={() => voice.start(language, delay)}>
            <Mic size={15} />{playing ? "Interrupt and dictate" : "Start dictation"}
          </button>)}
        {canInterrupt && <button className={common.button} disabled={disabled || state === "starting" || state === "stopping"} onClick={voice.interrupt}>
          <Pause size={14} />Challenge me
        </button>}
      </div>
      {voice.canListen && <p className={common.muted}>Dictation lasts up to two minutes. A challenge stops the microphone. Review the captured text before restarting. Prompts stay in English.</p>}
    </>}
    {interruption && <div className={styles.challenge}>
      <p className={common.eyebrow}>{role} interruption · Scripted</p>
      <p role="status">{interruption}</p>
      {enabled && voice.canSpeak && <button className={common.textButton} disabled={disabled || capturing || playing} onClick={() => voice.speak(interruption)}>Read interruption</button>}
    </div>}
    <ErrorNotice error={voice.error} />
    {capturing && <p className={styles.live}>{draft || "Recognized words will appear here."}</p>}
    {!capturing && !!draft && <>
      <label className={common.field}>Review dictation · unsaved
        <textarea className={common.textarea} value={draft} disabled={disabled} onChange={(e) => voice.setDraft(e.target.value)} />
      </label>
      <p className={common.muted}>Check names, dates and citations. Add the text to your response or discard it before saving.</p>
      {overflow > 0 && <p role="alert">Shorten the dictation or response by {overflow} characters to fit.</p>}
      <div className={common.actions}>
        <button className={common.button} disabled={disabled || !draft.trim() || overflow > 0}
          onClick={() => { voice.halt(); append(combined); voice.setDraft(""); }}>Add to response</button>
        <button className={common.textButton} disabled={disabled} onClick={() => {
          if (window.confirm("Discard this dictation? The text in your response will stay.")) voice.setDraft("");
        }}>Discard dictation</button>
      </div>
    </>}
  </section>;
}
