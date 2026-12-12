"use client";

import { useCallback, useRef, useState } from "react";
import type { StudioCodeCandidate, StudioDraft, StudioReview, StudioSuggestion, StudioTextReview, VaultSearchResults, VaultSearchSource } from "@ata/shared-types";
import { api } from "@/lib/api";
import { ErrorNotice, message, useResource } from "@/components/vault/vault-common";
import styles from "@/components/vault/vault.module.css";
import studio from "./studio.module.css";

type SourceContext = VaultSearchSource & { before: string; after: string };
const sourceKey = (s: VaultSearchSource) => `${s.version_id}:${s.start}:${s.end}`;

function Findings({ review, openSource, disabled }: {
  review: StudioTextReview; openSource: (id: string) => void; disabled: boolean;
}) {
  return <div className={studio.reviewFindings}>
    <p className={styles.muted}>{review.notice}</p>
    {review.partial && <p className={styles.notice}>Partial report: only the first 80 detected references and 40 quotations are shown.</p>}
    {!review.anchors.length && !review.quotations.length && <p className={styles.notice}>No references or quotations were detected by the limited local parser. Review the full wording manually.</p>}
    {[...review.anchors.map((item) => ({ ...item, kind: "Reference" })), ...review.quotations.map((item) => ({ ...item, kind: "Quotation" }))].map((item, index) => <article className={studio.reviewCard} key={index}>
      <div className={studio.meta}><span className={styles.badge}>{item.kind}</span><span className={styles.badge}>{item.status === "text_match" ? "Exact text found · legal meaning unverified" : "Unverified · no exact text match"}</span></div>
      <p className={styles.description}>{item.text}</p>
      {item.source_ids.map((id) => <button type="button" className={styles.textButton} disabled={disabled} key={id} onClick={() => openSource(id)}>{id} · Read current source context</button>)}
    </article>)}
  </div>;
}

