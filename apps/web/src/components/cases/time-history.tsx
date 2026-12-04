"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { TimeHistoryPage, TimeRecord } from "@ata/shared-types";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useConfirm } from "@/components/ui/confirm-dialog";
import styles from "./matter-time.module.css";

const errorText = (err: unknown) => err instanceof Error ? err.message : "Unable to load time history. Please retry.";
const dateLabel = (value: string) => new Date(`${value}T12:00:00`).toLocaleDateString();
const timestamp = (value: string) => new Date(value).toLocaleString();

export function TimeHistory({ caseId, userId, canEdit, active, revision, onCorrection }: {
  caseId: string; userId: string; canEdit: boolean; active: boolean; revision: number; onCorrection: () => void;
}) {
  const confirm = useConfirm();
  const [page, setPage] = useState<TimeHistoryPage>({ items: [], total: 0, billable_minutes: 0, non_billable_minutes: 0 });
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<TimeRecord | null>(null);
  const [loading, setLoading] = useState(false);
  const [opening, setOpening] = useState(false);
  const [busy, setBusy] = useState(false);
  const [listError, setListError] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reason, setReason] = useState("");
  const listRequest = useRef(0);
  const detailRequest = useRef(0);
  const actionLock = useRef(false);
  const creation = useRef<{ key: string; id: string } | null>(null);
  const locked = busy || opening;
  const load = useCallback(async (next: number) => {
    const request = ++listRequest.current; setLoading(true); setListError("");
    try { const result = await api.timeHistory(caseId, next); if (request === listRequest.current) { setPage(result); setOffset(next); } }
    catch (err) { if (request === listRequest.current) setListError(errorText(err)); }
    finally { if (request === listRequest.current) setLoading(false); }
  }, [caseId]);
  useEffect(() => { if (active) void load(0); }, [active, revision, load]);
  useEffect(() => {
    if (!reason.trim()) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [reason]);
  async function open(id: string) {
    if (locked || actionLock.current) return;
    if (reason.trim() && !(await confirm({ title: "Leave this reason?", description: "The reason has not been submitted. Opening a record will clear it.", confirmLabel: "Continue", destructive: true }))) return;
    const request = ++detailRequest.current; setOpening(true); setError("");
    try {
      const record = await api.timeRecord(caseId, id);
      if (request === detailRequest.current) { setSelected(record); setReason(""); setNotice(""); }
    } catch (err) { if (request === detailRequest.current) setError(errorText(err)); }
    finally { if (request === detailRequest.current) setOpening(false); }
  }
  async function correct() {
    if (!selected || locked || actionLock.current || !reason.trim()) return;
    actionLock.current = true; setBusy(true); setError("");
    try {
      const key = JSON.stringify([selected.id, selected.version, reason.trim()]);
      if (creation.current?.key !== key) creation.current = { key, id: crypto.randomUUID() };
      await api.correctTime(caseId, selected.id, selected.version, reason.trim(), creation.current.id);
      creation.current = null; setReason(""); onCorrection();
    } catch (err) { setError(errorText(err)); }
    finally { actionLock.current = false; setBusy(false); }
  }
  async function voidRecord() {
    if (!selected || locked || actionLock.current || !reason.trim()) return;
    actionLock.current = true; setBusy(true); setError("");
    try {
      if (!(await confirm({ title: "Void this approved time record?", description: "It will remain in history with your reason and will stop contributing to approved totals. This action cannot be undone; record any further work in a new draft.", confirmLabel: "Void record", destructive: true }))) return;
      const result = await api.voidTime(caseId, selected.id, selected.version, reason.trim());
      setSelected(result); setReason(""); setNotice("Record voided. Its original approval is retained below."); await load(offset);
    } catch (err) { setError(errorText(err)); }
    finally { actionLock.current = false; setBusy(false); }
  }
  const saved = selected?.snapshot;
  const ownActiveRecord = canEdit && selected?.user_id === userId && selected.status === "approved";
  return <section className={styles.workspace} aria-label="Approved time history">
    <header className={styles.header}><div><p className={styles.eyebrow}>Matter time history</p><h2>A clear record of the work.</h2><p>Self-approved time shared with authorized whole-matter readers. Private drafts are excluded.</p></div><Button variant="outline" disabled={loading || locked} onClick={() => { void load(offset); if (selected) void open(selected.id); }}>Refresh history</Button></header>
    <div className={styles.metrics}><span><strong>{page.billable_minutes.toLocaleString()}</strong> approved billable minutes</span><span><strong>{page.non_billable_minutes.toLocaleString()}</strong> approved non-billable minutes</span><p>Active approvals only · recorded time, not invoices or charges</p></div>
    {notice && <p role="status" className={styles.notice}>{notice}</p>}
    {error && <p role="alert" className={styles.error}>{error} Refresh history if the record has changed. Your reason is kept until you reopen a record.</p>}
    <div className={styles.layout}>
      <aside className={styles.index} aria-label="Time approval records">
        <div className={styles.indexHeading}><h3>Approval history</h3><span>{page.total} records</span></div>
        {loading && <p role="status" className={styles.quiet}>Loading history…</p>}
        {listError && <p role="alert" className={styles.error}>{listError}</p>}
        {!loading && !listError && !page.items.length && <p className={styles.quiet}>No approved records on this page.</p>}
        <div className={styles.draftList}>{page.items.map((record) => <button key={record.id} disabled={locked} aria-current={selected?.id === record.id ? "true" : undefined} onClick={() => void open(record.id)}>
          <time dateTime={record.work_date}>{dateLabel(record.work_date)}</time><strong>{record.excerpt}</strong><span>{record.duration_minutes} min · {record.billable ? "Billable" : "Non-billable"} · {record.status}</span><span>{record.author_name}</span>
        </button>)}</div>
        {page.total > 20 && <div className={styles.pagination}><Button size="sm" variant="ghost" disabled={loading || !offset} onClick={() => void load(Math.max(0, offset - 20))}>Previous</Button><span>{offset + 1}–{Math.min(offset + 20, page.total)} / {page.total}</span><Button size="sm" variant="ghost" disabled={loading || offset + 20 >= page.total} onClick={() => void load(offset + 20)}>Next</Button></div>}
      </aside>
      <div className={styles.paper}>
        {opening && <p role="status" className={styles.quiet}>Opening approval…</p>}
        {selected && saved ? <article className={styles.historyRecord}>
          <div className={styles.editorHeading}><h3>{dateLabel(saved.work_date)} · {saved.duration_minutes} minutes</h3><span>{selected.status}</span></div>
          <p className={styles.privacy}>{saved.billable ? "Billable" : "Non-billable"} · Approved by {saved.actor_name} on {timestamp(saved.approved_at)}</p>
          <blockquote>{saved.narrative}</blockquote>
          {saved.correction_reason && <p className={styles.notice}>Correction reason: {saved.correction_reason}</p>}
          {saved.source && <details className={styles.sourceSnapshot}><summary>Source snapshot at approval · {saved.source.title}</summary><p>{saved.source.kind === "task" ? `Task version ${saved.source.version}` : `Published diary version ${saved.source.published_version}`} · {!saved.source.available ? "Unavailable at approval" : saved.source.is_current_version ? "Current at approval" : "Historical at approval"}. Later source edits do not change this snapshot.</p><blockquote>{saved.source.text}</blockquote></details>}
          {selected.invalidation && <div className={styles.notice}><p>{selected.invalidation.kind === "voided" ? "Voided" : "Superseded"} by {selected.invalidation.actor_name} on {timestamp(selected.invalidation.at)}</p><p>Reason: {selected.invalidation.reason}</p><p>Excluded from approved minute totals.</p></div>}
          <div className={styles.actions}>{selected.replaces_id && <Button variant="outline" size="sm" disabled={locked} onClick={() => void open(selected.replaces_id!)}>View original approval</Button>}{selected.replacement_id && <Button variant="outline" size="sm" disabled={locked} onClick={() => void open(selected.replacement_id!)}>View replacement approval</Button>}</div>
          {ownActiveRecord && <section className={styles.correction} aria-label="Correct your time record"><h4>Need to correct this record?</h4><p>Start or resume a private replacement. The original stays approved until its replacement is approved. Discarding that draft leaves this record unchanged. To change a saved correction reason, discard its replacement draft and start again.</p>
            <Field label="Reason for correction or void" hint="Required. Shared with matter readers when a correction is approved or this record is voided."><Textarea rows={3} maxLength={2000} disabled={locked} value={reason} onChange={(event) => setReason(event.target.value)} /></Field>
            <div className={styles.actions}><Button variant="outline" disabled={locked || !reason.trim()} onClick={() => void correct()}>Start / resume correction</Button><Button variant="danger" disabled={locked || !reason.trim()} onClick={() => void voidRecord()}>Void record</Button></div>
          </section>}
          <p className={styles.footnote}>Approval content is retained unchanged. Only the author with current whole-matter edit access can correct or void their record.</p>
        </article> : <div className={styles.empty}><h3>Every approval has a history.</h3><p>Choose a record to read its approved content, source snapshot, and any correction or void reason.</p></div>}
      </div>
    </div>
  </section>;
}
