"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { CalendarDays, ExternalLink, Plus } from "lucide-react";
import type { CourtTracker, CourtProfileContent, CourtObservationContent, CourtObservationKind, CourtObservationSummary, CourtObservation } from "@ata/shared-types";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useConfirm } from "@/components/ui/confirm-dialog";
import styles from "./matter-time.module.css";

type Props = { caseId: string; matterTitle: string; canEdit: boolean; active: boolean };
const names: Record<CourtObservationKind, string> = { hearing: "Next hearing", cause_list: "Cause list", order: "Court order", status: "Case status" };
const levels = { district: "District / subordinate court", high: "High Court", supreme: "Supreme Court", tribunal: "Tribunal", other: "Other" };
const blankProfile = (): CourtProfileContent => ({ court_name: "", court_level: "district", case_number: "", cnr: "", portal_url: "", notes: "" });
const blankObservation = (): CourtObservationContent => ({ kind: "hearing", title: "", notes: "", event_date: null, hearing_date_unavailable: false, source_type: "official_portal", source_url: "", source_reference: "", checked_at: "" });
function profileContent(value: CourtProfileContent): CourtProfileContent { return { court_name: value.court_name, court_level: value.court_level, case_number: value.case_number, cnr: value.cnr, portal_url: value.portal_url, notes: value.notes }; }
function localNow() { const date = new Date(); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}T${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`; }
const dateLabel = (value: string) => new Date(`${value}T12:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
const timeLabel = (value: string) => new Date(value).toLocaleString();
const message = (err: unknown) => err instanceof Error ? err.message : "Unable to load court tracking. Please retry.";
function SourceLink({ href, children }: { href: string; children: React.ReactNode }) { return <a href={href} target="_blank" rel="noopener noreferrer" className={styles.portalLink}>{children}<ExternalLink size={13} /></a>; }

export function MatterCourtTracker(props: Props) {
  const { user } = useAuth();
  return user ? <Tracker key={`${user.id}:${props.caseId}`} {...props} /> : null;
}

function Tracker({ caseId, matterTitle, canEdit, active }: Props) {
  const confirm = useConfirm();
  const [tracker, setTracker] = useState<CourtTracker | null>(null);
  const [page, setPage] = useState<{ items: CourtObservationSummary[]; total: number }>({ items: [], total: 0 });
  const [kind, setKind] = useState<CourtObservationKind | "">("");
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<"read" | "profile" | "new">("read");
  const [profileForm, setProfileForm] = useState<CourtProfileContent>(blankProfile);
  const [profileBaseline, setProfileBaseline] = useState("");
  const [profileVersion, setProfileVersion] = useState(0);
  const [form, setForm] = useState<CourtObservationContent>(blankObservation);
  const [formBaseline, setFormBaseline] = useState("");
  const [observationId, setObservationId] = useState("");
  const [acknowledged, setAcknowledged] = useState(false);
  const [selected, setSelected] = useState<CourtObservation | null>(null);
  const [reason, setReason] = useState("");
  const request = useRef(0);
  const actionLock = useRef(false);
  const unsaved = (mode === "profile" && JSON.stringify(profileForm) !== profileBaseline) || (mode === "new" && (JSON.stringify(form) !== formBaseline || acknowledged)) || !!reason.trim();
  const load = useCallback(async (filter: CourtObservationKind | "", next: number) => {
    const id = ++request.current; setLoading(true); setLoadError("");
    try {
      const [summary, history] = await Promise.all([api.courtTracker(caseId), api.courtObservations(caseId, filter, next)]);
      if (id === request.current) { setTracker(summary); setPage(history); setOffset(next); }
    } catch (err) { if (id === request.current) setLoadError(message(err)); }
    finally { if (id === request.current) setLoading(false); }
  }, [caseId]);
  useEffect(() => { if (active) void load(kind, 0); }, [active, kind, load]);
  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn); return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);
  async function leave() { return !unsaved || confirm({ title: "Leave unsaved court details?", description: "These form edits have not been saved. Existing court records remain in history.", confirmLabel: "Leave edits", destructive: true }); }
  async function run(work: () => Promise<void>) {
    if (actionLock.current) return;
    actionLock.current = true; setBusy(true); setError(""); setNotice("");
    try { await work(); } catch (err) { setError(message(err)); }
    finally { actionLock.current = false; setBusy(false); }
  }
  function editProfile() { void run(async () => {
    if (!(await leave())) return;
    const value = tracker?.profile ? profileContent(tracker.profile) : blankProfile();
    setProfileForm(value); setProfileBaseline(JSON.stringify(value)); setProfileVersion(tracker?.profile?.version || 0); setReason(""); setMode("profile");
  }); }
  function start() { void run(async () => {
    if (!tracker?.profile || !(await leave())) return;
    const value = { ...blankObservation(), source_url: tracker.profile.portal_url };
    setForm(value); setFormBaseline(JSON.stringify(value)); setProfileVersion(tracker.profile.version);
    setObservationId(crypto.randomUUID()); setAcknowledged(false); setReason(""); setMode("new");
  }); }
  function open(id: string) { void run(async () => {
    if (!(await leave())) return;
    setSelected(await api.courtObservation(caseId, id)); setMode("read"); setReason("");
  }); }
  function cancel() { void run(async () => { if (await leave()) { setMode("read"); setReason(""); } }); }
  function saveProfile() { void run(async () => {
    if (profileVersion && JSON.stringify(profileForm) !== profileBaseline && !(await confirm({ title: "Save a new tracking revision?", description: "Earlier observations will stay in history under the old case details. Record a fresh hearing report for this revision.", confirmLabel: "Save details" }))) return;
    await api.saveCourtProfile(caseId, profileVersion, profileForm); setMode("read"); setSelected(null); setReason("");
    setNotice("Court details saved. Any older observations remain in history."); await load(kind, 0);
  }); }
  function record() { void run(async () => {
    if (!acknowledged) throw new Error("Confirm that you checked the source before recording.");
    const checked = new Date(form.checked_at);
    if (!form.checked_at || Number.isNaN(checked.getTime())) throw new Error("Enter when you actually checked the source.");
    const result = await api.recordCourtObservation(caseId, observationId, profileVersion, { ...form, checked_at: checked.toISOString() });
    setSelected(result); setMode("read"); setAcknowledged(false); setReason("");
    setNotice("Observation recorded for the matter team. This was a manual entry, not an automatic court check."); await load(kind, 0);
  }); }
  function withdraw() { if (!selected || !reason.trim()) return; void run(async () => {
    if (!(await confirm({ title: "Withdraw this observation?", description: "The original and your reason remain in history. An earlier active hearing report may become the displayed report. Record a corrected observation if needed.", confirmLabel: "Withdraw observation", destructive: true }))) return;
    setSelected(await api.withdrawCourtObservation(caseId, selected.id, selected.version, reason.trim())); setReason("");
    setNotice("Observation withdrawn; its original details are retained."); await load(kind, offset);
  }); }
  const profile = tracker?.profile;
  const hearing = tracker?.latest_hearing;
  const oldHearing = !!hearing?.event_date && hearing.event_date < localNow().slice(0, 10);
  const blocked = busy || !canEdit;
  return <section className={styles.workspace} aria-label="Manual court tracker">
    <header className={styles.header}><div><p className={styles.eyebrow}>Court tracker · manual</p><h2>A traceable view of the next court step.</h2><p>{matterTitle}. Record what you checked, with its source and time.</p></div><div className={styles.actions}><Button size="sm" variant="outline" disabled={loading || busy} onClick={() => void load(kind, offset)}>Refresh saved records</Button>{canEdit && <Button size="sm" disabled={busy || !profile || !!loadError} onClick={start}><Plus size={15} />Record observation</Button>}</div></header>
    <div className={styles.notice}><strong>Automatic sync is not connected.</strong> Hearing dates, cause lists, and orders below are entered by your team. Open the official portal, complete its search, and check the source before recording an update. A refresh here only reloads saved A.T.A. records.</div>
    <div className={styles.actions}><SourceLink href="https://services.ecourts.gov.in/ecourtindia_v6/">eCourts Services</SourceLink><SourceLink href="https://njdg.ecourts.gov.in/">NJDG</SourceLink>{profile?.portal_url && <SourceLink href={profile.portal_url}>Saved court link (team-entered)</SourceLink>}</div>
    {loading && <p role="status" className={styles.quiet}>Loading saved tracker…</p>}{loadError && <p role="alert" className={styles.error}>{loadError}</p>}{error && <p role="alert" className={styles.error}>{error} Your form is kept. After an interrupted save, refresh history before starting a different entry.</p>}{notice && <p role="status" className={styles.notice}>{notice}</p>}
    <section className={styles.courtSummary} aria-label="Tracked case and reported hearing"><div><p className={styles.eyebrow}>Tracked case</p><h3>{profile?.court_name || "No court case linked yet"}</h3>{profile && <><p>{profile.case_number || "Case number not supplied"}</p><p>CNR: {profile.cnr || "Not supplied"} · Revision {profile.version}</p>{profile.notes && <p>{profile.notes}</p>}</>}<div className={styles.actions}>{canEdit && <Button variant="outline" size="sm" disabled={busy || loading || !!loadError} onClick={editProfile}>{profile ? "Edit case details" : "Set up court case"}</Button>}{profile?.cnr && <Button size="sm" variant="ghost" disabled={busy} onClick={() => void run(async () => { await navigator.clipboard.writeText(profile.cnr); setNotice("CNR copied. Enter it in the official portal search."); })}>Copy CNR</Button>}</div></div>
      <div><p className={styles.eyebrow}>Latest active hearing report</p><h3>{hearing ? hearing.event_date ? dateLabel(hearing.event_date) : "No next date in the source report" : "No hearing report for this revision"}</h3>{hearing && <><p>Source checked {timeLabel(hearing.checked_at)} · recorded by {hearing.recorded_by_name}</p>{oldHearing && <p className={styles.notice}>This reported date has passed. Check the source again; A.T.A. has not confirmed a new hearing.</p>}<Button size="sm" variant="ghost" disabled={busy} onClick={() => open(hearing.id)}>Read source report</Button></>}<p>Latest recorded source check: {tracker?.latest_checked_at ? timeLabel(tracker.latest_checked_at) : "None"}</p></div></section>
    <div className={styles.layout}><aside className={styles.index}><div className={styles.indexHeading}><h3>Observation history</h3></div><Select aria-label="Filter observations" value={kind} onChange={(event) => setKind(event.target.value as CourtObservationKind | "")}><option value="">All types</option>{Object.entries(names).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</Select>
      {!loading && !page.items.length && <p className={styles.quiet}>No observations on this page.</p>}<div className={styles.draftList}>{page.items.map((item) => <button key={item.id} disabled={busy} aria-current={mode === "read" && selected?.id === item.id ? "true" : undefined} onClick={() => open(item.id)}><span>{names[item.kind]} · {item.status}{item.historical_profile && " · Earlier case revision"}</span><strong>{item.title}</strong><span>{item.event_date ? dateLabel(item.event_date) : "No event date stated"}</span><span>Checked {timeLabel(item.checked_at)}</span></button>)}</div>
      {page.total > 20 && <div className={styles.pagination}><Button variant="ghost" size="sm" disabled={loading || !offset} onClick={() => void load(kind, Math.max(0, offset - 20))}>Previous</Button><span>{offset + 1}–{Math.min(offset + 20, page.total)} / {page.total}</span><Button variant="ghost" size="sm" disabled={loading || offset + 20 >= page.total} onClick={() => void load(kind, offset + 20)}>Next</Button></div>}
    </aside><div className={styles.paper}>
      {mode === "profile" ? <form onSubmit={(event) => { event.preventDefault(); saveProfile(); }}><div className={styles.editorHeading}><h3>Court case details</h3><span>Save explicitly</span></div><p className={styles.privacy}>One tracked court case per matter. CNR format is checked, but identity is not verified against the court portal. Any saved change starts a new revision.</p>
        <div className={styles.formStack}><Field label="Court name"><Input required maxLength={250} disabled={blocked} value={profileForm.court_name} onChange={(event) => setProfileForm({ ...profileForm, court_name: event.target.value })} /></Field><Field label="Court level"><Select disabled={blocked} value={profileForm.court_level} onChange={(event) => setProfileForm({ ...profileForm, court_level: event.target.value as CourtProfileContent["court_level"] })}>{Object.entries(levels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</Select></Field><Field label="Case number" hint="Supply a case number or CNR."><Input maxLength={150} disabled={blocked} value={profileForm.case_number} onChange={(event) => setProfileForm({ ...profileForm, case_number: event.target.value })} /></Field><Field label="CNR (optional)" hint="16 letters/digits, without spaces or hyphens."><Input maxLength={16} disabled={blocked} value={profileForm.cnr} onChange={(event) => setProfileForm({ ...profileForm, cnr: event.target.value.toUpperCase() })} /></Field><Field label="Court portal URL (optional)"><Input type="url" maxLength={2000} placeholder="https://…" disabled={blocked} value={profileForm.portal_url} onChange={(event) => setProfileForm({ ...profileForm, portal_url: event.target.value })} /></Field><Field label="Case reference notes"><Textarea rows={3} maxLength={3000} disabled={blocked} value={profileForm.notes} onChange={(event) => setProfileForm({ ...profileForm, notes: event.target.value })} /></Field></div><div className={styles.actions}><Button type="button" variant="outline" disabled={busy} onClick={cancel}>Cancel</Button><Button type="submit" disabled={blocked}>Save court details</Button></div>
      </form> : mode === "new" ? <form onSubmit={(event) => { event.preventDefault(); record(); }}><div className={styles.editorHeading}><h3>Record a court observation</h3><span>Case revision {profileVersion}</span></div><p className={styles.privacy}>Published to matter readers when saved. This is a manually checked report, not a verified court feed or a legal deadline calculator.</p><div className={styles.formStack}>
        <Field label="Observation type"><Select disabled={blocked} value={form.kind} onChange={(event) => setForm({ ...form, kind: event.target.value as CourtObservationKind, event_date: null, hearing_date_unavailable: false })}>{Object.entries(names).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</Select></Field>
        <Field label="Title"><Input required maxLength={250} disabled={blocked} value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} /></Field>
        <Field label={form.kind === "hearing" ? "Reported next hearing date" : form.kind === "order" ? "Order date" : form.kind === "cause_list" ? "Cause-list date" : "Event date (optional)"}><Input type="date" required={form.kind === "order" || form.kind === "cause_list" || (form.kind === "hearing" && !form.hearing_date_unavailable)} disabled={blocked || form.hearing_date_unavailable} value={form.event_date || ""} onChange={(event) => setForm({ ...form, event_date: event.target.value || null })} /></Field>
        {form.kind === "hearing" && <label className={styles.acknowledgement}><input type="checkbox" checked={form.hearing_date_unavailable} disabled={blocked} onChange={(event) => setForm({ ...form, hearing_date_unavailable: event.target.checked, event_date: null })} />The checked source gives no next hearing date.</label>}
        <Field label="Notes" hint="For a cause list, include court/bench, item number, and any stated time. For an order, summarize carefully and retain the source link/reference."><Textarea rows={6} maxLength={10000} disabled={blocked} value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} /></Field>
        <Field label="Source type (reported by you)"><Select disabled={blocked} value={form.source_type} onChange={(event) => setForm({ ...form, source_type: event.target.value as CourtObservationContent["source_type"] })}><option value="official_portal">Official court portal</option><option value="court_document">Court document / paper order</option><option value="other">Other source</option></Select></Field>
        <Field label="Source URL" hint="HTTPS. Required for portal reports; optional for a paper document. Avoid temporary session/token URLs."><Input type="url" required={form.source_type === "official_portal"} maxLength={2000} disabled={blocked} value={form.source_url} onChange={(event) => setForm({ ...form, source_url: event.target.value })} /></Field>
        <Field label="Source reference" hint="For example: order date/page, cause-list item, or case-status page heading."><Input required maxLength={500} disabled={blocked} value={form.source_reference} onChange={(event) => setForm({ ...form, source_reference: event.target.value })} /></Field>
        <Field label="Source checked at" hint="Your local date and time of checking, not the event date."><Input type="datetime-local" required disabled={blocked} value={form.checked_at} onChange={(event) => setForm({ ...form, checked_at: event.target.value })} /></Field><Button type="button" size="sm" variant="ghost" disabled={blocked} onClick={() => setForm({ ...form, checked_at: localNow() })}>I checked it just now</Button>
      </div><label className={styles.acknowledgement}><input type="checkbox" required disabled={blocked} checked={acknowledged} onChange={(event) => setAcknowledged(event.target.checked)} />I checked the source and case identity, and reviewed the recorded date/details. Share this report with authorized matter readers.</label><div className={styles.actions}><Button type="button" variant="outline" disabled={busy} onClick={cancel}>Cancel</Button><Button type="submit" disabled={blocked || !acknowledged}>Record observation</Button></div></form>
      : selected ? <article className={styles.historyRecord}><div className={styles.editorHeading}><h3>{selected.title}</h3><span>{selected.status}</span></div><p className={styles.privacy}>{names[selected.kind]} · {selected.event_date ? dateLabel(selected.event_date) : "No event date stated"}</p><p>Source checked: {timeLabel(selected.checked_at)}</p><p>Recorded by {selected.recorded_by_name} on {timeLabel(selected.created_at)}</p>{selected.historical_profile && <p className={styles.notice}>Earlier case revision. This report does not drive the current hearing summary.</p>}<blockquote>{selected.snapshot.notes || "No additional notes."}</blockquote><p>Source type as recorded: {selected.snapshot.source_type.replaceAll("_", " ")}</p><p>Reference: {selected.snapshot.source_reference}</p>{selected.snapshot.source_url && <SourceLink href={selected.snapshot.source_url}>Open recorded source</SourceLink>}<details className={styles.sourceSnapshot}><summary>Case details recorded with this observation</summary><p>{selected.snapshot.profile.court_name} · {selected.snapshot.profile.case_number} · CNR {selected.snapshot.profile.cnr || "not supplied"}</p></details>
        {selected.withdrawal && <div className={styles.notice}><p>Withdrawn by {selected.withdrawal.actor_name} on {timeLabel(selected.withdrawal.at)}</p><p>{selected.withdrawal.reason}</p></div>}
        {canEdit && selected.status === "active" && <section className={styles.correction}><h4>Correct this report</h4><p>Withdraw the incorrect observation with a reason, then record a new one. All matter editors can do this; original content is retained.</p><Field label="Withdrawal reason"><Textarea rows={3} maxLength={2000} disabled={busy} value={reason} onChange={(event) => setReason(event.target.value)} /></Field><div className={styles.actions}><Button variant="danger" disabled={busy || !reason.trim()} onClick={withdraw}>Withdraw observation</Button></div></section>}
      </article> : <div className={styles.empty}><CalendarDays size={30} strokeWidth={1.4} /><h3>Keep the court record traceable.</h3><p>Set up the court case, check the official source, and record what it says. History retains source checks and corrections.</p></div>}
      <p className={styles.footnote}>Forms save only when submitted. Save before leaving this matter. Dates and links are team-entered; no court data is fetched automatically and no reminders are sent.</p>
    </div></div>
  </section>;
}
