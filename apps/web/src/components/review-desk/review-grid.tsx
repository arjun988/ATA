"use client";

import { useCallback, useRef, useState } from "react";
import type { ReviewCell, ReviewCellCitation, ReviewCellStatus, ReviewDeskQuestion, ReviewDeskSession } from "@ata/shared-types";
import { api } from "@/lib/api";
import { ErrorNotice, message, Modal, useLeaveWarning, useResource } from "@/components/vault/vault-common";
import common from "@/components/vault/vault.module.css";
import styles from "./review.module.css";

const label = (value: string) => value.replaceAll("_", " ");

export function AnswerGrid({ saved, revision = saved.version, canEdit = false, onSaved }: {
  saved: ReviewDeskSession; revision?: number; canEdit?: boolean; onSaved?: (row: ReviewDeskSession) => void;
}) {
  const [offset, setOffset] = useState(0);
  const [selection, setSelection] = useState<{ sourceId: string; filename: string; question: ReviewDeskQuestion; cell?: ReviewCell } | null>(null);
  const load = useCallback(() => api.reviewDeskGrid(saved.case_id, saved.id, revision, offset), [saved.case_id, saved.id, revision, offset]);
  const grid = useResource(load);
  return <section aria-label="Document answer grid">
    <p className={common.notice}>Manual answers · revision {revision}. A saved entry records your review, not a legal verification. Question changes mark existing answers as needing review. Dates and amounts retain the wording you enter. Generated suggestions and their separate reviewer decisions are available in Evidence runs.</p>
    <ErrorNotice error={grid.error} retry={grid.reload} />{grid.loading && <p role="status">Loading answers…</p>}
    {grid.data && (!grid.data.questions.length || !grid.data.sources.length) && <p className={common.notice}>Save questions and retain at least one document to begin answering.</p>}
    {grid.data && !!grid.data.questions.length && !!grid.data.sources.length && <div className={styles.gridScroll} tabIndex={0} role="region" aria-label="Scrollable answers by document and question"><table className={styles.answerTable}>
      <caption className={common.muted}>Documents as rows, saved questions as columns. Open a cell to read or edit.</caption>
      <thead><tr><th scope="col">Document</th>{grid.data.questions.map((q) => <th key={q.id} scope="col" title={q.prompt}>{q.label}</th>)}</tr></thead>
      <tbody>{grid.data.sources.map((source) => <tr key={source.id}><th scope="row">{source.filename}</th>{grid.data!.questions.map((question) => {
        const cell = grid.data!.cells.find((c) => c.source_id === source.id && c.question_id === question.id);
        return <td key={question.id}><button className={styles.cellButton} onClick={() => setSelection({ sourceId: source.id, filename: source.filename, question, cell })} aria-label={`${question.label} in ${source.filename}`}>
          <span className={common.badge}>{cell?.stale ? "Question changed · review needed" : label(cell?.status || "unanswered")}</span>
          <span>{cell?.answer ? (cell.answer.length > 160 ? cell.answer.slice(0, 160) + "…" : cell.answer) : "Open cell"}</span>
          {cell && <small>Manual · {cell.citations.length} source excerpts</small>}
        </button></td>;
      })}</tr>)}</tbody>
    </table></div>}
    <div className={common.pagination}><span>Document page {Math.floor(offset / 5) + 1}</span><button className={common.textButton} disabled={grid.loading || !offset} onClick={() => setOffset(offset - 5)}>Previous</button><button className={common.textButton} disabled={grid.loading || offset + 5 >= (grid.data?.total_sources || 0)} onClick={() => setOffset(offset + 5)}>Next</button></div>
    {selection && <CellEditor key={`${selection.sourceId}:${selection.question.id}`} saved={saved} {...selection} canEdit={canEdit && revision === saved.version && grid.data?.version === saved.version} onClose={() => setSelection(null)} onSaved={(row) => { setSelection(null); onSaved?.(row); }} />}
  </section>;
}

