"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { Check, ClipboardList, Loader2, Plus, RefreshCw } from "lucide-react";
import type { MatterTask, MatterTaskContent, MatterTaskPage, MatterTaskStatus, TaskAssignee, TaskFollowUp } from "@ata/shared-types";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useConfirm } from "@/components/ui/confirm-dialog";
import styles from "./matter-tasks.module.css";

type Props = { caseId: string; matterTitle: string; canEdit: boolean; active: boolean };
type FollowUp = TaskFollowUp & { task_id: string | null };
const statusNames: Record<MatterTaskStatus, string> = { open: "Open", in_progress: "In progress", done: "Done", cancelled: "Cancelled" };
const blank = (): MatterTaskContent => ({ title: "", description: "", status: "open", priority: "normal", assignee_id: null, due_date: null });
const taskContent = (task: MatterTask): MatterTaskContent => ({ title: task.title, description: task.description, status: task.status,
  priority: task.priority, assignee_id: task.assignee_id, due_date: task.due_date });
const hash = (value: MatterTaskContent) => JSON.stringify([value.title, value.description, value.status, value.priority, value.assignee_id, value.due_date]);
const errorText = (err: unknown) => err instanceof Error ? err.message : "Unable to load tasks. Please retry.";
function today() { const value = new Date(); return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`; }
function dateLabel(value: string) { return new Date(`${value}T12:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }); }
const overdue = (task: MatterTask) => !!task.due_date && task.due_date < today() && (task.status === "open" || task.status === "in_progress");

export function MatterTasks(props: Props) {
  const { user } = useAuth();
  return user ? <TaskWorkspace key={`${user.id}:${props.caseId}`} {...props} /> : null;
}

