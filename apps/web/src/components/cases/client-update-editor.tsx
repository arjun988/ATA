"use client";
import { useEffect, useRef, useState } from "react";
import type { ClientUpdateDraft, ClientUpdateLanguage } from "@ata/shared-types";
import { api } from "@/lib/api";
import { useClientUpdateDraft } from "@/hooks/use-client-update-draft";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useConfirm } from "@/components/ui/confirm-dialog";
import styles from "./matter-time.module.css";

const message = (err: unknown) => err instanceof Error ? err.message : "The action could not finish. Reopen the saved draft or retry.";
const languageLabel = { en: "English", hi: "Hindi", mr: "Marathi" };

export function ClientUpdateEditor({ caseId, initial, disabled, onSaved, onUnsaved, onFlush, onBusy, onClose, onReload, onDiscarded, onApproved }: {
  caseId: string; initial: ClientUpdateDraft; disabled: boolean; onSaved: () => void;
  onUnsaved: (value: boolean) => void; onFlush: (flush: (() => Promise<ClientUpdateDraft | null>) | null) => void;
  onBusy: (value: boolean) => void; onClose: () => void; onReload: () => void; onDiscarded: () => void; onApproved: () => void;
}) {
  const draft = useClientUpdateDraft(caseId, initial, onSaved);
  const confirm = useConfirm();
  const [action, setAction] = useState("");
  const [error, setError] = useState("");
  const [review, setReview] = useState<ClientUpdateDraft | null>(null);
  const [acknowledged, setAcknowledged] = useState(false);
  const actionLock = useRef(false);
  const generation = useRef<{ key: string; id: string } | null>(null);
  const locked = disabled || !!action || !!review;
  const source = draft.record.source;
  const suggestion = draft.record.suggestion;
  useEffect(() => { onUnsaved(draft.unsaved); return () => onUnsaved(false); }, [draft.unsaved, onUnsaved]);
  useEffect(() => { onFlush(draft.flush); return () => onFlush(null); }, [draft.flush, onFlush]);
  useEffect(() => { onBusy(!!action || !!review); return () => onBusy(false); }, [action, review, onBusy]);
  useEffect(() => {
    if (!draft.unsaved) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn); return () => window.removeEventListener("beforeunload", warn);
  }, [draft.unsaved]);
  async function run(name: string, work: () => Promise<void>) {
    if (actionLock.current) return;
    actionLock.current = true; setAction(name); setError("");
    try { await work(); } catch (err) { setError(message(err)); }
    finally { actionLock.current = false; setAction(""); }
  }
  async function saved() {
    const value = await draft.flush();
    if (!value) throw new Error("Save your edits successfully before continuing.");
    return value;
  }
  function generate() { void run("Generating a saved suggestion…", async () => {
    const value = await saved();
    const fresh = await api.clientUpdateDraft(caseId, value.id);
    if (fresh.version !== value.version) throw new Error("This draft changed in another tab. Reopen it before generating.");
    if (fresh.suggestion) { draft.accept(fresh); return; }
    if (!fresh.source_token) throw new Error("Start a draft from an approved debrief to use AI suggestions.");
    const key = JSON.stringify([fresh.version, fresh.source_token]);
    if (generation.current?.key !== key) generation.current = { key, id: crypto.randomUUID() };
    const result = await api.generateClientUpdate(caseId, value.id, fresh.version, fresh.source_token, generation.current.id);
    draft.accept(result); generation.current = null;
  }); }
  function resolve(choice: "apply" | "dismiss") { void run(choice === "apply" ? "Applying suggestion…" : "Dismissing suggestion…", async () => {
    if (choice === "apply" && (draft.form.subject.trim() || draft.form.body.trim()) && !(await confirm({ title: "Replace subject and email body?", description: "The saved suggestion will replace those fields. Recipient details stay as you entered them.", confirmLabel: "Use suggestion" }))) return;
    const value = await saved();
    draft.accept(await api.resolveClientUpdateSuggestion(caseId, value.id, value.version, choice));
  }); }
  function prepareApproval() { void run("Preparing review…", async () => {
    const value = await saved();
    const fresh = await api.clientUpdateDraft(caseId, value.id);
    if (fresh.suggestion) throw new Error("Apply or dismiss the saved suggestion before approval.");
    setAcknowledged(false); setReview(fresh);
  }); }
  function approve() { if (!review || !acknowledged) return; void run("Approving…", async () => {
    await api.approveClientUpdate(caseId, review.id, review.version, review.source_token); onApproved();
  }); }
  function discard() { void run("Discarding…", async () => {
    if (!(await confirm({ title: "Discard this private client update?", description: "This clears its text, recipient details, and saved suggestion. It does not change the diary or send a message.", confirmLabel: "Discard draft", destructive: true }))) return;
    if (await draft.discard()) onDiscarded();
  }); }
  const complete = !!draft.form.recipient_email.trim() && !!draft.form.subject.trim() && !!draft.form.body.trim();
  return <form noValidate onSubmit={(event) => { event.preventDefault(); if (!locked) void draft.flush(); }}>
    <div className={styles.editorHeading}><h3>Your client email draft</h3><span role="status">{action || (draft.status === "saved" ? "Private draft saved" : draft.status === "error" ? "Not synced" : "Saving…")}</span></div>
    <p className={styles.privacy}>Private to you until approval. Approval records your review; it does not send an email.</p>
    {draft.error && <div role="alert" className={styles.error}><p>{draft.error}</p><div className={styles.actions}>{!draft.conflicted && <Button type="button" variant="outline" size="sm" disabled={locked} onClick={() => void draft.flush()}>Retry save</Button>}<Button type="button" variant="outline" size="sm" disabled={locked} onClick={onReload}>Reopen saved draft</Button></div></div>}
    {error && <p role="alert" className={styles.error}>{error} If a request may have finished, reopen the saved draft or approval history before repeating it.</p>}
    <div className={styles.fields}>
      <Field label="Client name (optional)"><Input maxLength={200} disabled={locked} value={draft.form.recipient_name} onChange={(event) => draft.update({ recipient_name: event.target.value })} /></Field>
      <Field label="Recipient email" hint="Enter one address; no automatic recipient selection."><Input type="email" maxLength={320} disabled={locked} value={draft.form.recipient_email} onChange={(event) => draft.update({ recipient_email: event.target.value })} /></Field>
      <Field label="Draft language" hint="Used for new AI suggestions."><Select disabled={locked} value={draft.form.language} onChange={(event) => draft.update({ language: event.target.value as ClientUpdateLanguage })}>{Object.entries(languageLabel).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</Select></Field>
    </div>
    <Field label="Subject"><Input maxLength={250} disabled={locked} value={draft.form.subject} onChange={(event) => draft.update({ subject: event.target.value })} /></Field>
    <div className={styles.mailBody}><Field label="Email body" hint="Plain text. Add the greeting and signature you want; review internal strategy and confidential details before approval."><Textarea className={styles.narrative} rows={12} maxLength={20000} disabled={locked} value={draft.form.body} onChange={(event) => draft.update({ body: event.target.value })} /></Field></div>
    {source && <details className={styles.sourceSnapshot}><summary>Approved debrief · {source.title} · {!source.available ? "Source unavailable" : source.is_current_version ? "Current" : "Historical snapshot"}</summary><p>Published diary version {source.published_version}. The linked wording remains as originally selected.</p><blockquote>{source.text}</blockquote></details>}
    <div className={styles.editorFooter}><span>Saving does not share or send this draft.</span><span>{draft.form.body.length.toLocaleString()} / 20,000 characters</span></div>
    <div className={styles.actions}><Button type="button" variant="outline" disabled={locked || draft.conflicted} onClick={discard}>Discard</Button><Button type="button" variant="outline" disabled={locked} onClick={onClose}>Close</Button><Button type="submit" disabled={locked || draft.conflicted || draft.status === "saved"}>Save now</Button><Button type="button" variant="outline" disabled={locked || draft.conflicted || !source || !!suggestion} onClick={generate}>Suggest from debrief</Button><Button type="button" disabled={locked || draft.conflicted || !complete || !!suggestion} onClick={prepareApproval}>Review for approval</Button></div>
    {!source && <p className={styles.quiet}>You can write this update manually. To use AI suggestions, start a new draft from an approved debrief.</p>}
    {suggestion && <section className={styles.approvalReview} aria-label="Saved AI suggestion"><h3>Suggested wording · {languageLabel[suggestion.language]}</h3><p>Saved privately. Check every paragraph and its source excerpt; excerpts are provenance, not factual or confidentiality verification.</p><h4>{suggestion.subject}</h4>
      {suggestion.paragraphs.map((paragraph, index) => <div key={index}><blockquote>{paragraph.text}</blockquote><details><summary>Source excerpt</summary><blockquote>{paragraph.source_quote}</blockquote></details></div>)}
      {!!suggestion.reviewer_notes.length && <div className={styles.notice}><strong>For your review only</strong><ul>{suggestion.reviewer_notes.map((note, index) => <li key={index}>{note}</li>)}</ul></div>}
      <div className={styles.actions}><Button type="button" variant="outline" disabled={locked || draft.conflicted} onClick={() => resolve("dismiss")}>Dismiss suggestion</Button><Button type="button" disabled={locked || draft.conflicted} onClick={() => resolve("apply")}>Use subject and wording</Button></div>
    </section>}
    {review && <section className={styles.approvalReview} aria-label="Review client update approval"><h3>Review the exact update</h3><p>To: {review.recipient_name && `${review.recipient_name} · `}{review.recipient_email}</p><h4>{review.subject}</h4><blockquote>{review.body}</blockquote>
      {review.source && <p>Source: {review.source.title} · {!review.source.available ? "Unavailable; original snapshot retained" : review.source.is_current_version ? "Current when reviewed" : "Historical snapshot"}</p>}
      <label className={styles.acknowledgement}><input type="checkbox" checked={acknowledged} disabled={!!action} onChange={(event) => setAcknowledged(event.target.checked)} />I checked the recipient, facts, source status, and confidentiality. Approve this exact content for authorized matter readers. No email will be sent.</label>
      <div className={styles.actions}><Button type="button" variant="outline" disabled={!!action} onClick={() => { setReview(null); setAcknowledged(false); setError(""); }}>Back to draft</Button><Button type="button" disabled={!!action || !acknowledged} onClick={approve}>Approve · do not send</Button></div>
    </section>}
    <p className={styles.footnote}>Wait for “Private draft saved” before leaving. AI suggestions use only the linked approved debrief; manual editing remains available if AI is unavailable. Email delivery is not connected.</p>
  </form>;
}
