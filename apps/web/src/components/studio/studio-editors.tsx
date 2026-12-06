"use client";

import { useRef, useState } from "react";
import type { StudioDraft, StudioDraftContent, StudioTemplate, StudioTemplateContent } from "@ata/shared-types";
import { api } from "@/lib/api";
import { ErrorNotice, message, Modal, useLeaveWarning } from "@/components/vault/vault-common";
import styles from "@/components/vault/vault.module.css";
import studio from "./studio.module.css";

export function TemplateEditor({ initial, onClose, onChanged }: {
  initial: StudioTemplate | null; onClose: () => void; onChanged: () => void;
}) {
  const [id] = useState(() => initial?.id || crypto.randomUUID());
  const [saved, setSaved] = useState(initial);
  const [content, setContent] = useState<StudioTemplateContent>(initial?.content || { name: "", category: "general", body_markdown: "", style_notes: "" });
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState("");
  const [ack, setAck] = useState(false);
  const lock = useRef(false), attempt = useRef({ key: "", id: "" });
  const canManage = !saved || saved.can_manage;
  const dirty = JSON.stringify(content) !== JSON.stringify(saved?.content || { name: "", category: "general", body_markdown: "", style_notes: "" });
  useLeaveWarning(dirty || busy);
  const close = () => { if (!busy && (!dirty || window.confirm("Close and discard unsaved template changes?"))) onClose(); };
  const change = (field: keyof StudioTemplateContent, value: string) => { setContent((old) => ({ ...old, [field]: value })); setAck(false); setNotice(""); };
  async function run(action: () => Promise<StudioTemplate>, success: string) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError(""); setNotice("");
    try { const row = await action(); setSaved(row); setContent(row.content); setAck(false); setNotice(success); onChanged(); }
    catch (err) { setError(message(err)); }
    finally { lock.current = false; setBusy(false); }
  }
  return <Modal title={canManage ? "Firm template" : "Published firm template"} onClose={close} busy={busy} wide>
    <div className={studio.meta}><span className={styles.badge}>{saved?.archived ? "Archived" : saved?.published_revision ? `Published revision ${saved.published_revision}` : "Not published"}</span><span className={styles.badge}>{saved ? `Viewing revision ${saved.revision}` : "New template"}</span></div>
    <p className={styles.muted}>Firm templates are shared with your organization only after publication. Use wording you are authorized to share. Saving an edit leaves the previously published revision available.</p>
    <form className={`${styles.form} mt-5`} onSubmit={(event) => {
      event.preventDefault();
      if (!canManage || saved?.archived || lock.current) return;
      const key = JSON.stringify({ version: saved?.version, content });
      if (attempt.current.key !== key) attempt.current = { key, id: crypto.randomUUID() };
      void run(() => saved ? api.saveStudioTemplate(id, { version: saved.version, request_id: attempt.current.id, content }) : api.createStudioTemplate({ id, content }), "Template saved. Review before publishing.");
    }}>
      <div className={studio.fields}>
        <label className={styles.field}>Template name<input className={styles.input} required maxLength={200} value={content.name} disabled={busy || !canManage || saved?.archived} onChange={(e) => change("name", e.target.value)} /></label>
        <label className={styles.field}>Category<input className={styles.input} required maxLength={80} value={content.category} disabled={busy || !canManage || saved?.archived} onChange={(e) => change("category", e.target.value)} /></label>
      </div>
      <label className={styles.field}>Template wording · plain text / Markdown<textarea className={`${styles.textarea} ${studio.editor}`} required maxLength={100000} value={content.body_markdown} readOnly={!canManage || saved?.archived} disabled={busy} onChange={(e) => change("body_markdown", e.target.value)} placeholder="Write your firm’s reusable structure and wording. Mark details to fill in, such as [CLIENT NAME]." /></label>
      <label className={styles.field}>Firm style notes<textarea className={styles.textarea} maxLength={6000} value={content.style_notes} readOnly={!canManage || saved?.archived} disabled={busy} onChange={(e) => change("style_notes", e.target.value)} placeholder="Preferred terminology, headings, tone, and formatting instructions" /></label>
      <p className={styles.muted}>Placeholders and formatting notes are text to review and fill manually. They are not automatically applied.</p>
      <ErrorNotice error={error} />
      <p className={studio.saved} role="status">{notice || (dirty ? "Unsaved changes" : "No unsaved changes")}</p>
      {canManage && <div className={styles.actions}><button className={styles.primary} disabled={busy || saved?.archived || !content.name.trim() || !content.category.trim() || !content.body_markdown.trim() || (!!saved && !dirty)}>{busy ? "Working…" : "Save template"}</button>
        <button className={styles.button} type="button" disabled={busy || (!saved && !error)} onClick={() => { if (!dirty || window.confirm("Replace unsaved text with the server’s saved template?")) void run(() => api.studioTemplate(id), "Loaded saved template."); }}>Reload saved template</button></div>}
    </form>
    {canManage && saved && <section className={styles.section}>
      {!saved.archived && <><label className={styles.check}><input type="checkbox" checked={ack} disabled={busy || dirty || saved.published_revision === saved.revision} onChange={(e) => setAck(e.target.checked)} />I reviewed this saved revision and may share it with everyone in my organization.</label>
        <button className={`${styles.primary} mt-3`} disabled={busy || dirty || !ack || saved.published_revision === saved.revision} onClick={() => void run(() => api.publishStudioTemplate(id, { version: saved.version, revision: saved.revision, acknowledge_organization_sharing: true }), "This revision is now published to your organization.")}>Publish saved revision</button></>}
      <p className={styles.muted}>Archiving stops new use of this template. Existing private drafts retain their copied text. Restoring makes any previously published revision available again.</p>
      <button className={`${styles.button} mt-3`} disabled={busy || dirty} onClick={() => {
        if (window.confirm(saved.archived ? "Restore this template and its previously published revision?" : "Archive this template? Existing drafts will retain their copies."))
          void run(() => api.archiveStudioTemplate(id, { version: saved.version, archived: !saved.archived }), saved.archived ? "Template restored." : "Template archived.");
      }}>{saved.archived ? "Restore template" : "Archive template"}</button>
    </section>}
  </Modal>;
}

