"use client";

import { useCallback, useRef, useState } from "react";
import { ArrowRight, Landmark, LockKeyhole, RefreshCw, Scale } from "lucide-react";
import type { HearingBrief, HearingSession } from "@ata/shared-types";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { ErrorNotice, message, Modal, useLeaveWarning, useResource } from "@/components/vault/vault-common";
import { Practice } from "./practice";
import common from "@/components/vault/vault.module.css";
import styles from "./hearing.module.css";

const modes = [
  { id: "bench", label: "The bench", icon: Landmark, description: "Defend the order you seek. Explain the test, point to the record and prepare a narrower alternative." },
  { id: "opposing", label: "Opposing counsel", icon: Scale, description: "Face the other side’s objections. Address contrary facts, distinguish an authority and defend your position." },
] as const;

export function HearingWorkspace() {
  const { user } = useAuth();
  return user ? <Workspace key={user.id} /> : null;
}

function Workspace() {
  const [caseId, setCaseId] = useState("");
  const load = useCallback(() => api.listCases(), []);
  const cases = useResource(load);
  return <div className={common.library}>
    <div className={styles.frame}>
      <header className={common.heading}>
        <div><p className={common.eyebrow}>Litigation practice</p><h1>Hearing Prep Simulator</h1>
          <p>Rehearse one issue in five questions. Type or dictate each response, then review your argument in a private transcript.</p></div>
        <span className={common.badge}><LockKeyhole size={14} />Only you</span>
      </header>
      <div className={styles.selector}>
        <label className={common.field}>Matter
          <select className={common.select} disabled={cases.loading} value={caseId} onChange={(e) => setCaseId(e.target.value)}>
            <option value="">{cases.loading ? "Loading matters…" : "Choose a matter"}</option>
            {cases.data?.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
          </select>
        </label>
        <p className={common.muted}>Scripted practice · The microphone is off by default. Your brief and answers stay separate from the shared matter record.</p>
      </div>
      <ErrorNotice error={cases.error} retry={cases.reload} />
      {cases.data?.length === 0 && <p className={common.notice}>Create a matter or ask its owner for whole-matter access to begin.</p>}
      {caseId ? <Sessions key={caseId} caseId={caseId} /> : <Modes />}
    </div>
  </div>;
}

function Modes({ start }: { start?: (mode: HearingBrief["mode"]) => void }) {
  return <section aria-label="Rehearsal modes" className={styles.modes}>
    {modes.map(({ id, label, description, icon: Icon }) => <article className={styles.mode} key={id}>
      <Icon strokeWidth={1.5} size={26} />
      <h2>{label}</h2><p>{description}</p>
      {start && <button className={common.button} onClick={() => start(id)}>
        {id === "bench" ? "Practise before the bench" : "Face opposing counsel"}<ArrowRight size={15} /></button>}
    </article>)}
  </section>;
}

function Sessions({ caseId }: { caseId: string }) {
  const [offset, setOffset] = useState(0);
  const [mode, setMode] = useState<HearingBrief["mode"] | null>(null);
  const [active, setActive] = useState<HearingSession | null>(null);
  const [opening, setOpening] = useState(false), [error, setError] = useState("");
  const matter = useResource(useCallback(() => api.getCase(caseId), [caseId]));
  const sessions = useResource(useCallback(() => api.hearingSessions(caseId, offset), [caseId, offset]));
  const canEdit = !!matter.data && !matter.data.folder_scope && ["owner", "editor"].includes(matter.data.my_role || "");
  const reload = () => { sessions.reload(); matter.reload(); setError(""); };
  async function open(id: string) {
    setOpening(true); setError("");
    try { setActive(await api.hearingSession(caseId, id)); }
    catch (err) { setError(message(err)); }
    finally { setOpening(false); }
  }
  return <>
    <ErrorNotice error={matter.error || sessions.error || error} retry={reload} />
    {canEdit && sessions.data && <Modes start={opening ? undefined : setMode} />}
    {matter.data && !canEdit && !matter.data.folder_scope && <p className={common.notice}>Read-only access. You can view your saved transcripts. Continuing a rehearsal requires editor access.</p>}
    <section className={styles.history}>
      <div className={styles.line}><h2>Your rehearsals</h2>
        <button className={common.iconButton} aria-label="Refresh rehearsals and access" disabled={sessions.loading || opening} onClick={reload}><RefreshCw size={15} /></button>
      </div>
      {(sessions.loading || opening) && <p role="status" className={common.status}>{opening ? "Opening rehearsal…" : "Loading rehearsals…"}</p>}
      {sessions.data?.items.map((row) => <div key={row.id} className={styles.row}>
        <div><strong>{row.title}</strong><p className={common.muted}>{row.mode === "bench" ? "Bench" : "Opposing counsel"} · {row.finished ? "Completed" : `${row.completed} of ${row.total} questions saved`} · {new Date(row.updated_at).toLocaleString()}</p></div>
        <button className={common.button} disabled={opening} onClick={() => void open(row.id)}>{row.finished ? "View debrief" : !canEdit ? "View transcript" : "Resume"}</button>
      </div>)}
      {sessions.data && !sessions.data.items.length && <p className={common.status}>{offset ? "No more rehearsals." : "Your saved sessions for this matter will appear here."}</p>}
      {(offset > 0 || sessions.data?.has_more) && <div className={common.pagination}>
        <button className={common.textButton} disabled={!offset || sessions.loading} onClick={() => setOffset(offset - 12)}>Previous</button>
        <button className={common.textButton} disabled={!sessions.data?.has_more || sessions.loading} onClick={() => setOffset(offset + 12)}>Next</button>
      </div>}
    </section>
    {mode && <Start caseId={caseId} mode={mode} close={() => setMode(null)} ready={(session) => { setMode(null); setActive(session); }} />}
    {active && <Practice initial={active} canEdit={canEdit} close={() => { setActive(null); setOffset(0); reload(); }} />}
  </>;
}

function Start({ caseId, mode, close, ready }: {
  caseId: string; mode: HearingBrief["mode"]; close: () => void; ready: (session: HearingSession) => void;
}) {
  const [brief, setBrief] = useState<HearingBrief>({ mode, title: "", representing: "", issue: "", relief: "", outline: "" });
  const [id] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const lock = useRef(false);
  const dirty = Boolean(brief.title || brief.representing || brief.issue || brief.relief || brief.outline);
  useLeaveWarning(dirty || busy);
  async function submit(recover: boolean) {
    if (lock.current) return;
    if (recover && !window.confirm("Open the saved rehearsal if it exists? Any later changes in this form will be lost.")) return;
    lock.current = true; setBusy(true); setError("");
    try { ready(recover ? await api.hearingSession(caseId, id) : await api.startHearing(caseId, { id, ...brief })); }
    catch (err) { setError(message(err)); }
    finally { lock.current = false; setBusy(false); }
  }
  return <Modal title={mode === "bench" ? "Before the bench" : "Against opposing counsel"} busy={busy}
    onClose={() => { if (!lock.current && (!dirty || window.confirm("Discard this unsaved brief?"))) close(); }}>
    <form className={common.form} onSubmit={(e) => { e.preventDefault(); void submit(false); }}>
      <p className={common.muted}>Your brief sets the questions for this session. You can start a new rehearsal to try a different position.</p>
      <label className={common.field}>Rehearsal title<input autoFocus required className={common.input} maxLength={160} disabled={busy} placeholder="Interim relief · opening argument" value={brief.title} onChange={(e) => setBrief({ ...brief, title: e.target.value })} /></label>
      <label className={common.field}>Who do you represent?<input required className={common.input} maxLength={120} disabled={busy} placeholder="The respondent" value={brief.representing} onChange={(e) => setBrief({ ...brief, representing: e.target.value })} /></label>
      <label className={common.field}>Issue for the hearing<textarea required className={common.textarea} maxLength={800} disabled={busy} placeholder="What is the main question for the court?" value={brief.issue} onChange={(e) => setBrief({ ...brief, issue: e.target.value })} /></label>
      <label className={common.field}>Order or outcome sought<textarea required className={common.textarea} maxLength={800} disabled={busy} value={brief.relief} onChange={(e) => setBrief({ ...brief, relief: e.target.value })} /></label>
      <label className={common.field}>Argument outline · optional<textarea className={common.textarea} maxLength={6000} disabled={busy} placeholder="Keep key facts and authorities to hand" value={brief.outline} onChange={(e) => setBrief({ ...brief, outline: e.target.value })} /></label>
      <ErrorNotice error={error} />
      {error && <button type="button" className={common.textButton} disabled={busy} onClick={() => void submit(true)}>Check for a saved rehearsal</button>}
      <button className={common.primary} disabled={busy || ![brief.title, brief.representing, brief.issue, brief.relief].every((v) => v.trim())}>{busy ? "Opening…" : "Start rehearsal"}</button>
    </form>
  </Modal>;
}
