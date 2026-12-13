"use client";

import { useCallback, useRef, useState } from "react";
import type { ReviewDeskSession, ReviewGeneratedResult, ReviewRunItem, ReviewDecisionSave } from "@ata/shared-types";
import { api } from "@/lib/api";
import { ErrorNotice, Modal, message, useLeaveWarning, useResource } from "@/components/vault/vault-common";
import { RetainedReader } from "./review-sources";
import common from "@/components/vault/vault.module.css";
import styles from "./review.module.css";

export function ReviewSuggestion({ saved, jobId, item, result, canEdit, onSaved, onEditing }: {
  saved: ReviewDeskSession; jobId: string; item: ReviewRunItem; result: ReviewGeneratedResult; canEdit: boolean;
  onSaved: () => void; onEditing: (value: boolean) => void;
}) {
  const [open, setOpen] = useState(false), [history, setHistory] = useState(false);
  const label = { answered: "Suggested answer", partial: "Partial suggestion", insufficient: "Insufficient evidence", unverified: "Unverified response withheld" }[result.status];
  return <div className={styles.suggestion}>
    <div className={styles.metrics}><span className={common.badge}>{label}</span><span className={common.badge}>Human review required</span></div>
    <p className={common.muted}>{result.coverage.sent_characters.toLocaleString()} of {result.coverage.source_characters.toLocaleString()} retained characters considered. {result.coverage.full_retained_text ? "Full retained text was available." : "Only selected excerpts were available; information may be missing."} Exact quotation checks do not verify an interpretation.</p>
    {result.coverage.needs_review_pages.length > 0 && <p className={common.notice}>Extraction needs review on physical pages {result.coverage.needs_review_pages.join(", ")}. Check the original file.</p>}
    {result.status === "insufficient" && <p>No supported answer was produced. This does not establish that information is absent from the document.</p>}
    {result.status === "unverified" && <p>The response failed structural or quotation checks. Rejected model text is not displayed or saved.</p>}
    {result.claims.map((claim, index) => <div key={index}><p className={styles.suggestionText}>{claim.text}</p>{claim.citations.map((cite) => <figure key={cite.id} className={styles.runExcerpt}><blockquote>{cite.quote}</blockquote><figcaption>{cite.id} · Characters {cite.start}–{cite.end} · {cite.pages?.length ? `Physical pages ${cite.pages.join(", ")}` : "No page location available"}</figcaption></figure>)}</div>)}
    {item.question_changed && <p className={common.notice}>This question has changed or been removed. Any existing decision applies to the old wording; start a new run before accepting an answer for the current question.</p>}
    {item.decision && <div className={common.notice}><strong>Reviewer decision {item.decision.number}: {item.decision.status.replaceAll("_", " ")}</strong>{item.decision.answer && <p className={styles.suggestionText}>{item.decision.answer}</p>}{item.decision.notes && <p>{item.decision.notes}</p>}<small>Saved at review revision {item.decision.review_version}. Manual grid unchanged.</small></div>}
    <div className={common.actions}>
      <button className={common.button} disabled={!canEdit} onClick={() => { onEditing(true); setOpen(true); }}>Review suggestion</button>
      <button className={common.textButton} onClick={() => setHistory(!history)}>{history ? "Hide decision history" : "Decision history"}</button>
    </div>
    {history && <DecisionHistory saved={saved} jobId={jobId} itemId={item.id} />}
    {open && <DecisionEditor saved={saved} jobId={jobId} item={item} result={result} onClose={() => { setOpen(false); onEditing(false); }} onSaved={() => { setOpen(false); onEditing(false); onSaved(); }} />}
  </div>;
}

