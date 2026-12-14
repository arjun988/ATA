"use client";

import { useCallback, useRef, useState } from "react";
import type { ReviewDeskSession, ReviewEvidence, ReviewEvidenceCandidate, ReviewEvidenceCitation, ReviewEvidenceContent, ReviewEvidenceLink } from "@ata/shared-types";
import { api } from "@/lib/api";
import { ErrorNotice, Modal, message, useLeaveWarning, useResource } from "@/components/vault/vault-common";
import common from "@/components/vault/vault.module.css";
import styles from "./review.module.css";

const empty: ReviewEvidenceContent = { kind: "statement", status: "candidate", title: "", detail: "", topic: "", date_text: "", event_date: null, date_precision: "unknown", notes: "" };

export function EvidenceEditor({ saved, sources, entry, candidate, candidateSourceIds, onClose, onSaved }: {
  saved: ReviewDeskSession; sources: Array<{ id: string; filename: string }>; entry?: ReviewEvidence;
  candidate?: ReviewEvidenceCandidate; candidateSourceIds: string[]; onClose: () => void; onSaved: () => void;
}) {
  const initial = useRef({ content: entry?.content || candidate?.content || empty,
    citations: entry?.citations || candidate?.citations || [] as ReviewEvidenceCitation[],
    links: entry?.links || candidate?.links || [] as ReviewEvidenceLink[],
    sourceIds: entry?.source_refs.map((s) => s.id) || candidate?.source_ids || [] as string[] });
  const [value, setValue] = useState(initial.current), [sourceId, setSourceId] = useState("");
  const [ack, setAck] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const lock = useRef(false), attempt = useRef({ key: "", id: "" });
  const dirty = JSON.stringify(value) !== JSON.stringify(initial.current);
  const originCandidate = candidate || entry?.origin.candidate;
  const c = value.content;
  useLeaveWarning(dirty || busy);
  const change = (patch: Partial<typeof value>) => { setValue((v) => ({ ...v, ...patch })); setAck(false); };
  const content = (patch: Partial<ReviewEvidenceContent>) => change({ content: { ...c, ...patch } });
  const enoughQuotes = c.kind === "gap" || value.citations.length >= (c.kind === "discrepancy" ? 2 : 1);
  const needsExplanation = originCandidate && c.status === "confirmed" &&
    c.detail.trim() === originCandidate.content.detail &&
    (!c.notes.trim() || c.notes.trim() === originCandidate.content.notes);
  const documents = new Set([...value.sourceIds, ...value.citations.map((cite) => cite.source_id)]);
  const full = documents.size >= 6 && !documents.has(sourceId);
  const valid = !!c.title.trim() && !!c.detail.trim() && enoughQuotes && !needsExplanation && (!c.event_date || !!c.date_text.trim());
  async function refreshLinks() {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError("");
    try {
      const current = await Promise.all(value.links.map((link) => api.reviewEvidenceEntry(saved.case_id, saved.id, link.entry_id)));
      change({ links: current.map((record) => ({ entry_id: record.id, revision: record.version, title: record.content.title,
        kind: record.content.kind, status: record.content.status, detail: record.content.detail })) });
    } catch (err) { setError(message(err)); }
    finally { lock.current = false; setBusy(false); }
  }
  async function save() {
    if (lock.current || !ack || !valid) return;
    lock.current = true; setBusy(true); setError("");
    const body = { version: saved.version, content: c, source_ids: value.sourceIds,
      citations: value.citations.map(({ source_id, start, end, quote }) => ({ source_id, start, end, quote })),
      links: value.links.map(({ entry_id, revision }) => ({ entry_id, revision })), acknowledge_review: true };
    const key = JSON.stringify(body);
    if (attempt.current.key !== key) attempt.current = { key, id: crypto.randomUUID() };
    try {
      if (entry) await api.saveReviewEvidence(saved.case_id, saved.id, entry.id, { ...body, request_id: attempt.current.id, entry_version: entry.version });
      else await api.createReviewEvidence(saved.case_id, saved.id, { ...body, id: attempt.current.id,
        ...(candidate ? { candidate_key: candidate.key, candidate_source_ids: candidateSourceIds } : {}) });
      onSaved();
    } catch (err) { setError(`${message(err)} Your wording is kept here. Copy it before closing if you need to reload; refresh the register after an uncertain save.`); }
    finally { lock.current = false; setBusy(false); }
  }
  return <Modal title={entry ? "Review or correct evidence" : "Capture evidence"} wide busy={busy} onClose={() => { if (!lock.current && (!dirty || window.confirm("Discard unsaved evidence changes?"))) onClose(); }}>
    <p className={common.notice}>Save explicitly to your private register. Corrections and dismissal keep earlier revisions. Confirmed records reflect your review; they are not independent verification.</p>
    {originCandidate && <details className={styles.runManifest}><summary>Original local candidate</summary><p>{originCandidate.content.title}</p><p>{originCandidate.content.detail}</p><p className={common.muted}>Add your own explanation or reviewer note before confirming. Date mentions do not by themselves identify events.</p></details>}
    <div className={common.form}>
      <div className={styles.fields}>
        <label className={common.field}>Record type<select className={common.select} disabled={busy} value={c.kind} onChange={(e) => { const kind = e.target.value as ReviewEvidenceContent["kind"]; content({ kind, ...(kind !== "event" ? { event_date: null, date_text: "", date_precision: "unknown" as const } : {}) }); }}><option value="statement">Statement</option><option value="event">Event</option><option value="discrepancy">Discrepancy to compare</option><option value="gap">Evidence gap / follow-up</option></select></label>
        <label className={common.field}>Status<select className={common.select} disabled={busy} value={c.status} onChange={(e) => content({ status: e.target.value as ReviewEvidenceContent["status"] })}><option value="candidate">Candidate</option><option value="confirmed">Confirmed by reviewer</option><option value="dismissed">Dismissed</option></select></label>
      </div>
      <label className={common.field}>Title<input className={common.input} maxLength={200} value={c.title} disabled={busy} onChange={(e) => content({ title: e.target.value })} /></label>
      <label className={common.field}>Statement, event or issue to resolve<textarea className={common.textarea} maxLength={3000} value={c.detail} disabled={busy} onChange={(e) => content({ detail: e.target.value })} /></label>
      <label className={common.field}>Topic (optional)<input className={common.input} maxLength={100} value={c.topic} disabled={busy} onChange={(e) => content({ topic: e.target.value })} placeholder="Use the same topic for statements you want to compare" /></label>
      {c.kind === "event" && <div className={styles.evidenceDates}>
        <label className={common.field}>Date wording / basis<input className={common.input} maxLength={200} value={c.date_text} disabled={busy} onChange={(e) => content({ date_text: e.target.value })} placeholder="Keep the original wording, including uncertainty" /></label>
        <div className={styles.fields}><label className={common.field}>Chronology date (optional)<input type="date" className={common.input} value={c.event_date || ""} disabled={busy} onChange={(e) => content({ event_date: e.target.value || null, date_precision: e.target.value ? c.date_precision === "unknown" ? "exact" : c.date_precision : "unknown" })} /></label>
          <label className={common.field}>Date precision<select className={common.select} value={c.date_precision} disabled={busy || !c.event_date} onChange={(e) => content({ date_precision: e.target.value as ReviewEvidenceContent["date_precision"] })}>{!c.event_date && <option value="unknown">Unknown</option>}<option value="exact">Exact date</option><option value="approximate">Approximate date</option></select></label></div>
        <p className={common.muted}>Leave the date blank if its meaning or day/month order is uncertain. Approximate dates are labelled in chronology; no deadline is calculated.</p>
      </div>}
      <label className={common.field}>Reviewer notes<textarea className={common.textarea} maxLength={3000} value={c.notes} disabled={busy} onChange={(e) => content({ notes: e.target.value })} /></label>
      {needsExplanation && <p role="status" className={common.notice}>Describe your finding or add a reviewer note before confirming this candidate.</p>}
      {value.links.length > 0 && <div className={styles.runManifest}><h3>Linked record snapshots</h3>{value.links.map((link) => <div key={link.entry_id}><p><strong>{link.title || "Linked record"}</strong> · revision {link.revision} · {link.status || "Review the latest wording"}</p>{link.detail && <p className={styles.suggestionText}>{link.detail}</p>}<button className={common.textButton} disabled={busy} onClick={() => change({ links: value.links.filter((r) => r.entry_id !== link.entry_id) })}>Remove link</button></div>)}<button className={common.button} disabled={busy} onClick={() => void refreshLinks()}>Load latest linked wording for review</button></div>}
      <h3>Source excerpts · {value.citations.length} / 6</h3>
      <p className={common.muted}>{c.kind === "gap" ? "A gap can be recorded without a quotation. Describe what needs checking and link relevant documents when available." : c.kind === "discrepancy" ? "Attach at least two distinct excerpts to compare. Different wording alone does not establish a contradiction." : "Attach at least one exact source excerpt."}</p>
      {value.citations.map((cite, index) => <figure className={styles.runExcerpt} key={`${cite.source_id}:${cite.start}:${cite.end}`}><blockquote>{cite.quote}</blockquote><figcaption>{cite.filename || sources.find((s) => s.id === cite.source_id)?.filename || "Retained source"} · Characters {cite.start}–{cite.end}{cite.pages?.length ? ` · Physical pages ${cite.pages.join(", ")}` : ""}</figcaption><button className={common.textButton} disabled={busy} onClick={() => change({ citations: value.citations.filter((_, i) => i !== index) })}>Remove excerpt</button></figure>)}
      <label className={common.field}>Choose a retained document<select className={common.select} value={sourceId} disabled={busy} onChange={(e) => setSourceId(e.target.value)}><option value="">Choose document</option>{sources.map((source) => <option key={source.id} value={source.id}>{source.filename}</option>)}</select></label>
      {full && sourceId && <p role="status" className={common.notice}>This record references six documents. Remove a document and its excerpts to add another.</p>}
      {sourceId && <><button className={common.textButton} disabled={busy || full || value.sourceIds.includes(sourceId)} onClick={() => change({ sourceIds: [...value.sourceIds, sourceId] })}>Link this document without a quotation</button>
        <ExcerptPicker key={sourceId} saved={saved} sourceId={sourceId} disabled={busy || full || value.citations.length >= 6} onAdd={(cite) => { if (!value.citations.some((c) => c.source_id === cite.source_id && c.start === cite.start && c.end === cite.end)) change({ citations: [...value.citations, cite] }); }} /></>}
      {value.sourceIds.length > 0 && <div className={styles.runManifest}><h3>Related documents</h3>{value.sourceIds.map((id) => <p key={id}>{sources.find((s) => s.id === id)?.filename || id}<button className={common.textButton} disabled={busy} onClick={() => change({ sourceIds: value.sourceIds.filter((s) => s !== id) })}>Remove link</button></p>)}<p className={common.muted}>Documents with attached quotations remain referenced even if their separate link is removed.</p></div>}
      <label className={common.check}><input type="checkbox" disabled={busy} checked={ack} onChange={(e) => setAck(e.target.checked)} />I reviewed this record, its date wording, status and source references. Save this version to my private evidence register.</label>
      <ErrorNotice error={error} />
      <button className={common.primary} disabled={busy || !ack || !valid} onClick={() => void save()}>{busy ? "Saving…" : "Save evidence record"}</button>
    </div>
  </Modal>;
}

