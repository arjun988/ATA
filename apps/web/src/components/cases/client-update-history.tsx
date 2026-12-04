"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ClientUpdateApproval, ClientUpdateApprovalSummary } from "@ata/shared-types";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useConfirm } from "@/components/ui/confirm-dialog";
import styles from "./matter-time.module.css";

const message = (err: unknown) => err instanceof Error ? err.message : "Unable to load client update history. Please retry.";
export function ClientUpdateHistory({ caseId, userId, canEdit, active, revision }: {
  caseId: string; userId: string; canEdit: boolean; active: boolean; revision: number;
}) {
  const confirm = useConfirm();
  const [page, setPage] = useState<{ items: ClientUpdateApprovalSummary[]; total: number }>({ items: [], total: 0 });
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<ClientUpdateApproval | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [listError, setListError] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reason, setReason] = useState("");
  const request = useRef(0);
  const actionLock = useRef(false);
  const load = useCallback(async (next: number) => {
    const id = ++request.current; setLoading(true); setListError("");
    try { const result = await api.clientUpdateHistory(caseId, next); if (id === request.current) { setPage(result); setOffset(next); } }
    catch (err) { if (id === request.current) setListError(message(err)); }
    finally { if (id === request.current) setLoading(false); }
  }, [caseId]);
  useEffect(() => { if (active) void load(0); }, [active, revision, load]);
  useEffect(() => {
    if (!reason.trim()) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn); return () => window.removeEventListener("beforeunload", warn);
  }, [reason]);
  async function run(work: () => Promise<void>) {
    if (actionLock.current) return;
    actionLock.current = true; setBusy(true); setError(""); setNotice("");
    try { await work(); } catch (err) { setError(message(err)); }
    finally { actionLock.current = false; setBusy(false); }
  }
  function open(id: string) { void run(async () => {
    if (reason.trim() && !(await confirm({ title: "Leave the unsent reason?", description: "Reopening a record clears the withdrawal reason you have typed.", confirmLabel: "Continue", destructive: true }))) return;
    setSelected(await api.clientUpdateApproval(caseId, id)); setReason("");
  }); }
  function copy() { if (!selected) return; void run(async () => {
    const fresh = await api.clientUpdateApproval(caseId, selected.id); setSelected(fresh);
    if (fresh.status !== "approved") throw new Error("This approval was withdrawn. Do not use it for a client update.");
    const email = fresh.snapshot.content;
    await navigator.clipboard.writeText(`To: ${email.recipient_email.trim()}\nSubject: ${email.subject}\n\n${email.body}`);
    setNotice("Approved email copied. A.T.A. has not sent it or opened a mail client.");
  }); }
  function withdraw() { if (!selected || !reason.trim()) return; void run(async () => {
    if (!(await confirm({ title: "Withdraw approval?", description: "The approval and its reason will remain in history. This cannot recall any copy you already sent outside A.T.A.", confirmLabel: "Withdraw approval", destructive: true }))) return;
    setSelected(await api.withdrawClientUpdate(caseId, selected.id, selected.version, reason.trim())); setReason("");
    setNotice("Approval withdrawn; the original content is retained in history."); await load(offset);
  }); }
  const saved = selected?.snapshot;
  return <section className={styles.workspace} aria-label="Client update approval history">
    <header className={styles.header}><div><p className={styles.eyebrow}>Client update history</p><h2>Reviewed, recorded, ready for your next step.</h2><p>Approved content is visible to authorized whole-matter readers. Delivery is not connected.</p></div><Button variant="outline" disabled={loading || busy} onClick={() => { void load(offset); if (selected) open(selected.id); }}>Refresh history</Button></header>
    {notice && <p role="status" className={styles.notice}>{notice}</p>}{error && <p role="alert" className={styles.error}>{error}</p>}
    <div className={styles.layout}><aside className={styles.index}><div className={styles.indexHeading}><h3>Approval history</h3><span>{page.total}</span></div>
      {loading && <p role="status" className={styles.quiet}>Loading history…</p>}{listError && <p role="alert" className={styles.error}>{listError}</p>}{!loading && !listError && !page.items.length && <p className={styles.quiet}>No approvals on this page.</p>}
      <div className={styles.draftList}>{page.items.map((item) => <button key={item.id} disabled={busy} aria-current={selected?.id === item.id ? "true" : undefined} onClick={() => open(item.id)}><strong>{item.subject}</strong><span>{item.status === "approved" ? "Approved · not sent" : "Approval withdrawn"}</span><span>{item.author_name} · {new Date(item.approved_at).toLocaleString()}</span></button>)}</div>
      {page.total > 20 && <div className={styles.pagination}><Button size="sm" variant="ghost" disabled={loading || !offset} onClick={() => void load(Math.max(0, offset - 20))}>Previous</Button><span>{offset + 1}–{Math.min(offset + 20, page.total)} / {page.total}</span><Button size="sm" variant="ghost" disabled={loading || offset + 20 >= page.total} onClick={() => void load(offset + 20)}>Next</Button></div>}
    </aside><div className={styles.paper}>{selected && saved ? <article className={styles.historyRecord}>
      <div className={styles.editorHeading}><h3>{saved.content.subject}</h3><span>{selected.status === "approved" ? "Approved · not sent" : "Withdrawn"}</span></div>
      <p className={styles.privacy}>Approved by {saved.actor_name} on {new Date(saved.approved_at).toLocaleString()}</p><p>To: {saved.content.recipient_name && `${saved.content.recipient_name} · `}{saved.content.recipient_email}</p><blockquote>{saved.content.body}</blockquote>
      {saved.source && <details className={styles.sourceSnapshot}><summary>Linked debrief at approval · {saved.source.title}</summary><p>Published diary v{saved.source.published_version} · {!saved.source.available ? "Unavailable at approval" : saved.source.is_current_version ? "Current at approval" : "Historical at approval"}</p><blockquote>{saved.source.text}</blockquote></details>}
      {selected.withdrawal && <div className={styles.notice}><p>Withdrawn by {selected.withdrawal.actor_name} on {new Date(selected.withdrawal.at).toLocaleString()}</p><p>Reason: {selected.withdrawal.reason}</p></div>}
      <div className={styles.actions}><Button variant="outline" disabled={busy || selected.status !== "approved"} onClick={copy}>Copy approved email</Button></div>
      {canEdit && saved.actor_id === userId && selected.status === "approved" && <section className={styles.correction}><h4>Approval needs correction?</h4><p>Withdraw it with a reason, then create a new private update. The original approval remains unchanged.</p><Field label="Reason for withdrawal"><Textarea rows={3} maxLength={2000} disabled={busy} value={reason} onChange={(event) => setReason(event.target.value)} /></Field><div className={styles.actions}><Button variant="danger" disabled={busy || !reason.trim()} onClick={withdraw}>Withdraw approval</Button></div></section>}
      <p className={styles.footnote}>No delivery has been attempted by A.T.A. Copies sent through other applications are not tracked here.</p>
    </article> : <div className={styles.empty}><h3>Reviewable communication history.</h3><p>Choose an approval to see its exact recipient, wording, source snapshot, and any withdrawal reason.</p></div>}</div></div>
  </section>;
}
