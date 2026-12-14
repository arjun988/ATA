"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ReviewDeskSession, ReviewEvidence, ReviewEvidenceCandidate, ReviewEvidenceContent, ReviewEvidenceScan } from "@ata/shared-types";
import { api } from "@/lib/api";
import { ErrorNotice, Modal, message, useResource } from "@/components/vault/vault-common";
import { RetainedReader } from "./review-sources";
import { EvidenceEditor } from "./review-evidence-form";
import common from "@/components/vault/vault.module.css";
import styles from "./review.module.css";

const kinds: Array<ReviewEvidenceContent["kind"]> = ["statement", "event", "discrepancy", "gap"];

export function ReviewEvidenceBoard({ saved, canEdit }: { saved: ReviewDeskSession; canEdit: boolean }) {
  const [view, setView] = useState<"register" | "chronology" | "checks">("register");
  const [kind, setKind] = useState<ReviewEvidenceContent["kind"] | "">(""), [state, setState] = useState<ReviewEvidenceContent["status"] | "">("");
  const [offset, setOffset] = useState(0), [notice, setNotice] = useState("");
  const [editor, setEditor] = useState<{ entry?: ReviewEvidence; candidate?: ReviewEvidenceCandidate; sourceIds?: string[] } | null>(null);
  const [history, setHistory] = useState<ReviewEvidence | null>(null);
  const [scan, setScan] = useState<ReviewEvidenceScan | null>(null);
  const load = useCallback(() => api.reviewEvidence(saved.case_id, saved.id, { kind: view === "register" ? kind || undefined : undefined,
    state: view === "register" ? state || undefined : undefined, chronology: view === "chronology", offset }), [saved.case_id, saved.id, view, kind, state, offset]);
  const register = useResource(load);
  const loadSources = useCallback(async () => {
    const pages = await Promise.all(Array.from({ length: Math.max(1, Math.ceil(saved.source_count / 30)) }, (_, i) => api.reviewDeskSources(saved.case_id, saved.id, i * 30, 30)));
    return pages.flatMap((p) => p.items).filter((s) => saved.source_ids.includes(s.id));
  }, [saved.case_id, saved.id, saved.source_count, saved.source_ids]);
  const sources = useResource(loadSources);
  return <section aria-label="Evidence and chronology">
    <div className={common.panelHeader}><div><h2>Evidence & chronology</h2><p className={common.muted}>Your private register of statements, events and questions to resolve.</p></div><button className={common.primary} disabled={!canEdit || sources.loading || !!sources.error || (register.data?.total_records || 0) >= 300} onClick={() => setEditor({})}>Add record</button></div>
    <p className={common.notice}>Source excerpts establish traceability. “Confirmed” records your review, not independent proof. Nothing here is published to the shared matter timeline.</p>
    {!canEdit && <p className={common.muted}>Editing requires whole-matter editor access, an active review and saved question changes.</p>}
    <nav className={styles.tabs} aria-label="Evidence views">{(["register", "chronology", "checks"] as const).map((name) => <button key={name} aria-pressed={view === name} onClick={() => { if (view !== name) setScan(null); setView(name); setOffset(0); }}>{name === "register" ? "Register" : name === "chronology" ? "Confirmed chronology" : "Local checks"}</button>)}</nav>
    <ErrorNotice error={sources.error} retry={sources.reload} />
    {notice && <p role="status" className={common.notice}>{notice}</p>}
    {view === "checks" ? <LocalChecks saved={saved} sources={sources.data || []} loading={sources.loading || !!sources.error} canEdit={canEdit} scan={scan} setScan={setScan} onCapture={(candidate, sourceIds) => setEditor({ candidate, sourceIds })} /> : <>
      <div className={common.actions}>{view === "register" && <>
        <label className={common.field}>Record type<select className={common.select} value={kind} onChange={(e) => { setKind(e.target.value as typeof kind); setOffset(0); }}><option value="">All types</option>{kinds.map((k) => <option key={k} value={k}>{k}</option>)}</select></label>
        <label className={common.field}>Review status<select className={common.select} value={state} onChange={(e) => { setState(e.target.value as typeof state); setOffset(0); }}><option value="">All statuses</option><option value="candidate">Candidate</option><option value="confirmed">Confirmed</option><option value="dismissed">Dismissed</option></select></label>
      </>}<button className={common.textButton} disabled={register.loading} onClick={register.reload}>Refresh register</button></div>
      {view === "chronology" && <p className={common.muted}>Confirmed events only. Dated entries are ordered by the recorded date, with approximate dates labelled. Undated events appear last. Source wording remains alongside the chosen date.</p>}
      <ErrorNotice error={register.error} retry={register.reload} />{register.loading && <p role="status">Loading evidence…</p>}
      {register.data && <div className={styles.metrics}><span className={common.badge}>{register.data.total_records} / 300 records</span><span className={common.badge}>{register.data.counts.candidate} candidates</span><span className={common.badge}>{register.data.counts.confirmed} confirmed</span><span className={common.badge}>{register.data.counts.dismissed} dismissed</span></div>}
      {register.data?.items.length === 0 && <p className={common.notice}>{view === "chronology" ? "No confirmed events in this view. Add an event or inspect a date candidate, then explicitly confirm it." : "No records in this view. Add a sourced statement or event, or inspect Local checks."}</p>}
      <div className={view === "chronology" ? styles.chronology : styles.runItems}>{register.data?.items.map((entry) => <article key={entry.id} className={styles.evidenceCard}>
        <EvidenceView saved={saved} entry={entry} />
        <div className={common.actions}><button className={common.button} disabled={!canEdit || sources.loading || !!sources.error} onClick={() => setEditor({ entry })}>Review / correct</button><button className={common.textButton} onClick={() => setHistory(entry)}>Revision history</button></div>
      </article>)}</div>
      <div className={common.pagination}><span>{register.data?.total || 0} matching records · page {Math.floor(offset / 20) + 1}</span><button className={common.textButton} disabled={register.loading || !offset} onClick={() => setOffset(offset - 20)}>Previous</button><button className={common.textButton} disabled={register.loading || offset + 20 >= (register.data?.total || 0)} onClick={() => setOffset(offset + 20)}>Next</button></div>
    </>}
    {editor && <EvidenceEditor key={editor.entry?.id || editor.candidate?.key || "new"} saved={saved} sources={sources.data || []} entry={editor.entry} candidate={editor.candidate} candidateSourceIds={editor.sourceIds || []} onClose={() => setEditor(null)} onSaved={() => { setEditor(null); setScan(null); register.reload(); setNotice("Evidence record saved with its history. The manual grid and shared timeline are unchanged."); }} />}
    {history && <EvidenceHistory saved={saved} entry={history} onClose={() => setHistory(null)} />}
  </section>;
}

