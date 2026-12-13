"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ReviewDeskSession, ReviewRunDetail, ReviewRunSummary } from "@ata/shared-types";
import { api } from "@/lib/api";
import { ErrorNotice, message, useResource } from "@/components/vault/vault-common";
import { RetainedReader } from "./review-sources";
import { ReviewSuggestion } from "./review-suggestion";
import common from "@/components/vault/vault.module.css";
import styles from "./review.module.css";

const active = (state: ReviewRunSummary["state"]) => state === "queued" || state === "running";
const toggle = (values: string[], id: string) => values.includes(id) ? values.filter((v) => v !== id) : [...values, id];
const errors: Record<string, string> = {
  access_lost: "Work stopped because the author's access is no longer sufficient.",
  review_archived: "Work stopped because the review was archived. Restore it before retrying.",
  pair_failures: "Some pairs could not be prepared. Completed results are retained.",
  incomplete_queue: "The saved queue is incomplete. Ask your administrator to check the installation.",
  source_or_scope_unavailable: "The saved source or question scope could not be read or matched.",
  generation_configuration_changed: "Generation is disabled or the configured model changed. Restore the matching configuration or start a new explicitly acknowledged run.",
  provider_unavailable: "The provider request failed or timed out. No answer was saved. An explicit retry may incur another provider charge.",
  provider_interrupted: "This request was interrupted or its processing lease expired. It was not sent again automatically; the provider may already have processed it.",
};

