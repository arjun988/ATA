"use client";

import { useCallback, useRef, useState } from "react";
import Link from "next/link";
import { ClipboardList, LockKeyhole, Plus, RefreshCw } from "lucide-react";
import type { ReviewDeskSession } from "@ata/shared-types";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { ErrorNotice, message, Modal, useLeaveWarning, useResource } from "@/components/vault/vault-common";
import { ReviewEditor } from "./review-editor";
import common from "@/components/vault/vault.module.css";
import styles from "./review.module.css";

export function ReviewWorkspace() {
  const { user } = useAuth();
  return user ? <Workspace key={user.id} /> : null;
}

function Workspace() {
  const [caseId, setCaseId] = useState("");
  const load = useCallback(() => api.listCases(), []);
  const cases = useResource(load);
  return <div className={common.library}>
    <header className={common.heading}><div><p className={common.eyebrow}>A considered review starts with better questions.</p><h1>Review Desk</h1><p>Bring the relevant documents together, define what you need to know, and keep a clear record of your review.</p></div><span className={common.badge}><LockKeyhole size={13} />Private review workspace</span></header>
    <div className={styles.layout}>
      <aside className={styles.aside}>
        <label className={common.field}>Choose a matter<select className={common.select} disabled={cases.loading} value={caseId} onChange={(e) => setCaseId(e.target.value)}><option value="">Select a matter</option>{cases.data?.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
        <ErrorNotice error={cases.error} retry={cases.reload} />{cases.loading && <p role="status">Loading matters…</p>}
        {cases.data?.length === 0 && <p>No matters available. <Link className={common.textButton} href="/cases">Open matters</Link></p>}
        <p className={common.muted}>Reviews belong to you. Sharing a matter does not share your review questions or retained copies.</p>
        <button className={common.textButton} disabled={cases.loading} onClick={cases.reload}>Refresh matters</button>
      </aside>
      {caseId ? <MatterReviews key={caseId} caseId={caseId} /> : <section className={`${styles.panel} ${common.empty}`}><ClipboardList size={38} strokeWidth={1.2} /><h2>Give every document a clear brief.</h2><p>Select a matter to start a private review or return to saved work.</p></section>}
    </div>
  </div>;
}

function MatterReviews({ caseId }: { caseId: string }) {
  const [offset, setOffset] = useState(0), [archived, setArchived] = useState(false);
  const [selected, setSelected] = useState<string | null>(null), [creating, setCreating] = useState(false);
  const loadMatter = useCallback(() => api.getCase(caseId), [caseId]);
  const matter = useResource(loadMatter);
  const load = useCallback(() => api.reviewDeskSessions(caseId, offset, 30, archived), [caseId, offset, archived]);
  const reviews = useResource(load);
  const canEdit = !!matter.data && !matter.data.folder_scope && ["owner", "editor"].includes(matter.data.my_role || "");
  return <section className={styles.panel} aria-label="Your matter reviews">
    <div className={common.panelHeader}><div><h2>Your reviews</h2><p className={common.muted}>{matter.data?.title || "Selected matter"}</p></div><div className={common.actions}>
      <button className={common.iconButton} aria-label="Refresh reviews and matter access" disabled={reviews.loading || matter.loading} onClick={() => { reviews.reload(); matter.reload(); }}><RefreshCw size={16} /></button>
      <button className={common.primary} disabled={!canEdit || reviews.loading || !!reviews.error} onClick={() => setCreating(true)}><Plus size={16} />New review</button>
    </div></div>
    <ErrorNotice error={matter.error} retry={matter.reload} /><ErrorNotice error={reviews.error} retry={reviews.reload} />
    {matter.data?.folder_scope && <p className={common.notice}>Review Desk requires whole-matter access. Your access to this matter is limited to a folder.</p>}
    {matter.data && !matter.data.folder_scope && !canEdit && <p className={common.notice}>You can read your saved reviews. Editing and adding documents require matter editor access.</p>}
    <label className={common.check}><input type="checkbox" checked={archived} onChange={(e) => { setArchived(e.target.checked); setOffset(0); }} />Include archived reviews</label>
    {reviews.loading && <p className={common.status} role="status">Loading your reviews…</p>}
    {reviews.data?.items.map((item) => <div className={styles.row} key={item.id}><div><strong>{item.title}</strong><small>{item.question_count} questions · {item.source_count} documents · Revision {item.revision}{item.archived ? " · Archived" : ""}<br />Saved {new Date(item.saved_at).toLocaleString()}</small></div><button className={common.button} onClick={() => setSelected(item.id)}>Open review</button></div>)}
    {reviews.data && !reviews.data.items.length && <div className={common.empty}><ClipboardList size={30} /><h3>A fresh set of questions</h3><p>Create a review, define your questions, then choose documents already uploaded to this matter.</p></div>}
    <div className={common.pagination}><span>Page {Math.floor(offset / 30) + 1}</span><button className={common.textButton} disabled={reviews.loading || !offset} onClick={() => setOffset(offset - 30)}>Previous</button><button className={common.textButton} disabled={reviews.loading || offset + 30 >= (reviews.data?.total || 0)} onClick={() => setOffset(offset + 30)}>Next</button></div>
    {creating && <NewReview caseId={caseId} onClose={() => setCreating(false)} onCreated={(row) => { setCreating(false); setSelected(row.id); reviews.reload(); }} />}
    {selected && <OpenReview key={selected} caseId={caseId} id={selected} canEdit={canEdit} onClose={() => setSelected(null)} onChanged={reviews.reload} />}
  </section>;
}

function OpenReview({ caseId, id, canEdit, onClose, onChanged }: { caseId: string; id: string; canEdit: boolean; onClose: () => void; onChanged: () => void }) {
  const load = useCallback(() => api.reviewDeskSession(caseId, id), [caseId, id]);
  const review = useResource(load);
  return review.data ? <ReviewEditor initial={review.data} canEdit={canEdit} onClose={onClose} onChanged={onChanged} /> : <Modal title="Your private review" onClose={onClose}><ErrorNotice error={review.error} retry={review.reload} />{review.loading && <p role="status">Loading review…</p>}</Modal>;
}

function NewReview({ caseId, onClose, onCreated }: { caseId: string; onClose: () => void; onCreated: (row: ReviewDeskSession) => void }) {
  const [id] = useState(() => crypto.randomUUID());
  const [title, setTitle] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const lock = useRef(false);
  useLeaveWarning(!!title || busy);
  const close = () => { if (!lock.current && (!title || window.confirm("Discard this new review form?"))) onClose(); };
  async function create(recover = false) {
    if (lock.current) return;
    if (recover && !window.confirm("Check whether this review was created and open the saved version? Your title in this form may differ.")) return;
    lock.current = true; setBusy(true); setError("");
    try { onCreated(recover ? await api.reviewDeskSession(caseId, id) : await api.createReviewDeskSession(caseId, { id, content: { title: title.trim(), purpose: "", questions: [] } })); }
    catch (err) { setError(message(err)); } finally { lock.current = false; setBusy(false); }
  }
  return <Modal title="Start a private review" onClose={close} busy={busy}><form className={common.form} onSubmit={(e) => { e.preventDefault(); void create(); }}>
    <label className={common.field}>Review title<input autoFocus required maxLength={200} className={common.input} value={title} disabled={busy} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Supplier agreements — initial review" /></label>
    <p className={common.muted}>Next, define your questions and select matter documents. Nothing is sent to an AI provider.</p><ErrorNotice error={error} />
    {error && <button type="button" className={common.textButton} disabled={busy} onClick={() => void create(true)}>Check whether the review was created</button>}
    <button className={common.primary} disabled={busy || !title.trim()}>{busy ? "Working…" : "Create review"}</button>
  </form></Modal>;
}