export function EvidenceView({ saved, entry }: { saved: ReviewDeskSession; entry: ReviewEvidence }) {
  const [reader, setReader] = useState("");
  const c = entry.content;
  return <>
    <div className={styles.metrics}><span className={common.badge}>{c.kind}</span><span className={common.badge}>{c.status}</span><span className={common.badge}>Revision {entry.revision}</span></div>
    <h3>{c.title}</h3>
    {c.kind === "event" && <p className={styles.eventDate}>{c.event_date || "Undated"}{c.date_precision === "approximate" ? " · Approximate" : ""}{c.date_text ? ` · Source wording: ${c.date_text}` : ""}</p>}
    {c.topic && <p className={common.muted}>Topic: {c.topic}</p>}
    <p className={styles.suggestionText}>{c.detail}</p>{c.notes && <p className={styles.suggestionText}><strong>Reviewer notes:</strong> {c.notes}</p>}
    {entry.linked_changed && <p className={common.notice}>A linked record changed or was dismissed. Review this record against the updated statement before relying on it.</p>}
    {entry.links.length > 0 && <details className={styles.runManifest}><summary>Linked records as reviewed · {entry.links.length}</summary>{entry.links.map((link) => <div key={link.entry_id}><p><strong>{link.title || link.entry_id}</strong> · revision {link.revision} · {link.status}</p><p className={styles.suggestionText}>{link.detail}</p></div>)}</details>}
    <details className={styles.runManifest}><summary>Sources & provenance · {entry.citations.length} excerpts</summary>
      <p className={common.muted}>Origin: {entry.origin.kind === "manual" ? "Manually entered" : `Reviewed local candidate (${entry.origin.candidate?.check.replaceAll("_", " ")})`}. Saved at review revision {entry.review_version}.</p>
      {entry.origin.candidate && <details><summary>Original candidate wording</summary><p>{entry.origin.candidate.content.title}</p><p>{entry.origin.candidate.content.detail}</p></details>}
      {entry.citations.map((cite, i) => <figure className={styles.runExcerpt} key={i}><blockquote>{cite.quote}</blockquote><figcaption>{cite.filename} · Characters {cite.start}–{cite.end} · {cite.pages?.length ? `Physical pages ${cite.pages.join(", ")}` : "No page location available"}</figcaption></figure>)}
      {entry.source_refs.map((source) => <button className={common.textButton} key={source.id} onClick={() => setReader(reader === source.id ? "" : source.id)}>{reader === source.id ? "Close" : "Read"}: {source.filename}</button>)}
      {!entry.citations.length && <p className={common.muted}>No supporting quotation is attached. A recorded gap is a follow-up question, not proof that evidence is absent.</p>}
      {reader && <RetainedReader key={reader} caseId={saved.case_id} reviewId={saved.id} sourceId={reader} />}
    </details>
  </>;
}

