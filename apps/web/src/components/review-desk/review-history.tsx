"use client";

import { useCallback, useState } from "react";
import type { ReviewDeskContent, ReviewDeskSession } from "@ata/shared-types";
import { api } from "@/lib/api";
import { ErrorNotice, useResource } from "@/components/vault/vault-common";
import { RetainedReader } from "./review-sources";
import { AnswerGrid } from "./review-grid";
import common from "@/components/vault/vault.module.css";
import styles from "./review.module.css";

export function SavedQuestions({ content }: { content: ReviewDeskContent }) {
  return <div className={styles.historyCard}><h3>{content.title}</h3><p>{content.purpose || "No review brief."}</p><ol>{content.questions.map((q) => <li key={q.id}><strong>{q.label}</strong><p>{q.prompt}</p><span className={common.muted}>Answer format: {q.answer_type.replaceAll("_", " ")}</span></li>)}</ol>{!content.questions.length && <p className={common.muted}>No questions saved in this revision.</p>}</div>;
}

export function ReviewHistory({ saved, disabled, canRestore, onUse }: {
  saved: ReviewDeskSession; disabled: boolean; canRestore: boolean; onUse: (content: ReviewDeskContent, number: number) => void;
}) {
  const [offset, setOffset] = useState(0), [selected, setSelected] = useState<number | null>(null);
  const [sourceId, setSourceId] = useState("");
  const load = useCallback(() => api.reviewDeskRevisions(saved.case_id, saved.id, offset), [saved.case_id, saved.id, offset]);
  const history = useResource(load);
  const detailLoad = useCallback(() => selected === null ? Promise.resolve(null) : api.reviewDeskRevision(saved.case_id, saved.id, selected), [saved.case_id, saved.id, selected]);
  const detail = useResource(detailLoad);
  const active = detail.data?.revision === selected ? detail.data : null;
  return <section aria-label="Saved review history"><h3>Saved revisions</h3><p className={common.muted}>Read earlier questions and the documents retained at that point. Reusing questions requires a new save and keeps the current set of documents.</p>
    <ErrorNotice error={history.error} retry={history.reload} />{history.loading && <p role="status">Loading revisions…</p>}
    <div className={`${common.actions} mt-4`}>{history.data?.items.map((item) => <button className={common.button} key={item.revision} disabled={disabled} aria-pressed={selected === item.revision} onClick={() => { setSelected(item.revision); setSourceId(""); }}>Revision {item.revision} · {new Date(item.created_at).toLocaleString()}</button>)}</div>
    <div className={common.pagination}><button className={common.textButton} disabled={disabled || history.loading || !offset} onClick={() => setOffset(offset - 30)}>Newer</button><button className={common.textButton} disabled={disabled || history.loading || !history.data?.has_more} onClick={() => setOffset(offset + 30)}>Older</button></div>
    {selected !== null && <><ErrorNotice error={detail.error} retry={detail.reload} />{detail.loading && <p role="status">Loading revision…</p>}{active && <>
      <p className={common.muted}>Revision {active.revision} · {active.revision_archived ? "Archived at this revision" : "Active at this revision"} · {active.source_count} retained documents</p><SavedQuestions content={active.content} />
      {canRestore && <button className={`${common.button} mt-3`} disabled={disabled || detail.loading} onClick={() => onUse(active.content, active.revision)}>Use these questions in the editor</button>}
      {!!active.source_ids.length && <label className={`${common.field} mt-5`}>Read a document retained in this revision<select className={common.select} value={sourceId} disabled={disabled} onChange={(e) => setSourceId(e.target.value)}><option value="">Select a retained document</option>{active.source_ids.map((id, index) => <option key={id} value={id}>Retained document {index + 1}</option>)}</select></label>}
      {sourceId && active.source_ids.includes(sourceId) && <RetainedReader key={sourceId} caseId={saved.case_id} reviewId={saved.id} sourceId={sourceId} />}
      <details className={common.section}><summary>Read answers at this revision</summary><AnswerGrid key={active.revision} saved={saved} revision={active.revision} /></details>
    </>}</>}
  </section>;
}
