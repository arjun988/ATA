"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Mail, Plus, RefreshCw } from "lucide-react";
import type { ClientUpdateDraft, ClientUpdateSummary, TimeSource } from "@ata/shared-types";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { ClientUpdateEditor } from "./client-update-editor";
import { ClientUpdateHistory } from "./client-update-history";
import styles from "./matter-time.module.css";

type Props = { caseId: string; matterTitle: string; canEdit: boolean; active: boolean };
const message = (err: unknown) => err instanceof Error ? err.message : "Unable to load client updates. Please retry.";
export function MatterClientUpdates(props: Props) {
  const { user } = useAuth();
  return user ? <Workspace key={`${user.id}:${props.caseId}`} {...props} userId={user.id} /> : null;
}

function Workspace({ caseId, matterTitle, canEdit, active, userId }: Props & { userId: string }) {
  const confirm = useConfirm();
  const [view, setView] = useState<"drafts" | "history">(canEdit ? "drafts" : "history");
  const [page, setPage] = useState<{ items: ClientUpdateSummary[]; total: number }>({ items: [], total: 0 });
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(false);
  const [listError, setListError] = useState("");
  const [selected, setSelected] = useState<ClientUpdateDraft | null>(null);
  const [revision, setRevision] = useState(0);
  const [historyRevision, setHistoryRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [editorBusy, setEditorBusy] = useState(false);
  const [unsaved, setUnsaved] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [showSources, setShowSources] = useState(false);
  const listRequest = useRef(0);
  const actionLock = useRef(false);
  const flushRef = useRef<(() => Promise<ClientUpdateDraft | null>) | null>(null);
  const creation = useRef<{ key: string; id: string; source?: TimeSource } | null>(null);
  const working = busy || editorBusy;
  const privateView = canEdit && view === "drafts";
  const registerFlush = useCallback((value: (() => Promise<ClientUpdateDraft | null>) | null) => { flushRef.current = value; }, []);
  const load = useCallback(async (next: number) => {
    const request = ++listRequest.current; setLoading(true); setListError("");
    try { const result = await api.clientUpdateDrafts(caseId, next); if (request === listRequest.current) { setPage(result); setOffset(next); } }
    catch (err) { if (request === listRequest.current) setListError(message(err)); }
    finally { if (request === listRequest.current) setLoading(false); }
  }, [caseId]);
  useEffect(() => { if (active && privateView) void load(0); }, [active, privateView, load]);
  const saved = useCallback(() => { void load(offset); }, [load, offset]);
  async function mayLeave() {
    if (!unsaved || await flushRef.current?.()) return true;
    return confirm({ title: "Leave unsynced email edits?", description: "Your server draft is retained, but local edits that could not be saved will be lost.", confirmLabel: "Leave edits", destructive: true });
  }
  async function start(source?: TimeSource) {
    if (working || actionLock.current) return;
    actionLock.current = true; setBusy(true); setError(""); setNotice("");
    try {
      if (!(await mayLeave())) return;
      const key = source ? `${source.id}:${source.version}` : "manual";
      if (creation.current?.key !== key) creation.current = { key, id: crypto.randomUUID(), source };
      const record = await api.createClientUpdate(caseId, creation.current.id, source);
      creation.current = null; setSelected(record); setRevision((value) => value + 1); await load(0);
    } catch (err) { setError(message(err)); }
    finally { actionLock.current = false; setBusy(false); }
  }
  async function open(id: string, reload = false) {
    if (working || actionLock.current) return;
    actionLock.current = true; setBusy(true); setError("");
    try {
      if (reload && unsaved) { if (!(await confirm({ title: "Reopen saved draft?", description: "This replaces your unsynced text with the server copy.", confirmLabel: "Reopen", destructive: true }))) return; }
      else if (!(await mayLeave())) return;
      setSelected(await api.clientUpdateDraft(caseId, id)); setRevision((value) => value + 1);
    } catch (err) { setError(message(err)); }
    finally { actionLock.current = false; setBusy(false); }
  }
  async function close() {
    if (working || actionLock.current) return;
    actionLock.current = true; setBusy(true);
    try { if (await mayLeave()) setSelected(null); } finally { actionLock.current = false; setBusy(false); }
  }
  function approved() { setSelected(null); setView("history"); setHistoryRevision((value) => value + 1); setNotice("Update approved and retained in history. No email was sent."); void load(0); }
  return <>
    <div className={styles.viewBar} aria-label="Client update views">{canEdit && <Button variant={privateView ? "outline" : "ghost"} onClick={() => setView("drafts")}>My private drafts</Button>}<Button variant={!privateView ? "outline" : "ghost"} onClick={() => setView("history")}>Approval history</Button></div>
    {notice && <p role="status" className={styles.viewNotice}>{notice}</p>}
    {canEdit && <section hidden={!privateView} className={styles.workspace} aria-label="Private client updates">
      <header className={styles.header}><div><p className={styles.eyebrow}>Client updates</p><h2>Keep the client informed, in your words.</h2><p>Private email drafts for {matterTitle}. Review the content and recipient before approval.</p></div><div className={styles.actions}><Button variant="outline" size="sm" disabled={working} onClick={() => setShowSources(!showSources)}>From approved debrief</Button><Button size="sm" disabled={working} onClick={() => void start()}><Plus size={15} />New draft</Button></div></header>
      {error && <div role="alert" className={styles.error}><p>{error}</p>{creation.current && <Button variant="outline" size="sm" disabled={working} onClick={() => void start(creation.current?.source)}>Retry same creation request</Button>}</div>}
      {showSources && <SourcePicker caseId={caseId} disabled={working} onSelect={(source) => void start(source)} />}
      <div className={styles.layout}><aside className={styles.index}><div className={styles.indexHeading}><h3>Your drafts · {page.total}</h3><Button variant="ghost" size="icon" aria-label="Refresh client drafts" disabled={loading} onClick={() => void load(offset)}><RefreshCw size={15} /></Button></div>
        {loading && <p role="status" className={styles.quiet}>Loading drafts…</p>}{listError && <p role="alert" className={styles.error}>{listError}</p>}{!loading && !listError && !page.items.length && <p className={styles.quiet}>No private drafts on this page.</p>}
        <div className={styles.draftList}>{page.items.map((item) => <button key={item.id} disabled={working} aria-current={selected?.id === item.id ? "true" : undefined} onClick={() => void open(item.id)}><strong>{item.subject || "Untitled client update"}</strong><span>{item.has_source ? "Linked debrief" : "Manual draft"}{item.has_suggestion && " · Suggestion ready"}</span><time dateTime={item.updated_at}>{new Date(item.updated_at).toLocaleString()}</time></button>)}</div>
        {page.total > 20 && <div className={styles.pagination}><Button size="sm" variant="ghost" disabled={loading || !offset} onClick={() => void load(Math.max(0, offset - 20))}>Previous</Button><span>{offset + 1}–{Math.min(offset + 20, page.total)} / {page.total}</span><Button size="sm" variant="ghost" disabled={loading || offset + 20 >= page.total} onClick={() => void load(offset + 20)}>Next</Button></div>}
      </aside><div className={styles.paper}>{selected ? <ClientUpdateEditor key={`${selected.id}:${revision}`} caseId={caseId} initial={selected} disabled={working} onSaved={saved} onUnsaved={setUnsaved} onFlush={registerFlush} onBusy={setEditorBusy} onClose={() => void close()} onReload={() => void open(selected.id, true)} onDiscarded={() => { setSelected(null); setNotice("Private update discarded."); void load(0); }} onApproved={approved} /> : <div className={styles.empty}><Mail size={30} strokeWidth={1.4} /><h3>From debrief to client update.</h3><p>Start with an approved debrief or write from scratch. Saved suggestions remain private until you review and approve the email.</p><Button variant="outline" disabled={working} onClick={() => void start()}>Write a new draft</Button></div>}</div></div>
    </section>}
    <div hidden={privateView}><ClientUpdateHistory caseId={caseId} userId={userId} canEdit={canEdit} active={active && !privateView} revision={historyRevision} /></div>
  </>;
}

function SourcePicker({ caseId, disabled, onSelect }: { caseId: string; disabled: boolean; onSelect: (source: TimeSource) => void }) {
  const [page, setPage] = useState<{ items: TimeSource[]; total: number }>({ items: [], total: 0 });
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const request = useRef(0);
  const load = useCallback(async (next: number) => {
    const id = ++request.current; setLoading(true); setError("");
    try { const result = await api.clientUpdateSources(caseId, next); if (id === request.current) { setPage(result); setOffset(next); } }
    catch (err) { if (id === request.current) setError(message(err)); }
    finally { if (id === request.current) setLoading(false); }
  }, [caseId]);
  useEffect(() => { void load(0); }, [load]);
  return <section className={styles.sources}><div className={styles.sourceHeading}><div><h3>Choose an approved debrief</h3><p>Link its approved wording as a source. AI generation is a separate action inside your private draft.</p></div><Button variant="ghost" size="sm" disabled={loading || disabled} onClick={() => void load(offset)}>Refresh</Button></div>
    {loading && <p role="status" className={styles.quiet}>Loading approved debriefs…</p>}{error && <p role="alert" className={styles.error}>{error}</p>}{!loading && !error && !page.items.length && <p className={styles.quiet}>No approved debriefs on this page. Approve a structured review in Diary, or write a manual update.</p>}
    <div className={styles.sourceGrid}>{page.items.map((source) => <article key={source.id}><span>Approved diary v{source.published_version}{!source.is_current_version && " · Historical source"}</span><h4>{source.title}</h4><p>{source.text}</p><Button variant="outline" size="sm" disabled={disabled || loading} onClick={() => onSelect(source)}>Start linked draft</Button></article>)}</div>
    {page.total > 10 && <div className={styles.actions}><Button size="sm" variant="ghost" disabled={loading || !offset} onClick={() => void load(Math.max(0, offset - 10))}>Previous sources</Button><Button size="sm" variant="ghost" disabled={loading || offset + 10 >= page.total} onClick={() => void load(offset + 10)}>Next sources</Button></div>}
  </section>;
}
