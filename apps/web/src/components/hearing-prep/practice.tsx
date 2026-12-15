"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, Check } from "lucide-react";
import type { HearingFollowup, HearingReply, HearingSession } from "@ata/shared-types";
import { Challenge, Followup } from "./followup";
import { Debrief } from "./debrief";
import { api } from "@/lib/api";
import { ReferencePanel, TurnReferences } from "./references";
import { SpokenPractice } from "./spoken-practice";
import { useHearingSpeech } from "./use-hearing-speech";
import { ErrorNotice, message, Modal, useLeaveWarning } from "@/components/vault/vault-common";
import common from "@/components/vault/vault.module.css";
import styles from "./hearing.module.css";

export function Practice({ initial, canEdit, close }: {
  initial: HearingSession; canEdit: boolean; close: () => void;
}) {
  const [session, setSession] = useState(initial), [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [latest, setLatest] = useState<HearingSession | null>(null);
  const [cited, setCited] = useState<string[]>([]);
  const [notice, setNotice] = useState("");
  const [dictated, setDictated] = useState(false), [reviewed, setReviewed] = useState(false);
  const voice = useHearingSpeech(session.next_interruption);
  const attempt = useRef({ key: "", id: "" }), lock = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const skipped = session.turns.filter((turn) => turn.action === "skip");
  const editable = canEdit && !session.finished;
  const hasResponse = !!answer.trim() || cited.length > 0;
  const pendingSpeech = voice.capturing || !!voice.draft;
  const blocked = !!session.followup && session.followup.state !== "ready";
  const updateFollowup = useCallback((followup: HearingFollowup | null) => {
    setSession((prev) => ({ ...prev, followup }));
    setReviewed(false); setError(""); setNotice("");
  }, []);
  const dirty = hasResponse || pendingSpeech || !!voice.interruption;
  useLeaveWarning(dirty || busy);
  useEffect(() => {
    if (session.version !== initial.version) heading.current?.focus();
  }, [session.version, initial.version]);

  function leave() {
    voice.halt();
    if (!lock.current && (!dirty || window.confirm("Discard this unsaved turn, including any dictation and citation selection? Saved turns and retained passages stay available."))) close();
  }

  function accept(row: HearingSession) {
    voice.resetTurn(); setDictated(false); setReviewed(false);
    setSession(row); setAnswer(""); setCited([]); setNotice(""); setError(""); setLatest(null);
  }

  async function submit(action: HearingReply["action"] | "reload") {
    if (lock.current || !editable || pendingSpeech || latest) return;
    if (action !== "reload" && blocked) return;
    voice.halt();
    if (action === "skip" && (hasResponse || !window.confirm("Save this question as skipped? It will remain in your transcript."))) return;
    if (action === "answer" && (!answer.trim() || (dictated && !reviewed))) return;
    lock.current = true; setBusy(true); setError("");
    try {
      if (action === "reload") {
        const fresh = await api.hearingSession(session.case_id, session.id);
        if (fresh.version !== session.version && dirty) setLatest(fresh);
        else { setSession(fresh); setReviewed(false); setNotice("Saved progress and references refreshed."); }
        return;
      }
      const body = { action, version: session.version, answer: answer.trim(), reference_ids: cited,
        interruption: voice.interruption, followup_id: session.followup?.id ?? null,
        ...(dictated && action === "answer" ? { origin: "voice_assisted" as const, reviewed_dictation: reviewed } : {}) };
      const key = JSON.stringify(body);
      if (attempt.current.key !== key) attempt.current = { key, id: crypto.randomUUID() };
      const saved = await api.replyToHearing(session.case_id, session.id, { ...body, request_id: attempt.current.id });
      accept(saved);
    } catch (err) { setError(message(err)); }
    finally { lock.current = false; setBusy(false); }
  }

  return <Modal wide title={session.title} busy={busy} onClose={leave}>
    <div className={styles.line}>
      <span className={common.badge}>{session.mode === "bench" ? "The bench" : "Opposing counsel"} · Scripted</span>
      <span className={common.muted} role="status">{busy ? "Working…" : `${session.completed} of ${session.total} saved · ${skipped.length} skipped`}</span>
    </div>
    <div className={styles.steps} aria-hidden="true">
      {Array.from({ length: session.total }, (_, i) => <span key={i} data-state={session.turns[i]?.action || (i === session.completed ? "current" : "later")} />)}
    </div>
    <div className={styles.practice}>
      <section className={styles.prompt}>
        {session.finished ? <>
          <h3 tabIndex={-1} ref={heading}><Check size={22} />Rehearsal complete</h3>
          <p>You answered {session.total - skipped.length} of {session.total} questions. Review the points below or use the outline for your next rehearsal.</p>
        </> : <>
          <p className={common.eyebrow}>Question {session.completed + 1} of {session.total}</p>
          <h3 tabIndex={-1} ref={heading}>{session.next_question}</h3>
          <Followup key={session.followup?.id || session.version} session={session}
            editable={editable && !latest} disabled={busy || voice.state !== "idle" || !!latest}
            update={updateFollowup} setBusy={setBusy} read={voice.enabled && voice.canSpeak ? voice.speak : undefined} />
          {editable ? <>
            <SpokenPractice session={session} voice={voice} disabled={busy || !!latest} answer={answer}
              append={(text) => { setAnswer(text); setDictated(true); setReviewed(false); }} />
            <label className={common.field}>{session.followup?.challenge ? "Your response to the question and follow-up" : "Your response"}
              <textarea className={common.textarea} maxLength={6000} disabled={busy} value={answer}
                placeholder="State your position and explain what supports it." onChange={(e) => {
                  setAnswer(e.target.value); setReviewed(false);
                  if (!e.target.value.trim()) setDictated(false);
                }} />
            </label>
            {dictated && <label className={common.check}>
              <input type="checkbox" checked={reviewed} disabled={busy || pendingSpeech || !!latest} onChange={(e) => setReviewed(e.target.checked)} />
              I checked the voice-assisted response and its references before saving.
            </label>}
            <p className={common.muted}>{dirty ? "Unsaved response" : "Saved responses stay in the transcript and cannot be edited."} · {answer.length} / 6,000</p>
            {notice && <p role="status">{notice}</p>}
            {cited.length > 0 && <div className={common.actions} aria-label="Selected references">
              {session.references.filter((item) => cited.includes(item.id)).map((item) =>
                <button key={item.id} className={common.button} disabled={busy} title={item.source.title}
                  aria-label={`Remove citation R${item.number} from this response`}
                  onClick={() => { setCited(cited.filter((id) => id !== item.id)); setReviewed(false); }}>R{item.number} ×</button>)}
            </div>}
            <ErrorNotice error={error} />
            {latest && <div className={common.notice}>
              <p>Another save advanced this rehearsal. Your text is still in the box above. Copy it before loading the saved progress.</p>
              <p className={styles.reply}>{latest.turns[session.completed]?.answer || "Question skipped"}</p>
              <button className={common.button} disabled={busy} onClick={() => { if (window.confirm("Discard your unsaved response and load the saved transcript?")) accept(latest); }}>Load saved transcript</button>
            </div>}
            <div className={common.actions}>
              <button className={common.primary} disabled={busy || blocked || !answer.trim() || !!latest || pendingSpeech || (dictated && !reviewed)} onClick={() => void submit("answer")}>
                {session.completed + 1 === session.total ? "Save and finish" : "Save and continue"}<ArrowRight size={16} />
              </button>
              <button className={common.button} disabled={busy || blocked || hasResponse || pendingSpeech || !!latest} onClick={() => void submit("skip")}>Skip question</button>
              <button className={common.textButton} disabled={busy || pendingSpeech || !!latest} onClick={() => void submit("reload")}>Refresh saved progress</button>
            </div>
          </> : <p>Only a matter editor can continue this rehearsal.</p>}
        </>}
      </section>
      <aside className={styles.materials}>
        <details className={styles.brief} open={!session.references.length}>
          <summary>Hearing brief</summary>
          <dl>{[["Representing", session.representing], ["Issue", session.issue], ["Relief sought", session.relief], ["Outline", session.outline]].map(([label, value]) =>
            value && <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        </details>
        <ReferencePanel session={session} editable={editable && !latest} busy={busy || voice.state !== "idle"} selected={cited}
          select={(ids) => { setCited(ids); setReviewed(false); setNotice(""); }}
          added={(item) => {
            setSession((prev) => ({ ...prev, references: [...prev.references.filter((r) => r.id !== item.id), item] }));
            setNotice(`R${item.number} retained. Select its checkbox to cite it in this response.`);
          }} />
      </aside>
    </div>
    {session.finished && <Debrief session={session} />}
    <section className={styles.history}>
      <div className={styles.line}><h2>Private transcript</h2>
        <button className={common.button} disabled={busy} onClick={leave}>{editable ? "Pause and close" : "Close"}</button></div>
      {!session.turns.length && <p className={common.status}>Each saved response will appear here.</p>}
      {session.turns.map((turn) => <article key={turn.id} id={"hearing-turn-" + turn.number} tabIndex={-1} className={styles.turn}>
        <p className={common.eyebrow}>Question {turn.number} · {turn.action === "skip" ? "Skipped" : turn.origin === "voice_assisted" ? "Voice-assisted response" : "Typed response"}</p>
        <strong>{turn.question}</strong>
        {turn.followup && <Challenge job={turn.followup} session={session} />}
        {turn.interruption && <p className={styles.challenge}>Scripted interruption · {turn.interruption}</p>}
        {turn.answer && <p className={styles.reply}>{turn.answer}</p>}
        <TurnReferences ids={turn.reference_ids} references={session.references} />
        {session.finished && <button className={common.textButton} onClick={() => {
          heading.current?.focus(); heading.current?.scrollIntoView({ block: "start" });
        }}>Back to debrief ↑</button>}
      </article>)}
    </section>
  </Modal>;
}
