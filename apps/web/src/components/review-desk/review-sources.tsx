"use client";

import { useCallback, useRef, useState } from "react";
import type { ReviewDeskSession, ReviewDeskSourceSnapshot } from "@ata/shared-types";
import { api } from "@/lib/api";
import { ErrorNotice, useResource } from "@/components/vault/vault-common";
import common from "@/components/vault/vault.module.css";
import styles from "./review.module.css";
import { ReviewUpload } from "./review-upload";

function SourceText({ snapshot }: { snapshot: ReviewDeskSourceSnapshot }) {
  const [page, setPage] = useState(0);
  const selected = snapshot.pages?.find((p) => p.number === page);
  const text = selected ? Array.from(snapshot.extracted_text).slice(selected.start, selected.end).join("") : snapshot.extracted_text;
  return <div className={styles.reader}><h3>{snapshot.filename}</h3><p className={common.muted}>Upload version {snapshot.source_version} · {Array.from(snapshot.extracted_text).length.toLocaleString()} extracted characters</p>
    <p className={common.notice}>{snapshot.page_locations_available ? "Page numbers refer to physical file pages, not printed labels. Extraction and OCR may miss or misread content; verify against the original." : "Page locations are unavailable for this copy; verify wording against the original document."} No AI analysis has been performed here.</p>
    {!!snapshot.extraction?.needs_review_pages.length && <p className={common.notice}>No readable text on physical pages: {snapshot.extraction.needs_review_pages.join(", ")}. These pages need manual review; the extraction is incomplete.</p>}
    {!!snapshot.pages?.length && <label className={common.field}>Read by physical page<select className={common.select} value={page} onChange={(e) => setPage(Number(e.target.value))}><option value={0}>All extracted text</option>{snapshot.pages.map((p) => <option value={p.number} key={p.number}>Page {p.number} · {p.method.replaceAll("_", " ")}{p.state !== "text" ? " · Needs review" : ""}</option>)}</select></label>}
    <div className={styles.text} tabIndex={0} role="region" aria-label={`Extracted text of ${snapshot.filename}`}>{text || "No readable text on this page."}</div>
  </div>;
}

export function RetainedReader({ caseId, reviewId, sourceId }: { caseId: string; reviewId: string; sourceId: string }) {
  const load = useCallback(() => api.reviewDeskSource(caseId, reviewId, sourceId), [caseId, reviewId, sourceId]);
  const source = useResource(load);
  return <section aria-label="Retained source reader"><ErrorNotice error={source.error} retry={source.reload} />{source.loading && <p role="status">Loading retained text…</p>}{source.data?.id === sourceId && <><SourceText snapshot={source.data.snapshot} /><p className={common.muted}>Retained {new Date(source.data.created_at).toLocaleString()}. {source.data.notice}</p></>}</section>;
}

export function ReviewSources({ saved, canEdit, dirty, busy, run }: {
  saved: ReviewDeskSession; canEdit: boolean; dirty: boolean; busy: boolean;
  run: (action: () => Promise<ReviewDeskSession>, success: string) => Promise<void>;
}) {
  const [adding, setAdding] = useState(false), [offset, setOffset] = useState(0), [selected, setSelected] = useState("");
  const [uploading, setUploading] = useState(false), [uploadTick, setUploadTick] = useState(0);
  const load = useCallback(() => api.reviewDeskSources(saved.case_id, saved.id, offset), [saved.case_id, saved.id, offset]);
  const sources = useResource(load);
  return <section aria-label="Review documents">
    <div className={common.panelHeader}><div><h2>Retained documents</h2><p className={common.muted}>Copies kept with this private review · {saved.source_count} / 100</p></div><button className={common.button} disabled={busy || !canEdit || dirty || saved.source_count >= 100} aria-expanded={adding} onClick={() => setAdding((value) => !value)}>{adding ? "Close document picker" : "Add matter document"}</button></div>
    {dirty && <p className={common.notice}>Save your questions before adding a document. You can still read the retained copies below.</p>}
    {canEdit && <button className={common.textButton} disabled={busy || dirty} onClick={() => setUploading(true)}>Upload and prepare a matter document locally</button>}
    {uploading && <ReviewUpload caseId={saved.case_id} onClose={() => setUploading(false)} onUploaded={() => { setUploadTick((n) => n + 1); setAdding(true); }} />}
    {adding && <SourcePicker key={uploadTick} saved={saved} disabled={busy || dirty || !canEdit} run={run} />}
    <ErrorNotice error={sources.error} retry={sources.reload} />{sources.loading && <p role="status">Loading document list…</p>}
    {sources.data && !sources.data.items.length && <p className={common.notice}>{offset ? "No documents on this page." : "No documents retained yet. Choose from this matter’s existing uploads, inspect the extracted text, and acknowledge keeping a private copy."}</p>}
    <div className={styles.sourceLayout}><div className={styles.sourceList}>{sources.data?.items.map((source) => <button className={styles.sourceButton} key={source.id} aria-pressed={selected === source.id} disabled={busy} onClick={() => setSelected(source.id)}><strong>{source.filename}</strong><small>Upload version {source.source_version} · {source.character_count.toLocaleString()} characters</small></button>)}</div>
      {selected ? <RetainedReader key={selected} caseId={saved.case_id} reviewId={saved.id} sourceId={selected} /> : saved.source_count > 0 ? <p className={common.muted}>Choose a retained document to read its saved text.</p> : null}
    </div>
    <div className={common.pagination}><span>Page {Math.floor(offset / 20) + 1}</span><button className={common.textButton} disabled={busy || sources.loading || !offset} onClick={() => { setOffset(offset - 20); setSelected(""); }}>Previous</button><button className={common.textButton} disabled={busy || sources.loading || !sources.data?.has_more} onClick={() => { setOffset(offset + 20); setSelected(""); }}>Next</button></div>
  </section>;
}

