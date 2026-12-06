"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Search, FileText } from "lucide-react";
import type { VaultAnswer, VaultCollection, VaultSearchHit, VaultSearchResults, VaultSearchSource } from "@ata/shared-types";
import { api } from "@/lib/api";
import { ErrorNotice, message, Modal, useResource } from "./vault-common";
import styles from "./vault.module.css";

function availability(code: string) {
  if (code === "disabled") return "Semantic search is switched off. Keyword search is available.";
  if (code === "missing_key") return "Semantic search is not configured. Keyword search is available.";
  if (code === "no_compatible_index") return "No compatible semantic index was available in the searched documents. Keyword results are shown.";
  if (["not_requested", "ready"].includes(code)) return "";
  return "The semantic provider was unavailable. Keyword results are shown.";
}

export function VaultSearch({ collection, onClose, onOpenCollection }: {
  collection?: VaultCollection; onClose: () => void; onOpenCollection?: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [submitted, setSubmitted] = useState("");
  const [semantic, setSemantic] = useState(false);
  const [generate, setGenerate] = useState(false);
  const [answer, setAnswer] = useState<VaultAnswer | null>(null);
  const [results, setResults] = useState<VaultSearchResults | null>(null);
  const [source, setSource] = useState<(VaultSearchSource & { before: string; after: string }) | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const serial = useRef(0);
  const controller = useRef<AbortController | null>(null);
  const loadStatus = useCallback(() => api.vaultSearchStatus(), []);
  const status = useResource(loadStatus);
  useEffect(() => () => { serial.current += 1; controller.current?.abort(); }, []);
  const close = () => { serial.current += 1; controller.current?.abort(); onClose(); };
  async function submit(kind: "search" | "answer") {
    if (!query.trim() || busy) return;
    const id = ++serial.current;
    controller.current?.abort(); controller.current = new AbortController();
    setBusy(true); setError(""); setResults(null); setAnswer(null); setSubmitted(query.trim());
    const body = { query: query.trim(), collection_id: collection?.id, mode: semantic && status.data?.semantic_available ? "hybrid" as const : "keyword" as const };
    try {
      if (kind === "answer") {
        const value = await api.answerVault({ ...body, synthesis: generate && status.data?.generation_available ? "generated" : "extractive", acknowledge_provider: generate }, controller.current.signal);
        if (id === serial.current) { setAnswer(value); setResults({ ...value.coverage, items: value.sources }); }
      } else {
        const value = await api.searchVault(body, controller.current.signal);
        if (id === serial.current) setResults(value);
      }
    } catch (err) { if (id === serial.current) setError(message(err)); }
    finally { if (id === serial.current) setBusy(false); }
  }
  async function openSource(hit: VaultSearchHit) {
    const id = ++serial.current;
    controller.current?.abort(); controller.current = new AbortController();
    setBusy(true); setError(""); setSource(null);
    try {
      const value = await api.vaultSearchSource(hit.version_id, hit.start, hit.end, controller.current.signal);
      if (id === serial.current) setSource(value);
    } catch (err) {
      if (id === serial.current) { setResults(null); setAnswer(null); setError(`${message(err)} The publication may have changed or access may have been removed. Search again.`); }
    } finally { if (id === serial.current) setBusy(false); }
  }
  return <Modal title={collection ? `Search · ${collection.name}` : "Search Firm Vault"} onClose={close} wide>
    {source ? <>
      <button className={styles.textButton} onClick={() => { setSource(null); setResults(null); setAnswer(null); }}>Back to search</button>
      <div className={styles.panelHeader}><div><h2>{source.title}</h2><p className={styles.muted}>{source.collection_name} · {source.filename}</p><span className={styles.badge}>{source.reference}</span></div></div>
      <p className={styles.muted}>This excerpt was checked against the current publication and your current access. Surrounding text is shown for context.</p>
      <div className={styles.textPreview} tabIndex={0} aria-label="Source excerpt and surrounding text"><span>{source.before}</span><mark className={styles.excerptMark}>{source.excerpt}</mark><span>{source.after}</span></div>
      <p className={styles.status}>References identify character positions in the published text, not page numbers in the original file.</p>
      {onOpenCollection && <button className={styles.button} onClick={() => onOpenCollection(source.collection_id)}>View collection and full documents</button>}
    </> : <>
      <p className={styles.muted}>{collection ? "Search current publications in this collection." : "Search current publications in all collections you can access."} Private uploads, archived collections, withdrawn documents, and older versions are excluded.</p>
      <form className={`${styles.form} mt-4`} onSubmit={(event) => { event.preventDefault(); void submit("search"); }}>
        <label className={styles.field}>Words, clauses, or a question<input autoFocus type="search" className={styles.input} maxLength={500} required disabled={busy} value={query} onChange={(event) => { setQuery(event.target.value); setResults(null); setAnswer(null); }} placeholder="e.g. termination notice period" /></label>
        {status.data?.semantic_available ? <label className={styles.check}><input type="checkbox" checked={semantic} disabled={busy} onChange={(event) => { setSemantic(event.target.checked); setResults(null); setAnswer(null); }} />Include semantic matches. This sends your search query to the configured embedding provider; document indexing is managed separately.</label> : <p className={styles.muted}>{status.loading ? "Checking search availability…" : availability(status.data?.semantic_status || "disabled")}</p>}
        {status.data?.generation_available ? <label className={styles.check}><input type="checkbox" checked={generate} disabled={busy} onChange={(event) => { setGenerate(event.target.checked); setAnswer(null); setResults(null); }} />Use AI synthesis for answers. I agree to send this question and up to six permitted source excerpts to the configured AI provider.</label> : <p className={styles.muted}>Answers show quoted source passages. AI synthesis is not enabled.</p>}
        <ErrorNotice error={status.error} retry={status.reload} />
        <div className={styles.actions}><button className={styles.primary} disabled={busy || !query.trim()}><Search size={15} />{busy ? "Working…" : "Search published text"}</button><button type="button" className={styles.button} disabled={busy || !query.trim()} onClick={() => void submit("answer")}>Answer from sources</button></div>
      </form>
      <ErrorNotice error={error} />
      {busy && <p role="status" className={styles.status}>Retrieving permitted source text…</p>}
      {results && <section aria-label="Search results" aria-live="polite" className={styles.section}>
        <h3>Results for “{submitted}”</h3>
        <p className={styles.muted}>{results.mode === "hybrid" ? "Keyword and semantic search" : "Keyword search"} · {results.searched_documents} of {results.eligible_documents} accessible current documents searched{results.mode === "hybrid" ? ` · semantic coverage: ${results.semantic_documents} documents` : ""}.</p>
        {results.semantic_status !== "not_requested" && availability(results.semantic_status) && <p className={styles.notice}>{availability(results.semantic_status)}</p>}
        {results.partial && <p className={styles.notice}><strong>Partial search.</strong> Some accessible documents could not be searched within this request’s size limit or had unavailable text. Search a specific collection to narrow the scope. These results do not establish that other material is absent.</p>}
        {answer && <section className={styles.notice} aria-label="Source-backed answer"><h3>{answer.status === "generated" ? "AI interpretation — review the cited evidence" : "Relevant source passages"}</h3>
          {["insufficient_sources", "insufficient_evidence"].includes(answer.status) && <p>The retrieved material did not support an answer. This does not establish that an answer is absent from your other documents.</p>}
          {["generation_disabled", "provider_unavailable", "invalid_grounding"].includes(answer.status) && <p>AI synthesis was unavailable or did not pass citation checks. Only source quotations are shown.</p>}
          {answer.claims.map((claim, index) => <article className={styles.section} key={index}>{claim.text && <p>{claim.text}</p>}{claim.citations.map((citation, ci) => {
            const cited = answer.sources.find((item) => item.source_id === citation.source_id);
            return <div key={ci}><blockquote className={styles.searchExcerpt}>{citation.quote}</blockquote>{cited && <button className={styles.textButton} disabled={busy} onClick={() => void openSource({ ...cited, start: citation.start, end: citation.end })}>[{citation.source_id}] {cited.title} · v{cited.number} · Read evidence</button>}</div>;
          })}</article>)}<p className={styles.muted}>{answer.notice}</p></section>}
        {!results.items.length && <div className={styles.empty}><Search size={26} /><h3>No matches in the searched text</h3><p>Try names or exact wording from the document. Only published text you can access is included.</p></div>}
        {!answer && results.items.map((hit) => <article className={styles.searchHit} key={`${hit.version_id}:${hit.start}`}>
          <button className={styles.documentTitle} disabled={busy} onClick={() => void openSource(hit)}><FileText size={17} />{hit.title}</button>
          <p className={styles.muted}>{hit.collection_name} · {hit.reference} · {hit.match === "hybrid" ? "Keyword + semantic match" : `${hit.match} match`}</p>
          <p className={styles.searchExcerpt}>{hit.excerpt}</p><button className={styles.textButton} disabled={busy} onClick={() => void openSource(hit)}>Read source context</button>
        </article>)}
        {results.more_matches && <p className={styles.status}>More matches were found than can be displayed. Refine your query or search within a collection.</p>}
        <p className={styles.muted}>Up to two excerpts are shown per document. Matches are source excerpts, not a generated answer or confidence assessment. References use published text positions because original page locations are not reliably preserved.</p>
      </section>}
    </>}
  </Modal>;
}