function CellEditor({ saved, sourceId, filename, question, cell, canEdit, onClose, onSaved }: {
  saved: ReviewDeskSession; sourceId: string; filename: string; question: ReviewDeskQuestion; cell?: ReviewCell; canEdit: boolean;
  onClose: () => void; onSaved: (row: ReviewDeskSession) => void;
}) {
  const initial = { status: cell?.status || "unanswered" as ReviewCellStatus, answer: cell?.answer || "", notes: cell?.notes || "", citations: cell?.citations || [] };
  const [value, setValue] = useState(initial), [ack, setAck] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [selected, setSelected] = useState<ReviewCellCitation | null>(null);
  const lock = useRef(false), attempt = useRef({ key: "", id: "" });
  const sourceLoad = useCallback(() => api.reviewDeskSource(saved.case_id, saved.id, sourceId), [saved.case_id, saved.id, sourceId]);
  const source = useResource(sourceLoad);
  const dirty = JSON.stringify(value) !== JSON.stringify(initial);
  useLeaveWarning(dirty || busy);
  const change = (patch: Partial<typeof value>) => { setValue((old) => ({ ...old, ...patch })); setAck(false); };
  async function save() {
    if (lock.current || !canEdit || !ack) return;
    lock.current = true; setBusy(true); setError("");
    const body = { ...value, citations: value.citations.map(({ start, end, quote }) => ({ start, end, quote })), version: saved.version, acknowledge_review: true };
    const key = JSON.stringify(body);
    if (attempt.current.key !== key) attempt.current = { key, id: crypto.randomUUID() };
    try { onSaved(await api.saveReviewDeskCell(saved.case_id, saved.id, sourceId, question.id, { ...body, request_id: attempt.current.id })); }
    catch (err) { setError(`${message(err)} Your entry is kept here. Copy it before closing if you need to reload the review.`); }
    finally { lock.current = false; setBusy(false); }
  }
  return <Modal title={question.label} wide busy={busy} onClose={() => { if (!lock.current && (!dirty || window.confirm("Discard unsaved cell changes?"))) onClose(); }}>
    <p className={common.muted}>{filename} · {question.prompt}</p>
    {cell?.stale && <div className={common.notice}>This answer was saved for an earlier question: <strong>{cell.question.prompt}</strong>. Review the answer and excerpts against the current question before saving.</div>}
    <div className={`${common.form} mt-4`}>
      <label className={common.field}>Answer state<select className={common.select} value={value.status} disabled={busy || !canEdit} onChange={(e) => { const status = e.target.value as ReviewCellStatus; change({ status, answer: status === "answered" ? value.answer : "", ...(status === "unanswered" ? { notes: "", citations: [] } : {}) }); }}>
        <option value="unanswered">Unanswered / clear entry</option><option value="answered">Answered</option><option value="not_found">Not found in this document</option><option value="not_applicable">Not applicable</option>
      </select></label>
      {value.status === "answered" && <label className={common.field}>Manual answer{question.answer_type === "yes_no" ? <select className={common.select} value={value.answer} disabled={busy || !canEdit} onChange={(e) => change({ answer: e.target.value })}><option value="">Choose</option><option>Yes</option><option>No</option></select> : <textarea className={common.textarea} value={value.answer} maxLength={5000} readOnly={!canEdit} disabled={busy} onChange={(e) => change({ answer: e.target.value })} />}</label>}
      {value.status !== "unanswered" && <label className={common.field}>Reviewer notes<textarea className={common.textarea} value={value.notes} maxLength={3000} readOnly={!canEdit} disabled={busy} onChange={(e) => change({ notes: e.target.value })} /></label>}
      <h3>Supporting excerpts · {value.citations.length} / 3</h3>
      {value.citations.map((cite, index) => <div className={common.notice} key={index}><blockquote>{cite.quote}</blockquote><small>{cite.pages?.length ? `Physical page ${cite.pages.join(", ")} · ` : ""}Characters {cite.start}–{cite.end}</small>{canEdit && <button className={common.textButton} disabled={busy} onClick={() => change({ citations: value.citations.filter((_, i) => i !== index) })}>Remove excerpt</button>}</div>)}
      <ErrorNotice error={source.error} retry={source.reload} />{source.loading && <p role="status">Loading retained source…</p>}
      {source.data && <><p className={common.muted}>Select an exact excerpt in the retained text below, then add it. Text matches support traceability; they do not verify the answer. Page numbers refer to physical file pages, not printed labels.</p>
        <textarea className={`${common.textarea} ${styles.sourceSelect}`} aria-label="Retained text; select an excerpt" readOnly value={source.data.snapshot.extracted_text} onSelect={(e) => {
          const element = e.currentTarget, raw = source.data!.snapshot.extracted_text;
          // Textareas normalize CRLF; retain original offsets and exact quotes, including legacy sources.
          const rawBoundary = (at: number) => { let i = 0, seen = 0; for (; i < raw.length && seen < at; i++, seen++) { if (raw[i] === "\r" && raw[i + 1] === "\n") i++; } return i; };
          const from = rawBoundary(element.selectionStart), to = rawBoundary(element.selectionEnd);
          const quote = raw.slice(from, to);
          const start = Array.from(raw.slice(0, from)).length;
          const end = start + Array.from(quote).length;
          setSelected(quote && end - start <= 2000 ? { start, end, quote, pages: source.data!.snapshot.pages?.filter((p) => p.start < end && p.end > start).map((p) => p.number) } : null);
        }} />
        <button className={common.button} disabled={!canEdit || busy || value.status === "unanswered" || !selected || value.citations.length >= 3} onClick={() => { if (selected) { change({ citations: [...value.citations, selected] }); setSelected(null); } }}>Add selected excerpt (up to 2,000 characters)</button></>}
      <ErrorNotice error={error} />
      {canEdit && <><label className={common.check}><input type="checkbox" checked={ack} disabled={busy} onChange={(e) => setAck(e.target.checked)} />I reviewed this manual entry and its source references. Saving does not certify legal correctness.</label><button className={common.primary} disabled={busy || !ack || (value.status === "answered" && !value.answer.trim()) || (!dirty && !cell?.stale)} onClick={() => void save()}>{busy ? "Saving…" : "Save cell as a new revision"}</button></>}
    </div>
  </Modal>;
}
