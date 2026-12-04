"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { TimeDraft, TimeDraftContent } from "@ata/shared-types";
import { api } from "@/lib/api";

export type TimeForm = { work_date: string; minutes: string; billable: "" | "yes" | "no"; narrative: string };
function formOf(record: TimeDraft): TimeForm {
  return { work_date: record.work_date || "", minutes: record.duration_minutes === null ? "" : String(record.duration_minutes),
    billable: record.billable === null ? "" : record.billable ? "yes" : "no", narrative: record.narrative };
}
function contentOf(form: TimeForm): TimeDraftContent | null {
  if (form.minutes !== "" && (!/^\d+$/.test(form.minutes) || Number(form.minutes) < 1 || Number(form.minutes) > 1440)) return null;
  if (form.work_date && (!/^\d{4}-\d{2}-\d{2}$/.test(form.work_date) || form.work_date < "0001-01-01" || form.work_date > "9999-12-31")) return null;
  return { work_date: form.work_date || null, duration_minutes: form.minutes === "" ? null : Number(form.minutes),
    billable: form.billable === "" ? null : form.billable === "yes", narrative: form.narrative };
}
const fingerprint = (value: TimeDraftContent) => JSON.stringify([value.work_date, value.duration_minutes, value.billable, value.narrative]);

export function useTimeDraft(caseId: string, initial: TimeDraft, onSaved: () => void) {
  const [record, setRecord] = useState(initial);
  const [form, setForm] = useState<TimeForm>(() => formOf(initial));
  const [status, setStatus] = useState<"saved" | "waiting" | "saving" | "error" | "invalid">("saved");
  const [error, setError] = useState("");
  const [conflicted, setConflicted] = useState(false);
  const current = useRef(initial);
  const local = useRef(formOf(initial));
  const last = useRef(fingerprint(initial));
  const pending = useRef<TimeDraftContent | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const running = useRef<Promise<boolean> | null>(null);
  const disposed = useRef(false);
  const blocked = useRef(false);
  const savedCallback = useRef(onSaved); savedCallback.current = onSaved;
  useEffect(() => {
    disposed.current = false;
    return () => { disposed.current = true; if (timer.current) clearTimeout(timer.current); pending.current = null; };
  }, []);

  const flush = useCallback(async (): Promise<boolean> => {
    if (timer.current) clearTimeout(timer.current);
    if (running.current) return running.current;
    if (disposed.current || blocked.current || !contentOf(local.current)) return false;
    const write = async () => {
      while (pending.current && !disposed.current) {
        const snapshot = pending.current; pending.current = null; setStatus("saving"); setError("");
        try {
          const value = current.current;
          const result = await api.saveTimeDraft(caseId, value.id, value.version, snapshot);
          if (disposed.current) return false;
          current.current = result; last.current = fingerprint(snapshot); setRecord(result); savedCallback.current();
        } catch (err) {
          if (disposed.current) return false;
          pending.current ||= snapshot;
          const message = err instanceof Error ? err.message : "Your time draft could not be saved. Keep this page open and retry.";
          blocked.current = message.includes("draft changed") || message.includes("no longer editable");
          setConflicted(blocked.current); setError(message); setStatus("error"); return false;
        }
      }
      const valid = !!contentOf(local.current);
      if (!disposed.current) setStatus(valid ? "saved" : "invalid");
      return valid;
    };
    running.current = write();
    try { return await running.current; } finally { running.current = null; }
  }, [caseId]);

  function update(values: Partial<TimeForm>) {
    const next = { ...local.current, ...values }; local.current = next; setForm(next);
    if (timer.current) clearTimeout(timer.current);
    const value = contentOf(next);
    if (!value) { pending.current = null; setStatus("invalid"); return; }
    if (blocked.current) return;
    if (fingerprint(value) === last.current && !running.current) { pending.current = null; setStatus("saved"); setError(""); return; }
    pending.current = value; setStatus("waiting"); timer.current = setTimeout(() => { void flush(); }, 700);
  }

  const discard = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    pending.current = null;
    if (running.current) await running.current;
    pending.current = null;
    if (disposed.current || blocked.current) return false;
    try {
      const value = current.current;
      await api.discardTimeDraft(caseId, value.id, value.version);
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not discard the time draft.";
      blocked.current = message.includes("draft changed") || message.includes("no longer editable"); setConflicted(blocked.current); setError(message); setStatus("error");
      return false;
    }
  }, [caseId]);
  const value = contentOf(form);
  const unsaved = !value || fingerprint(value) !== last.current || status === "saving" || status === "waiting";
  const complete = !!value && !!value.work_date && value.duration_minutes !== null && value.billable !== null && !!value.narrative.trim();
  return { form, record, status, error, conflicted, unsaved, complete, update, flush, discard };
}
