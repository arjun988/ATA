"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Sparkles } from "lucide-react";
import type { DebriefPreview, DebriefSourceItem, DiaryEntry } from "@ata/shared-types";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useConfirm } from "@/components/ui/confirm-dialog";
import styles from "./diary-debrief-review.module.css";

type Section = "summary" | "facts" | "issues" | "decisions" | "follow_ups" | "open_questions";
type ReviewItem = {
  id: string; section: Section; text: string; quote: string | null; included: boolean;
  owner?: string; deadline?: string;
};
const sections: { key: Section; label: string }[] = [
  { key: "summary", label: "Summary" }, { key: "facts", label: "Reported facts" },
  { key: "issues", label: "Issues raised" }, { key: "decisions", label: "Decisions" },
  { key: "follow_ups", label: "Follow-ups" }, { key: "open_questions", label: "Questions to clarify" },
];

function reviewItems(preview: DebriefPreview): ReviewItem[] {
  const result: ReviewItem[] = [];
  const add = (section: Section, item: DebriefSourceItem, index: number) => result.push({
    id: `${section}-${index}`, section, text: item.text, quote: item.source_quote, included: true,
  });
  add("summary", preview.suggestions.summary, 0);
  for (const section of ["facts", "issues", "decisions"] as const) preview.suggestions[section].forEach((item, i) => add(section, item, i));
  preview.suggestions.follow_ups.forEach((item, i) => result.push({ id: `follow_ups-${i}`, section: "follow_ups",
    text: item.text, quote: item.source_quote, included: true, owner: item.owner_hint || "", deadline: item.deadline_hint || "" }));
  preview.suggestions.open_questions.forEach((text, i) => result.push({ id: `open_questions-${i}`, section: "open_questions", text, quote: null, included: true }));
  return result;
}

function renderReview(items: ReviewItem[], version: number): string {
  const parts = [`Reviewed debrief · based on entry version ${version}`];
  for (const section of sections) {
    const selected = items.filter((item) => item.section === section.key && item.included);
    if (!selected.length) continue;
    parts.push(`${section.label}\n${selected.map((item) => {
      const hints = item.section === "follow_ups" ? `\n  Owner mentioned: ${item.owner?.trim() || "Not stated"}\n  Timing mentioned: ${item.deadline?.trim() || "Not stated"}` : "";
      return `• ${item.text.trim()}${hints}`;
    }).join("\n")}`);
  }
  return parts.join("\n\n");
}