export function ReviewRuns({ saved, canEdit, canCancel }: { saved: ReviewDeskSession; canEdit: boolean; canCancel: boolean }) {
  const [sourceIds, setSourceIds] = useState<string[]>([]), [questionIds, setQuestionIds] = useState<string[]>([]);
  const [ack, setAck] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [selected, setSelected] = useState(""), [offset, setOffset] = useState(0);
  const [mode, setMode] = useState<"evidence" | "generated">("evidence"), [providerConsent, setProviderConsent] = useState("");
  const loadGeneration = useCallback(() => api.reviewDeskGenerationStatus(), []);
  const generation = useResource(loadGeneration);
  const attempt = useRef({ key: "", id: "" }), lock = useRef(false);
  const loadSources = useCallback(async () => {
    const pages = await Promise.all(Array.from({ length: Math.max(1, Math.ceil(saved.source_count / 30)) }, (_, i) => api.reviewDeskSources(saved.case_id, saved.id, i * 30, 30)));
    return pages.flatMap((page) => page.items).filter((s) => saved.source_ids.includes(s.id));
  }, [saved.case_id, saved.id, saved.source_count, saved.source_ids]);
  const sources = useResource(loadSources);
  const loadRuns = useCallback(() => api.reviewDeskRuns(saved.case_id, saved.id, offset), [saved.case_id, saved.id, offset]);
  const runs = useResource(loadRuns);
  const pairs = sourceIds.length * questionIds.length;
  const consentKey = JSON.stringify({ mode, sourceIds, questionIds, model: generation.data?.model });
  const providerReady = mode === "evidence" || (!!generation.data?.available && providerConsent === consentKey && !generation.loading && !generation.error);
  async function start() {
    if (lock.current || !canEdit || !ack || !pairs || pairs > 100 || !providerReady) return;
    lock.current = true; setBusy(true); setError("");
    const body = { version: saved.version, source_ids: sourceIds, question_ids: questionIds, acknowledge_scope: true, mode,
      acknowledge_provider: mode === "generated", provider_model: mode === "generated" ? generation.data!.model : "" };
    const key = JSON.stringify(body);
    if (attempt.current.key !== key) attempt.current = { key, id: crypto.randomUUID() };
    try {
      const run = await api.createReviewDeskRun(saved.case_id, saved.id, { ...body, id: attempt.current.id });
      setSelected(run.id); setOffset(0); setAck(false); setProviderConsent(""); runs.reload(); attempt.current = { key: "", id: "" };
    } catch (err) { setError(message(err)); }
    finally { lock.current = false; setBusy(false); }
  }
  return <section aria-label="Evidence runs">
    <div className={common.panelHeader}><div><h2>Evidence and answer runs</h2><p className={common.muted}>Choose a saved scope for local evidence matching or explicitly enabled answer suggestions.</p></div></div>
    <p className={common.notice}>A run uses the saved questions and retained documents at revision {saved.version}. Manual answers stay unchanged. Up to 20 documents, 20 questions and 100 pairs per run.</p>
    {!canEdit && <p className={common.muted}>Save question changes and restore an archived review before starting. Whole-matter editor access is required.</p>}
    <label className={common.field}>Run type<select className={common.select} value={mode} disabled={busy || !canEdit} onChange={(e) => { setMode(e.target.value as typeof mode); setAck(false); setProviderConsent(""); }}><option value="evidence">Local evidence candidates</option><option value="generated">Generated answer suggestions</option></select></label>
    {mode === "generated" && <div className={common.notice}>
      <ErrorNotice error={generation.error} retry={generation.reload} />
      <p>{generation.loading ? "Checking generation availability…" : generation.data?.available ? `Configured model: ${generation.data.model}` : "Generation is disabled or the model's provider key is unavailable. Local evidence runs remain available."}</p>
      <p>{generation.data?.notice}</p><button className={common.textButton} disabled={busy || generation.loading} onClick={() => { setProviderConsent(""); generation.reload(); }}>Refresh availability</button>
      <label className={common.check}><input type="checkbox" checked={providerConsent === consentKey} disabled={busy || !canEdit || !generation.data?.available || !pairs || generation.loading} onChange={(e) => setProviderConsent(e.target.checked ? consentKey : "")} />I authorize sending this selected question/source scope to {generation.data?.model || "the displayed model"}. Provider charges and terms may apply.</label>
    </div>}
    <ErrorNotice error={sources.error} retry={sources.reload} />
    {sources.loading && <p role="status">Loading saved documents…</p>}
    <div className={styles.runScope}>
      <fieldset disabled={busy || !canEdit || sources.loading || !!sources.error}><legend>Documents · {sourceIds.length} selected</legend><div className={styles.scopeOptions}>
        {sources.data?.map((s) => <label key={s.id} className={common.check}><input type="checkbox" checked={sourceIds.includes(s.id)} disabled={!sourceIds.includes(s.id) && sourceIds.length >= 20} onChange={() => { setSourceIds(toggle(sourceIds, s.id)); setAck(false); }} /><span>{s.filename}</span></label>)}
        {sources.data?.length === 0 && <p className={common.muted}>Retain documents in the Documents tab first.</p>}
      </div></fieldset>
      <fieldset disabled={busy || !canEdit}><legend>Questions · {questionIds.length} selected</legend><div className={styles.scopeOptions}>
        {saved.content.questions.map((q) => <label key={q.id} className={common.check}><input type="checkbox" checked={questionIds.includes(q.id)} onChange={() => { setQuestionIds(toggle(questionIds, q.id)); setAck(false); }} /><span><strong>{q.label}</strong><small>{q.prompt}</small></span></label>)}
        {!saved.content.questions.length && <p className={common.muted}>Save at least one question first.</p>}
      </div></fieldset>
    </div>
    <div className={styles.runConfirm}><p>{pairs} document/question pairs{pairs > 100 ? " · Reduce your selection to 100 or fewer." : ""}</p>
      <label className={common.check}><input type="checkbox" checked={ack} disabled={busy || !canEdit || !pairs || pairs > 100} onChange={(e) => setAck(e.target.checked)} />I confirm this saved document/question selection.</label>
      <ErrorNotice error={error} /><button className={common.primary} disabled={busy || !canEdit || !ack || !pairs || pairs > 100 || sources.loading || !!sources.error || !providerReady} onClick={() => void start()}>{busy ? "Starting…" : mode === "generated" ? "Start answer run" : "Start evidence run"}</button>
    </div>
    <div className={common.panelHeader}><h3>Saved runs</h3><button className={common.textButton} disabled={busy || runs.loading} onClick={runs.reload}>Refresh runs</button></div>
    <ErrorNotice error={runs.error} retry={runs.reload} />{runs.loading && <p role="status">Loading runs…</p>}
    {!runs.loading && runs.data?.items.length === 0 && <p className={common.muted}>No runs on this page.</p>}
    <div className={styles.runList}>{runs.data?.items.map((run) => <button className={styles.sourceButton} key={run.id} aria-pressed={selected === run.id} disabled={busy} onClick={() => setSelected(run.id)}><strong>{run.mode === "generated" ? "Answers" : "Evidence"} · {run.state} · {run.done}/{run.total} pairs</strong><small>Revision {run.review_version} · {new Date(run.created_at).toLocaleString()}{run.retry_of_id ? " · Retry" : ""}</small></button>)}</div>
    <div className={common.pagination}><span>Page {Math.floor(offset / 20) + 1}</span><button className={common.textButton} disabled={busy || runs.loading || !offset} onClick={() => setOffset(offset - 20)}>Previous</button><button className={common.textButton} disabled={busy || runs.loading || !runs.data?.has_more} onClick={() => setOffset(offset + 20)}>Next</button></div>
    {selected && <RunViewer key={selected} saved={saved} jobId={selected} canEdit={canEdit} canCancel={canCancel} onChanged={runs.reload} onSelect={(id) => { setSelected(id); setOffset(0); runs.reload(); }} />}
  </section>;
}

