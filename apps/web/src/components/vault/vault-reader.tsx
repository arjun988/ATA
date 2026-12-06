"use client";

import { useCallback, useRef, useState } from "react";
import type { VaultCollection } from "@ata/shared-types";
import { api } from "@/lib/api";
import { audiences, dateLabel, ErrorNotice, message, Modal, useLeaveWarning, useResource } from "./vault-common";
import styles from "./vault.module.css";

export function VaultReader({ collection, documentId, onClose, onWithdrawn }: {
  collection: VaultCollection; documentId: string; onClose: () => void; onWithdrawn: () => void;
}) {
  const [number, setNumber] = useState<number | null>(null);
  const [offset, setOffset] = useState(0);
  const [withdrawing, setWithdrawing] = useState(false);
  const [reason, setReason] = useState("");
  const [ack, setAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const load = useCallback(async () => {
    const [current, versions] = await Promise.all([
      api.vaultDocument(collection.id, documentId), api.vaultVersions(collection.id, documentId, offset, 20),
    ]);
    const publication = number === null || number === current.document.current_version ? current.publication : await api.vaultVersion(collection.id, documentId, number);
    return { document: current.document, publication, versions };
  }, [collection.id, documentId, number, offset]);
  const resource = useResource(load);
  useLeaveWarning(!!reason || busy);
  const close = () => { if (!busy && (!reason || window.confirm("Discard this unsaved withdrawal reason?"))) onClose(); };
  const current = resource.data;
  return <Modal title="Published document" onClose={close} busy={busy} wide>
    <ErrorNotice error={resource.error} retry={resource.reload} /><ErrorNotice error={error} />
    {resource.loading && <p className={styles.status} role="status">Loading published text…</p>}
    {current && <>
      <div className={styles.panelHeader}><div><h2>{current.publication.snapshot.title}</h2><div className={styles.badges}><span className={styles.badge}>Version {current.publication.number}{current.publication.number === current.document.current_version ? " · current" : " · historical"}</span><span className={styles.badge}>{dateLabel(current.publication.created_at)}</span><span className={styles.badge}>{audiences[collection.visibility]}</span></div></div>
        <button className={styles.button} disabled={busy} onClick={resource.reload}>Refresh access & text</button>
      </div>
      <p className={styles.muted}>Published from {current.publication.snapshot.filename} · source version {current.publication.snapshot.source_version}. This retained text may differ from the source file today.</p>
      <div className={styles.textPreview} tabIndex={0} aria-label="Published text">{current.publication.snapshot.extracted_text}</div>
      <section className={styles.section} aria-label="Version history"><h3>Publication history</h3><div className={styles.actions}>
        <button className={number === null ? styles.primary : styles.button} disabled={busy} onClick={() => setNumber(null)}>Current version</button>
        {current.versions.items.map((version) => <button key={version.id} className={number === version.number ? styles.primary : styles.button} disabled={busy} aria-pressed={number === version.number} onClick={() => setNumber(version.number)}>v{version.number} · {dateLabel(version.created_at)}</button>)}
      </div><div className={styles.pagination}><button className={styles.textButton} disabled={busy || offset === 0} onClick={() => setOffset(Math.max(0, offset - 20))}>Newer versions</button><button className={styles.textButton} disabled={busy || current.versions.next_offset == null} onClick={() => setOffset(current.versions.next_offset ?? offset)}>Older versions</button></div></section>
      {collection.role !== "viewer" && <section className={styles.section}>
        {!withdrawing ? <button className={styles.danger} onClick={() => setWithdrawing(true)}>Withdraw document</button> : <form className={styles.form} onSubmit={async (event) => {
          event.preventDefault(); if (lock.current || !ack) return;
          lock.current = true; setBusy(true); setError("");
          try { await api.withdrawVaultDocument(collection.id, documentId, current.document.version, reason.trim()); onWithdrawn(); }
          catch (err) { setError(message(err)); }
          finally { lock.current = false; setBusy(false); }
        }}>
          <h3>Withdraw all published versions</h3><p className={styles.muted}>Readers will lose access to this document and its full version history. Records remain stored. Withdrawal cannot be undone in this release.</p>
          <label className={styles.field}>Reason<textarea className={styles.textarea} required maxLength={2000} value={reason} disabled={busy} onChange={(event) => setReason(event.target.value)} /></label>
          <label className={styles.check}><input type="checkbox" checked={ack} disabled={busy} onChange={(event) => setAck(event.target.checked)} />I intend to withdraw the entire document, including the current version.</label>
          <div className={styles.actions}><button type="button" className={styles.button} disabled={busy} onClick={() => { setWithdrawing(false); setReason(""); setAck(false); }}>Keep document</button><button className={styles.danger} disabled={busy || !ack || !reason.trim()}>{busy ? "Withdrawing…" : "Confirm withdrawal"}</button></div>
        </form>}
      </section>}
    </>}
  </Modal>;
}
