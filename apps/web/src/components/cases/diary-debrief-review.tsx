"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Sparkles } from "lucide-react";
import type { DebriefApprovalHistory, DebriefReview, DebriefReviewItem, DebriefReviewSummary, DebriefSourceItem, DiaryEntry } from "@ata/shared-types";
import { api } from "@/lib/api";
import { useDebriefReview } from "@/hooks/use-debrief-review";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useConfirm } from "@/components/ui/confirm-dialog";
import styles from "./diary-debrief-review.module.css";

const sections = [
  { key: "summary", label: "Summary" }, { key: "facts", label: "Reported facts" },
  { key: "issues", label: "Issues raised" }, { key: "decisions", label: "Decisions" },
  { key: "follow_ups", label: "Follow-ups" }, { key: "open_questions", label: "Questions to clarify" },
] as const;
const sectionOf = (id: string) => id.slice(0, id.lastIndexOf("-"));
const message = (err: unknown) => err instanceof Error ? err.message : "Unable to load the review. Please retry.";

function renderSelection(items: DebriefReviewItem[], version: number) {
  const parts = [`Reviewed debrief · based on entry version ${version}`];
  for (const section of sections) {
    const selected = items.filter((item) => sectionOf(item.id) === section.key && item.included);
    if (!selected.length) continue;
    parts.push(`${section.label}\n${selected.map((item) => {
      const hints = section.key === "follow_ups" ? `\n  Owner mentioned: ${item.owner.trim() || "Not stated"}\n  Timing mentioned: ${item.deadline.trim() || "Not stated"}` : "";
      return `• ${item.text.trim()}${hints}`;
    }).join("\n")}`);
  }
  return parts.join("\n\n");
}

function sourceQuote(record: DebriefReview, id: string) {
  const section = sectionOf(id) as typeof sections[number]["key"];
  if (section === "open_questions") return null;
  if (section === "summary") return record.suggestions.summary.source_quote;
  const item = record.suggestions[section][Number(id.slice(id.lastIndexOf("-") + 1))] as DebriefSourceItem;
  return item?.source_quote || null;
}

type ReviewProps = {
  caseId: string; entry: DiaryEntry; disabled: boolean; canWrite: boolean;
  onPublished: (entry: DiaryEntry, publishedVersion: number) => void;
  onPendingChange: (pending: boolean) => void;
  onBusyChange: (busy: boolean) => void;
};