function RunViewer({ saved, jobId, canEdit, canCancel, onChanged, onSelect }: {
  saved: ReviewDeskSession; jobId: string; canEdit: boolean; canCancel: boolean; onChanged: () => void; onSelect: (id: string) => void;
}) {
  const [offset, setOffset] = useState(0), [tick, setTick] = useState(0);
  const [data, setData] = useState<ReviewRunDetail | null>(null), [error, setError] = useState("");
  const [busy, setBusy] = useState(false), [actionError, setActionError] = useState(""), [reader, setReader] = useState("");
  const lock = useRef(false), retryId = useRef("");
  const editing = useRef(false);
  useEffect(() => {
    let live = true; let timer: ReturnType<typeof setTimeout> | undefined;
    setData(null); setError(""); setReader("");
    async function poll(first = false) {
      if (!live) return;
      if ((!first && document.hidden) || editing.current) { timer = setTimeout(() => void poll(), 3000); return; }
      try {
        const value = await api.reviewDeskRun(saved.case_id, saved.id, jobId, offset);
        if (!live) return;
        if (editing.current) { timer = setTimeout(() => void poll(), 3000); return; }
        setData(value); setError("");
        if (active(value.state)) timer = setTimeout(() => void poll(), 3000);
        else onChanged();
      } catch (err) { if (live) { if (editing.current) { timer = setTimeout(() => void poll(), 3000); return; } setData(null); setReader(""); setError(message(err)); } }
    }
    void poll(true);
    return () => { live = false; if (timer) clearTimeout(timer); };
  }, [saved.case_id, saved.id, jobId, offset, tick, onChanged]);
  async function act(retry: boolean) {
    if (lock.current || (retry ? !canEdit : !canCancel)) return;
    const providerNotice = data?.mode === "generated" ? ` This authorizes sending the original selected questions and bounded source text again to ${data.scope.model}. A prior call may already have been charged.` : "";
    if (!window.confirm(retry ? "Retry only unfinished or failed pairs using this run’s original saved documents and questions? This creates a new run even if the current review has changed." + providerNotice : "Cancel remaining pairs? Already prepared results will be kept. Any text already sent to a provider cannot be recalled; late results will be discarded.")) return;
    lock.current = true; setBusy(true); setActionError("");
    try {
      if (retry) {
        if (!retryId.current) retryId.current = crypto.randomUUID();
        const next = await api.retryReviewDeskRun(saved.case_id, saved.id, jobId, { id: retryId.current, acknowledge_scope: true,
          acknowledge_provider: data?.mode === "generated", provider_model: data?.mode === "generated" ? data.scope.model : "" });
        onSelect(next.id);
      } else { await api.cancelReviewDeskRun(saved.case_id, saved.id, jobId); setTick((n) => n + 1); onChanged(); }
    } catch (err) { setActionError(message(err)); }
    finally { lock.current = false; setBusy(false); }
  }
  return <section className={styles.runDetail} aria-label="Selected evidence run">
    <ErrorNotice error={error} retry={() => setTick((n) => n + 1)} />
    {!data && !error && <p role="status">Loading run details…</p>}
    {data && <>
      <div className={common.panelHeader}><h3>{data.mode === "generated" ? "Answer suggestions" : "Evidence run"} · {data.state}</h3><span className={common.badge}>Saved revision {data.review_version}</span></div>
      {data.scope.model && <p className={common.muted}>Captured model: {data.scope.model}</p>}
      <p className={common.muted}>{data.notice}</p>
      {data.scope_changed && <p className={common.notice}>The review has changed since this run. These results refer to its original saved scope.</p>}
      <details className={styles.runManifest}><summary>Original scope · {data.scope.sources.length} documents · {data.scope.questions.length} questions{data.retry_of_id ? " · unfinished pairs only" : ""}</summary>
        <p>Documents: {data.scope.sources.map((s) => s.filename).join("; ")}</p>
        <ul>{data.scope.questions.map((q) => <li key={q.id}><strong>{q.label}:</strong> {q.prompt}</li>)}</ul>
      </details>
      <div className={styles.runProgress}><progress max={data.total} value={data.done} aria-label="Evidence preparation progress" /><span role="status">{data.done} of {data.total} processed · {data.failed} failed</span></div>
      {data.state === "queued" && <p className={common.muted}>Waiting for the local review worker. You can close this review and return later.</p>}
      {data.error_code && <p className={common.notice}>{errors[data.error_code] || "Preparation stopped. Review the saved run before retrying."}</p>}
      {data.retry_of_id && <button className={common.textButton} disabled={busy} onClick={() => onSelect(data.retry_of_id!)}>View original run</button>}
      <ErrorNotice error={actionError} />
      <div className={common.actions}>
        {active(data.state) && <button className={common.button} disabled={busy || !canCancel} onClick={() => void act(false)}>Cancel remaining work</button>}
        {["failed", "blocked", "cancelled"].includes(data.state) && data.done - data.failed < data.total && <button className={common.button} disabled={busy || !canEdit} onClick={() => void act(true)}>Retry unfinished pairs</button>}
        <button className={common.textButton} disabled={busy} onClick={() => setTick((n) => n + 1)}>Refresh details</button>
      </div>
      <div className={styles.runItems}>{data.items.map((item) => {
        const source = data.scope.sources.find((s) => s.id === item.source_id), question = data.scope.questions.find((q) => q.id === item.question_id);
        return <article key={item.id} className={styles.runItem}>
          <h4>{source?.filename || "Saved document"} · {question?.label || "Saved question"}</h4><p className={common.muted}>{question?.prompt}</p>
          {item.state === "queued" && <p>{active(data.state) ? "Waiting" : "Not processed in this run"}</p>}
          {item.state === "processing" && <p>{active(data.state) ? "Preparing suggestion…" : "Interrupted; no result published for this pair"}</p>}
          {item.error_code && <p className={common.notice}>{errors[item.error_code] || "Unable to prepare this pair."}</p>}
          {item.result?.kind === "generated" && <ReviewSuggestion saved={saved} jobId={jobId} item={item} result={item.result} canEdit={canEdit} onSaved={() => setTick((n) => n + 1)} onEditing={(value) => { editing.current = value; }} />}
          {item.result && item.result.kind !== "generated" && <><p>{item.result.status === "keyword_candidates" ? "Keyword candidates — inspect before using" : "No keyword matches — this is not a finding that information is absent"}</p>
            <p className={common.muted}>Search terms: {item.result.tokens.join(", ") || "No usable terms; inspect the document manually."}</p>
            {item.result.needs_review_pages.length > 0 && <p className={common.notice}>Extraction needs review on physical pages {item.result.needs_review_pages.join(", ")}. Evidence may be missing.</p>}
            {item.result.citations.map((citation) => <figure className={styles.runExcerpt} key={citation.start}><blockquote>{citation.quote}</blockquote><figcaption>Extracted characters {citation.start}–{citation.end} (zero-based, end excluded) · {citation.pages?.length ? `Physical pages ${citation.pages.join(", ")}` : "No page location available"}</figcaption></figure>)}
          </>}
          <button className={common.textButton} onClick={() => setReader(reader === item.source_id ? "" : item.source_id)}>{reader === item.source_id ? "Close source reader" : "Read retained source"}</button>
        </article>;
      })}</div>
      <div className={common.pagination}><span>Pairs {offset + 1}–{Math.min(offset + 10, data.total)} of {data.total}</span><button className={common.textButton} disabled={busy || !offset} onClick={() => setOffset(offset - 10)}>Previous pairs</button><button className={common.textButton} disabled={busy || !data.has_more} onClick={() => setOffset(offset + 10)}>Next pairs</button></div>
      {reader && <RetainedReader key={reader} caseId={saved.case_id} reviewId={saved.id} sourceId={reader} />}
    </>}
  </section>;
}