export function DraftEditor({ initial, canEdit, onClose, onChanged }: {
  initial: StudioDraft; canEdit: boolean; onClose: () => void; onChanged: () => void;
}) {
  const [saved, setSaved] = useState(initial), [content, setContent] = useState<StudioDraftContent>(initial.content);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState("");
  const lock = useRef(false), attempt = useRef({ key: "", id: "" });
  const dirty = JSON.stringify(content) !== JSON.stringify(saved.content);
  useLeaveWarning(dirty || busy);
  const close = () => { if (!busy && (!dirty || window.confirm("Close and discard unsaved draft changes?"))) onClose(); };
  const change = (field: keyof StudioDraftContent, value: string) => { setContent((old) => ({ ...old, [field]: value })); setNotice(""); };
  async function run(action: () => Promise<StudioDraft>, success: string) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError(""); setNotice("");
    try { const row = await action(); setSaved(row); setContent(row.content); setNotice(success); onChanged(); }
    catch (err) { setError(message(err)); }
    finally { lock.current = false; setBusy(false); }
  }
  function save(archived: boolean) {
    const values = { version: saved.version, content, archived };
    const key = JSON.stringify(values);
    if (attempt.current.key !== key) attempt.current = { key, id: crypto.randomUUID() };
    void run(() => api.saveStudioDraft(saved.case_id, saved.id, { ...values, request_id: attempt.current.id }), archived ? "Draft archived." : "Private draft saved.");
  }
  return <Modal title="Your private draft" onClose={close} busy={busy} wide>
    <div className={studio.meta}><span className={styles.badge}>Only you · matter access required</span><span className={styles.badge}>Revision {saved.revision}{saved.archived ? " · Archived" : ""}</span></div>
    {!canEdit && <p className={styles.notice}>Your current matter access allows reading only.</p>}
    {saved.template && <details className={styles.notice}><summary>Started from {saved.template.content.name} · revision {saved.template.revision}</summary><p className={styles.muted}>This draft retains that template’s wording. Later template changes do not update it.</p><p className={styles.description}>{saved.template.content.style_notes || "No style notes were recorded."}</p></details>}
    <form className={styles.form} onSubmit={(event) => { event.preventDefault(); if (canEdit && !saved.archived && dirty) save(false); }}>
      <div className={studio.fields}><label className={styles.field}>Draft title<input className={styles.input} required maxLength={200} value={content.title} disabled={busy || !canEdit || saved.archived} onChange={(e) => change("title", e.target.value)} /></label>
        <label className={styles.field}>Language code<input className={styles.input} required minLength={2} maxLength={16} pattern="[a-zA-Z-]+" value={content.language} disabled={busy || !canEdit || saved.archived} onChange={(e) => change("language", e.target.value)} /><small className={styles.muted}>For example en, hi, or mr. This does not translate text.</small></label></div>
      <label className={styles.field}>Draft wording · plain text / Markdown<textarea className={`${styles.textarea} ${studio.editor}`} maxLength={150000} value={content.body_markdown} readOnly={!canEdit || saved.archived} disabled={busy} onChange={(e) => change("body_markdown", e.target.value)} /></label>
      <label className={styles.field}>Private drafting instructions<textarea className={styles.textarea} maxLength={10000} value={content.instructions} readOnly={!canEdit || saved.archived} disabled={busy} onChange={(e) => change("instructions", e.target.value)} /></label>
      <p className={styles.muted}>Save explicitly before leaving. This saves a private revision; it does not send, file, or publish the draft. AI generation, dictation, history recovery, and export are not available here yet.</p>
      <ErrorNotice error={error} /><p className={studio.saved} role="status">{notice || (dirty ? "Unsaved changes" : `Saved revision ${saved.revision}`)}</p>
      <div className={styles.actions}>{canEdit && !saved.archived && <button className={styles.primary} disabled={busy || !dirty || !content.title.trim()}>{busy ? "Saving…" : "Save private draft"}</button>}
        <button type="button" className={styles.button} disabled={busy} onClick={() => { if (!dirty || window.confirm("Replace your unsaved wording with the server’s saved draft?")) void run(() => api.studioDraft(saved.case_id, saved.id), "Loaded saved draft."); }}>Reload saved draft</button>
        {canEdit && <button type="button" className={styles.button} disabled={busy || dirty} onClick={() => { if (window.confirm(saved.archived ? "Restore this private draft?" : "Archive this private draft? Its saved revisions will be retained.")) save(!saved.archived); }}>{saved.archived ? "Restore draft" : "Archive draft"}</button>}</div>
    </form>
  </Modal>;
}
