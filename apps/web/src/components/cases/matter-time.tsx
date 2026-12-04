"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Clock3, Plus, RefreshCw } from "lucide-react";
import type { TimeDraft, TimeDraftCreate, TimeDraftPage, TimeSource, TimeSourceKind } from "@ata/shared-types";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useTimeDraft } from "@/hooks/use-time-draft";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { TimeHistory } from "./time-history";
import styles from "./matter-time.module.css";

type Props = { caseId: string; matterTitle: string; active: boolean; canEdit: boolean };
const errorText = (err: unknown) => err instanceof Error ? err.message : "Unable to load private time drafts. Please retry.";
function today() { const date = new Date(); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`; }
function dateLabel(value: string) { return new Date(`${value}T12:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }); }
const classification = (value: boolean | null) => value === null ? "Not classified" : value ? "Billable draft" : "Non-billable draft";

export function MatterTime(props: Props) {
  const { user } = useAuth();
  return user ? <TimeArea key={`${user.id}:${props.caseId}`} {...props} userId={user.id} /> : null;
}

function TimeArea(props: Props & { userId: string }) {
  const [view, setView] = useState<"drafts" | "history">(props.canEdit ? "drafts" : "history");
  const [notice, setNotice] = useState("");
  const [revision, setRevision] = useState(0);
  const privateView = props.canEdit && view === "drafts";
  function approved() { setRevision((value) => value + 1); setView("history"); setNotice("Time history updated. Approved records are visible to whole-matter readers."); }
  function corrected() { setView("drafts"); setNotice("Your replacement is in Your drafts. Open it to review and edit; the original remains approved until you approve its replacement. If a replacement already existed, its saved reason is retained."); }
  return <>
    <div className={styles.viewBar} aria-label="Time views">
      {props.canEdit && <Button variant={privateView ? "outline" : "ghost"} onClick={() => setView("drafts")}>My private drafts</Button>}
      <Button variant={!privateView ? "outline" : "ghost"} onClick={() => setView("history")}>Approved history</Button>
    </div>
    {notice && <p role="status" className={styles.viewNotice}>{notice}</p>}
    {props.canEdit && <div hidden={!privateView}><TimeWorkspace {...props} active={props.active && privateView} onApproved={approved} /></div>}
    <div hidden={privateView}><TimeHistory caseId={props.caseId} userId={props.userId} canEdit={props.canEdit} active={props.active && !privateView} revision={revision} onCorrection={corrected} /></div>
  </>;
}