function SourcePicker({ saved, disabled, run }: {
  saved: ReviewDeskSession; disabled: boolean;
  run: (action: () => Promise<ReviewDeskSession>, success: string) => Promise<void>;
}) {
  const [offset, setOffset] = useState(0), [sourceId, setSourceId] = useState("");
  const load = useCallback(() => api.reviewDeskSourceCandidates(saved.case_id, offset, 20), [saved.case_id, offset]);
  const candidates = useResource(load);
  return <section className={common.notice} aria-label="Add a matter document"><h3>Choose an existing upload</h3><p className={common.muted}>Only this matter’s documents are listed. Empty or oversized extracted text cannot be added. Legacy uploads may not have page locations; prepare a new copy locally when page-aware extraction is needed.</p>
    <ErrorNotice error={candidates.error} retry={candidates.reload} />{candidates.loading && <p role="status">Loading available documents…</p>}
    {!candidates.loading && candidates.data?.items.length === 0 && <p>No uploads on this page. Upload documents through the matter’s Documents tab, then refresh this list.</p>}
    <div className={`${styles.sourceList} mt-4`}>{candidates.data?.items.map((item) => <button className={styles.sourceButton} key={item.id} aria-pressed={sourceId === item.id} disabled={disabled} onClick={() => setSourceId(item.id)}><strong>{item.filename}</strong><small>Upload version {item.version}</small></button>)}</div>
    <div className={common.pagination}><button className={common.textButton} disabled={disabled || candidates.loading} onClick={() => { setSourceId(""); candidates.reload(); }}>Refresh uploads</button><button className={common.textButton} disabled={disabled || candidates.loading || !offset} onClick={() => { setOffset(offset - 20); setSourceId(""); }}>Previous</button><button className={common.textButton} disabled={disabled || candidates.loading || !candidates.data?.has_more} onClick={() => { setOffset(offset + 20); setSourceId(""); }}>Next</button></div>
    {sourceId && <SourcePreview key={sourceId} saved={saved} sourceId={sourceId} disabled={disabled} run={run} />}
  </section>;
}

function SourcePreview({ saved, sourceId, disabled, run }: {
  saved: ReviewDeskSession; sourceId: string; disabled: boolean;
  run: (action: () => Promise<ReviewDeskSession>, success: string) => Promise<void>;
}) {
  const [ackToken, setAckToken] = useState("");
  const attempt = useRef({ key: "", id: "" });
  const load = useCallback(() => api.previewReviewDeskSource(saved.case_id, sourceId), [saved.case_id, sourceId]);
  const preview = useResource(load);
  const active = preview.data?.snapshot.source_document_id === sourceId ? preview.data : null;
  return <div className={common.section}><ErrorNotice error={preview.error} retry={() => { setAckToken(""); preview.reload(); }} />{preview.loading && <p role="status">Preparing document preview…</p>}{active && <>
    <SourceText snapshot={active.snapshot} /><p>{active.notice}</p>
    <label className={`${common.check} mt-4`}><input type="checkbox" disabled={disabled || preview.loading} checked={ackToken === active.source_token} onChange={(e) => setAckToken(e.target.checked ? active.source_token : "")} />I reviewed this text and want to retain a private copy. Deleting the original upload will not delete this copy.</label>
    <div className={`${common.actions} mt-4`}><button className={common.primary} disabled={disabled || preview.loading || ackToken !== active.source_token} onClick={() => {
      const value = { version: saved.version, source_document_id: sourceId, source_token: active.source_token, acknowledge_retention: true };
      const key = JSON.stringify(value);
      if (attempt.current.key !== key) attempt.current = { key, id: crypto.randomUUID() };
      void run(() => api.attachReviewDeskSource(saved.case_id, saved.id, { ...value, request_id: attempt.current.id }), "Document retained in a new private revision.");
    }}>Retain this document</button><button className={common.textButton} disabled={disabled || preview.loading} onClick={() => { setAckToken(""); preview.reload(); }}>Refresh preview</button></div>
  </>}</div>;
}
