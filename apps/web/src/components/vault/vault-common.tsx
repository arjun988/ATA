"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { X } from "lucide-react";
import type { VaultVisibility } from "@ata/shared-types";
import styles from "./vault.module.css";

export const audiences: Record<VaultVisibility, string> = {
  private: "Only the owner", restricted: "Selected members", organization: "Everyone in your organization",
};
export const message = (error: unknown) => error instanceof Error ? error.message : "Unable to complete this request. Please retry.";
export const dateLabel = (value: string) => new Date(value).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

export function useResource<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const reload = useCallback(() => setRevision((value) => value + 1), []);
  useEffect(() => {
    let active = true;
    setLoading(true); setError(""); setData(null);
    load().then((result) => { if (active) setData(result); }).catch((err) => { if (active) setError(message(err)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [load, revision]);
  return { data, error, loading, reload };
}

export function Modal({ title, children, onClose, busy = false, wide = false }: {
  title: string; children: ReactNode; onClose: () => void; busy?: boolean; wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const dialog = ref.current; dialog?.showModal(); return () => dialog?.close(); }, []);
  return <dialog ref={ref} className={`${styles.modal} ${wide ? styles.wide : ""}`} aria-label={title}
    onCancel={(event) => {
      // React propagates cancel from nested dialogs. Escape belongs to the top dialog only.
      event.stopPropagation();
      event.preventDefault();
      if (!busy) onClose();
    }}>
    <header className={styles.modalHeader}><h2>{title}</h2><button type="button" className={styles.iconButton} disabled={busy} onClick={onClose} aria-label="Close panel"><X size={19} /></button></header>
    <div className={styles.modalBody}>{children}</div>
  </dialog>;
}

export function ErrorNotice({ error, retry }: { error: string; retry?: () => void }) {
  if (!error) return null;
  return <div role="alert" className={styles.error}>{error}{retry && <button className={styles.textButton} type="button" onClick={retry}>Retry</button>}</div>;
}

export function useLeaveWarning(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
}