function TimeWorkspace({ caseId, matterTitle, active, onApproved }: Props & { onApproved: () => void }) {
  const confirm = useConfirm();
  const [page, setPage] = useState<TimeDraftPage>({ items: [], total: 0, unapproved_minutes: 0 });
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(false);
  const [listError, setListError] = useState("");
  const [selected, setSelected] = useState<TimeDraft | null>(null);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [editorBusy, setEditorBusy] = useState(false);
  const [unsaved, setUnsaved] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [showSources, setShowSources] = useState(false);
  const [sourceKind, setSourceKind] = useState<TimeSourceKind>("task");
  const [sources, setSources] = useState<TimeSource[]>([]);
  const [sourceOffset, setSourceOffset] = useState(0);
  const [sourceTotal, setSourceTotal] = useState(0);
  const [sourceLoading, setSourceLoading] = useState(false);
  const [sourceError, setSourceError] = useState("");
  const listRequest = useRef(0);
  const sourceRequest = useRef(0);
  const actionLock = useRef(false);
  const flushRef = useRef<(() => Promise<boolean>) | null>(null);
  const creation = useRef<{ key: string; payload: TimeDraftCreate; source?: TimeSource } | null>(null);
  const working = busy || editorBusy;
  const registerFlush = useCallback((flush: (() => Promise<boolean>) | null) => { flushRef.current = flush; }, []);

  const load = useCallback(async (next: number) => {
    const id = ++listRequest.current; setLoading(true); setListError("");
    try {
      const result = await api.timeDrafts(caseId, next);
      if (id === listRequest.current) { setPage(result); setOffset(next); }
    } catch (err) { if (id === listRequest.current) setListError(errorText(err)); }
    finally { if (id === listRequest.current) setLoading(false); }
  }, [caseId]);
  const saved = useCallback(() => { void load(offset); }, [load, offset]);
  useEffect(() => { if (active) void load(0); }, [active, load]);

  const loadSources = useCallback(async (kind: TimeSourceKind, next: number) => {
    const id = ++sourceRequest.current; setSourceLoading(true); setSourceError("");
    try {
      const result = await api.timeSources(caseId, kind, next);
      if (id === sourceRequest.current) { setSources(result.items); setSourceTotal(result.total); setSourceOffset(next); }
    } catch (err) { if (id === sourceRequest.current) setSourceError(errorText(err)); }
    finally { if (id === sourceRequest.current) setSourceLoading(false); }
  }, [caseId]);
  useEffect(() => { if (showSources) void loadSources(sourceKind, 0); }, [showSources, sourceKind, loadSources]);

  async function mayLeave() {
    if (!unsaved || await flushRef.current?.()) return true;
    return confirm({ title: "Leave unsynced time edits?", description: "These edits could not be saved. Leaving closes the local edits; any saved draft remains in your list.", confirmLabel: "Leave edits", destructive: true });
  }
  async function start(source?: TimeSource) {
    if (working || actionLock.current) return;
    actionLock.current = true; setBusy(true); setError(""); setNotice("");
    try {
      if (!(await mayLeave())) return;
      const key = source ? `${source.kind}:${source.id}:${source.version}` : "manual";
      if (creation.current?.key !== key) creation.current = { key, source,
        payload: { draft_id: crypto.randomUUID(), work_date: today(), ...(source ? { source_kind: source.kind, source_id: source.id, source_version: source.version } : {}) } };
      const record = await api.createTimeDraft(caseId, creation.current.payload);
      creation.current = null; setSelected(record); setRevision((value) => value + 1);
      setNotice("Private time draft opened. Record the work you actually performed."); await load(0);
    } catch (err) { setError(errorText(err)); }
    finally { actionLock.current = false; setBusy(false); }
  }
  async function open(id: string, reload = false) {
    if (working || actionLock.current) return;
    actionLock.current = true; setBusy(true); setError(""); setNotice("");
    try {
      if (reload && unsaved) {
        if (!(await confirm({ title: "Reopen the saved time draft?", description: "This replaces your unsynced edits with the server copy.", confirmLabel: "Reopen saved draft", destructive: true }))) return;
      } else if (!(await mayLeave())) return;
      const record = await api.timeDraft(caseId, id);
      setSelected(record); setRevision((value) => value + 1);
    } catch (err) { setError(errorText(err)); }
    finally { actionLock.current = false; setBusy(false); }
  }
  async function close() {
    if (working || actionLock.current) return;
    actionLock.current = true; setBusy(true);
    try { if (await mayLeave()) setSelected(null); }
    finally { actionLock.current = false; setBusy(false); }
  }
  function discarded() { setSelected(null); setNotice("Private time draft discarded."); void load(0); }
  function approved() { setSelected(null); void load(0); onApproved(); }

  return <section className={styles.workspace} aria-label="Private time capture">
    <header className={styles.header}><div><p className={styles.eyebrow}>Private time</p><h2>Record the work, while it is fresh.</h2><p>Your time drafts for {matterTitle}. Only you can open these drafts.</p></div><div className={styles.actions}>
      <Button size="sm" variant="outline" disabled={working} onClick={() => setShowSources(!showSources)}>Link a source</Button>
      <Button size="sm" disabled={working} onClick={() => void start()}><Plus size={15} />New time draft</Button>
    </div></header>
    <div className={styles.metrics}><span><strong>{page.total}</strong> private drafts</span><span><strong>{page.unapproved_minutes.toLocaleString()}</strong> unapproved minutes</span><p>Draft totals only · no invoices or charges</p></div>
    {notice && <p role="status" className={styles.notice}>{notice}</p>}
    {error && <div role="alert" className={styles.error}><p>{error}</p>{creation.current && <><p>Creation may have finished on the server. Refresh your drafts before starting another; retrying reuses the same request.</p><Button size="sm" variant="outline" disabled={working} onClick={() => void start(creation.current?.source)}>Retry creation</Button></>}</div>}
    {showSources && <section className={styles.sources} aria-label="Time draft sources">
      <div className={styles.sourceHeading}><div><h3>Start with source wording</h3><p>This copies wording into your private narrative. It does not estimate time or mark a task complete.</p></div><Select aria-label="Source type" value={sourceKind} disabled={working} onChange={(event) => setSourceKind(event.target.value as TimeSourceKind)}><option value="task">Matter tasks</option><option value="debrief">Approved debriefs</option></Select><Button size="sm" variant="ghost" disabled={sourceLoading || working} onClick={() => void loadSources(sourceKind, sourceOffset)}>Refresh</Button></div>
      {sourceLoading && <p role="status" className={styles.quiet}>Loading sources…</p>}
      {sourceError && <p role="alert" className={styles.error}>{sourceError}</p>}
      {!sourceLoading && !sourceError && !sources.length && <p className={styles.quiet}>No sources found in this category.</p>}
      <div className={styles.sourceGrid}>{sources.map((source) => <article key={`${source.kind}:${source.id}`}>
        <span>{source.kind === "task" ? `Task v${source.version}` : `Approved diary v${source.published_version}`}{!source.is_current_version && " · Historical source"}</span><h4>{source.title}</h4>
        <p>{source.text}</p><Button size="sm" variant="outline" disabled={working || sourceLoading} onClick={() => void start(source)}>Use wording in new draft</Button>
      </article>)}</div>
      {sourceTotal > 10 && <div className={styles.actions}><Button size="sm" variant="ghost" disabled={sourceLoading || !sourceOffset} onClick={() => void loadSources(sourceKind, sourceOffset - 10)}>Previous sources</Button><Button size="sm" variant="ghost" disabled={sourceLoading || sourceOffset + 10 >= sourceTotal} onClick={() => void loadSources(sourceKind, sourceOffset + 10)}>Next sources</Button></div>}
    </section>}
    <div className={styles.layout}>
      <aside className={styles.index} aria-label="Your saved time drafts">
        <div className={styles.indexHeading}><h3>Your drafts</h3><Button size="icon" variant="ghost" aria-label="Refresh time drafts" disabled={loading} onClick={() => void load(offset)}><RefreshCw size={15} /></Button></div>
        {loading && <p role="status" className={styles.quiet}>Loading drafts…</p>}
        {listError && <p role="alert" className={styles.error}>{listError}</p>}
        {!loading && !listError && !page.items.length && <p className={styles.quiet}>No private time drafts on this page.</p>}
        <div className={styles.draftList}>{page.items.map((draft) => <button key={draft.id} disabled={working} aria-current={selected?.id === draft.id ? "true" : undefined} onClick={() => void open(draft.id)}>
          <time dateTime={draft.work_date || undefined}>{draft.work_date ? dateLabel(draft.work_date) : "Work date not set"}</time><strong>{draft.excerpt || "Untitled time draft"}</strong>
          <span>{draft.duration_minutes === null ? "Minutes not entered" : `${draft.duration_minutes} min`} · {classification(draft.billable)}</span><span>{draft.complete ? "Details complete · unapproved" : "Incomplete draft"}</span>
        </button>)}</div>
        {page.total > 20 && <div className={styles.pagination}><Button size="sm" variant="ghost" disabled={loading || !offset} onClick={() => void load(Math.max(0, offset - 20))}>Previous</Button><span>{offset + 1}–{Math.min(offset + 20, page.total)} / {page.total}</span><Button size="sm" variant="ghost" disabled={loading || offset + 20 >= page.total} onClick={() => void load(offset + 20)}>Next</Button></div>}
      </aside>
      <div className={styles.paper}>
        {selected ? <TimeEditor key={`${selected.id}:${revision}`} caseId={caseId} initial={selected} disabled={working} active={active}
          onSaved={saved} onUnsaved={setUnsaved} onFlush={registerFlush} onBusy={setEditorBusy} onDiscarded={discarded}
          onReload={() => void open(selected.id, true)} onClose={() => void close()} onApproved={approved} />
          : <div className={styles.empty}><Clock3 size={30} strokeWidth={1.4} /><h3>A private record of your time.</h3><p>Start a draft or reopen one from the list. Enter the actual minutes worked and choose whether the work is billable.</p><Button variant="outline" disabled={working} onClick={() => void start()}><Plus size={15} />New time draft</Button></div>}
      </div>
    </div>
  </section>;
}

