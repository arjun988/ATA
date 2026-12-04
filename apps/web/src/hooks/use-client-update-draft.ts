"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ClientUpdateContent, ClientUpdateDraft } from "@ata/shared-types";
import { api } from "@/lib/api";

function content(value: ClientUpdateContent): ClientUpdateContent {
  return { recipient_name: value.recipient_name, recipient_email: value.recipient_email,
    subject: value.subject, body: value.body, language: value.language };
}
const fingerprint = (value: ClientUpdateContent) => JSON.stringify(content(value));

export function useClientUpdateDraft(caseId: string, initial: ClientUpdateDraft, onSaved: () => void) {
  const [record, setRecord] = useState(initial);
  const [form, setForm] = useState(() => content(initial));
  const [status, setStatus] = useState<"saved" | "waiting" | "saving" | "error">("saved");
  const [error, setError] = useState("");
  const [conflicted, setConflicted] = useState(false);
  const current = useRef(initial);
  const last = useRef(fingerprint(initial));
  const local = useRef(content(initial));
  const pending = useRef<ClientUpdateContent | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const running = useRef<Promise<ClientUpdateDraft | null> | null>(null);
  const disposed = useRef(false);
  const blocked = useRef(false);
  const saved = useRef(onSaved); saved.current = onSaved;
  useEffect(() => { disposed.current = false; return () => { disposed.current = true; if (timer.current) clearTimeout(timer.current); pending.current = null; }; }, []);
  function failure(err: unknown) {
    const message = err instanceof Error ? err.message : "Could not save this update. Keep your draft open and retry.";
    blocked.current = message.includes("draft changed") || message.includes("no longer editable");
    setConflicted(blocked.current); setError(message); setStatus("error");
  }
  const flush = useCallback(async (): Promise<ClientUpdateDraft | null> => {
    if (timer.current) clearTimeout(timer.current);
    if (running.current) return running.current;
    if (disposed.current || blocked.current) return null;
    const write = async () => {
      while (pending.current && !disposed.current) {
        const snapshot = pending.current; pending.current = null; setStatus("saving"); setError("");
        try {
          const value = current.current;
          const result = await api.saveClientUpdate(caseId, value.id, value.version, snapshot);
          if (disposed.current) return null;
          current.current = result; last.current = fingerprint(snapshot); setRecord(result); saved.current();
        } catch (err) { if (!disposed.current) { pending.current ||= snapshot; failure(err); } return null; }
      }
      if (disposed.current) return null;
      setStatus("saved"); return current.current;
    };
    running.current = write();
    try { return await running.current; } finally { running.current = null; }
  }, [caseId]);
  function update(values: Partial<ClientUpdateContent>) {
    const next = { ...local.current, ...values }; local.current = next; setForm(next);
    if (timer.current) clearTimeout(timer.current);
    if (blocked.current) return;
    if (fingerprint(next) === last.current && !running.current) { pending.current = null; setStatus("saved"); setError(""); return; }
    pending.current = next; setStatus("waiting"); timer.current = setTimeout(() => { void flush(); }, 700);
  }
  // Action results replace the editor only after flush and while user input is locked.
  function accept(result: ClientUpdateDraft) {
    if (disposed.current) return;
    if (timer.current) clearTimeout(timer.current);
    pending.current = null; current.current = result; local.current = content(result); last.current = fingerprint(result);
    setRecord(result); setForm(content(result)); setError(""); setStatus("saved"); blocked.current = false; setConflicted(false); saved.current();
  }
  async function discard() {
    if (timer.current) clearTimeout(timer.current); pending.current = null;
    if (running.current) await running.current;
    pending.current = null;
    if (disposed.current || blocked.current) return false;
    try { await api.discardClientUpdate(caseId, current.current.id, current.current.version); return true; }
    catch (err) { if (!disposed.current) failure(err); return false; }
  }
  return { record, form, status, error, conflicted, update, flush, accept, discard,
    unsaved: fingerprint(form) !== last.current || status === "saving" || status === "waiting" };
}
