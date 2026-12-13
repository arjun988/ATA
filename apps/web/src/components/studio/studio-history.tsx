"use client";

import { useCallback, useState } from "react";
import type { StudioRevisionPage } from "@ata/shared-types";
import { ErrorNotice, useResource } from "@/components/vault/vault-common";
import styles from "@/components/vault/vault.module.css";

export function StudioHistory<T extends { body_markdown: string }>({ loadPage, loadRevision, onUse, disabled, canRestore }: {
  loadPage: (offset: number) => Promise<StudioRevisionPage>;
  loadRevision: (number: number) => Promise<{ content: T }>;
  onUse: (content: T, number: number) => void; disabled: boolean; canRestore: boolean;
}) {
  const [offset, setOffset] = useState(0), [selected, setSelected] = useState<number | null>(null);
  const load = useCallback(() => loadPage(offset), [loadPage, offset]);
  const history = useResource(load);
  const detailLoad = useCallback(async () => selected === null ? null : { ...await loadRevision(selected), number: selected }, [selected, loadRevision]);
  const detail = useResource(detailLoad);
  return <section className={styles.section} aria-label="Saved revision history">
    <h3>Saved revisions</h3><p className={styles.muted}>Read an earlier version or bring its wording into the editor. Restoring requires a new save; history is retained.</p>
    <ErrorNotice error={history.error} retry={history.reload} />
    {history.loading && <p role="status">Loading revisions…</p>}
    <div className={styles.actions}>{history.data?.items.map((item) => <button type="button" className={styles.button} key={item.revision} aria-pressed={selected === item.revision} disabled={disabled} onClick={() => setSelected(item.revision)}>Revision {item.revision} · {new Date(item.created_at).toLocaleString()}</button>)}</div>
    <div className={styles.pagination}><button type="button" className={styles.textButton} disabled={disabled || history.loading || offset === 0} onClick={() => setOffset(Math.max(0, offset - 30))}>Newer revisions</button><button type="button" className={styles.textButton} disabled={disabled || history.loading || !history.data?.has_more} onClick={() => setOffset(offset + 30)}>Older revisions</button></div>
    {selected !== null && <div><h4>Revision {selected}</h4><ErrorNotice error={detail.error} retry={detail.reload} />{detail.loading && <p role="status">Loading saved wording…</p>}{detail.data?.number === selected && <>
      <div className={styles.textPreview}>{detail.data.content.body_markdown || "(Empty draft body)"}</div>
      <details className={styles.notice}><summary>Saved title and notes</summary>{Object.entries(detail.data.content).filter(([key]) => key !== "body_markdown").map(([key, value]) => <div className="mt-3" key={key}><strong className="capitalize">{key.replaceAll("_", " ")}</strong><p className={styles.description}>{String(value) || "—"}</p></div>)}</details>
      {canRestore && <button type="button" className={`${styles.button} mt-3`} disabled={disabled || detail.loading} onClick={() => { if (detail.data) onUse(detail.data.content, selected); }}>Use this revision in the editor</button>}
    </>}</div>}
  </section>;
}
