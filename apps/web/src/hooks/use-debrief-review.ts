"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { DebriefReview, DebriefReviewItem } from "@ata/shared-types";
import { api } from "@/lib/api";

const fingerprint = (items: DebriefReviewItem[]) => JSON.stringify(items.map((item) => [item.id, item.text, item.included, item.owner, item.deadline]));

export function useDebriefReview(caseId: string, initial: DebriefReview) {
  const [record, setRecord] = useState(initial);
  const [items, setItems] = useState(initial.items);
  const [status, setStatus] = useState<"saved" | "waiting" | "saving" | "error">("saved");
  const [error, setError] = useState("");
  const [reviewed, setReviewed] = useState(false);
  const [conflicted, setConflicted] = useState(false);
  const current = useRef(initial);
  const local = useRef(initial.items);
  const saved = useRef(fingerprint(initial.items));
  const pending = useRef<DebriefReviewItem[] | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const running = useRef<Promise<boolean> | null>(null);
  const disposed = useRef(false);
  const blocked = useRef(false);

  useEffect(() => {
    disposed.current = false;
    return () => { disposed.current = true; if (timer.current) clearTimeout(timer.current); pending.current = null; };
  }, []);

  const flush = useCallback(async (): Promise<boolean> => {
    if (timer.current) clearTimeout(timer.current);
    if (running.current) return running.current;
    if (blocked.current || disposed.current) return false;
    const write = async () => {
      while (pending.current && !disposed.current) {
        const snapshot = pending.current; pending.current = null;
        setStatus("saving"); setError("");
        try {
          const value = current.current;
          const result = await api.saveDiaryReview(caseId, value.entry_id, value.id, value.version, snapshot);
          if (disposed.current) return false;
          current.current = result; setRecord(result); saved.current = fingerprint(snapshot);
        } catch (err) {
          if (disposed.current) return false;
          pending.current ||= snapshot;
          const message = err instanceof Error ? err.message : "Review could not be saved. Keep this page open and retry.";
          blocked.current = message.includes("review changed") || message.includes("no longer pending");
          setConflicted(blocked.current); setError(message); setReviewed(false); setStatus("error"); return false;
        }
      }
      if (!disposed.current) setStatus("saved");
      return true;
    };
    running.current = write();
    try { return await running.current; } finally { running.current = null; }
  }, [caseId]);

  function update(id: string, values: Partial<DebriefReviewItem>) {
    if (current.current.status !== "pending") return;
    const next = local.current.map((item) => item.id === id ? { ...item, ...values } : item);
    local.current = next; setItems(next); setReviewed(false);
    if (blocked.current) return;
    if (timer.current) clearTimeout(timer.current);
    if (fingerprint(next) === saved.current && !running.current) {
      pending.current = null; setStatus("saved"); return;
    }
    pending.current = next; setStatus("waiting");
    timer.current = setTimeout(() => { void flush(); }, 700);
  }

  const unsaved = fingerprint(items) !== saved.current || status === "saving" || status === "waiting";
  return { record, items, status, error, reviewed, setReviewed, conflicted, unsaved, update, flush, savedRecord: () => current.current };
}
