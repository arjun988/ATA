"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { BookOpen, Check, ChevronLeft, ChevronRight, Loader2, Mic, PencilLine, Plus, RefreshCw, Square } from "lucide-react";
import { SUPPORTED_LANGUAGES, type DiaryContent, type DiaryEntry, type DiarySummary } from "@ata/shared-types";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useDiaryDictation } from "@/hooks/use-diary-dictation";
import { useDiaryDraft } from "@/hooks/use-diary-draft";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { DiaryDebriefReview } from "./diary-debrief-review";
import styles from "./matter-diary.module.css";

function today() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
function empty(): DiaryContent { return { entry_date: today(), title: "", body: "" }; }
function dateLabel(value: string) {
  return new Date(`${value}T12:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}
const errorMessage = (error: unknown) => error instanceof Error ? error.message : "Unable to load the diary. Please try again.";

type MatterDiaryProps = {
  caseId: string; matterTitle: string; canEdit: boolean; active: boolean;
};

export function MatterDiary(props: MatterDiaryProps) {
  const { user } = useAuth();
  return user ? <MatterDiaryEditor key={`${user.id}:${props.caseId}`} {...props} /> : null;
}

function MatterDiaryEditor({ caseId, matterTitle, canEdit, active }: MatterDiaryProps) {
  const confirm = useConfirm();
  const { user } = useAuth();
  const [language, setLanguage] = useState(user?.preferred_language || "en");
  const [items, setItems] = useState<DiarySummary[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [serverCanWrite, setServerCanWrite] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<DiaryEntry | null>(null);
  const [mode, setMode] = useState<"read" | "new" | "edit">("read");
  const [form, setForm] = useState<DiaryContent>(empty);
  const [entryId, setEntryId] = useState("");
  const [error, setError] = useState("");
  const [listError, setListError] = useState("");
  const [notice, setNotice] = useState("");
  const [conflict, setConflict] = useState(false);
  const [pendingReview, setPendingReview] = useState(false);
  const loaded = useRef(false);
  const saveLock = useRef(false);
  const titleInput = useRef<HTMLInputElement>(null);
  const canWrite = canEdit && serverCanWrite;
  const draft = useDiaryDraft(caseId, active && canWrite);
  const editing = mode !== "read";
  const dirty = mode === "new" ? !!(form.title || form.body || form.entry_date !== today()) : mode === "edit" && !!selected &&
    (form.title !== selected.title || form.body !== selected.body || form.entry_date !== selected.entry_date);
  const dictation = useDiaryDictation({
    enabled: active && editing && canWrite && draft.ready && !draft.recovery && !busy && form.body.length < 30000,
    language,
    onText: (words) => setForm((current) => {
      const combined = current.body ? `${current.body.trimEnd()} ${words}` : words;
      if (combined.length > 30000) setError("This debrief reached the 30,000-character limit. The end of the dictation could not be added; shorten the entry before continuing.");
      return { ...current, body: combined.slice(0, 30000) };
    }),
  });
  const working = busy || dictation.listening || dictation.stopping;
  const draftLabel = draft.status === "saved" ? "Private draft saved" : draft.status === "saving" || draft.status === "waiting" ? "Saving private draft…" : draft.status === "error" ? "Draft not synced" : "Private draft";

  useEffect(() => {
    if (!editing || !form.entry_date || !canWrite || !draft.ready || draft.recovery) return;
    draft.queue({ ...form, entry_id: mode === "edit" && selected ? selected.id : entryId,
      entry_version: mode === "edit" && selected ? selected.version : null });
  }, [form, editing, dirty, canWrite, mode, selected, entryId, draft.ready, draft.recovery, draft.queue]);

  const load = useCallback(async (nextOffset: number) => {
    setLoading(true); setListError("");
    try {
      const page = await api.listDiary(caseId, nextOffset);
      setItems(page.items); setTotal(page.total); setOffset(nextOffset); setServerCanWrite(page.can_write);
    } catch (err) { setListError(errorMessage(err)); }
    finally { setLoading(false); }
  }, [caseId]);

  useEffect(() => {
    if (!active || loaded.current) return;
    loaded.current = true;
    void load(0);
  }, [active, load]);

  useEffect(() => {
    if (!(dirty && draft.status !== "saved") && !dictation.listening) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, draft.status, dictation.listening]);

  useEffect(() => { if (editing && active) titleInput.current?.focus(); }, [editing, active]);

  async function mayDiscard() {
    if (!editing) return !pendingReview || await confirm({ title: "Leave this AI review?", description: "This preview is not saved. Leaving it discards the suggestions and review edits; the diary entry stays unchanged.", confirmLabel: "Leave review", destructive: true });
    if (dirty && !(await confirm({ title: "Discard this draft?", description: "This removes your private draft. The published diary entry will stay unchanged.", confirmLabel: "Discard draft", destructive: true }))) return false;
    return draft.clear();
  }

  async function startNew() {
    if (working || !draft.ready || draft.recovery || !(await mayDiscard())) return;
    setSelected(null); setMode("new"); setForm(empty()); setEntryId(crypto.randomUUID());
    setError(""); setNotice(""); setConflict(false);
  }

  async function open(id: string) {
    if (working || draft.recovery || !(await mayDiscard())) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const entry = await api.getDiaryEntry(caseId, id);
      setSelected(entry); setForm({ entry_date: entry.entry_date, title: entry.title, body: entry.body });
      setMode("read"); setConflict(false);
    } catch (err) { setError(errorMessage(err)); }
    finally { setBusy(false); }
  }

  async function cancel() {
    if (working) return;
    if (!(await mayDiscard())) return;
    setMode("read"); setError(""); setConflict(false);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!canWrite || working || !draft.ready || draft.recovery || saveLock.current || !form.title.trim() || !form.body.trim()) return;
    saveLock.current = true; setBusy(true); setError(""); setNotice(""); setConflict(false);
    try {
      draft.queue({ ...form, entry_id: mode === "edit" && selected ? selected.id : entryId,
        entry_version: mode === "edit" && selected ? selected.version : null });
      const synced = await draft.flush();
      if (!synced && !draft.conflicted) return;
      const content = { ...form, title: form.title.trim(), body: form.body.trim() };
      const entry = mode === "edit" && selected
        ? await api.updateDiaryEntry(caseId, selected.id, { ...content, version: selected.version })
        : await api.createDiaryEntry(caseId, { ...content, entry_id: entryId });
      setSelected(entry); setForm({ entry_date: entry.entry_date, title: entry.title, body: entry.body });
      setMode("read");
      const cleared = await draft.clear();
      setNotice(cleared ? "Entry saved to this matter. Private draft cleared." : "Entry saved to this matter. A private draft remains; reopen it before starting another entry.");
      if (!cleared) await draft.reload();
      await load(0);
    } catch (err) {
      const message = errorMessage(err);
      setError(message); setConflict(message.includes("entry changed") || message.includes("already saved"));
    } finally { saveLock.current = false; setBusy(false); }
  }

  function keepAsNew() {
    setSelected(null); setMode("new"); setEntryId(crypto.randomUUID()); setConflict(false); setError("");
    setNotice("Your text is ready as a new entry. Review it, then save.");
  }

  async function recover() {
    const saved = draft.recovery;
    if (!saved || working) return;
    if (editing && dirty && !(await confirm({ title: "Open the recovered draft?", description: "This replaces the text currently in your editor with the private draft saved on the server.", confirmLabel: "Open recovered draft" }))) return;
    setBusy(true); setError("");
    try {
      let existing: DiaryEntry | null = null;
      try { existing = await api.getDiaryEntry(caseId, saved.entry_id); }
      catch (err) { if (saved.entry_version !== null || errorMessage(err) !== "Diary entry not found") throw err; }
      if (existing && existing.title === saved.title.trim() && existing.body === saved.body.trim() && existing.entry_date === saved.entry_date) {
        if (!(await draft.clear())) return;
        setSelected(existing); setForm({ title: existing.title, body: existing.body, entry_date: existing.entry_date });
        setMode("read"); setNotice("This draft was already saved as a diary entry."); return;
      }
      setForm({ title: saved.title, body: saved.body, entry_date: saved.entry_date }); setEntryId(saved.entry_id);
      setSelected(existing && saved.entry_version !== null ? { ...existing, version: saved.entry_version } : null);
      setMode(saved.entry_version !== null ? "edit" : "new"); draft.resume(); setConflict(false);
      setNotice(existing && saved.entry_version !== null && saved.entry_version !== existing.version
        ? "Draft restored. The published entry has changed; review your text before saving."
        : "Private draft restored. Review the text before saving it to the matter.");
    } catch (err) { setError(errorMessage(err)); }
    finally { setBusy(false); }
  }

  async function discardRecovered() {
    if (working || !(await confirm({ title: "Discard recovered draft?", description: "Only your private draft will be removed. Published diary entries are unchanged.", confirmLabel: "Discard draft", destructive: true }))) return;
    await draft.clear();
  }

  async function applyReviewedDebrief(source: DiaryEntry, reviewedText: string) {
    if (working || !canWrite || !draft.ready || draft.recovery || mode !== "read" || selected?.id !== source.id) {
      throw new Error("Finish or recover your current draft before using these suggestions.");
    }
    setBusy(true);
    try {
      const latest = await api.getDiaryEntry(caseId, source.id);
      if (latest.version !== source.version) {
        throw new Error("This entry changed after generation. Reopen the saved entry and generate a fresh preview.");
      }
      const body = `${latest.body}\n\n${reviewedText}`;
      if (body.length > 30000) throw new Error("Shorten the reviewed selection to fit the 30,000-character entry limit.");
      setSelected(latest); setForm({ title: latest.title, entry_date: latest.entry_date, body });
      setMode("edit"); setError(""); setConflict(false);
      setNotice("Reviewed suggestions added below your original note. Wait for the private draft to sync, then choose Save entry to publish.");
    } finally { setBusy(false); }
  }

  return <section className={styles.diary} aria-label="Matter diary">
    <header className={styles.header}>
      <div><p className={styles.eyebrow}>Matter diary</p><h2>A record of the work.</h2><p>Capture meeting debriefs, hearing notes, and decisions for {matterTitle}.</p></div>
      {canWrite && <Button size="sm" onClick={() => void startNew()} disabled={working || !draft.ready || !!draft.recovery}><Plus size={15} />New entry</Button>}
    </header>
    {!canEdit && <p className={styles.notice}>You have read-only access to this diary.</p>}
    {canWrite && !draft.ready && !draft.error && <p role="status" className={styles.notice}>Loading your private draft…</p>}
    {canWrite && draft.recovery && <div className={styles.recovery}>
      <div><h3>You have a private draft</h3><p>{draft.recovery.title || "Untitled debrief"}{draft.updatedAt ? ` · Saved ${new Date(draft.updatedAt).toLocaleString()}` : ""}</p><p>Only you can recover this draft. It has not been published to the matter.</p></div>
      <div className={styles.actions}><Button size="sm" disabled={working} onClick={() => void recover()}>Resume draft</Button><Button size="sm" variant="outline" disabled={working} onClick={() => void discardRecovered()}>Discard draft</Button></div>
    </div>}
    {canWrite && draft.error && <div className={styles.error} role="alert"><p>{draft.error}</p><p>{draft.conflicted ? "You can save this entry without replacing the other tab’s private draft, or reopen that draft below." : "Keep this page open until the draft has synced."}</p><div className={styles.actions}>
      {!draft.conflicted && draft.ready && <Button size="sm" variant="outline" disabled={working} onClick={() => void draft.flush()}>Retry draft save</Button>}
      <Button size="sm" variant="outline" disabled={working} onClick={() => void draft.reload()}>{draft.ready ? "Reopen saved draft" : "Retry loading draft"}</Button>
    </div></div>}
    {notice && <p className={styles.notice} role="status"><Check size={15} />{notice}</p>}
    {error && <div className={styles.error} role="alert"><p>{error}</p>{conflict && <div className={styles.actions}>
      <Button size="sm" variant="outline" disabled={busy} onClick={() => void open(selected?.id || entryId)}>Reload saved entry</Button>
      <Button size="sm" variant="outline" disabled={busy} onClick={keepAsNew}>Keep text as new entry</Button>
    </div>}</div>}
    <div className={styles.layout}>
      <aside className={styles.index} aria-label="Saved diary entries">
        <div className={styles.indexHeading}><h3>Entries <span>{total}</span></h3><Button size="icon" variant="ghost" aria-label="Refresh diary entries" disabled={loading || busy} onClick={() => void load(offset)}><RefreshCw size={15} /></Button></div>
        {listError && <div role="alert" className={styles.error}>{listError}<button className={styles.retry} onClick={() => void load(offset)}>Retry</button></div>}
        {loading && <p className={styles.quiet} role="status"><Loader2 size={15} className="inline animate-spin" /> Loading entries…</p>}
        {!loading && !listError && !items.length && <p className={styles.quiet}>No diary entries yet.</p>}
        <div className={styles.entries}>{items.map((entry) => <button type="button" key={entry.id} disabled={working || !!draft.recovery} aria-current={selected?.id === entry.id ? "true" : undefined} onClick={() => void open(entry.id)}>
          <time dateTime={entry.entry_date}>{dateLabel(entry.entry_date)}</time><strong>{entry.title}</strong><p>{entry.excerpt}</p><span>{entry.author_name || "Former team member"}</span>
        </button>)}</div>
        {total > 30 && <div className={styles.pagination}><Button size="icon" variant="ghost" aria-label="Previous entries" disabled={!offset || loading || busy} onClick={() => void load(Math.max(0, offset - 30))}><ChevronLeft size={16} /></Button><span>{offset + 1}–{Math.min(offset + 30, total)} of {total}</span><Button size="icon" variant="ghost" aria-label="Next entries" disabled={offset + 30 >= total || loading || busy} onClick={() => void load(offset + 30)}><ChevronRight size={16} /></Button></div>}
      </aside>
      <div className={styles.paper} aria-busy={busy}>
        {editing ? <form onSubmit={save}>
          <div className={styles.editorHeading}><h3>{mode === "new" ? "New diary entry" : "Edit entry"}</h3><span role="status">{draftLabel}</span></div>
          <div className={styles.fields}>
            <Field label="Entry date"><Input type="date" value={form.entry_date} onChange={(e) => setForm((current) => ({ ...current, entry_date: e.target.value }))} required disabled={busy || !canWrite || !!draft.recovery} /></Field>
            <Field label="Title"><Input ref={titleInput} placeholder="For example, debrief after the client meeting" value={form.title} maxLength={200} onChange={(e) => setForm((current) => ({ ...current, title: e.target.value }))} required disabled={busy || !canWrite || !!draft.recovery} /></Field>
          </div>
          <div className={styles.voiceBox}>
            <div className={styles.voiceControls}><div><strong>Dictate your debrief</strong><p>Speech is appended below. Stop to correct names, dates, and legal references.</p></div>
              <Select aria-label="Dictation language" value={language} onChange={(e) => setLanguage(e.target.value)} disabled={working}>{SUPPORTED_LANGUAGES.map((item) => <option key={item.code} value={item.code}>{item.native}</option>)}</Select>
              <Button type="button" variant="outline" disabled={busy || !canWrite || !draft.ready || !!draft.recovery || !dictation.supported || dictation.stopping || (!dictation.listening && form.body.length >= 30000)} onClick={() => dictation.listening ? dictation.stop() : dictation.start()}>{dictation.listening ? <><Square size={14} />{dictation.stopping ? "Stopping…" : "Stop & review"}</> : <><Mic size={15} />Start dictation</>}</Button>
            </div>
            {!dictation.supported && <p>Speech recognition is unavailable here. You can type your debrief below.</p>}
            <p className={styles.voicePrivacy}>Uses your browser’s speech service, which may process audio remotely. A.T.A. saves text, not an audio recording.</p>
            {dictation.listening && <p role="status" className={styles.listening}><span />Listening…</p>}
            {dictation.interim && <p className={styles.interim}>{dictation.interim}</p>}
            {dictation.error && <p role="alert" className={styles.voiceError}>{dictation.error}</p>}
          </div>
          <Field label="Debrief — review and correct the transcript"><Textarea className={styles.textarea} placeholder="What happened? What was decided? What needs attention next?" value={form.body} onChange={(e) => setForm((current) => ({ ...current, body: e.target.value }))} maxLength={30000} required disabled={working || !canWrite || !!draft.recovery} /></Field>
          <div className={styles.editorFooter}><span>{form.body.length.toLocaleString()} / 30,000 characters</span><div className={styles.actions}><Button type="button" variant="outline" disabled={working || !!draft.recovery} onClick={() => void cancel()}>Discard draft</Button><Button type="submit" disabled={working || !canWrite || !draft.ready || !!draft.recovery || !form.title.trim() || !form.body.trim() || (mode === "edit" && !dirty)}>{busy ? <><Loader2 size={15} className="animate-spin" />Saving…</> : "Save entry"}</Button></div></div>
          <p className={styles.footnote}>Your draft is private until you choose Save entry. Wait for “Private draft saved” before leaving. Saving an entry makes it visible to people with access to the whole matter. After saving, use Structure debrief to review AI suggestions.</p>
        </form> : selected ? <article>
          <div className={styles.editorHeading}><time dateTime={selected.entry_date}>{dateLabel(selected.entry_date)}</time>{canWrite && <Button size="sm" variant="outline" disabled={working || !draft.ready || !!draft.recovery} onClick={async () => { if (!(await mayDiscard())) return; setMode("edit"); setForm({ title: selected.title, body: selected.body, entry_date: selected.entry_date }); setNotice(""); }}><PencilLine size={14} />Edit entry</Button>}</div>
          <h3 className={styles.entryTitle}>{selected.title}</h3><p className={styles.byline}>{selected.author_name || "Former team member"} · Recorded {new Date(selected.created_at).toLocaleString()}{selected.version > 1 && ` · Edited ${new Date(selected.updated_at).toLocaleString()}`}</p>
          <div className={styles.entryBody}>{selected.body}</div>
          {canWrite && <DiaryDebriefReview key={`${selected.id}:${selected.version}`} caseId={caseId} entry={selected}
            disabled={working || !draft.ready || !!draft.recovery} onApply={applyReviewedDebrief} onPendingChange={setPendingReview} />}
        </article> : <div className={styles.empty}><BookOpen size={30} strokeWidth={1.4} /><h3>{items.length ? "Open a diary entry" : "Keep the matter’s story together."}</h3><p>{items.length ? "Select an entry to read its full debrief." : "Add a dated note after a meeting or hearing. Your team can return to it as the matter progresses."}</p>{canWrite && <Button variant="outline" disabled={working || !draft.ready || !!draft.recovery} onClick={() => void startNew()}><Plus size={15} />Write an entry</Button>}</div>}
      </div>
    </div>
  </section>;
}