function EvidenceHistory({ saved, entry, onClose }: { saved: ReviewDeskSession; entry: ReviewEvidence; onClose: () => void }) {
  const [offset, setOffset] = useState(0);
  const load = useCallback(() => api.reviewEvidenceHistory(saved.case_id, saved.id, entry.id, offset), [saved.case_id, saved.id, entry.id, offset]);
  const history = useResource(load);
  return <Modal title="Evidence revision history" wide onClose={onClose}><p className={common.muted}>Earlier wording, sources and linked-record snapshots remain unchanged. Correct the current record to save a new revision.</p>
    <ErrorNotice error={history.error} retry={history.reload} />{history.loading && <p role="status">Loading history…</p>}
    {history.data?.items.map((item) => <article className={styles.evidenceCard} key={item.revision}><p className={common.muted}>{new Date(item.saved_at).toLocaleString()}</p><EvidenceView saved={saved} entry={item} /></article>)}
    <div className={common.pagination}><button className={common.textButton} disabled={history.loading || !offset} onClick={() => setOffset(offset - 10)}>Previous revisions</button><button className={common.textButton} disabled={history.loading || !history.data?.has_more} onClick={() => setOffset(offset + 10)}>Next revisions</button></div>
  </Modal>;
}

function LocalChecks({ saved, sources, loading, canEdit, scan, setScan, onCapture }: {
  saved: ReviewDeskSession; sources: Array<{ id: string; filename: string }>; loading: boolean; canEdit: boolean;
  scan: ReviewEvidenceScan | null; setScan: (value: ReviewEvidenceScan | null) => void; onCapture: (candidate: ReviewEvidenceCandidate, sources: string[]) => void;
}) {
  const [selected, setSelected] = useState<string[]>([]), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const lock = useRef(false);
  useEffect(() => () => { lock.current = false; }, []);
  async function check() {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError(""); setScan(null);
    try {
      const result = await api.scanReviewEvidence(saved.case_id, saved.id, { version: saved.version, source_ids: selected });
      if (lock.current) setScan(result);
    }
    catch (err) { setError(message(err)); } finally { lock.current = false; setBusy(false); }
  }
  return <section aria-label="Local evidence checks">
    <p className={common.notice}>Select up to five retained documents for date-pattern and extraction-gap checks. Confirmed register statements with the same topic are also compared for different wording; unknown or approximate event dates are flagged. These checks do not determine legal contradictions or inspect original page images.</p>
    <fieldset className={styles.decisionCitations} disabled={busy || loading}><legend>Documents for this check · {selected.length} / 5</legend><div className={styles.scopeOptions}>{sources.map((source) => <label className={common.check} key={source.id}><input type="checkbox" checked={selected.includes(source.id)} disabled={!selected.includes(source.id) && selected.length >= 5} onChange={() => { setSelected(selected.includes(source.id) ? selected.filter((s) => s !== source.id) : [...selected, source.id]); setScan(null); }} />{source.filename}</label>)}</div></fieldset>
    <p className={common.muted}>With no documents selected, only confirmed register entries are checked. No provider call or automatic save occurs.</p>
    <button className={common.button} disabled={busy || loading} onClick={() => void check()}>{busy ? "Checking…" : "Run local checks"}</button>
    <ErrorNotice error={error} />
    {scan && <><p className={common.muted}>{scan.notice}</p>{scan.limited && <p className={common.notice}>Results are limited to 100 candidates and the first 20 date matches per selected document. Check the sources manually for additional items.</p>}
      {!scan.items.length && <p className={common.notice}>No new candidates from these checks. This does not establish that the evidence is complete or consistent.</p>}
      <div className={styles.runItems}>{scan.items.map((candidate) => <article key={candidate.key} className={styles.evidenceCard}><span className={common.badge}>Candidate · {candidate.check.replaceAll("_", " ")}</span><h3>{candidate.content.title}</h3><p>{candidate.content.detail}</p>
        {candidate.content.date_text && <p className={common.muted}>Date wording: {candidate.content.date_text} · {candidate.content.event_date ? "ISO date recognized; event still needs review" : "Date unresolved; no day/month order assumed"}</p>}
        {candidate.links.map((link) => <p key={link.entry_id}><strong>{link.title} · revision {link.revision}</strong><br />{link.detail}</p>)}
        {candidate.citations.map((cite, i) => <figure key={i} className={styles.runExcerpt}>
          <blockquote>{cite.quote}</blockquote>
          <figcaption>{sources.find((source) => source.id === cite.source_id)?.filename || "Retained source"} · Characters {cite.start}–{cite.end}</figcaption>
        </figure>)}
        <button className={common.button} disabled={!canEdit || busy} onClick={() => onCapture(candidate, scan.source_ids)}>Review and capture</button>
      </article>)}</div></>}
  </section>;
}