export function StudioAssistance({ draft, disabled, onBusy, onApply }: {
  draft: StudioDraft; disabled: boolean; onBusy: (value: boolean) => void;
  onApply: (version: number, expected: string, wording: string) => boolean;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<VaultSearchResults | null>(null);
  const [selected, setSelected] = useState<VaultSearchSource[]>([]);
  const [source, setSource] = useState<SourceContext | null>(null);
  const [report, setReport] = useState<StudioReview | null>(null);
  const [suggestion, setSuggestion] = useState<StudioSuggestion | null>(null);
  const [consent, setConsent] = useState(false), [applyAck, setApplyAck] = useState(false);
  const [mappingAck, setMappingAck] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const lock = useRef(false);
  const loadStatus = useCallback(() => api.studioAssistanceStatus(), []);
  const status = useResource(loadStatus);
  const blocked = busy || disabled;
  const refs = selected.map(({ version_id, start, end }) => ({ version_id, start, end }));
  const body = { version: draft.version, sources: refs };
  function invalidate() { setReport(null); setSuggestion(null); setApplyAck(false); setMappingAck(false); setConsent(false); setSource(null); }
  async function run(action: () => Promise<void>) {
    if (lock.current || disabled) return;
    lock.current = true; setBusy(true); onBusy(true); setError("");
    try { await action(); }
    catch (err) {
      setError(`${message(err)} Your draft has not been changed by this request.`);
      setReport(null); setSuggestion(null); setSource(null); setResults(null); setApplyAck(false); setMappingAck(false);
    } finally { lock.current = false; setBusy(false); onBusy(false); }
  }
  async function openSource(item: VaultSearchSource) {
    await run(async () => { setSource(null); setSource(await api.vaultSearchSource(item.version_id, item.start, item.end)); });
  }
  function sourceById(id: string, values: StudioReview | StudioSuggestion) {
    const item = values.sources.find((s) => s.source_id === id);
    if (item) void openSource(item);
  }
  async function useSuggestion() {
    if (!suggestion || !applyAck) return;
    const proposed = suggestion;
    if (!window.confirm("Replace the editor wording with this unverified suggestion? Autosave will pause. Review and save explicitly to keep it.")) return;
    await run(async () => {
      await api.reviewStudioDraft(draft.case_id, draft.id, body); // Recheck version, access and selected publications before use.
      if (!onApply(proposed.version, draft.content.body_markdown, proposed.suggestion.body_markdown)) throw new Error("Editor wording changed. Save or reload and request a new suggestion.");
      invalidate();
    });
  }
  async function useMapping(candidate: StudioCodeCandidate) {
    if (!mappingAck || !report) return;
    if (!window.confirm(`Replace this one occurrence of ${candidate.text} with ${candidate.new_ref}? This is an unverified catalog candidate, not a determination of applicable law.`)) return;
    await run(async () => {
      const fresh = await api.reviewStudioDraft(draft.case_id, draft.id, body);
      if (!fresh.mappings.some((m) => m.start === candidate.start && m.end === candidate.end && m.text === candidate.text && m.new_ref === candidate.new_ref)) throw new Error("This mapping candidate changed. Review again.");
      // Server offsets count Unicode code points, not JavaScript UTF-16 units.
      const chars = Array.from(draft.content.body_markdown);
      if (chars.slice(candidate.start, candidate.end).join("") !== candidate.text) throw new Error("Reference position changed. Review again.");
      const wording = [...chars.slice(0, candidate.start), candidate.new_ref, ...chars.slice(candidate.end)].join("");
      if (!onApply(draft.version, draft.content.body_markdown, wording)) throw new Error("Editor wording changed. Save or reload before reviewing again.");
      invalidate();
    });
  }
  return <section className={styles.section} aria-label="Assisted drafting and citation review">
    <div className={studio.reviewHeader}><div><p className={styles.eyebrow}>Review before you apply</p><h3>Drafting assistance</h3></div><span className={styles.badge}>Saved revision {draft.version}</span></div>
    <p className={styles.muted}>Choose source excerpts deliberately. Local review checks the saved wording without AI. Suggestions use your saved draft, instructions, retained template and selected excerpts only. Results are temporary until you apply wording and save; they are not filing approval.</p>
    {disabled && <p className={styles.notice}>Save pending edits and insert or discard dictation first. Finish any comparison or other operation before requesting or applying assistance.</p>}
    <details className={studio.reviewCard} open={selected.length > 0 || undefined}><summary>Choose Vault evidence ({selected.length}/6)</summary>
      <p className={styles.muted}>Keyword search of current publications you can read. This search does not send your query to an AI provider. Private uploads and older or withdrawn publications are excluded.</p>
      <label className={styles.field}>Search published text<input type="search" className={styles.input} maxLength={500} disabled={blocked} value={query} onChange={(e) => { setQuery(e.target.value); setResults(null); }} /></label>
      <button type="button" className={`${styles.button} mt-3`} disabled={blocked || !query.trim()} onClick={() => void run(async () => { setResults(null); setResults(await api.searchVault({ query: query.trim(), mode: "keyword", limit: 8 })); })}>Find source excerpts</button>
      {results && <div className={studio.reviewFindings}><p className={styles.muted}>{results.searched_documents} of {results.eligible_documents} accessible documents searched. {results.partial ? "Partial coverage; some documents were not searched." : "Search remains bounded."} {results.more_matches ? "More matches exist; refine the query." : ""}</p>
        {!results.items.length && <p>No matches in the searched text. Try different wording.</p>}
        {results.items.map((hit) => <article className={studio.reviewCard} key={sourceKey(hit)}><strong>{hit.title}</strong><p className={styles.muted}>{hit.collection_name} · {hit.reference}</p><p className={styles.searchExcerpt}>{hit.excerpt}</p><div className={styles.actions}>
          <button type="button" className={styles.textButton} disabled={blocked} onClick={() => void openSource(hit)}>Read context</button>
          <button type="button" className={styles.button} disabled={blocked || selected.length >= 6 || selected.some((s) => sourceKey(s) === sourceKey(hit))} onClick={() => { invalidate(); setSelected((old) => [...old, hit]); }}>Select excerpt</button></div></article>)}
      </div>}
      {selected.map((item, index) => <article className={studio.reviewCard} key={sourceKey(item)}><strong>S{index + 1} · {item.title}</strong><p className={styles.muted}>{item.reference}</p><p className={styles.searchExcerpt}>{item.excerpt}</p><div className={styles.actions}><button type="button" className={styles.textButton} disabled={blocked} onClick={() => void openSource(item)}>Read current context</button><button type="button" className={styles.textButton} disabled={blocked} onClick={() => { invalidate(); setSelected((old) => old.filter((s) => sourceKey(s) !== sourceKey(item))); }}>Remove excerpt</button></div></article>)}
    </details>
    {source && <section className={styles.notice} aria-label="Selected source context"><h4>{source.title}</h4><p className={styles.muted}>{source.reference} · published-text positions, not original PDF pages. Access was checked when opened.</p><div className={styles.textPreview} tabIndex={0}>{source.before}<mark className={styles.excerptMark}>{source.excerpt}</mark>{source.after}</div><button type="button" className={styles.textButton} disabled={blocked} onClick={() => setSource(null)}>Close source context</button></section>}
    <div className={`${styles.actions} mt-4`}><button type="button" className={styles.primary} disabled={blocked} onClick={() => void run(async () => { setReport(null); setMappingAck(false); setReport(await api.reviewStudioDraft(draft.case_id, draft.id, body)); })}>Review citations & code references</button></div>
    <ErrorNotice error={status.error} retry={status.reload} />
    <p className={styles.muted}>{status.loading ? "Checking AI availability…" : status.data?.generation_available ? "AI suggestions are configured. Nothing is sent until you consent and request a suggestion." : "AI suggestions are switched off or unavailable. Local review and manual drafting remain available."}</p>
    {status.data?.generation_available && <><label className={styles.check}><input type="checkbox" checked={consent} disabled={blocked} onChange={(e) => setConsent(e.target.checked)} />I agree to send saved revision {draft.version}, including private instructions, the retained template wording/style, and {selected.length} selected excerpt(s), to the configured AI provider.</label><button type="button" className={`${styles.button} mt-3`} disabled={blocked || !consent} onClick={() => void run(async () => { setSuggestion(null); setApplyAck(false); setConsent(false); setSuggestion(await api.suggestStudioDraft(draft.case_id, draft.id, { ...body, acknowledge_provider: true })); })}>Request a draft suggestion</button></>}
    <ErrorNotice error={error} />{busy && <p role="status">Working with the selected saved revision…</p>}
    {report && <section className={studio.reviewCard} aria-label="Saved draft review"><h3>Saved wording review</h3><Findings review={report} disabled={blocked} openSource={(id) => sourceById(id, report)} />
      <h4>Old-to-new code candidates</h4><p className={styles.muted}>Limited bundled catalog, not live legal research. A candidate may be broader or narrower than the old provision. Check the official text, relevant dates, amendments and transitional rules. No automatic replacements.</p>
      {!report.mappings.length ? <p>No catalog candidates were found. This does not establish that every reference is current.</p> : <><label className={styles.check}><input type="checkbox" checked={mappingAck} disabled={blocked} onChange={(e) => setMappingAck(e.target.checked)} />I independently reviewed the candidate and its applicability before choosing a replacement.</label>{report.mappings.map((candidate, index) => <article className={studio.reviewCard} key={`${candidate.start}:${index}`}><strong>{candidate.text} → {candidate.new_ref}</strong><p className={styles.muted}>{candidate.notes} · unverified catalog candidate</p><a className={styles.textButton} href="https://www.indiacode.nic.in/" target="_blank" rel="noopener noreferrer">Open India Code for manual lookup</a><p className={styles.muted}>This portal link does not verify the candidate or resolve to its provision.</p><button type="button" className={styles.button} disabled={blocked || !mappingAck} onClick={() => void useMapping(candidate)}>Use for this occurrence in editor</button></article>)}</>}
    </section>}
    {suggestion && <section className={studio.reviewCard} aria-label="Unapplied AI suggestion"><h3>Proposed wording · not applied</h3><p className={styles.notice}>{suggestion.notice}</p>
      <div className={studio.comparison}><div><h4>Saved wording</h4><div className={styles.textPreview}>{draft.content.body_markdown || "No saved wording"}</div></div><div><h4>Suggestion</h4><div className={styles.textPreview}>{suggestion.suggestion.body_markdown}</div></div></div>
      {suggestion.suggestion.notes.length > 0 && <><h4>Review items from the provider</h4><ul className={studio.reviewNotes}>{suggestion.suggestion.notes.map((note, i) => <li key={i}>{note}</li>)}</ul></>}
      {suggestion.suggestion.evidence.map((item, i) => <article key={i} className={studio.reviewCard}><blockquote className={styles.searchExcerpt}>{item.quote}</blockquote><button type="button" className={styles.textButton} disabled={blocked} onClick={() => sourceById(item.source_id, suggestion)}>{item.source_id} · Read evidence</button></article>)}
      <details><summary>Local checks on proposed wording</summary><Findings review={suggestion.review} disabled={blocked} openSource={(id) => sourceById(id, suggestion)} /></details>
      <label className={`${styles.check} mt-3`}><input type="checkbox" checked={applyAck} disabled={blocked} onChange={(e) => setApplyAck(e.target.checked)} />I reviewed the proposed wording, missing facts and references. I want to replace my editor wording for further review, with autosave paused.</label>
      <div className={`${styles.actions} mt-3`}><button type="button" className={styles.primary} disabled={blocked || !applyAck} onClick={() => void useSuggestion()}>Use suggestion in editor</button><button type="button" className={styles.textButton} disabled={blocked} onClick={() => { setSuggestion(null); setApplyAck(false); }}>Discard suggestion</button></div>
    </section>}
  </section>;
}
