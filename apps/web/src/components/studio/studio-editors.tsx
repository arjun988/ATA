"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, Square } from "lucide-react";
import type { StudioDraft, StudioDraftContent, StudioTemplate, StudioTemplateContent } from "@ata/shared-types";
import { api } from "@/lib/api";
import { useDiaryDictation } from "@/hooks/use-diary-dictation";
import { StudioHistory } from "./studio-history";
import { StudioAssistance } from "./studio-assistance";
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
  const [historyOpen, setHistoryOpen] = useState(false);
  const [latest, setLatest] = useState<StudioTemplate | null>(null);
  const historyPage = useCallback((offset: number) => api.studioTemplateRevisions(id, offset), [id]);
  const historyRevision = useCallback((number: number) => api.studioTemplateRevision(id, number), [id]);
  const lock = useRef(false), attempt = useRef({ key: "", id: "" });
  const canManage = !saved || saved.can_manage;
  const dirty = JSON.stringify(content) !== JSON.stringify(saved?.content || { name: "", category: "general", body_markdown: "", style_notes: "" });
  useLeaveWarning(dirty || busy);
  const close = () => { if (!busy && (!dirty || window.confirm("Close and discard unsaved template changes?"))) onClose(); };
  const change = (field: keyof StudioTemplateContent, value: string) => { setContent((old) => ({ ...old, [field]: value })); setAck(false); setNotice(""); };
  async function run(action: () => Promise<StudioTemplate>, success: string) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError(""); setNotice("");
    try { const row = await action(); setSaved(row); setContent(row.content); setLatest(null); setAck(false); setNotice(success); onChanged(); }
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
      {error && saved && <button type="button" className={styles.textButton} disabled={busy} onClick={async () => {
        if (lock.current) return; lock.current = true; setBusy(true);
        try { setLatest(await api.studioTemplate(id)); } catch (err) { setError(message(err)); }
        finally { lock.current = false; setBusy(false); }
      }}>Compare with the latest saved template</button>}
      {latest && <div className={styles.notice}><h3>Latest saved revision {latest.revision}</h3><div className={styles.textPreview}>{latest.content.body_markdown}</div><p>Your editor text has been kept. Continuing with your wording creates a new unpublished revision.</p><button type="button" className={styles.button} disabled={busy || latest.archived || !latest.can_manage} onClick={() => {
        if (window.confirm("Keep your editor wording and use the latest version as the starting point for your next save?")) { setSaved(latest); setLatest(null); setAck(false); setError(""); setNotice("Your wording is retained. Review and save as a new revision."); }
      }}>Keep my wording for the next save</button></div>}
      <p className={studio.saved} role="status">{notice || (dirty ? "Unsaved changes" : "No unsaved changes")}</p>
      {canManage && <div className={styles.actions}><button className={styles.primary} disabled={busy || saved?.archived || !content.name.trim() || !content.category.trim() || !content.body_markdown.trim() || (!!saved && !dirty)}>{busy ? "Working…" : "Save template"}</button>
        <button className={styles.button} type="button" disabled={busy || (!saved && !error)} onClick={() => { if (!dirty || window.confirm("Replace unsaved text with the server’s saved template?")) void run(() => api.studioTemplate(id), "Loaded saved template."); }}>Reload saved template</button></div>}
    </form>
    {canManage && saved && <section className={styles.section}>
      <button type="button" className={styles.button} disabled={busy} aria-expanded={historyOpen} onClick={() => setHistoryOpen((open) => !open)}>Saved revision history</button>
      {historyOpen && <StudioHistory key={saved.version} loadPage={historyPage} loadRevision={historyRevision} disabled={busy} canRestore={!saved.archived} onUse={(value, number) => {
        if (!dirty || window.confirm("Replace unsaved template wording with this historical revision?")) { setContent(value); setAck(false); setNotice(`Revision ${number} loaded for review. Save to create a new unpublished revision.`); }
      }} />}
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
  const [autoSave, setAutoSave] = useState(true), [latest, setLatest] = useState<StudioDraft | null>(null);
  const [assistanceBusy, setAssistanceBusy] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false), [transcript, setTranscript] = useState("");
  const [voiceConsent, setVoiceConsent] = useState(false), [voiceTarget, setVoiceTarget] = useState<"body_markdown" | "instructions">("instructions");
  const [exportAck, setExportAck] = useState(false), [format, setFormat] = useState<"docx" | "markdown">("docx");
  const lock = useRef(false), attempt = useRef({ key: "", id: "" });
  const dirty = JSON.stringify(content) !== JSON.stringify(saved.content);
  const valid = !!content.title.trim() && content.title.length <= 200 && /^[a-zA-Z-]{2,16}$/.test(content.language) && content.body_markdown.length <= 150000 && content.instructions.length <= 10000;
  const dictation = useDiaryDictation({ enabled: canEdit && !saved.archived && !busy && !assistanceBusy && voiceConsent && transcript.length < 150000,
    language: content.language, onText: (words) => setTranscript((old) => old ? `${old} ${words}` : words) });
  const working = busy || assistanceBusy || dictation.listening || dictation.stopping;
  const unsaved = dirty || !!transcript.trim();
  const currentEditor = useRef({ saved, content, canEdit, unsaved });
  currentEditor.current = { saved, content, canEdit, unsaved };
  useLeaveWarning(unsaved || working);
  const close = () => { if (!working && (!unsaved || window.confirm("Close and discard unsaved wording or uninserted dictation? Saved revisions remain available."))) onClose(); };
  const change = (field: keyof StudioDraftContent, value: string) => { setContent((old) => ({ ...old, [field]: value })); setNotice(""); setExportAck(false); };
  const historyPage = useCallback((offset: number) => api.studioDraftRevisions(initial.case_id, initial.id, offset), [initial.case_id, initial.id]);
  const historyRevision = useCallback((number: number) => api.studioDraftRevision(initial.case_id, initial.id, number), [initial.case_id, initial.id]);
  const run = useCallback(async (action: () => Promise<StudioDraft>, success: string) => {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError(""); setNotice("");
    try { const row = await action(); setSaved(row); setContent(row.content); setLatest(null); setExportAck(false); setNotice(success); onChanged(); }
    catch (err) { setAutoSave(false); setError(`${message(err)} Autosave is paused; your editor text has been kept.`); }
    finally { lock.current = false; setBusy(false); }
  }, [onChanged]);
  const save = useCallback((archived: boolean) => {
    if (!canEdit || lock.current || assistanceBusy || dictation.listening || dictation.stopping || !valid) return;
    const values = { version: saved.version, content, archived };
    const key = JSON.stringify(values);
    if (attempt.current.key !== key) attempt.current = { key, id: crypto.randomUUID() };
    void run(() => api.saveStudioDraft(saved.case_id, saved.id, { ...values, request_id: attempt.current.id }), archived ? "Draft archived." : "Private revision saved.");
  }, [canEdit, content, saved, valid, assistanceBusy, dictation.listening, dictation.stopping, run]);
  useEffect(() => {
    if (!autoSave || !dirty || !valid || working || saved.archived || !canEdit || error || latest || transcript.trim()) return;
    const timer = setTimeout(() => save(false), 2500);
    return () => clearTimeout(timer);
  }, [autoSave, dirty, valid, working, saved.archived, canEdit, error, latest, transcript, save]);
  async function compare() {
    if (lock.current || working) return;
    lock.current = true; setBusy(true); setAutoSave(false);
    try { setLatest(await api.studioDraft(saved.case_id, saved.id)); }
    catch (err) { setError(message(err)); }
    finally { lock.current = false; setBusy(false); }
  }
  async function download() {
    if (lock.current || working || unsaved || !exportAck) return;
    lock.current = true; setBusy(true); setError("");
    try {
      const blob = await api.studioWorkingCopy(saved.case_id, saved.id, { version: saved.version, format, acknowledge_review: true });
      const url = URL.createObjectURL(blob), link = document.createElement("a");
      link.href = url; link.download = `ata-working-copy-${saved.id}-v${saved.version}.${format === "docx" ? "docx" : "md"}`;
      document.body.appendChild(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000);
      setNotice(`Downloaded working copy of revision ${saved.version}.`); setExportAck(false);
    } catch (err) { setError(message(err)); }
    finally { lock.current = false; setBusy(false); }
  }
  return <Modal title="Your private draft" onClose={close} busy={working} wide>
    <div className={studio.meta}><span className={styles.badge}>Only you · matter access required</span><span className={styles.badge}>Revision {saved.revision}{saved.archived ? " · Archived" : ""}</span></div>
    {!canEdit && <p className={styles.notice}>Your current matter access allows reading only.</p>}
    {saved.template && <details className={styles.notice}><summary>Started from {saved.template.content.name} · revision {saved.template.revision}</summary><p className={styles.muted}>This is a retained template snapshot. Later template changes do not update the draft.</p><p className={styles.description}>{saved.template.content.style_notes || "No style notes were recorded."}</p></details>}
    <form className={styles.form} onSubmit={(event) => { event.preventDefault(); if (canEdit && !saved.archived && dirty) save(false); }}>
      <div className={studio.fields}><label className={styles.field}>Draft title<input className={styles.input} required maxLength={200} value={content.title} disabled={working || !canEdit || saved.archived} onChange={(e) => change("title", e.target.value)} /></label>
        <label className={styles.field}>Language code<input className={styles.input} required minLength={2} maxLength={16} pattern="[a-zA-Z-]+" value={content.language} disabled={working || !canEdit || saved.archived} onChange={(e) => change("language", e.target.value)} /><small className={styles.muted}>For example en, hi, or mr. Used for dictation; it does not translate text.</small></label></div>
      <label className={styles.field}>Draft wording · plain text / Markdown<textarea className={`${styles.textarea} ${studio.editor}`} maxLength={150000} value={content.body_markdown} readOnly={!canEdit || saved.archived} disabled={working} onChange={(e) => change("body_markdown", e.target.value)} /></label>
      <label className={styles.field}>Private drafting instructions<textarea className={styles.textarea} maxLength={10000} value={content.instructions} readOnly={!canEdit || saved.archived} disabled={working} onChange={(e) => change("instructions", e.target.value)} /></label>
      {canEdit && !saved.archived && <label className={styles.check}><input type="checkbox" checked={autoSave} disabled={working || !!latest || !!error} onChange={(e) => setAutoSave(e.target.checked)} />Autosave private revisions after a short typing pause. Errors pause autosave; no text is stored in browser storage.</label>}
      <p className={styles.muted}>Reopen this draft to recover the last successful save. Pending edits, offline changes, and uninserted dictation are not durable. Saving does not send, file, publish, or verify citations.</p>
      <ErrorNotice error={error} /><p className={studio.saved} role="status">{busy ? "Working…" : notice || (dirty ? autoSave && !error ? "Unsaved changes — waiting to save" : "Unsaved changes" : `Saved revision ${saved.revision}`)}</p>
      <div className={styles.actions}>{canEdit && !saved.archived && <button className={styles.primary} disabled={working || !dirty || !valid}>Save private draft now</button>}
        <button type="button" className={styles.button} disabled={working} onClick={() => void compare()}>Compare latest saved version</button>
        <button type="button" className={styles.button} disabled={working} onClick={() => { if (!dirty || window.confirm("Replace unsaved wording with the server’s saved draft?")) { setAutoSave(false); void run(() => api.studioDraft(saved.case_id, saved.id), "Loaded saved draft. Autosave is off until you enable it."); } }}>Reload saved draft</button>
        {canEdit && <button type="button" className={styles.button} disabled={working || unsaved || !valid} onClick={() => { if (window.confirm(saved.archived ? "Restore this private draft?" : "Archive this private draft and retain its saved revisions?")) save(!saved.archived); }}>{saved.archived ? "Restore draft" : "Archive draft"}</button>}</div>
    </form>
    {latest && <section className={styles.notice}><h3>Latest saved revision {latest.revision}</h3><p>Your editor wording is still above. Compare it before choosing which wording to save.</p><div className={styles.textPreview}>{latest.content.body_markdown}</div><p className={styles.description}>Title: {latest.content.title}{"\n"}Language: {latest.content.language}{"\n"}Instructions: {latest.content.instructions || "—"}</p>
      <button className={styles.button} disabled={working || !canEdit || latest.archived} onClick={() => { if (window.confirm("Keep your editor wording and use the latest version as the base for a new save?")) { setSaved(latest); setLatest(null); setError(""); setExportAck(false); setNotice("Your wording is retained. Review and save a new revision; autosave is off."); } }}>Keep my wording for the next save</button>
      <button className={styles.textButton} disabled={working} onClick={() => { setLatest(null); setNotice("Comparison closed. Your editor text is unchanged."); }}>Close comparison</button>
    </section>}
    {canEdit && !saved.archived && <section className={styles.section} aria-label="Draft dictation"><h3>Dictate, then review</h3>
      <p className={styles.muted}>Your browser’s speech service may process audio remotely. A.T.A. does not record or retain audio here. Review names, dates, and legal references before inserting text.</p>
      <label className={styles.check}><input type="checkbox" checked={voiceConsent} disabled={working} onChange={(e) => setVoiceConsent(e.target.checked)} />I agree to use this browser’s speech service for dictation.</label>
      <div className={`${styles.actions} mt-3`}><button type="button" className={styles.button} disabled={busy || assistanceBusy || !dictation.supported || !voiceConsent || dictation.stopping || (!dictation.listening && transcript.length >= 150000)} onClick={() => dictation.listening ? dictation.stop() : dictation.start()}>{dictation.listening ? <><Square size={15} />{dictation.stopping ? "Stopping…" : "Stop & review"}</> : <><Mic size={15} />Start dictation</>}</button>{!dictation.supported && <p className={styles.muted}>Dictation is unavailable in this browser. Typing remains available.</p>}</div>
      {dictation.listening && <p role="status">Listening…</p>}{dictation.interim && <p className={styles.notice}>{dictation.interim}</p>}<ErrorNotice error={dictation.error} />
      {transcript && <><label className={`${styles.field} mt-3`}>Review captured text<textarea className={styles.textarea} value={transcript} disabled={working} onChange={(e) => setTranscript(e.target.value)} /></label><label className={`${styles.field} mt-3`}>Append reviewed text to<select className={styles.select} value={voiceTarget} disabled={working} onChange={(e) => setVoiceTarget(e.target.value as "body_markdown" | "instructions")}><option value="instructions">Private drafting instructions</option><option value="body_markdown">Draft wording</option></select></label>
        <div className={`${styles.actions} mt-3`}><button className={styles.button} disabled={working || !transcript.trim() || content[voiceTarget].length + transcript.trim().length + 2 > (voiceTarget === "instructions" ? 10000 : 150000)} onClick={() => { change(voiceTarget, [content[voiceTarget], transcript.trim()].filter(Boolean).join("\n\n")); setTranscript(""); setNotice("Reviewed dictation inserted. Check the wording before saving."); }}>Insert reviewed text</button><button className={styles.textButton} disabled={working} onClick={() => { if (window.confirm("Discard the uninserted dictation?")) setTranscript(""); }}>Discard captured text</button></div><p className={styles.muted}>Insertion is disabled if it would exceed the field limit. Shorten the captured text first; it is not silently truncated.</p></>}
    </section>}
    <section className={styles.section}><button type="button" className={styles.button} disabled={working} aria-expanded={historyOpen} onClick={() => setHistoryOpen((open) => !open)}>Saved revision history</button>
      {historyOpen && <StudioHistory key={saved.version} loadPage={historyPage} loadRevision={historyRevision} disabled={working} canRestore={canEdit && !saved.archived} onUse={(value, number) => {
        if (!dirty || window.confirm("Replace unsaved editor wording with this saved revision?")) { setAutoSave(false); setContent(value); setExportAck(false); setNotice(`Revision ${number} loaded for review. Save as a new revision; autosave is off.`); }
      }} />}
    </section>
    {canEdit && !saved.archived && <StudioAssistance key={`${saved.id}:${saved.version}`} draft={saved}
      disabled={busy || dictation.listening || dictation.stopping || unsaved || !!latest || !!error}
      onBusy={setAssistanceBusy} onApply={(version, expected, wording) => {
        const now = currentEditor.current;
        if (!now.canEdit || now.saved.archived || now.unsaved || now.saved.version !== version || now.content.body_markdown !== expected || wording.length > 150000) return false;
        setAutoSave(false); setContent((old) => ({ ...old, body_markdown: wording })); setExportAck(false);
        setNotice("Reviewed wording placed in the editor. Autosave is off; inspect it and save a new private revision.");
        return true;
      }} />}
    <section className={styles.section} aria-label="Download private working copy"><h3>Download a working copy</h3><p className={styles.muted}>Downloads the current saved title and wording with revision/template provenance. Private instructions and style notes are excluded. This is not an approved filing or client communication. Word export supports basic headings and lists; Markdown retains the source wording. Inspect formatting after download.</p>
      <label className={styles.field}>Format<select className={styles.select} value={format} disabled={working} onChange={(e) => setFormat(e.target.value as "docx" | "markdown")}><option value="docx">Word (.docx)</option><option value="markdown">Markdown (.md)</option></select></label>
      <label className={`${styles.check} mt-3`}><input type="checkbox" checked={exportAck} disabled={working || unsaved} onChange={(e) => setExportAck(e.target.checked)} />I reviewed saved revision {saved.version} and understand citations are unverified and this is a private working copy.</label>
      <button className={`${styles.primary} mt-3`} disabled={working || unsaved || !exportAck} onClick={() => void download()}>Download saved working copy</button>
    </section>
  </Modal>;
}
