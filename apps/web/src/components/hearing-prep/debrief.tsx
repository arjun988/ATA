"use client";

import { useCallback, useState } from "react";
import type { HearingSession } from "@ata/shared-types";
import { api } from "@/lib/api";
import { ErrorNotice, useResource } from "@/components/vault/vault-common";
import { TurnReferences } from "./references";
import common from "@/components/vault/vault.module.css";
import styles from "./hearing.module.css";

function Jump({ number }: { number: number }) {
  return <button className={common.textButton} onClick={() => {
    const article = document.getElementById("hearing-turn-" + number);
    article?.focus({ preventScroll: true });
    article?.scrollIntoView({ block: "start" });
  }}>View question {number} ↓</button>;
}

export function Debrief({ session }: { session: HearingSession }) {
  const [outline, setOutline] = useState(false);
  const { data, error, loading, reload } = useResource(useCallback(
    () => api.hearingDebrief(session.case_id, session.id), [session.case_id, session.id]));
  if (loading) return <p role="status">Reviewing saved responses…</p>;
  if (!data || data.version !== session.version) return <ErrorNotice
    error={error || "The rehearsal has changed. Reopen it to review the latest transcript."} retry={reload} />;
  return <section className={styles.debrief} aria-label="Private debrief">
    <div className={styles.line}>
      <div className={common.actions} role="group" aria-label="Debrief view">
        <button className={outline ? common.button : common.primary} aria-pressed={!outline}
          onClick={() => setOutline(false)}>Review points · {data.findings.length}</button>
        <button className={outline ? common.primary : common.button} aria-pressed={outline}
          onClick={() => setOutline(true)}>Argument outline</button>
      </div>
      <span className={common.muted}>{data.cited} of {session.references.length} passages cited</span>
    </div>
    {outline ? <>
      <p className={common.muted}>Use these prompts and shortened excerpts to rehearse. Check every excerpt in the full answer before relying on it.</p>
      <div className={styles.position}>
        <p className={common.eyebrow}>For {session.representing}</p>
        <p>{session.issue}</p><p><strong>Order sought</strong> · {session.relief}</p>
      </div>
      {data.outline.map((part) => <article key={part.number} className={styles.point}>
        <div className={styles.line}><h3>{part.number}. {part.title}</h3><Jump number={part.number} /></div>
        <p>{part.cue}</p>
        {part.excerpt ? <blockquote>{part.excerpt}</blockquote> : <p className={common.muted}>Prepare this part for your next rehearsal.</p>}
        <TurnReferences ids={part.reference_ids} references={session.references} />
      </article>)}
    </> : <>
      <p className={common.muted}>Local checks cover gaps, short answers and some date differences in linked records. They can miss conflicts. Verify each source and legal point independently.</p>
      {!data.findings.length && <p className={common.notice}>No gaps flagged by these checks. Review the argument outline for your next rehearsal.</p>}
      {data.findings.map((item, index) => <article key={index} className={styles.point}>
        <div className={styles.line}><h3>{item.reason}</h3><Jump number={item.number} /></div>
        <p>{item.next_step}</p>
        {item.kind === "date" && <div className={styles.comparison}>
          <blockquote><strong>Answer</strong>{item.answer_excerpt}</blockquote>
          <blockquote><strong>Record</strong>{item.source_excerpt}</blockquote>
        </div>}
        <TurnReferences ids={item.reference_ids} references={session.references} />
      </article>)}
    </>}
  </section>;
}
