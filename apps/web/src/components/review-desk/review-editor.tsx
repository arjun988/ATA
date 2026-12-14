"use client";

import { useRef, useState } from "react";
import { Plus } from "lucide-react";
import type { ReviewDeskContent, ReviewDeskQuestion, ReviewDeskSession } from "@ata/shared-types";
import { api } from "@/lib/api";
import { ErrorNotice, message, Modal, useLeaveWarning } from "@/components/vault/vault-common";
import { ReviewSources } from "./review-sources";
import { ReviewHistory, SavedQuestions } from "./review-history";
import { AnswerGrid } from "./review-grid";
import { ReviewRuns } from "./review-runs";
import { ReviewEvidenceBoard } from "./review-evidence";
import { ReviewExport } from "./review-export";
import common from "@/components/vault/vault.module.css";
import styles from "./review.module.css";

const normalized = (value: ReviewDeskContent): ReviewDeskContent => ({ title: value.title.trim(), purpose: value.purpose.trim(),
  questions: value.questions.map((q) => ({ ...q, label: q.label.trim(), prompt: q.prompt.trim() })) });

export function ReviewEditor({ initial, canEdit, onClose, onChanged }: {
  initial: ReviewDeskSession; canEdit: boolean; onClose: () => void; onChanged: () => void;
}) {
  const [saved, setSaved] = useState(initial), [content, setContent] = useState(initial.content);
  const [tab, setTab] = useState<"questions" | "documents" | "answers" | "runs" | "evidence" | "history" | "export">("questions");
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState("");
  const [latest, setLatest] = useState<ReviewDeskSession | null>(null);
  const lock = useRef(false), attempt = useRef({ key: "", id: "" });
  const dirty = JSON.stringify(content) !== JSON.stringify(saved.content);
  const editable = canEdit && !saved.archived;
  const clean = normalized(content);
  const valid = !!clean.title && clean.questions.every((q) => !!q.label && !!q.prompt);
  useLeaveWarning(dirty || busy);
  const close = () => { if (!lock.current && (!dirty || window.confirm("Close and discard unsaved questions? Saved revisions and documents remain available."))) onClose(); };
  const change = (next: ReviewDeskContent) => { setContent(next); setNotice(""); };
  const updateQuestion = (id: string, patch: Partial<ReviewDeskQuestion>) => change({ ...content, questions: content.questions.map((q) => q.id === id ? { ...q, ...patch } : q) });
  async function run(action: () => Promise<ReviewDeskSession>, success: string) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError(""); setNotice("");
    try { const row = await action(); setSaved(row); setContent(row.content); setLatest(null); setNotice(success); onChanged(); }
    catch (err) { setError(`${message(err)} Your editor text has been kept.`); }
    finally { lock.current = false; setBusy(false); }
  }
  function save(archived = saved.archived) {
    if (!canEdit || lock.current || (saved.archived && archived) || !valid) return;
    const value = { version: saved.version, content: clean, archived };
    const key = JSON.stringify(value);
    if (attempt.current.key !== key) attempt.current = { key, id: crypto.randomUUID() };
    void run(() => api.saveReviewDeskSession(saved.case_id, saved.id, { ...value, request_id: attempt.current.id }), archived ? "Review archived. Saved history is retained." : saved.archived ? "Review restored." : "Private revision saved.");
  }
  async function compare() {
    if (lock.current) return;
    lock.current = true; setBusy(true);
    try { setLatest(await api.reviewDeskSession(saved.case_id, saved.id)); }
    catch (err) { setError(message(err)); } finally { lock.current = false; setBusy(false); }
  }
  function move(index: number, step: number) {
    const questions = [...content.questions];
    [questions[index], questions[index + step]] = [questions[index + step], questions[index]];
    change({ ...content, questions });
  }
  return <Modal title="Your private review" onClose={close} busy={busy} wide>
    <div className={styles.metrics}><span className={common.badge}>Saved revision {saved.version}</span><span className={common.badge}>{saved.source_count} retained documents</span><span className={common.badge}>{saved.archived ? "Archived" : canEdit ? "Only you" : "Read-only access"}</span></div>
    <p className={common.muted}>Define your questions, assemble documents and record manual answers with source excerpts. No answer generation runs automatically.</p>
    <nav className={styles.tabs} aria-label="Review sections">{(["questions", "documents", "answers", "runs", "evidence", "history", "export"] as const).map((name) => <button type="button" key={name} aria-pressed={tab === name} disabled={busy} onClick={() => setTab(name)}>{name === "questions" ? "Questions & brief" : name === "documents" ? "Documents" : name === "answers" ? "Answer grid" : name === "runs" ? "Evidence runs" : name === "evidence" ? "Evidence & chronology" : name === "history" ? "Saved history" : "Export"}</button>)}</nav>
    <ErrorNotice error={error} />
    {error && <button className={common.textButton} disabled={busy} onClick={() => void compare()}>Compare with the latest saved review</button>}
    {latest && <div className={common.notice}><h3>Latest saved revision {latest.version}{latest.archived ? " · Archived" : ""}</h3><SavedQuestions content={latest.content} /><p>Your editor text is still available. Keeping it uses this latest revision as the basis for a separate explicit save; current documents are retained.</p><div className={common.actions}>
      <button className={common.button} disabled={busy || !canEdit || latest.archived} onClick={() => { if (window.confirm("Keep your questions and use the latest saved version as the basis for your next save?")) { setSaved(latest); setLatest(null); setError(""); setNotice("Your questions are retained. Review and save explicitly."); } }}>Keep my questions</button>
      <button className={common.button} disabled={busy} onClick={() => { if (!dirty || window.confirm("Discard your unsaved questions and load the latest saved review?")) { setSaved(latest); setContent(latest.content); setLatest(null); setError(""); setNotice("Loaded the latest saved review."); } }}>Load saved review</button>
    </div></div>}
    {tab === "export" && (dirty ? <p className={common.notice}>Save your question changes or reload the saved review before exporting.</p> :
      <ReviewExport key={saved.version} saved={saved} busy={busy} setBusy={setBusy} />)}
    {tab === "questions" && <div className={common.form}>
      <label className={common.field}>Review title<input className={common.input} required maxLength={200} value={content.title} disabled={busy} readOnly={!editable} onChange={(e) => change({ ...content, title: e.target.value })} /></label>
      <label className={common.field}>Review brief<textarea className={common.textarea} maxLength={6000} value={content.purpose} disabled={busy} readOnly={!editable} onChange={(e) => change({ ...content, purpose: e.target.value })} placeholder="What matters for this review? Describe the transaction, dispute or issues to examine." /></label>
      <div className={styles.questionHead}><h3>Questions · {content.questions.length} / 20</h3><button className={common.button} disabled={busy || !editable || content.questions.length >= 20} onClick={() => change({ ...content, questions: [...content.questions, { id: crypto.randomUUID(), label: "", prompt: "", answer_type: "text" }] })}><Plus size={15} />Add question</button></div>
      {!content.questions.length && <p className={common.notice}>Start with a question such as “Which law governs this agreement?” or “What does this witness say about the event?” Questions are saved for your review; they do not run automatically.</p>}
      {content.questions.map((question, index) => <section className={styles.question} key={question.id} aria-label={`Question ${index + 1}`}>
        <div className={styles.questionHead}><h3>Question {index + 1}</h3><div className={common.actions}>
          <button className={common.textButton} disabled={busy || !editable || index === 0} onClick={() => move(index, -1)} aria-label={`Move question ${index + 1} up`}>Move up</button>
          <button className={common.textButton} disabled={busy || !editable || index === content.questions.length - 1} onClick={() => move(index, 1)} aria-label={`Move question ${index + 1} down`}>Move down</button>
          <button className={common.textButton} disabled={busy || !editable} onClick={() => { if ((!question.label && !question.prompt) || window.confirm("Remove this question from your unsaved working version? Saved history remains available.")) change({ ...content, questions: content.questions.filter((q) => q.id !== question.id) }); }} aria-label={`Remove question ${index + 1}`}>Remove</button>
        </div></div>
        <div className={styles.fields}><label className={common.field}>Column label<input className={common.input} required maxLength={100} value={question.label} disabled={busy} readOnly={!editable} onChange={(e) => updateQuestion(question.id, { label: e.target.value })} placeholder="e.g. Governing law" /></label>
          <label className={common.field}>Answer format<select className={common.select} value={question.answer_type} disabled={busy || !editable} onChange={(e) => updateQuestion(question.id, { answer_type: e.target.value as ReviewDeskQuestion["answer_type"] })}><option value="text">Text</option><option value="yes_no">Yes / no</option><option value="date">Date</option><option value="amount">Amount</option></select></label></div>
        <label className={common.field}>Question to ask of each document<textarea className={common.textarea} required maxLength={2000} disabled={busy} readOnly={!editable} value={question.prompt} onChange={(e) => updateQuestion(question.id, { prompt: e.target.value })} /></label>
      </section>)}
    </div>}
    {tab === "documents" && <ReviewSources key={saved.version} saved={saved} canEdit={editable} dirty={dirty} busy={busy} run={run} />}
    {tab === "runs" && <ReviewRuns key={saved.version} saved={saved} canEdit={editable && !busy && !dirty} canCancel={canEdit && !busy} />}
    {tab === "evidence" && <ReviewEvidenceBoard key={saved.version} saved={saved} canEdit={editable && !busy && !dirty} />}
    {tab === "answers" && <>{dirty && <p className={common.notice}>Save your question changes before editing answers. This grid shows the saved questions.</p>}<AnswerGrid key={saved.version} saved={saved} canEdit={editable && !busy && !dirty} onSaved={(row) => { setSaved(row); setContent(row.content); setError(""); setLatest(null); setNotice("Manual answer saved in a new revision."); onChanged(); }} /></>}
    {tab === "history" && <ReviewHistory key={saved.version} saved={saved} disabled={busy} canRestore={editable} onUse={(value, number) => { if (!dirty || window.confirm("Replace your unsaved questions with this earlier revision?")) { setContent(value); setTab("questions"); setNotice(`Questions from revision ${number} loaded for review. Current documents stay attached. Save explicitly to keep these questions as a new revision.`); } }} />}
    <div className={styles.footer}><p className={common.muted} role="status">{busy ? "Working…" : notice || (dirty ? "Unsaved questions · save explicitly" : "No unsaved changes")}</p><div className={common.actions}>
      <button className={common.primary} disabled={busy || !editable || !dirty || !valid} onClick={() => save()}>Save review</button>
      <button className={common.button} disabled={busy} onClick={() => { if (!dirty || window.confirm("Discard unsaved questions and reload the saved review?")) void run(() => api.reviewDeskSession(saved.case_id, saved.id), "Loaded saved review."); }}>Reload saved</button>
    </div></div>
    {canEdit && <div className={common.section}><p className={common.muted}>Archiving makes this review read-only. Its documents and history stay private and available to you while you retain matter access.</p><button className={`${common.button} mt-3`} disabled={busy || dirty} onClick={() => { if (window.confirm(saved.archived ? "Restore this review for editing?" : "Archive this review and retain its saved history?")) save(!saved.archived); }}>{saved.archived ? "Restore review" : "Archive review"}</button></div>}
  </Modal>;
}