export function DiaryDebriefReview({ caseId, entry, disabled, canWrite, onPublished, onPendingChange, onBusyChange }: ReviewProps) {
  const confirm = useConfirm();
  const [reviews, setReviews] = useState<DebriefReviewSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [record, setRecord] = useState<DebriefReview | null>(null);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(canWrite);
  const [generating, setGenerating] = useState(false);
  const [childBusy, setChildBusy] = useState(false);
  const [unsaved, setUnsaved] = useState(false);
  const [error, setError] = useState("");
  const [history, setHistory] = useState<DebriefApprovalHistory[]>([]);
  const [historyTotal, setHistoryTotal] = useState(0);
  const [historyOffset, setHistoryOffset] = useState(0);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const request = useRef<AbortController | null>(null);
  const busy = loading || generating || childBusy;
  const pending = reviews.find((item) => item.status === "pending");

  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => { onBusyChange(busy); return () => onBusyChange(false); }, [busy, onBusyChange]);
  const dirtyChanged = useCallback((value: boolean) => { setUnsaved(value); onPendingChange(value); }, [onPendingChange]);

  const loadReviews = useCallback(async (page: number, resume = false) => {
    if (!canWrite) return;
    setLoading(true); setError("");
    try {
      const result = await api.diaryReviews(caseId, entry.id, page);
      setReviews(result.items); setTotal(result.total); setOffset(page);
      if (resume) {
        const unfinished = result.items.find((item) => item.status === "pending");
        if (unfinished) { setRecord(await api.diaryReview(caseId, entry.id, unfinished.id)); setRevision((value) => value + 1); }
      }
    } catch (err) { setError(message(err)); }
    finally { setLoading(false); }
  }, [caseId, entry.id, canWrite]);

  const loadHistory = useCallback(async (page: number) => {
    setHistoryLoading(true); setHistoryError("");
    try {
      const result = await api.diaryApprovalHistory(caseId, entry.id, page);
      setHistory(result.items); setHistoryTotal(result.total); setHistoryOffset(page);
    } catch (err) { setHistoryError(message(err)); }
    finally { setHistoryLoading(false); }
  }, [caseId, entry.id]);

  useEffect(() => { void loadReviews(0, true); void loadHistory(0); }, [loadReviews, loadHistory]);

  async function openReview(id: string) {
    if (busy) return;
    if (unsaved && !(await confirm({ title: "Replace unsynced review edits?", description: "Your latest edits have not synced. Reopening a saved review replaces them with the server copy.", confirmLabel: "Open saved review", destructive: true }))) return;
    setLoading(true); setError("");
    try { setRecord(await api.diaryReview(caseId, entry.id, id)); setRevision((value) => value + 1); }
    catch (err) { setError(message(err)); }
    finally { setLoading(false); }
  }

  async function generate() {
    if (disabled || busy || pending || request.current) return;
    const controller = new AbortController(); request.current = controller;
    setGenerating(true); setError("");
    const timeout = setTimeout(() => controller.abort(), 75000);
    try {
      const result = await api.previewDiaryDebrief(caseId, entry.id, entry.version, controller.signal);
      if (controller.signal.aborted) return;
      setRecord(result); setRevision((value) => value + 1);
      await loadReviews(0);
    } catch (err) {
      setError(controller.signal.aborted ? "The request timed out. Refresh your reviews before retrying; generation may have finished on the server." : message(err));
    } finally { clearTimeout(timeout); request.current = null; setGenerating(false); }
  }

  function discarded(value: DebriefReview) {
    setRecord(value); setRevision((previous) => previous + 1); void loadReviews(0);
  }

  return <section className={styles.review} aria-label="Structured debrief reviews">
    {canWrite && <>
      <div className={styles.intro}>
        <div><p className={styles.eyebrow}>Debrief assistant</p><h4>A considered record of the work.</h4><p>Review suggestions privately, then approve the exact text to publish to this matter.</p></div>
        <Button type="button" size="sm" variant="outline" disabled={disabled || busy || !!pending || entry.body.trim().length < 20} onClick={() => void generate()}>
          {generating ? <><Loader2 size={15} className="animate-spin" />Structuring…</> : <><Sparkles size={15} />Structure debrief</>}
        </Button>
      </div>
      <p className={styles.note}>Uses the configured AI service with this entry’s text. Review edits are private and encrypted. Approval publishes the selected text, preserving the original note. No tasks, time entries, or emails are created.</p>
      {generating && <p role="status" className={styles.note}>Generating and saving your review. This can take up to a minute.</p>}
      {entry.body.trim().length < 20 && <p className={styles.note}>Add at least 20 characters of debrief detail before structuring it.</p>}
      <div className={styles.reviewHeading}><h4>Your reviews</h4><Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => void loadReviews(offset)}>Refresh list</Button></div>
      {loading && <p role="status" className={styles.note}>Loading saved reviews…</p>}
      {error && <p role="alert" className={styles.error}>{error}</p>}
      {!loading && !reviews.length && <p className={styles.note}>No saved reviews yet.</p>}
      <div className={styles.reviewList}>{reviews.map((item) => <button key={item.id} type="button" disabled={busy} aria-current={record?.id === item.id ? "true" : undefined} onClick={() => void openReview(item.id)}>
        <strong>{item.status === "pending" ? "Resume private review" : `${item.status.charAt(0).toUpperCase()}${item.status.slice(1)} review`}</strong>
        <span>Source v{item.source_version} · {new Date(item.created_at).toLocaleString()}</span>
      </button>)}</div>
      {total > 20 && <div className={styles.actions}><Button type="button" size="sm" variant="ghost" disabled={busy || offset === 0} onClick={() => void loadReviews(offset - 20)}>Newer reviews</Button><Button type="button" size="sm" variant="ghost" disabled={busy || offset + 20 >= total} onClick={() => void loadReviews(offset + 20)}>Older reviews</Button></div>}
      {pending && record?.id !== pending.id && <p className={styles.note}>Resume or discard your pending review before generating another.</p>}
      {record && <ReviewEditor key={`${record.id}:${revision}`} caseId={caseId} entry={entry} initial={record} disabled={disabled || loading || generating}
        onReload={() => void openReview(record.id)} onDiscarded={discarded} onPublished={onPublished} onPendingChange={dirtyChanged} onBusyChange={setChildBusy} />}
    </>}
    <div className={styles.history}>
      <div className={styles.reviewHeading}><h4>Approval history</h4><Button type="button" size="sm" variant="ghost" disabled={historyLoading} onClick={() => void loadHistory(historyOffset)}>Refresh history</Button></div>
      <p className={styles.note}>Approvals apply to the recorded diary version. Later edits are not covered by an earlier approval.</p>
      {historyLoading && <p role="status" className={styles.note}>Loading approval history…</p>}
      {historyError && <p role="alert" className={styles.error}>{historyError}</p>}
      {!historyLoading && !historyError && !history.length && <p className={styles.note}>No approved debriefs yet.</p>}
      {history.map((item) => <details key={item.id} className={styles.historyEntry}>
        <summary><strong>{item.approved_by_name}</strong> · Published v{item.published_version}<span>{item.approved_at ? new Date(item.approved_at).toLocaleString() : ""} · {item.is_current_version ? "Current diary version" : "Historical approval"}</span></summary>
        <p className={styles.note}>Approved selection from source version {item.source_version}. Excluded suggestions remain private.</p>
        <pre className={styles.snapshot}>{item.approved_text}</pre>
        <details className={styles.source}><summary>Original source snapshot</summary><p>{item.source.title} · {item.source.entry_date}</p><blockquote>{item.source.body}</blockquote></details>
      </details>)}
      {historyTotal > 10 && <div className={styles.actions}><Button type="button" size="sm" variant="ghost" disabled={historyLoading || historyOffset === 0} onClick={() => void loadHistory(historyOffset - 10)}>Newer approvals</Button><Button type="button" size="sm" variant="ghost" disabled={historyLoading || historyOffset + 10 >= historyTotal} onClick={() => void loadHistory(historyOffset + 10)}>Older approvals</Button></div>}
    </div>
  </section>;
}

