"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { FileText, Upload } from "lucide-react";
import type { VaultCollection, VaultDocument, VaultPublicationCreate, VaultPublicationPreview, VaultSource } from "@ata/shared-types";
import { api } from "@/lib/api";
import { audiences, ErrorNotice, message, Modal, useLeaveWarning, useResource } from "./vault-common";
import styles from "./vault.module.css";

const states: Record<VaultSource["extraction_state"], string> = {
  ready: "Text ready to review", empty: "No extracted text — upload a readable copy",
  too_large: "Text exceeds publication limit", unavailable: "Text unavailable — contact your administrator",
};

export function VaultPublish({ collection, document, onClose, onPublished }: {
  collection: VaultCollection; document?: VaultDocument; onClose: () => void; onPublished: () => void;
}) {
  const [offset, setOffset] = useState(0);
  const load = useCallback(() => api.vaultSources(collection.id, offset), [collection.id, offset]);
  const sources = useResource(load);
  const [sourceId, setSourceId] = useState("");
  const [preview, setPreview] = useState<VaultPublicationPreview | null>(null);
  const [title, setTitle] = useState(document?.title || "");
  const [documentVersion, setDocumentVersion] = useState(document?.version || 0);
  const [ack, setAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [uploaded, setUploaded] = useState(false);
  const lock = useRef(false);
  const uploadController = useRef<AbortController | null>(null);
  const newDocumentId = useRef<string | null>(null);
  const attempt = useRef<{ key: string; body: VaultPublicationCreate } | null>(null);
  useLeaveWarning(!!preview || busy || !!file);
  useEffect(() => () => uploadController.current?.abort(), []);
  const close = () => {
    if (!busy && ((!preview && !file) || window.confirm("Leave this publication review? Nothing is published until you confirm. Completed uploads stay in your private sources."))) onClose();
  };
  async function run(work: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError(""); setNotice("");
    try { await work(); } catch (err) { setError(message(err)); }
    finally { lock.current = false; setBusy(false); }
  }
  async function previewSource(id: string) {
    setSourceId(id); setPreview(null); setAck(false);
    const result = await api.vaultPublicationPreview(collection.id, id);
    if (document) {
      const latest = await api.vaultDocument(collection.id, document.id);
      setDocumentVersion(latest.document.version);
    }
    setPreview(result);
    if (!document) setTitle(result.snapshot.filename);
    attempt.current = null;
  }
  const choose = (id: string) => void run(() => previewSource(id));
  const maxMb = sources.data?.max_upload_mb;
  return <Modal title={document ? "Publish a new version" : "Publish a document"} onClose={close} busy={busy} wide>
    <div className={styles.notice}><strong>{collection.name}</strong> · {audiences[collection.visibility]}<br />Publication creates a retained text copy. Review it against the original file; source edits or deletion will not remove it from this collection.</div>
    <ErrorNotice error={error} />
    {notice && <p className={styles.status} role="status">{notice}</p>}
    <div className={styles.split}>
      <section aria-label="Choose source">
        <div className={styles.eyebrow}>01 · Choose a source</div>
        <p className={styles.muted}>Your standalone uploads and documents in matters you own. Shared-matter edit access does not allow publication.</p>
        <div className={styles.upload}>
          <label className={styles.field}><span><Upload size={14} className="inline mr-2" />Upload a private source</span>
            <input type="file" disabled={busy} accept=".pdf,.docx,.pptx,.xlsx,.csv,.eml,.txt,.png,.jpg,.jpeg,.webp,.gif,.bmp,.tiff,.tif,.heic,.heif" onChange={(event) => { setFile(event.target.files?.[0] || null); setProgress(null); setUploaded(false); }} />
          </label>
          <p className={styles.muted}>PDF, Office, email, text, or images{maxMb ? ` · up to ${maxMb} MB` : ""}. Uses the existing extraction and AI analysis service. Review extracted text for omissions before publishing.</p>
          <button className={`${styles.button} mt-3`} disabled={busy || !file || !maxMb || uploaded} onClick={() => void run(async () => {
            if (!file || !maxMb) return;
            if (file.size > maxMb * 1024 * 1024) throw new Error(`Choose a file no larger than ${maxMb} MB.`);
            setProgress(0); setPreview(null); setAck(false);
            uploadController.current = new AbortController();
            try {
              const result = await api.uploadVaultSource(file, setProgress, uploadController.current.signal);
              setUploaded(true); setOffset(0); sources.reload(); setProgress(null);
              setNotice("Source saved privately. Review its text before publishing.");
              await previewSource(result.id);
            } finally { setProgress(null); uploadController.current = null; }
          })}>{uploaded ? "Source saved" : "Upload & extract"}</button>
          {progress !== null && <div role="status" className={styles.status}>
            {progress < 100 ? <><progress value={progress} max={100} aria-label="Upload progress" /><span>Uploading · {progress}%</span></> : <><progress aria-label="Extracting document text" /><span>Upload received. Extracting and analysing text…</span></>}
          </div>}
        </div>
        <div className={styles.actions}><strong className="text-sm">Saved sources</strong><button className={styles.textButton} disabled={busy || sources.loading} onClick={() => { setOffset(0); sources.reload(); }}>Refresh sources</button></div>
        <ErrorNotice error={sources.error} retry={sources.reload} />
        {sources.loading && <p className={styles.status} role="status">Loading sources…</p>}
        <div className={styles.sourceList}>{sources.data?.items.map((source) => <button key={source.id} className={styles.source} aria-pressed={sourceId === source.id} disabled={busy || source.extraction_state !== "ready"} onClick={() => choose(source.id)}>
          <FileText size={17} /><span>{source.filename}<small>{source.case_id ? "Owned matter" : "Private upload"} · {states[source.extraction_state]}</small></span>
        </button>)}</div>
        {sources.data && !sources.data.items.length && <p className={styles.status}>No saved sources on this page. Upload a file above to begin.</p>}
        <div className={styles.pagination}><button className={styles.textButton} disabled={busy || sources.loading || offset === 0} onClick={() => setOffset(Math.max(0, offset - 25))}>Previous</button><button className={styles.textButton} disabled={busy || sources.loading || sources.data?.next_offset == null} onClick={() => setOffset(sources.data?.next_offset ?? offset)}>Next</button></div>
      </section>
      <section aria-label="Review publication">
        <div className={styles.eyebrow}>02 · Review the text</div>
        {sourceId && <button className={styles.textButton} disabled={busy} onClick={() => choose(sourceId)}>Refresh review</button>}
        {preview ? <>
          <label className={styles.field}>Published title<input className={styles.input} maxLength={500} value={title} disabled={busy} onChange={(event) => { setTitle(event.target.value); setAck(false); }} /></label>
          <p className={`${styles.muted} mt-3`}>{preview.snapshot.filename} · source version {preview.snapshot.source_version} · {preview.snapshot.extracted_text.length.toLocaleString()} characters</p>
          <div className={styles.textPreview} tabIndex={0} aria-label="Text to be published">{preview.snapshot.extracted_text}</div>
          <label className={`${styles.check} mt-4`}><input type="checkbox" checked={ack} disabled={busy} onChange={(event) => setAck(event.target.checked)} />
            <span>I reviewed this text and may share it with <strong>{audiences[preview.visibility].toLowerCase()}</strong>. I understand this is a separate copy that must be withdrawn from the Vault to remove reader access.</span>
          </label>
        </> : <div className={styles.empty}><FileText size={26} strokeWidth={1.3} /><p>Choose a readable source to see exactly which text will be published.</p></div>}
      </section>
    </div>
    <p className={styles.muted}>A failed connection may leave a completed private upload. Refresh saved sources before uploading again. If publication fails, retry unchanged to reuse the same publication request; refresh the review if the source or permissions changed.</p>
    <div className={styles.footer}><button className={styles.button} disabled={busy} onClick={close}>Cancel</button><button className={styles.primary} disabled={busy || !preview || !ack || !title.trim()} onClick={() => void run(async () => {
      if (!preview || !ack) return;
      if (!newDocumentId.current) newDocumentId.current = crypto.randomUUID();
      const values = { document_id: document?.id || newDocumentId.current, expected_document_version: documentVersion,
        collection_version: preview.collection_version, source_document_id: preview.snapshot.source_document_id,
        source_token: preview.source_token, title: title.trim(), acknowledged: true as const };
      const key = JSON.stringify(values);
      if (attempt.current?.key !== key) attempt.current = { key, body: { ...values, version_id: crypto.randomUUID() } };
      await api.publishVaultDocument(collection.id, attempt.current.body);
      onPublished();
    })}>{busy ? "Working…" : document ? "Publish new version" : "Publish document"}</button></div>
  </Modal>;
}