function TimeEditor({ caseId, initial, disabled, active, onSaved, onUnsaved, onFlush, onBusy, onDiscarded, onReload, onClose, onApproved }: {
  caseId: string; initial: TimeDraft; disabled: boolean; active: boolean; onSaved: () => void;
  onUnsaved: (value: boolean) => void; onFlush: (flush: (() => Promise<boolean>) | null) => void; onBusy: (value: boolean) => void;
  onDiscarded: () => void; onReload: () => void; onClose: () => void; onApproved: () => void;
}) {
  const confirm = useConfirm();
  const draft = useTimeDraft(caseId, initial, onSaved);
  const [discarding, setDiscarding] = useState(false);
  const [review, setReview] = useState<TimeDraft | null>(null);
  const [approving, setApproving] = useState(false);
  const [approvalError, setApprovalError] = useState("");
  const [acknowledged, setAcknowledged] = useState(false);
  const approvalLock = useRef(false);
  const discardLock = useRef(false);
  const minutesInput = useRef<HTMLInputElement>(null);
  const locked = disabled || discarding || approving || !!review;
  const source = draft.record.source;
  const status = draft.status === "saved" ? "Private draft saved" : draft.status === "error" ? "Draft not synced" : draft.status === "invalid" ? "Check the highlighted details" : "Saving private draft…";
  useEffect(() => { onUnsaved(draft.unsaved); return () => onUnsaved(false); }, [draft.unsaved, onUnsaved]);
  useEffect(() => { onFlush(draft.flush); return () => onFlush(null); }, [draft.flush, onFlush]);
  useEffect(() => { onBusy(discarding || approving || !!review); return () => onBusy(false); }, [discarding, approving, review, onBusy]);
  useEffect(() => { if (active) minutesInput.current?.focus(); }, [active]);
  useEffect(() => {
    if (!draft.unsaved) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [draft.unsaved]);
  async function discard() {
    if (locked || discardLock.current || draft.conflicted) return;
    if (!(await confirm({ title: "Discard this private time draft?", description: "This removes its narrative, time details, and source snapshot. It does not change any task or diary entry.", confirmLabel: "Discard draft", destructive: true }))) return;
    discardLock.current = true; setDiscarding(true);
    try { if (await draft.discard()) onDiscarded(); }
    finally { discardLock.current = false; setDiscarding(false); }
  }
  async function prepareApproval() {
    if (locked || approvalLock.current) return;
    approvalLock.current = true; setApproving(true); setApprovalError("");
    try {
      if (!(await draft.flush())) { setApprovalError("Save your edits successfully before reviewing approval."); return; }
      const saved = await api.timeDraft(caseId, initial.id);
      if (!saved.complete) { setApprovalError("Complete the work date, minutes, billable choice, and narrative first."); return; }
      setReview(saved); setAcknowledged(false);
    } catch (err) { setApprovalError(errorText(err)); }
    finally { approvalLock.current = false; setApproving(false); }
  }
  async function approve() {
    if (!review || !acknowledged || approvalLock.current) return;
    approvalLock.current = true; setApproving(true); setApprovalError("");
    try { await api.approveTime(caseId, review.id, review.version, review.source_token); onApproved(); }
    catch (err) { setApprovalError(errorText(err)); }
    finally { approvalLock.current = false; setApproving(false); }
  }
  return <form onSubmit={(event) => { event.preventDefault(); void draft.flush(); }}>
    <div className={styles.editorHeading}><h3>Your time draft</h3><span role="status">{status}</span></div>
    <p className={styles.privacy}>Private to you · unapproved. Incomplete drafts are saved so you can finish them later.</p>
    {draft.record.replaces_id && <p className={styles.notice}>Replacement draft · reason: {draft.record.correction_reason}. The original stays approved until this replacement is approved.</p>}
    {draft.error && <div role="alert" className={styles.error}><p>{draft.error}</p><div className={styles.actions}>{!draft.conflicted && <Button type="button" size="sm" variant="outline" disabled={locked || draft.status === "invalid"} onClick={() => void draft.flush()}>Retry save</Button>}<Button type="button" size="sm" variant="outline" disabled={locked} onClick={onReload}>Reopen saved draft</Button></div></div>}
    {draft.status === "invalid" && <p role="alert" className={styles.error}>Enter a valid date and whole minutes from 1 to 1,440, or leave those fields blank. These edits have not synced.</p>}
    <div className={styles.fields}>
      <Field label="Work date"><Input type="date" min="0001-01-01" max="9999-12-31" value={draft.form.work_date} disabled={locked} onChange={(event) => draft.update({ work_date: event.target.value })} /></Field>
      <Field label="Minutes worked" hint="Actual whole minutes, entered by you."><Input ref={minutesInput} type="number" inputMode="numeric" min={1} max={1440} step={1} placeholder="Not entered" value={draft.form.minutes} disabled={locked} onChange={(event) => draft.update({ minutes: event.target.value })} /></Field>
      <Field label="Billable choice"><Select value={draft.form.billable} disabled={locked} onChange={(event) => draft.update({ billable: event.target.value as "" | "yes" | "no" })}><option value="">Choose when known</option><option value="yes">Billable</option><option value="no">Non-billable</option></Select></Field>
    </div>
    <Field label="Work narrative" hint="Describe the work you actually performed. Source wording may describe a planned action, not completed work."><Textarea className={styles.narrative} rows={9} maxLength={30000} value={draft.form.narrative} placeholder="For example, reviewed the client's documents and prepared meeting notes…" disabled={locked} onChange={(event) => draft.update({ narrative: event.target.value })} /></Field>
    {source && <details className={styles.sourceSnapshot}><summary>Linked {source.kind === "task" ? "task" : "approved debrief"} · {source.title}{!source.available ? " · Source unavailable" : !source.is_current_version ? " · Historical snapshot" : ""}</summary>
      <p>{source.kind === "task" ? `Task version ${source.version}` : `Published diary version ${source.published_version}`}. The snapshot stays as originally linked.</p><blockquote>{source.text}</blockquote>
      <p>Linking this source does not complete a task, attribute another person's work to you, or estimate a duration.</p>
    </details>}
    <div className={styles.editorFooter}><span>{draft.complete ? "Details complete · still unapproved" : "Details can be completed later"}</span><span>{draft.form.narrative.length.toLocaleString()} / 30,000 characters</span></div>
    <div className={styles.actions}><Button type="button" variant="outline" disabled={locked || draft.conflicted} onClick={() => void discard()}>Discard draft</Button><Button type="button" variant="outline" disabled={locked} onClick={onClose}>Close draft</Button><Button type="submit" disabled={locked || draft.conflicted || draft.status === "invalid" || draft.status === "saved"}>Save draft now</Button><Button type="button" disabled={locked || draft.conflicted || !draft.complete} onClick={() => void prepareApproval()}>Review for approval</Button></div>
    {approvalError && <p role="alert" className={styles.error}>{approvalError} If approval may have completed, retry it or check Approved history.</p>}
    {review && <section className={styles.approvalReview} aria-label="Review time approval">
      <h3>Review the exact record to share</h3>
      <p>{dateLabel(review.work_date!)} · {review.duration_minutes} minutes · {review.billable ? "Billable" : "Non-billable"}</p>
      <blockquote>{review.narrative}</blockquote>
      {review.source && <details><summary>Linked source: {review.source.title} · {!review.source.available ? "Unavailable; original snapshot retained" : review.source.is_current_version ? "Current when reviewed" : "Historical snapshot"}</summary><blockquote>{review.source.text}</blockquote></details>}
      {review.replaces_id && <p>Replaces an approved record. Reason: {review.correction_reason}</p>}
      <label className={styles.acknowledgement}><input type="checkbox" checked={acknowledged} disabled={approving} onChange={(event) => setAcknowledged(event.target.checked)} />I reviewed the actual work, minutes, classification, and source status. Share this immutable record with authorized matter readers.</label>
      <div className={styles.actions}><Button type="button" variant="outline" disabled={approving} onClick={() => { setReview(null); setAcknowledged(false); setApprovalError(""); }}>Back to draft</Button><Button type="button" disabled={approving || !acknowledged} onClick={() => void approve()}>{approving ? "Approving…" : "Approve and share"}</Button></div>
    </section>}
    <p className={styles.footnote}>Wait for “Private draft saved” before leaving. These records are unapproved drafts, not invoices or charges. Saving does not share your draft with colleagues.</p>
  </form>;
}