function ReviewEditor({ caseId, entry, initial, disabled, onReload, onDiscarded, onPublished, onPendingChange, onBusyChange }: {
  caseId: string; entry: DiaryEntry; initial: DebriefReview; disabled: boolean;
  onReload: () => void; onDiscarded: (record: DebriefReview) => void;
  onPublished: ReviewProps["onPublished"]; onPendingChange: ReviewProps["onPendingChange"]; onBusyChange: ReviewProps["onBusyChange"];
}) {
  const confirm = useConfirm();
  const review = useDebriefReview(caseId, initial);
  const [action, setAction] = useState(false);
  const [error, setError] = useState("");
  const actionLock = useRef(false);
  const stale = review.record.status === "stale" || (review.record.status === "pending" && review.record.source_version !== entry.version);
  const editable = review.record.status === "pending" && !stale;
  const locked = disabled || action || !editable;
  const selection = review.items.filter((item) => item.included);
  const text = renderSelection(review.items, review.record.source_version);
  const tooLong = review.record.source.body.length + 2 + text.length > 30000;
  const label = review.status === "saved" ? "Private review saved" : review.status === "error" ? "Review not synced" : "Saving private review…";

  useEffect(() => { onPendingChange(review.unsaved); return () => onPendingChange(false); }, [review.unsaved, onPendingChange]);
  useEffect(() => { onBusyChange(action); return () => onBusyChange(false); }, [action, onBusyChange]);
  useEffect(() => {
    if (!review.unsaved) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [review.unsaved]);

  async function approve() {
    if (locked || actionLock.current || !review.reviewed || review.conflicted || !selection.length || tooLong || selection.some((item) => !item.text.trim())) return;
    if (!(await confirm({ title: "Approve and publish this debrief?", description: "Your selected text will be appended to the original diary entry and visible to whole-matter readers. Your name, approval time, and the resulting version will be recorded.", confirmLabel: "Approve & publish" }))) return;
    actionLock.current = true; setAction(true); setError("");
    try {
      if (!(await review.flush())) return;
      const saved = review.savedRecord();
      const result = await api.approveDiaryReview(caseId, entry.id, saved.id, saved.version);
      onPublished(result.entry, result.published_version);
    } catch (err) { setError(message(err)); }
    finally { actionLock.current = false; setAction(false); }
  }

  async function discard() {
    if (locked || actionLock.current || review.conflicted) return;
    if (!(await confirm({ title: "Discard this review?", description: "It will remain in your private review history as discarded. The diary entry stays unchanged.", confirmLabel: "Discard review", destructive: true }))) return;
    actionLock.current = true; setAction(true); setError("");
    try {
      if (!(await review.flush())) return;
      const saved = review.savedRecord();
      onDiscarded(await api.discardDiaryReview(caseId, entry.id, saved.id, saved.version));
    } catch (err) { setError(message(err)); }
    finally { actionLock.current = false; setAction(false); }
  }

  return <div className={styles.editor}>
    <div className={styles.reviewHeading}><h4>{editable ? "Review suggestions" : `${review.record.status.charAt(0).toUpperCase()}${review.record.status.slice(1)} review`}</h4><span role="status">{editable ? label : `Source v${review.record.source_version}`}</span></div>
    {editable && <p className={styles.note}>Edits autosave privately. Wait for “Private review saved” before leaving. AI suggestions may be incorrect; source excerpts are matched, not independently verified.</p>}
    {stale && <p className={styles.error} role="status">The diary changed after this review was generated. This snapshot is read-only. Reopen the latest diary entry to generate a fresh review.</p>}
    {review.record.status === "approved" && <p className={styles.note}>Approved by {review.record.approved_by_name} for published version {review.record.published_version}. Later diary edits are not approved by this record.</p>}
    {(review.error || error) && <div role="alert" className={styles.error}><p>{review.error || error}</p><div className={styles.actions}>
      {review.error && !review.conflicted && <Button type="button" size="sm" variant="outline" disabled={locked} onClick={() => void review.flush()}>Retry save</Button>}
      <Button type="button" size="sm" variant="outline" disabled={action} onClick={onReload}>Reopen saved review</Button>
    </div></div>}
    <details className={styles.source}><summary>Original source snapshot · version {review.record.source_version}</summary><p>{review.record.source.title} · {review.record.source.entry_date}</p><blockquote>{review.record.source.body}</blockquote></details>
    {sections.map((section) => {
      const rows = review.items.filter((item) => sectionOf(item.id) === section.key);
      return <div key={section.key} className={styles.section}>
        <h5>{section.label}<span>{rows.length}</span></h5>
        {!rows.length && <p className={styles.empty}>Nothing suggested.</p>}
        {rows.map((item, index) => <div key={item.id} className={styles.item} data-excluded={!item.included || undefined}>
          <label className={styles.include}><input type="checkbox" checked={item.included} disabled={locked} onChange={(event) => review.update(item.id, { included: event.target.checked })} />Include {section.key === "summary" ? "summary" : `item ${index + 1}`}</label>
          <Field label={`${section.label} wording`}><Textarea rows={3} maxLength={section.key === "open_questions" ? 500 : 1500} value={item.text} disabled={locked || !item.included} onChange={(event) => review.update(item.id, { text: event.target.value })} /></Field>
          {section.key === "follow_ups" && <div className={styles.hints}>
            <Field label="Owner mentioned" hint="Text only; no task is assigned."><Input value={item.owner} placeholder="Not stated" maxLength={200} disabled={locked || !item.included} onChange={(event) => review.update(item.id, { owner: event.target.value })} /></Field>
            <Field label="Timing mentioned" hint="Confirm separately; no deadline is set."><Input value={item.deadline} placeholder="Not stated" maxLength={200} disabled={locked || !item.included} onChange={(event) => review.update(item.id, { deadline: event.target.value })} /></Field>
          </div>}
          {sourceQuote(review.record, item.id) ? <details className={styles.source}><summary>Source excerpt</summary><blockquote>{sourceQuote(review.record, item.id)}</blockquote></details> : <p className={styles.note}>A clarification question, not an extracted fact.</p>}
        </div>)}
      </div>;
    })}
    {editable && <>
      <details className={styles.source}><summary>Text selected for publication</summary><pre className={styles.snapshot}>{text}</pre></details>
      <label className={styles.confirm}><input type="checkbox" checked={review.reviewed} disabled={locked || review.conflicted} onChange={(event) => review.setReviewed(event.target.checked)} />I have checked the selected suggestions against the source and corrected them.</label>
      {tooLong && <p role="alert" className={styles.error}>The original note and selection exceed 30,000 characters. Shorten or exclude suggestions.</p>}
      <div className={styles.actions}>
        <Button type="button" variant="outline" disabled={locked || review.conflicted} onClick={() => void discard()}>Discard review</Button>
        <Button type="button" disabled={locked || review.conflicted || !review.reviewed || !selection.length || tooLong || selection.some((item) => !item.text.trim())} onClick={() => void approve()}>{action ? "Saving…" : "Approve & publish"}</Button>
      </div>
      <p className={styles.note}>Approval publishes directly to the diary. Existing private diary drafts must be saved or discarded first.</p>
    </>}
  </div>;
}