function ExcerptPicker({ saved, sourceId, disabled, onAdd }: { saved: ReviewDeskSession; sourceId: string; disabled: boolean; onAdd: (cite: ReviewEvidenceCitation) => void }) {
  const [selected, setSelected] = useState<ReviewEvidenceCitation | null>(null);
  const load = useCallback(() => api.reviewDeskSource(saved.case_id, saved.id, sourceId), [saved.case_id, saved.id, sourceId]);
  const source = useResource(load);
  return <section><ErrorNotice error={source.error} retry={source.reload} />{source.loading && <p role="status">Loading retained text…</p>}{source.data && <>
    <p className={common.muted}>Select an exact quotation (up to 2,000 characters). Physical page locations are retained where available.</p>
    <textarea className={`${common.textarea} ${styles.sourceSelect}`} aria-label="Select evidence excerpt from retained text" value={source.data.snapshot.extracted_text} readOnly onSelect={(e) => {
      const element = e.currentTarget, raw = source.data!.snapshot.extracted_text;
      const boundary = (at: number) => { let i = 0, seen = 0; for (; i < raw.length && seen < at; i++, seen++) { if (raw[i] === "\r" && raw[i + 1] === "\n") i++; } return i; };
      const from = boundary(element.selectionStart), to = boundary(element.selectionEnd), quote = raw.slice(from, to);
      const start = Array.from(raw.slice(0, from)).length, end = start + Array.from(quote).length;
      setSelected(quote.trim() && end - start <= 2000 ? { source_id: sourceId, start, end, quote, filename: source.data!.snapshot.filename,
        pages: source.data!.snapshot.pages?.filter((p) => p.start < end && p.end > start).map((p) => p.number) } : null);
    }} />
    <button className={common.button} disabled={disabled || !selected} onClick={() => { if (selected) { onAdd(selected); setSelected(null); } }}>Add selected excerpt</button>
  </>}</section>;
}