export function DiaryDebriefReview({ caseId, entry, disabled, onApply, onPendingChange }: {
  caseId: string; entry: DiaryEntry; disabled: boolean;
  onApply: (source: DiaryEntry, reviewedText: string) => Promise<void>;
  onPendingChange: (pending: boolean) => void;
}) {
  const confirm = useConfirm();
  const [preview, setPreview] = useState<DebriefPreview | null>(null);
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [generating, setGenerating] = useState(false);
  const [applying, setApplying] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);
  const applyLock = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const hasPreview = !!preview;
  const locked = disabled || generating || applying;
  const selected = items.filter((item) => item.included);
  const reviewText = renderReview(items, entry.version);
  const tooLong = entry.body.length + 2 + reviewText.length > 30000;

  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    onPendingChange(hasPreview || generating);
    return () => onPendingChange(false);
  }, [hasPreview, generating, onPendingChange]);
  useEffect(() => { if (hasPreview) heading.current?.focus(); }, [hasPreview]);
  useEffect(() => {
    if (!hasPreview) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [hasPreview]);

  function update(id: string, values: Partial<ReviewItem>) {
    setItems((current) => current.map((item) => item.id === id ? { ...item, ...values } : item));
    setReviewed(false);
  }

  async function generate() {
    if (locked || request.current) return;
    if (preview && !(await confirm({ title: "Generate another preview?", description: "Your review edits will be replaced if the new preview succeeds. The saved diary entry stays unchanged.", confirmLabel: "Generate again" }))) return;
    const controller = new AbortController(); request.current = controller;
    setGenerating(true); setError("");
    const timeout = setTimeout(() => controller.abort(), 75000);
    try {
      const result = await api.previewDiaryDebrief(caseId, entry.id, entry.version, controller.signal);
      if (controller.signal.aborted) return;
      setPreview(result); setItems(reviewItems(result)); setReviewed(false);
    } catch (err) {
      setError(controller.signal.aborted ? "Generation was stopped or timed out. Your saved entry is unchanged."
        : err instanceof Error ? err.message : "Could not generate suggestions. Your entry is unchanged.");
    } finally { clearTimeout(timeout); request.current = null; setGenerating(false); }
  }

  async function apply() {
    if (locked || applyLock.current || !reviewed || !selected.length || tooLong || selected.some((item) => !item.text.trim())) return;
    applyLock.current = true; setApplying(true); setError("");
    try { await onApply(entry, reviewText); }
    catch (err) { setError(err instanceof Error ? err.message : "Could not open the reviewed draft."); }
    finally { applyLock.current = false; setApplying(false); }
  }

  async function dismiss() {
    if (locked || !(await confirm({ title: "Discard this AI preview?", description: "The saved diary entry is unchanged. This removes the unsaved suggestions and review edits.", confirmLabel: "Discard preview", destructive: true }))) return;
    setPreview(null); setItems([]); setReviewed(false); setError("");
  }

  return <section className={styles.review} aria-label="Structured debrief review">
    <div className={styles.intro}>
      <div><p className={styles.eyebrow}>Debrief assistant</p><h4>Turn the note into a clear record.</h4><p>Generate suggestions from this saved entry. Review the wording and its source before using it.</p></div>
      <Button type="button" size="sm" variant="outline" disabled={locked || entry.body.trim().length < 20} onClick={() => void generate()}>
        {generating ? <><Loader2 size={15} className="animate-spin" />Structuring…</> : <><Sparkles size={15} />{preview ? "Generate again" : "Structure debrief"}</>}
      </Button>
    </div>
    <p className={styles.note}>Uses the configured AI service with this entry’s text. The original note stays intact. No tasks, time entries, or emails are created.</p>
    {entry.body.trim().length < 20 && <p className={styles.note}>Add more detail before generating a structured debrief (at least 20 characters).</p>}
    {generating && <p role="status" className={styles.note}>Reading the saved debrief and matching source excerpts. This may take up to a minute.</p>}
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {preview && <>
      <div className={styles.reviewHeading}><h4 ref={heading} tabIndex={-1}>Review suggestions</h4><span>Source version {preview.entry_version}</span></div>
      <p className={styles.note}>AI suggestions may be incorrect. Excerpts are matched to the note, not independently verified. Uncheck anything you do not want to include.</p>
      <p className={styles.note}>This preview is not autosaved. Add your reviewed selection to the draft before leaving this entry.</p>
      {sections.map((section) => {
        const rows = items.filter((item) => item.section === section.key);
        return <div key={section.key} className={styles.section}>
          <h5>{section.label}<span>{rows.length}</span></h5>
          {!rows.length && <p className={styles.empty}>Nothing suggested.</p>}
          {rows.map((item, index) => <div key={item.id} className={styles.item} data-excluded={!item.included || undefined}>
            <label className={styles.include}><input type="checkbox" checked={item.included} disabled={locked} onChange={(event) => update(item.id, { included: event.target.checked })} />Include {section.key === "summary" ? "summary" : `item ${index + 1}`}</label>
            <Field label={`${section.label} wording`}><Textarea rows={3} maxLength={section.key === "open_questions" ? 500 : 1500} value={item.text} disabled={locked || !item.included} onChange={(event) => update(item.id, { text: event.target.value })} /></Field>
            {item.section === "follow_ups" && <div className={styles.hints}>
              <Field label="Owner mentioned" hint="Text only; this does not assign a task."><Input value={item.owner || ""} placeholder="Not stated" maxLength={200} disabled={locked || !item.included} onChange={(event) => update(item.id, { owner: event.target.value })} /></Field>
              <Field label="Timing mentioned" hint="Confirm separately; this does not set a deadline."><Input value={item.deadline || ""} placeholder="Not stated" maxLength={200} disabled={locked || !item.included} onChange={(event) => update(item.id, { deadline: event.target.value })} /></Field>
            </div>}
            {item.quote ? <details className={styles.source}><summary>Source excerpt</summary><blockquote>{item.quote}</blockquote></details>
              : <p className={styles.note}>A question to clarify, not an extracted fact.</p>}
          </div>)}
        </div>;
      })}
      <label className={styles.confirm}><input type="checkbox" checked={reviewed} disabled={locked} onChange={(event) => setReviewed(event.target.checked)} />I have checked the selected suggestions against the original note and corrected them.</label>
      {tooLong && <p className={styles.error} role="alert">The original note and selection exceed 30,000 characters. Shorten or exclude suggestions to continue.</p>}
      <div className={styles.actions}>
        <Button type="button" variant="outline" disabled={locked} onClick={() => void dismiss()}>Discard preview</Button>
        <Button type="button" disabled={locked || !reviewed || !selected.length || tooLong || selected.some((item) => !item.text.trim())} onClick={() => void apply()}>{applying ? "Opening draft…" : "Add reviewed selection to draft"}</Button>
      </div>
      <p className={styles.note}>Selected text is appended below the original in your private draft. Choose Save entry in the editor to publish it.</p>
    </>}
  </section>;
}