function TaskWorkspace({ caseId, matterTitle, canEdit, active }: Props) {
  const confirm = useConfirm();
  const [page, setPage] = useState<MatterTaskPage>({ items: [], total: 0, counts: {}, can_write: false });
  const [status, setStatus] = useState("active");
  const [mine, setMine] = useState(false);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(false);
  const [listError, setListError] = useState("");
  const [members, setMembers] = useState<TaskAssignee[]>([]);
  const [membersError, setMembersError] = useState("");
  const [selected, setSelected] = useState<MatterTask | null>(null);
  const [mode, setMode] = useState<"read" | "new" | "edit">("read");
  const [form, setForm] = useState<MatterTaskContent>(blank);
  const [taskId, setTaskId] = useState("");
  const [origin, setOrigin] = useState<TaskFollowUp | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [conflict, setConflict] = useState(false);
  const [showSources, setShowSources] = useState(false);
  const [sources, setSources] = useState<FollowUp[]>([]);
  const [sourceOffset, setSourceOffset] = useState(0);
  const [sourceTotal, setSourceTotal] = useState(0);
  const [sourcesLoading, setSourcesLoading] = useState(false);
  const [sourcesError, setSourcesError] = useState("");
  const listRequest = useRef(0);
  const saveLock = useRef(false);
  const titleInput = useRef<HTMLInputElement>(null);
  const canWrite = canEdit && page.can_write;
  const editing = mode !== "read";
  const dirty = editing && (mode === "new" ? hash(form) !== hash(blank()) : !!selected && hash(form) !== hash(taskContent(selected)));

  const load = useCallback(async (next: number) => {
    const request = ++listRequest.current; setLoading(true); setListError("");
    try {
      const result = await api.matterTasks(caseId, status, mine, next);
      if (request !== listRequest.current) return;
      setPage(result); setOffset(next);
    } catch (err) { if (request === listRequest.current) setListError(errorText(err)); }
    finally { if (request === listRequest.current) setLoading(false); }
  }, [caseId, status, mine]);
  const loadMembers = useCallback(async () => {
    setMembersError("");
    try { setMembers(await api.taskAssignees(caseId)); }
    catch (err) { setMembersError(errorText(err)); }
  }, [caseId]);
  const loadSources = useCallback(async (next: number) => {
    setSourcesLoading(true); setSourcesError("");
    try { const result = await api.taskFollowUps(caseId, next); setSources(result.items); setSourceTotal(result.review_total); setSourceOffset(next); }
    catch (err) { setSourcesError(errorText(err)); }
    finally { setSourcesLoading(false); }
  }, [caseId]);
  useEffect(() => { if (active) void load(0); }, [active, load]);
  useEffect(() => { if (active && canWrite) void loadMembers(); }, [active, canWrite, loadMembers]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  useEffect(() => { if (editing && active) titleInput.current?.focus(); }, [editing, active]);

  async function mayLeave() {
    return !dirty || await confirm({ title: "Discard unsaved task edits?", description: "These edits have not been saved. Existing tasks and diary entries stay unchanged.", confirmLabel: "Discard edits", destructive: true });
  }
  async function start(source?: TaskFollowUp) {
    if (busy || !canWrite || !(await mayLeave())) return;
    setSelected(null); setTaskId(crypto.randomUUID()); setOrigin(source || null);
    setForm(source ? { ...blank(), title: source.text.slice(0, 200), description: source.text } : blank());
    setMode("new"); setError(""); setNotice(""); setConflict(false); void loadMembers();
  }
  async function open(id: string) {
    if (busy || !(await mayLeave())) return;
    setBusy(true); setError(""); setNotice("");
    try { const task = await api.matterTask(caseId, id); setSelected(task); setForm(taskContent(task)); setOrigin(task.source); setMode("read"); setConflict(false); }
    catch (err) { setError(errorText(err)); }
    finally { setBusy(false); }
  }
  async function cancel() { if (!busy && await mayLeave()) { setMode("read"); setError(""); setConflict(false); } }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!canWrite || busy || saveLock.current || !form.title.trim()) return;
    saveLock.current = true; setBusy(true); setError(""); setNotice(""); setConflict(false);
    try {
      const value = { ...form, title: form.title.trim(), description: form.description.trim() };
      const task = mode === "edit" && selected
        ? await api.updateMatterTask(caseId, selected.id, { ...value, version: selected.version })
        : await api.createMatterTask(caseId, { ...value, task_id: taskId, ...(origin ? { source_review_id: origin.review_id, source_item_id: origin.item_id } : {}) });
      setSelected(task); setForm(taskContent(task)); setOrigin(task.source); setMode("read");
      setNotice("Task saved to this matter. No notification was sent.");
      await load(0); if (showSources) await loadSources(sourceOffset);
    } catch (err) { const message = errorText(err); setError(message); setConflict(message.includes("task changed") || message.includes("already created")); }
    finally { saveLock.current = false; setBusy(false); }
  }
  async function changeStatus(next: MatterTaskStatus) {
    if (!selected || !canWrite || busy || saveLock.current) return;
    saveLock.current = true; setBusy(true); setError(""); setConflict(false);
    try {
      const task = await api.updateMatterTask(caseId, selected.id, { ...taskContent(selected), status: next, version: selected.version });
      setSelected(task); setForm(taskContent(task)); setNotice(`Task ${next === "done" ? "completed" : "reopened"}.`); await load(offset);
    } catch (err) { setError(errorText(err)); setConflict(true); }
    finally { saveLock.current = false; setBusy(false); }
  }

  return <section className={styles.workspace} aria-label="Matter tasks">
    <header className={styles.header}><div><p className={styles.eyebrow}>Matter tasks</p><h2>Keep the next steps moving.</h2><p>Track responsibilities and due dates for {matterTitle}.</p></div>
      {canWrite && <div className={styles.actions}><Button size="sm" variant="outline" disabled={busy} onClick={() => { setShowSources(!showSources); if (!showSources) void loadSources(0); }}>Approved follow-ups</Button><Button size="sm" disabled={busy} onClick={() => void start()}><Plus size={15} />New task</Button></div>}
    </header>
    <div className={styles.metrics}><span><strong>{(page.counts.open || 0) + (page.counts.in_progress || 0)}</strong> active</span><span><strong>{page.counts.done || 0}</strong> completed</span><span><strong>{page.counts.cancelled || 0}</strong> cancelled</span><p>Across this matter</p></div>
    {notice && <p className={styles.notice} role="status"><Check size={15} />{notice}</p>}
    {error && <div className={styles.error} role="alert"><p>{error}</p>{conflict && <Button size="sm" variant="outline" disabled={busy} onClick={() => void open(selected?.id || taskId)}>Reload saved task</Button>}</div>}
    {showSources && canWrite && <section className={styles.sources} aria-label="Approved follow-ups">
      <div className={styles.sectionHeading}><div><h3>From approved debriefs</h3><p>Choose a follow-up, then confirm its task wording, assignee, and calendar date.</p></div><Button size="sm" variant="ghost" disabled={sourcesLoading || busy} onClick={() => void loadSources(sourceOffset)}>Refresh</Button></div>
      {sourcesLoading && <p role="status" className={styles.quiet}>Loading approved follow-ups…</p>}
      {sourcesError && <p className={styles.error} role="alert">{sourcesError}</p>}
      {!sourcesLoading && !sourcesError && !sources.length && <p className={styles.quiet}>No included follow-ups in this page of approved debriefs.</p>}
      <div className={styles.sourceGrid}>{sources.map((source) => <article key={`${source.review_id}:${source.item_id}`}>
        <p className={styles.sourceMeta}>{source.entry_title} · Approved v{source.published_version}{!source.is_current_version && " · Historical source"}</p>
        <h4>{source.text}</h4><p>Owner mentioned: {source.owner_hint || "Not stated"}<br />Timing mentioned: {source.deadline_hint || "Not stated"}</p>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => source.task_id ? void open(source.task_id) : void start(source)}>{source.task_id ? "Open existing task" : "Create task"}</Button>
      </article>)}</div>
      {sourceTotal > 10 && <div className={styles.actions}><Button size="sm" variant="ghost" disabled={sourcesLoading || sourceOffset === 0} onClick={() => void loadSources(sourceOffset - 10)}>Newer debriefs</Button><Button size="sm" variant="ghost" disabled={sourcesLoading || sourceOffset + 10 >= sourceTotal} onClick={() => void loadSources(sourceOffset + 10)}>Older debriefs</Button></div>}
    </section>}
    <div className={styles.layout}>
      <aside className={styles.index} aria-label="Task list">
        <div className={styles.filters}><Select aria-label="Filter task status" value={status} onChange={(event) => setStatus(event.target.value)}><option value="active">Active tasks</option><option value="all">All tasks</option>{Object.entries(statusNames).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select><Button size="icon" variant="ghost" aria-label="Refresh tasks" disabled={loading} onClick={() => void load(offset)}><RefreshCw size={15} /></Button></div>
        <label className={styles.mine}><input type="checkbox" checked={mine} onChange={(event) => setMine(event.target.checked)} />Assigned to me</label>
        {loading && <p role="status" className={styles.quiet}>Loading tasks…</p>}
        {listError && <p role="alert" className={styles.error}>{listError}</p>}
        {!loading && !listError && !page.items.length && <p className={styles.quiet}>No tasks match these filters.</p>}
        <div className={styles.taskList}>{page.items.map((task) => <button key={task.id} disabled={busy} aria-current={selected?.id === task.id ? "true" : undefined} onClick={() => void open(task.id)}>
          <span className={styles.taskMeta}>{statusNames[task.status]} · {task.priority} priority</span><strong>{task.title}</strong>
          <span>{task.assignee_name || (task.assignee_id ? "Unavailable member" : "Unassigned")}{!task.assignee_available && " · Reassignment needed"}</span>
          <time className={overdue(task) ? styles.overdue : undefined} dateTime={task.due_date || undefined}>{task.due_date ? `${overdue(task) ? "Overdue · " : "Due "}${dateLabel(task.due_date)}` : "No due date"}</time>
        </button>)}</div>
        {page.total > 30 && <div className={styles.pagination}><Button size="sm" variant="ghost" disabled={loading || !offset} onClick={() => void load(Math.max(0, offset - 30))}>Previous</Button><span>{offset + 1}–{Math.min(offset + 30, page.total)} / {page.total}</span><Button size="sm" variant="ghost" disabled={loading || offset + 30 >= page.total} onClick={() => void load(offset + 30)}>Next</Button></div>}
      </aside>
      <div className={styles.paper} aria-busy={busy}>
        {editing ? <form onSubmit={save}>
          <div className={styles.sectionHeading}><h3>{mode === "new" ? "New task" : "Edit task"}</h3><span>Unsaved until you save</span></div>
          {origin && <SourceNote source={origin} />}
          <Field label="Task title"><Input ref={titleInput} value={form.title} maxLength={200} required disabled={busy || !canWrite} placeholder="What needs to be done?" onChange={(event) => setForm({ ...form, title: event.target.value })} /></Field>
          <div className={styles.field}><Field label="Details"><Textarea rows={5} maxLength={6000} value={form.description} disabled={busy || !canWrite} onChange={(event) => setForm({ ...form, description: event.target.value })} /></Field></div>
          <div className={styles.fields}>
            <Field label="Assign to" hint="Only members with existing whole-matter edit access."><Select value={form.assignee_id || ""} disabled={busy || !canWrite} onChange={(event) => setForm({ ...form, assignee_id: event.target.value || null })}><option value="">Unassigned</option>{form.assignee_id && !members.some((member) => member.id === form.assignee_id) && <option value={form.assignee_id} disabled>Unavailable member — keep or reassign</option>}{members.map((member) => <option key={member.id} value={member.id}>{member.name} ({member.email})</option>)}</Select></Field>
            <Field label="Due date" hint="Optional. Confirm the date yourself."><Input type="date" value={form.due_date || ""} disabled={busy || !canWrite} onChange={(event) => setForm({ ...form, due_date: event.target.value || null })} /></Field>
            <Field label="Status"><Select value={form.status} disabled={busy || !canWrite} onChange={(event) => setForm({ ...form, status: event.target.value as MatterTaskStatus })}>{Object.entries(statusNames).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select></Field>
            <Field label="Priority"><Select value={form.priority} disabled={busy || !canWrite} onChange={(event) => setForm({ ...form, priority: event.target.value as MatterTaskContent["priority"] })}><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option></Select></Field>
          </div>
          {membersError && <div className={styles.error} role="alert"><p>{membersError}</p><Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void loadMembers()}>Reload members</Button></div>}
          <div className={styles.editorFooter}><p>Tasks are visible to whole-matter readers. Assignment does not grant access or send a notification.</p><div className={styles.actions}><Button type="button" variant="outline" disabled={busy} onClick={() => void cancel()}>Discard edits</Button><Button type="submit" disabled={busy || !canWrite || !form.title.trim() || (mode === "edit" && !dirty)}>{busy ? <><Loader2 size={14} className="animate-spin" />Saving…</> : mode === "new" ? "Create task" : "Save task"}</Button></div></div>
        </form> : selected ? <article>
          <div className={styles.sectionHeading}><span>{statusNames[selected.status]} · {selected.priority} priority</span>{canWrite && <Button size="sm" variant="outline" disabled={busy} onClick={() => { setMode("edit"); setForm(taskContent(selected)); setOrigin(selected.source); setNotice(""); void loadMembers(); }}>Edit task</Button>}</div>
          <h3 className={styles.taskTitle}>{selected.title}</h3><p className={styles.body}>{selected.description || "No additional details."}</p>
          <dl className={styles.details}><div><dt>Assigned to</dt><dd>{selected.assignee_name || (selected.assignee_id ? "Unavailable member" : "Unassigned")}{!selected.assignee_available && " · Reassignment needed"}</dd></div><div><dt>Due date</dt><dd className={overdue(selected) ? styles.overdue : undefined}>{selected.due_date ? `${dateLabel(selected.due_date)}${overdue(selected) ? " · Overdue" : ""}` : "Not set"}</dd></div><div><dt>Created by</dt><dd>{selected.created_by_name || "Former member"}</dd></div><div><dt>Last updated</dt><dd>{new Date(selected.updated_at).toLocaleString()} · v{selected.version}</dd></div></dl>
          {selected.completed_at && <p className={styles.notice}><Check size={15} />Completed by {selected.completed_by_name || "Former member"} · {new Date(selected.completed_at).toLocaleString()}</p>}
          {selected.source && <SourceNote source={selected.source} />}
          {canWrite && <div className={styles.actions}><Button disabled={busy} variant="outline" onClick={() => void changeStatus(selected.status === "done" || selected.status === "cancelled" ? "open" : "done")}>{selected.status === "done" || selected.status === "cancelled" ? "Reopen task" : "Mark done"}</Button></div>}
          {!canWrite && <p className={styles.quiet}>You have read-only access to these tasks.</p>}
        </article> : <div className={styles.empty}><ClipboardList size={30} strokeWidth={1.4} /><h3>Make the next step clear.</h3><p>Open a task to see its owner and due date, or create one from an approved debrief.</p>{canWrite && <Button variant="outline" disabled={busy} onClick={() => void start()}><Plus size={15} />Create a task</Button>}</div>}
      </div>
    </div>
  </section>;
}

function SourceNote({ source }: { source: TaskFollowUp }) {
  return <details className={styles.sourceNote}><summary>Approved follow-up · {source.entry_title} · v{source.published_version}{!source.is_current_version && " · Historical source"}</summary>
    <p>{source.text}</p><p>Owner mentioned: {source.owner_hint || "Not stated"}<br />Timing mentioned: {source.deadline_hint || "Not stated"}</p>
    <p>Approved {new Date(source.approved_at).toLocaleString()}. Source wording is preserved here; task fields are confirmed separately.</p>
  </details>;
}