function DecisionEditor({ saved, jobId, item, result, onClose, onSaved }: {
  saved: ReviewDeskSession; jobId: string; item: ReviewRunItem; result: ReviewGeneratedResult; onClose: () => void; onSaved: () => void;
}) {
  const initial = useRef({ status: item.decision?.status || "needs_review" as ReviewDecisionSave["status"],
    answer: item.decision?.answer || result.claims.map((c) => c.text).join("\n\n"), notes: item.decision?.notes || "",
    citation_ids: item.decision?.citation_ids || result.claims.flatMap((c) => c.citations.map((cite) => cite.id)),
    decision_version: item.decision?.number || 0 });
  const [value, setValue] = useState(initial.current), [ack, setAck] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const lock = useRef(false), attempt = useRef({ key: "", id: "" });
  const dirty = JSON.stringify(value) !== JSON.stringify(initial.current);
  const acceptAllowed = ["answered", "partial"].includes(result.status) && !item.question_changed;
  const citations = result.claims.flatMap((c) => c.citations);
  useLeaveWarning(dirty || busy);
  const change = (patch: Partial<typeof value>) => { setValue((v) => ({ ...v, ...patch })); setAck(false); };
  async function save() {
    if (lock.current || !ack) return;
    lock.current = true; setBusy(true); setError("");
    const body = { version: saved.version, decision_version: value.decision_version, status: value.status,
      answer: value.status === "accepted" ? value.answer : "", notes: value.notes,
      citation_ids: value.status === "accepted" ? value.citation_ids : [], acknowledge_review: true };
    const key = JSON.stringify(body);
    if (attempt.current.key !== key) attempt.current = { key, id: crypto.randomUUID() };
    try { await api.saveReviewDecision(saved.case_id, saved.id, jobId, item.id, { ...body, id: attempt.current.id }); onSaved(); }
    catch (err) { setError(`${message(err)} Your edits are kept here. Copy them before closing if you need to reload.`); }
    finally { lock.current = false; setBusy(false); }
  }
  return <Modal title="Review generated suggestion" wide busy={busy} onClose={() => { if (!lock.current && (!dirty || window.confirm("Discard unsaved reviewer changes?"))) onClose(); }}>
    <p className={common.notice}>This saves a separate reviewer record. It keeps the original suggestion and previous decisions, and leaves the manual answer grid unchanged.</p>
    <div className={common.form}>
      <label className={common.field}>Decision<select className={common.select} disabled={busy} value={value.status} onChange={(e) => change({ status: e.target.value as ReviewDecisionSave["status"] })}><option value="needs_review">Needs further review</option><option value="accepted" disabled={!acceptAllowed}>Accept reviewed answer</option><option value="rejected">Reject suggestion</option></select></label>
      {value.status === "accepted" && <><label className={common.field}>Reviewed answer<textarea className={common.textarea} maxLength={5000} disabled={busy} value={value.answer} onChange={(e) => change({ answer: e.target.value })} /></label>
        <fieldset className={styles.decisionCitations}><legend>Supporting excerpts</legend>{citations.map((cite) => <label className={common.check} key={cite.id}><input type="checkbox" disabled={busy} checked={value.citation_ids.includes(cite.id)} onChange={() => change({ citation_ids: value.citation_ids.includes(cite.id) ? value.citation_ids.filter((id) => id !== cite.id) : [...value.citation_ids, cite.id] })} /><span>{cite.id}: {cite.quote}</span></label>)}</fieldset></>}
      <label className={common.field}>Reviewer notes<textarea className={common.textarea} maxLength={3000} disabled={busy} value={value.notes} onChange={(e) => change({ notes: e.target.value })} /></label>
      <details><summary>Read the retained source</summary><RetainedReader caseId={saved.case_id} reviewId={saved.id} sourceId={item.source_id} /></details>
      <label className={common.check}><input type="checkbox" disabled={busy} checked={ack} onChange={(e) => setAck(e.target.checked)} />I reviewed the suggestion, available source text and coverage limits. This decision does not certify legal correctness.</label>
      <ErrorNotice error={error} />
      <button className={common.primary} disabled={busy || !ack || (value.status === "accepted" && (!acceptAllowed || !value.answer.trim() || !value.citation_ids.length))} onClick={() => void save()}>{busy ? "Saving…" : "Save reviewer decision"}</button>
    </div>
  </Modal>;
}

function DecisionHistory({ saved, jobId, itemId }: { saved: ReviewDeskSession; jobId: string; itemId: string }) {
  const [offset, setOffset] = useState(0);
  const load = useCallback(() => api.reviewDecisionHistory(saved.case_id, saved.id, jobId, itemId, offset), [saved.case_id, saved.id, jobId, itemId, offset]);
  const history = useResource(load);
  return <section className={styles.runManifest} aria-label="Reviewer decision history"><ErrorNotice error={history.error} retry={history.reload} />{history.loading && <p role="status">Loading decisions…</p>}
    {history.data?.items.length === 0 && <p>No decisions saved on this page.</p>}
    {history.data?.items.map((d) => <article key={d.id}><h4>Decision {d.number} · {d.status.replaceAll("_", " ")} · {new Date(d.created_at).toLocaleString()}</h4><p className={styles.suggestionText}>{d.answer || "No accepted answer"}</p>{d.notes && <p>{d.notes}</p>}{d.citations.map((cite) => <blockquote key={cite.id} className={styles.runExcerpt}>{cite.quote}<small> · Characters {cite.start}–{cite.end}{cite.pages?.length ? ` · Physical pages ${cite.pages.join(", ")}` : ""}</small></blockquote>)}</article>)}
    <div className={common.pagination}><button className={common.textButton} disabled={history.loading || !offset} onClick={() => setOffset(offset - 10)}>Previous decisions</button><button className={common.textButton} disabled={history.loading || !history.data?.has_more} onClick={() => setOffset(offset + 10)}>Next decisions</button></div>
  </section>;
}
