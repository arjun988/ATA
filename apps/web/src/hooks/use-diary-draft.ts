"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { DiaryDraftContent } from "@ata/shared-types";
import { api } from "@/lib/api";

type Status = "loading" | "idle" | "waiting" | "saving" | "saved" | "error";
const fingerprint = (value: DiaryDraftContent) => JSON.stringify([value.entry_id, value.entry_version, value.entry_date, value.title, value.body]);
export function useDiaryDraft(caseId: string, enabled: boolean) {
  const [ready, setReady] = useState(false);
  const [recovery, setRecovery] = useState<DiaryDraftContent | null>(null);
  const [status, setStatus] = useState<Status>("loading");
  const [error, setError] = useState("");
  const [conflicted, setConflicted] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const version = useRef(0);
  const last = useRef("");
  const pending = useRef<DiaryDraftContent | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const running = useRef<Promise<boolean> | null>(null);
  const blocked = useRef(false);
  const disposed = useRef(false);
  const loaded = useRef(false);
  const initialized = useRef(false);

  useEffect(() => {
    disposed.current = false;
    return () => { disposed.current = true; if (timer.current) clearTimeout(timer.current); pending.current = null; };
  }, []);

  const flush = useCallback(async (): Promise<boolean> => {
    if (timer.current) clearTimeout(timer.current);
    if (running.current) return running.current;
    if (blocked.current || !initialized.current || disposed.current) return false;
    const write = async () => {
      while (pending.current && !disposed.current) {
        const snapshot = pending.current; pending.current = null;
        setStatus("saving"); setError("");
        try {
          const saved = await api.saveDiaryDraft(caseId, snapshot, version.current);
          if (disposed.current) return false;
          version.current = saved.version; last.current = fingerprint(snapshot); setUpdatedAt(saved.updated_at);
        } catch (err) {
          if (disposed.current) return false;
          pending.current ||= snapshot;
          const message = err instanceof Error ? err.message : "Private draft could not be saved. Keep this page open and retry.";
          blocked.current = message.includes("draft changed"); setConflicted(blocked.current);
          setError(message); setStatus("error"); return false;
        }
      }
      if (!disposed.current) setStatus(last.current ? "saved" : "idle");
      return true;
    };
    running.current = write();
    try { return await running.current; } finally { running.current = null; }
  }, [caseId]);

  const queue = useCallback((snapshot: DiaryDraftContent) => {
    if (!initialized.current || disposed.current || blocked.current) return;
    const hash = fingerprint(snapshot);
    if (hash === last.current && !running.current) {
      pending.current = null; if (timer.current) clearTimeout(timer.current); setStatus("saved"); return;
    }
    pending.current = snapshot; setStatus("waiting");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { void flush(); }, 700);
  }, [flush]);

  const reload = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    pending.current = null;
    if (running.current) await running.current;
    setReady(false); initialized.current = false; setStatus("loading"); setError("");
    try {
      const saved = await api.getDiaryDraft(caseId);
      if (disposed.current) return;
      version.current = saved.version; last.current = saved.draft ? fingerprint(saved.draft) : "";
      blocked.current = false; setConflicted(false); setRecovery(saved.draft); setUpdatedAt(saved.updated_at);
      initialized.current = true; setReady(true); setStatus(saved.draft ? "saved" : "idle");
    } catch (err) { if (!disposed.current) { setError(err instanceof Error ? err.message : "Could not load your private draft."); setStatus("error"); } }
  }, [caseId]);

  useEffect(() => {
    if (!enabled || loaded.current) return;
    loaded.current = true; void reload();
  }, [enabled, reload]);

  const clear = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    pending.current = null;
    if (running.current) await running.current;
    // A failed request must not re-queue text after the discard finishes.
    pending.current = null;
    if (!initialized.current || blocked.current) return false;
    try {
      const saved = await api.clearDiaryDraft(caseId, version.current);
      version.current = saved.version; last.current = "";
      setRecovery(null); setError(""); setUpdatedAt(null); setStatus("idle"); return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not discard the private draft.";
      blocked.current = message.includes("draft changed"); setConflicted(blocked.current); setError(message); setStatus("error"); return false;
    }
  }, [caseId]);

  const resume = useCallback(() => setRecovery(null), []);
  return { ready, recovery, status, error, conflicted, updatedAt, queue, flush, clear, reload, resume };
}
