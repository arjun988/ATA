"use client";

import { useCallback, useRef, useState } from "react";
import Link from "next/link";
import { BookOpen, FilePenLine, Plus, RefreshCw } from "lucide-react";
import type { StudioDraft, StudioTemplateContent } from "@ata/shared-types";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { ErrorNotice, message, Modal, useLeaveWarning, useResource } from "@/components/vault/vault-common";
import { DraftEditor, TemplateEditor } from "./studio-editors";
import styles from "@/components/vault/vault.module.css";
import studio from "./studio.module.css";

export function StudioWorkspace() {
  const { user } = useAuth();
  return user ? <Workspace key={user.id} /> : null;
}

function Workspace() {
  const [view, setView] = useState<"drafts" | "templates">("drafts");
  const [caseId, setCaseId] = useState("");
  const loadCases = useCallback(() => api.listCases(), []);
  const cases = useResource(loadCases);
  return <div className={styles.library}>
    <header className={styles.heading}><div><p className={styles.eyebrow}>Your firm’s wording. Your considered draft.</p><h1>Drafting Studio</h1><p>Start with a firm template or a blank page. Develop the wording privately, with a saved revision for every edit you choose to keep.</p></div><span className={styles.badge}>Private drafting workspace</span></header>
    <nav className={studio.tabs} aria-label="Drafting Studio sections"><button aria-pressed={view === "drafts"} onClick={() => setView("drafts")}>My drafts</button><button aria-pressed={view === "templates"} onClick={() => setView("templates")}>Firm templates</button></nav>
    {view === "templates" ? <Templates /> : <div className={studio.grid}>
      <aside className={studio.aside}><label className={styles.field}>Choose a matter<select className={styles.select} value={caseId} disabled={cases.loading} onChange={(e) => setCaseId(e.target.value)}><option value="">Select a matter</option>{cases.data?.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
        <ErrorNotice error={cases.error} retry={cases.reload} />{cases.loading && <p role="status">Loading matters…</p>}
        {cases.data?.length === 0 && <p className={styles.muted}>Create or join a matter before drafting. <Link className={styles.textButton} href="/cases">Open matters</Link></p>}
        <p className={styles.muted}>Your drafts stay private to you. Sharing the matter does not share your working drafts.</p><button className={`${styles.textButton} mt-3`} disabled={cases.loading} onClick={cases.reload}>Refresh matters</button>
      </aside>
      {caseId ? <MatterDrafts key={caseId} caseId={caseId} /> : <div className={`${studio.list} ${styles.empty}`}><FilePenLine size={36} strokeWidth={1.2} /><h2>A place to work through the wording.</h2><p>Select a matter to create a draft or continue your saved work.</p></div>}
    </div>}
  </div>;
}

function Pager({ offset, total, loading, change }: { offset: number; total: number; loading: boolean; change: (n: number) => void }) {
  return <div className={styles.pagination}><span className={styles.muted}>Page {Math.floor(offset / 30) + 1}</span><button className={styles.textButton} disabled={loading || !offset} onClick={() => change(Math.max(0, offset - 30))}>Previous</button><button className={styles.textButton} disabled={loading || offset + 30 >= total} onClick={() => change(offset + 30)}>Next</button></div>;
}

function Templates() {
  const [offset, setOffset] = useState(0), [archived, setArchived] = useState(false);
  const [selected, setSelected] = useState<string | null>(null), [creating, setCreating] = useState(false);
  const load = useCallback(() => api.studioTemplates(offset, 30, archived), [offset, archived]);
  const resource = useResource(load);
  return <section className={studio.list} aria-label="Firm templates">
    <div className={styles.panelHeader}><div><h2>A shared starting point</h2><p className={styles.muted}>Only published templates can start a new draft.</p></div><div className={styles.actions}><button className={styles.iconButton} disabled={resource.loading} aria-label="Refresh templates" onClick={resource.reload}><RefreshCw size={16} /></button>{resource.data?.can_manage && <button className={styles.primary} onClick={() => setCreating(true)}><Plus size={16} />New template</button>}</div></div>
    {resource.data?.can_manage && <label className={styles.check}><input type="checkbox" checked={archived} onChange={(e) => { setArchived(e.target.checked); setOffset(0); }} />Include archived templates</label>}
    <ErrorNotice error={resource.error} retry={resource.reload} />{resource.loading && <p className={styles.status} role="status">Loading templates…</p>}
    {resource.data?.items.map((item) => <div className={studio.row} key={item.id}><div><strong>{item.name}</strong><small>{item.category} · {item.archived ? "Archived" : item.published_revision ? `Published revision ${item.published_revision}` : "Not published"}{item.published_revision && item.revision !== item.published_revision ? " · Unpublished edits" : ""}</small></div><button className={styles.button} onClick={() => setSelected(item.id)}>{item.can_manage ? "Review & manage" : "Read template"}</button></div>)}
    {resource.data && !resource.data.items.length && <div className={styles.empty}><BookOpen size={30} /><h3>No templates on this page</h3><p>{resource.data.can_manage ? "Create a reusable template, review it, then publish it for your organization." : "Your organization’s admins can publish firm templates here."}</p></div>}
    <Pager offset={offset} total={resource.data?.total || 0} loading={resource.loading} change={setOffset} />
    {creating && <TemplateEditor initial={null} onClose={() => setCreating(false)} onChanged={resource.reload} />}
    {selected && <OpenTemplate key={selected} id={selected} onClose={() => setSelected(null)} onChanged={resource.reload} />}
  </section>;
}

function OpenTemplate({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const load = useCallback(() => api.studioTemplate(id), [id]);
  const resource = useResource(load);
  if (resource.data) return <TemplateEditor initial={resource.data} onClose={onClose} onChanged={onChanged} />;
  return <Modal title="Firm template" onClose={onClose}><ErrorNotice error={resource.error} retry={resource.reload} />{resource.loading && <p role="status">Loading template…</p>}</Modal>;
}

function MatterDrafts({ caseId }: { caseId: string }) {
  const [offset, setOffset] = useState(0), [archived, setArchived] = useState(false);
  const [selected, setSelected] = useState<string | null>(null), [creating, setCreating] = useState(false);
  const loadCase = useCallback(() => api.getCase(caseId), [caseId]);
  const matter = useResource(loadCase);
  const load = useCallback(() => api.studioDrafts(caseId, offset, 30, archived), [caseId, offset, archived]);
  const resource = useResource(load);
  const canEdit = !!matter.data && !matter.data.folder_scope && ["owner", "editor"].includes(matter.data.my_role || "");
  return <section className={studio.list} aria-label="My matter drafts">
    <div className={styles.panelHeader}><div><h2>Your drafts</h2><p className={styles.muted}>{matter.data?.title || "Selected matter"}</p></div><div className={styles.actions}><button className={styles.iconButton} aria-label="Refresh drafts and access" disabled={resource.loading || matter.loading} onClick={() => { resource.reload(); matter.reload(); }}><RefreshCw size={16} /></button><button className={styles.primary} disabled={!canEdit || !!resource.error || resource.loading} onClick={() => setCreating(true)}><Plus size={16} />New draft</button></div></div>
    <ErrorNotice error={matter.error} retry={matter.reload} /><ErrorNotice error={resource.error} retry={resource.reload} />
    {matter.data?.folder_scope && <p className={styles.notice}>Drafting Studio requires whole-matter access. This matter is shared with you at folder level.</p>}
    {matter.data && !matter.data.folder_scope && !canEdit && <p className={styles.notice}>You can read your saved drafts. Creating or editing requires matter editor access.</p>}
    <label className={styles.check}><input type="checkbox" checked={archived} onChange={(e) => { setArchived(e.target.checked); setOffset(0); }} />Include archived drafts</label>
    {resource.loading && <p className={styles.status} role="status">Loading your drafts…</p>}
    {resource.data?.items.map((item) => <div className={studio.row} key={item.id}><div><strong>{item.title}</strong><small>Revision {item.revision} · {item.archived ? "Archived · " : ""}{new Date(item.saved_at).toLocaleString()}</small></div><button className={styles.button} onClick={() => setSelected(item.id)}>Open draft</button></div>)}
    {resource.data && !resource.data.items.length && <div className={styles.empty}><FilePenLine size={30} /><h3>No private drafts on this page</h3><p>Start from a blank page or a published firm template. Other people’s drafts are never listed here.</p></div>}
    <Pager offset={offset} total={resource.data?.total || 0} loading={resource.loading} change={setOffset} />
    {creating && <NewDraft caseId={caseId} onClose={() => setCreating(false)} onCreated={(row) => { setCreating(false); setSelected(row.id); resource.reload(); }} />}
    {selected && <OpenDraft key={selected} caseId={caseId} id={selected} canEdit={canEdit} onClose={() => setSelected(null)} onChanged={resource.reload} />}
  </section>;
}

function OpenDraft({ caseId, id, canEdit, onClose, onChanged }: { caseId: string; id: string; canEdit: boolean; onClose: () => void; onChanged: () => void }) {
  const load = useCallback(() => api.studioDraft(caseId, id), [caseId, id]);
  const resource = useResource(load);
  if (resource.data) return <DraftEditor initial={resource.data} canEdit={canEdit} onClose={onClose} onChanged={onChanged} />;
  return <Modal title="Your private draft" onClose={onClose}><ErrorNotice error={resource.error} retry={resource.reload} />{resource.loading && <p role="status">Loading draft…</p>}</Modal>;
}

function NewDraft({ caseId, onClose, onCreated }: { caseId: string; onClose: () => void; onCreated: (row: StudioDraft) => void }) {
  const [id] = useState(() => crypto.randomUUID());
  const [title, setTitle] = useState(""), [templateId, setTemplateId] = useState("");
  const [offset, setOffset] = useState(0), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const lock = useRef(false);
  const load = useCallback(() => api.studioTemplates(offset, 30), [offset]);
  const templates = useResource(load);
  const loadPreview = useCallback(async (): Promise<{ id: string; revision: number; content: StudioTemplateContent } | null> => {
    if (!templateId) return null;
    const row = await api.studioTemplate(templateId);
    if (row.archived || !row.published_revision) throw new Error("This template is no longer published. Choose another template or a blank page.");
    if (row.revision === row.published_revision) return { id: templateId, revision: row.revision, content: row.content };
    return { ...await api.studioTemplateRevision(templateId, row.published_revision), id: templateId };
  }, [templateId]);
  const preview = useResource(loadPreview);
  const dirty = !!title || !!templateId;
  useLeaveWarning(dirty || busy);
  const close = () => { if (!busy && (!dirty || window.confirm("Discard this new draft form?"))) onClose(); };
  async function create(recover = false) {
    if (lock.current) return;
    if (!recover && templateId && (!preview.data || preview.data.id !== templateId || preview.loading || preview.error)) return;
    lock.current = true; setBusy(true); setError("");
    try { onCreated(recover ? await api.studioDraft(caseId, id) : await api.createStudioDraft(caseId, {
      id, content: { title: title.trim(), body_markdown: "", instructions: "", language: "en" },
      ...(templateId && preview.data ? { template_id: templateId, template_revision: preview.data.revision } : {}),
    })); } catch (err) { setError(message(err)); } finally { lock.current = false; setBusy(false); }
  }
  return <Modal title="Start a private draft" onClose={close} busy={busy} wide>
    <form className={styles.form} onSubmit={(e) => { e.preventDefault(); void create(); }}>
      <label className={styles.field}>Draft title<input className={styles.input} autoFocus required maxLength={200} disabled={busy} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Response to notice — working draft" /></label>
      <div className={styles.actions}><button type="button" className={styles.button} disabled={busy} aria-pressed={!templateId} onClick={() => setTemplateId("")}>Blank page</button><span className={styles.muted}>Or choose a published firm template below</span></div>
      <ErrorNotice error={templates.error} retry={templates.reload} />
      {templates.loading && <p role="status">Loading templates…</p>}
      <div className={styles.sourceList}>{templates.data?.items.filter((item) => item.published_revision && !item.archived).map((item) => <button type="button" className={styles.source} key={item.id} disabled={busy} aria-pressed={templateId === item.id} onClick={() => setTemplateId(item.id)}><BookOpen size={16} /><span>{item.name}<small>{item.category} · published revision {item.published_revision}</small></span></button>)}</div>
      {templates.data && !templates.data.items.some((item) => item.published_revision && !item.archived) && <p className={styles.muted}>No published templates on this page. You can start from a blank page.</p>}
      <Pager offset={offset} total={templates.data?.total || 0} loading={templates.loading || busy} change={setOffset} />
      {templateId && <section><h3>Selected published template</h3><ErrorNotice error={preview.error} retry={preview.reload} />{preview.loading && <p role="status">Loading published wording…</p>}{preview.data?.id === templateId && <><p className={styles.muted}>{preview.data.content.name} · revision {preview.data.revision}. A retained copy will start your private draft.</p><div className={styles.textPreview}>{preview.data.content.body_markdown}</div><p className={styles.description}>{preview.data.content.style_notes}</p></>}</section>}
      <ErrorNotice error={error} />{error && <button type="button" className={styles.textButton} disabled={busy} onClick={() => void create(true)}>Open saved attempt if the response was lost</button>}
      <div className={styles.footer}><button type="button" className={styles.button} disabled={busy} onClick={close}>Cancel</button><button className={styles.primary} disabled={busy || !title.trim() || (!!templateId && (preview.loading || preview.data?.id !== templateId || !!preview.error))}>{busy ? "Creating…" : "Create private draft"}</button></div>
    </form>
  </Modal>;
}
