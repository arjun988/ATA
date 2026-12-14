"use client";

import { useCallback, useState } from "react";
import { Download, FileSpreadsheet } from "lucide-react";
import type { ReviewDeskSession, ReviewExportPreview, ReviewExportScope } from "@ata/shared-types";
import { api } from "@/lib/api";
import { ErrorNotice, message, useResource } from "@/components/vault/vault-common";
import common from "@/components/vault/vault.module.css";
import styles from "./review.module.css";

export function ReviewExport({ saved, busy, setBusy }: {
  saved: ReviewDeskSession; busy: boolean; setBusy: (value: boolean) => void;
}) {
  const [scope, setScope] = useState<ReviewExportScope>({ version: saved.version, grid: true, chronology: true, generated_run_id: null });
  const [offset, setOffset] = useState(0);
  const [preview, setPreview] = useState<ReviewExportPreview | null>(null);
  const [ack, setAck] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState("");
  const load = useCallback(() => api.reviewDeskRuns(saved.case_id, saved.id, offset), [saved.case_id, saved.id, offset]);
  const runs = useResource(load);
  const eligible = runs.data?.items.filter((r) => r.mode === "generated" && !["queued", "running"].includes(r.state)) ?? [];
  function change(patch: Partial<ReviewExportScope>) {
    setScope({ ...scope, ...patch }); setPreview(null); setAck(false); setError(""); setNotice("");
  }
  function page(next: number) {
    change({ generated_run_id: null }); setOffset(next);
  }
  async function prepare(download: boolean) {
    if (busy) return;
    setBusy(true); setError(""); setNotice(""); setAck(false);
    try {
      if (!download) {
        setPreview(await api.previewReviewExport(saved.case_id, saved.id, scope));
      } else if (preview && ack) {
        const file = await api.reviewWorkingCopy(saved.case_id, saved.id, { ...scope, token: preview.token, acknowledge_review: true });
        const url = URL.createObjectURL(file);
        const link = document.createElement("a");
        link.href = url; link.download = `review-${saved.id}-v${saved.version}.xlsx`;
        document.body.append(link); link.click(); link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 30000);
        setNotice("Download requested. Keep this copy in a secure location.");
        setPreview(null);
      }
    } catch (err) { setError(message(err)); setPreview(null); }
    finally { setBusy(false); }
  }
  return <section className={common.form} aria-label="Export working copy">
    <div className={styles.questionHead}><h3>Private working copy</h3><span className={common.badge}>Excel · .xlsx</span></div>
    <p className={common.muted}>Choose saved records for one workbook. It includes relevant document names, exact excerpts and reviewer notes. The brief, full documents and earlier revisions stay out.</p>
    <div className={styles.question}>
      <label className={common.check}><input type="checkbox" checked={scope.grid} disabled={busy} onChange={(e) => change({ grid: e.target.checked })} />
        <span>Manual answer grid<small>Current questions, answers and unanswered cells across all retained documents</small></span></label>
      <label className={common.check}><input type="checkbox" checked={scope.chronology} disabled={busy} onChange={(e) => change({ chronology: e.target.checked })} />
        <span>Confirmed evidence and chronology<small>Includes confirmed gaps and discrepancies. Candidates and dismissed records stay out.</small></span></label>
      <label className={common.field}>Generated suggestions and decisions · optional
        <select className={common.select} value={scope.generated_run_id ?? ""} disabled={busy || runs.loading || !eligible.length}
          onChange={(e) => change({ generated_run_id: e.target.value || null })}>
          <option value="">Exclude generated runs</option>
          {eligible.map((r) => <option key={r.id} value={r.id}>{new Date(r.created_at).toLocaleString()} · v{r.review_version} · {r.state} · {r.total} pairs · {r.id.slice(0, 8)}</option>)}
        </select>
      </label>
      <ErrorNotice error={runs.error} />
      <p className={common.muted}>{runs.loading ? "Loading runs…" : eligible.length ? "Suggestions and latest decisions appear separately. Conflicting answers remain separate." : "No finished generated runs on this page."}</p>
      {(offset > 0 || runs.data?.has_more) && <div className={common.actions}>
        <button className={common.button} disabled={busy || runs.loading || !offset} onClick={() => page(offset - 20)}>Newer runs</button>
        <button className={common.button} disabled={busy || runs.loading || !runs.data?.has_more} onClick={() => page(offset + 20)}>Older runs</button>
      </div>}
      <div className={common.actions}><button className={common.button} disabled={busy || !(scope.grid || scope.chronology || scope.generated_run_id)} onClick={() => void prepare(false)}>
        <FileSpreadsheet size={16} />Preview workbook</button></div>
    </div>
    <ErrorNotice error={error} />
    {preview && <div className={styles.question}>
      <h3>Revision {saved.version} · {preview.documents} documents</h3>
      <div className={styles.metrics} aria-live="polite">
        {scope.grid && <span className={common.badge}>{preview.manual} manual entries · {preview.unanswered} unanswered</span>}
        {scope.chronology && <span className={common.badge}>{preview.confirmed} confirmed · {preview.events} events</span>}
        {scope.generated_run_id && <span className={common.badge}>{preview.generated_pairs} generated pairs · {preview.decisions} decisions</span>}
      </div>
      <p className={common.muted}>Check before use · {preview.changed_questions} answers with changed questions · {preview.changed_links} records with changed links · {preview.incomplete_pairs} incomplete or unverified pairs · {preview.pages_to_check} pages to check · {preview.unpaged} documents without page mapping</p>
      <label className={common.check}><input type="checkbox" checked={ack} disabled={busy} onChange={(e) => setAck(e.target.checked)} />
        I reviewed this selection and will keep the unencrypted download private.</label>
      <div className={common.actions}><button className={common.primary} disabled={!ack || busy} onClick={() => void prepare(true)}><Download size={16} />Download workbook</button></div>
    </div>}
    <p role="status">{busy ? "Preparing working copy…" : notice}</p>
  </section>;
}
