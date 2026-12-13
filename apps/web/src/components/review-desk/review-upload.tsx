"use client";

import { useCallback, useRef, useState } from "react";
import { api } from "@/lib/api";
import { ErrorNotice, message, Modal, useLeaveWarning, useResource } from "@/components/vault/vault-common";
import common from "@/components/vault/vault.module.css";

export function ReviewUpload({ caseId, onClose, onUploaded }: { caseId: string; onClose: () => void; onUploaded: () => void }) {
  const [file, setFile] = useState<File | null>(null), [mode, setMode] = useState("none"), [language, setLanguage] = useState("eng");
  const [ack, setAck] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState("");
  const [id, setId] = useState(() => crypto.randomUUID());
  const lock = useRef(false);
  const load = useCallback(() => api.reviewDeskPreparationStatus(), []);
  const status = useResource(load);
  useLeaveWarning(busy);
  const reset = () => { setId(crypto.randomUUID()); setAck(false); setNotice(""); };
  async function upload() {
    if (lock.current || !file || !ack) return;
    lock.current = true; setBusy(true); setError("");
    const body = new FormData(); body.append("file", file); body.append("upload_id", id); body.append("ocr", mode); body.append("language", language); body.append("acknowledge_matter_sharing", "true");
    try { const result = await api.uploadReviewDeskDocument(caseId, body); setNotice(result.notice); setFile(null); setAck(false); onUploaded(); }
    catch (err) { setError(message(err)); } finally { lock.current = false; setBusy(false); }
  }
  return <Modal title="Prepare a matter document locally" busy={busy} onClose={() => { if (!lock.current) onClose(); }}><div className={common.form}>
    <p className={common.notice}>This adds a document to the matter, where authorized matter members can access it. You will preview it separately before retaining a private review copy. Extraction and OCR stay on this server; no AI provider is called.</p>
    <ErrorNotice error={status.error} retry={status.reload} />
    <label className={common.field}>PDF, PNG, JPEG or UTF-8 text · up to 10 MB<input type="file" accept=".pdf,.png,.jpg,.jpeg,.txt" disabled={busy} onChange={(e) => { setFile(e.target.files?.[0] || null); reset(); }} /></label>
    <label className={common.field}>Extraction mode<select className={common.select} value={mode} disabled={busy} onChange={(e) => { setMode(e.target.value); reset(); }}><option value="none">Embedded PDF text / UTF-8 text</option><option value="missing" disabled={!status.data?.ocr_available}>OCR pages without text / images</option><option value="all" disabled={!status.data?.ocr_available}>OCR every page / images</option></select></label>
    {mode !== "none" && <label className={common.field}>OCR languages<select className={common.select} value={language} disabled={busy} onChange={(e) => { setLanguage(e.target.value); reset(); }}><option value="eng">English</option><option value="eng+hin" disabled={!status.data?.ocr_languages.includes("hin")}>English + Hindi</option><option value="eng+mar" disabled={!status.data?.ocr_languages.includes("mar")}>English + Marathi</option><option value="eng+hin+mar" disabled={!status.data?.ocr_languages.includes("hin") || !status.data?.ocr_languages.includes("mar")}>English + Hindi + Marathi</option></select></label>}
    <p className={common.muted}>Up to 50 PDF pages, with at most 10 OCR pages per upload. Local preparation may take two minutes. Embedded text can miss scanned content; choose all-page OCR for mixed pages. OCR can misread stamps, tables and handwriting. Inspect the result against the original.</p>
    {status.data && !status.data.ocr_available && <p className={common.notice}>Local OCR is unavailable on this server. Embedded PDF text and UTF-8 text preparation remain available.</p>}
    <label className={common.check}><input type="checkbox" disabled={busy} checked={ack} onChange={(e) => setAck(e.target.checked)} />I may add this file to the matter and share it with its authorized members.</label>
    <ErrorNotice error={error} />{notice && <p role="status">{notice} Close this panel and refresh available uploads to select it.</p>}
    {file && file.size > 10 * 1024 * 1024 && <p role="alert">File exceeds 10 MB.</p>}
    <button className={common.primary} disabled={busy || !file || !ack || file.size > 10 * 1024 * 1024 || !status.data || (mode !== "none" && !status.data.ocr_available)} onClick={() => void upload()}>{busy ? "Preparing locally…" : "Upload and prepare"}</button>
  </div></Modal>;
}
