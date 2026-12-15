"use client";

import { useCallback, useRef, useState } from "react";
import type {
  HearingManual, HearingPassage, HearingPreview, HearingReference, HearingReferenceCreate, HearingSession, HearingSourceOrigin,
} from "@ata/shared-types";
import { api } from "@/lib/api";
import { ErrorNotice, message, Modal, useLeaveWarning, useResource } from "@/components/vault/vault-common";
import common from "@/components/vault/vault.module.css";
import styles from "./hearing.module.css";

type Pick = { source: HearingReferenceCreate["source"]; quote: string; title: string; location: string };
type Mode = HearingSourceOrigin | "manual";

function selectText(preview: HearingPreview, from: number, to: number): Pick {
  // Textareas use UTF-16 and normalize line endings. The API counts original Unicode code points.
  const text = preview.text;
  function boundary(offset: number) {
    let i = 0;
    for (let n = 0; n < offset && i < text.length; n++, i++) {
      if (text[i] === "\r" && text[i + 1] === "\n") i++;
    }
    return i;
  }
  const begin = boundary(from);
  const quote = text.slice(begin, boundary(to));
  const start = Array.from(text.slice(0, begin)).length, end = start + Array.from(quote).length;
  const pages = preview.pages.filter((p) => p.start < end && p.end > start && p.start < p.end).map((p) => p.number);
  const { origin, source_id, title, provision_ref, version } = preview.info;
  const where = origin === "library" ? ["Library note", provision_ref] :
    [`Upload v${version}`, pages.length ? `Physical pages ${pages.join(", ")}` : "No page mapping"];
  return { title, quote, source: { origin, source_id, token: preview.token, start, end },
    location: [...where, `Characters ${start}–${end}`].filter(Boolean).join(" · ") };
}

function SourceList({ session, origin, choose }: {
  session: HearingSession; origin: HearingSourceOrigin; choose: (pick: Pick) => void;
}) {
  const [search, setSearch] = useState(""), [query, setQuery] = useState(""), [offset, setOffset] = useState(0);
  const [preview, setPreview] = useState<HearingPreview | null>(null);
  const [selection, setSelection] = useState<Pick | null>(null);
  const [opening, setOpening] = useState(false), [error, setError] = useState("");
  const load = useCallback(() => api.searchHearingSources(session.case_id, session.id, origin, query, offset),
    [session.case_id, session.id, origin, query, offset]);
  const results = useResource(load);
  const upload = origin === "upload";
  async function open(id: string) {
    setOpening(true); setError(""); setSelection(null);
    try { setPreview(await api.previewHearingSource(session.case_id, session.id, origin, id)); }
    catch (err) { setError(message(err)); }
    finally { setOpening(false); }
  }
  if (preview) {
    const info = preview.info;
    const count = selection ? Array.from(selection.quote).length : 0;
    return <div className={common.form}>
      <div className={styles.line}>
        <strong>{info.title}</strong>
        <button className={common.textButton} onClick={() => { setPreview(null); setSelection(null); }}>Change source</button>
      </div>
      <p className={common.muted}>{upload ? `Upload v${info.version} · ${preview.pages.length ? "Physical pages" : "No page mapping"}` :
        [info.provision_ref, info.publisher, info.version_info].filter(Boolean).join(" · ")}</p>
      {!!preview.needs_review_pages.length && <p className={common.notice}>Check extraction against original pages {preview.needs_review_pages.join(", ")}.</p>}
      <label className={common.field}>Select a passage in the source text
        <textarea className={`${common.textarea} ${styles.reader}`} readOnly value={preview.text} onSelect={(e) => {
          const el = e.currentTarget;
          setSelection(el.selectionStart < el.selectionEnd ? selectText(preview, el.selectionStart, el.selectionEnd) : null);
        }} />
      </label>
      <p className={common.muted} role="status">{selection ? `${selection.location} · ${count.toLocaleString()} / 3,000 characters` : "Highlight up to 3,000 characters using your pointer or Shift and the arrow keys."}</p>
      <div className={common.actions}>
        <button className={common.primary} disabled={!selection?.quote.trim() || count > 3000} onClick={() => selection && choose(selection)}>Review selection</button>
        {Array.from(preview.text).length <= 3000 && <button className={common.button} onClick={() => choose(selectText(preview, 0, preview.text.length))}>Review full text</button>}
      </div>
    </div>;
  }
  return <div className={common.form}>
    <form className={styles.search} onSubmit={(e) => { e.preventDefault(); setOffset(0); setQuery(search.trim()); setError(""); }}>
      <input aria-label="Search sources" className={common.input} value={search} maxLength={160} disabled={opening}
        placeholder={upload ? "Search filenames" : "Search titles, provisions or text"} onChange={(e) => setSearch(e.target.value)} />
      <button className={common.button} disabled={opening}>Search</button>
    </form>
    <ErrorNotice error={results.error || error} retry={results.error ? results.reload : undefined} />
    {(results.loading || opening) && <p className={common.status} role="status">{opening ? "Opening source…" : "Loading sources…"}</p>}
    {results.data?.items.length === 0 && <p className={common.muted}>{upload ? "No matching uploads. Add documents to this matter first, or change your search." : "No matching library notes. You can enter an authority yourself."}</p>}
    <div className={common.sourceList}>
      {results.data?.items.map((item) => <button key={item.id} disabled={opening} className={common.source} onClick={() => void open(item.id)}>
        <span>{item.title}<small>{upload ? `Upload v${item.version}` : item.provision_ref || "Library note"} · Preview</small></span>
      </button>)}
    </div>
    {(offset > 0 || results.data?.has_more) && <div className={common.pagination}>
      <button className={common.textButton} disabled={opening || results.loading || !offset} onClick={() => setOffset(offset - 10)}>Previous</button>
      <button className={common.textButton} disabled={opening || results.loading || !results.data?.has_more} onClick={() => setOffset(offset + 10)}>Next</button>
    </div>}
  </div>;
}

export function ReferencePicker({ session, close, added }: {
  session: HearingSession; close: () => void; added: (ref: HearingReference) => void;
}) {
  const [mode, setMode] = useState<Mode>("upload"), [pick, setPick] = useState<Pick | null>(null);
  const [manual, setManual] = useState<HearingManual>({ origin: "manual", title: "", citation: "" });
  const [quote, setQuote] = useState(""), [note, setNote] = useState("");
  const [stance, setStance] = useState<HearingPassage["stance"]>("context");
  const [kind, setKind] = useState<HearingPassage["kind"]>("record");
  const [ack, setAck] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const lock = useRef(false), attempt = useRef({ key: "", id: "" });
  const dirty = !!(pick || quote || manual.title || manual.citation || note);
  useLeaveWarning(busy || dirty);
  function choose(value: Pick) {
    setKind(value.source.origin === "upload" ? "record" : "authority");
    setAck(false); setError(""); setPick(value);
  }
  async function retain() {
    if (!pick || !ack || lock.current) return;
    lock.current = true; setBusy(true); setError("");
    const body = { version: session.version, source: pick.source, quote: pick.quote, stance, kind, note };
    const key = JSON.stringify(body);
    if (attempt.current.key !== key) attempt.current = { key, id: crypto.randomUUID() };
    try {
      added(await api.addHearingReference(session.case_id, session.id,
        { ...body, request_id: attempt.current.id, acknowledge_retention: true }));
    } catch (err) { setError(message(err)); }
    finally { lock.current = false; setBusy(false); }
  }
  return <Modal wide title="Add a private reference" busy={busy} onClose={() => {
    if (!lock.current && (!dirty || window.confirm("Discard this unsaved passage? Your rehearsal response stays open."))) close();
  }}>
    <div className={styles.picker}>
      {!pick && <div className={common.actions}>
        {(["upload", "library", "manual"] as const).map((value) => <button key={value} aria-pressed={mode === value}
          className={mode === value ? common.primary : common.button} onClick={() => setMode(value)}>
          {value === "upload" ? "Matter documents" : value === "library" ? "Legal library" : "Enter authority"}</button>)}
      </div>}
      {mode === "library" && <p className={common.notice}>The local library includes summaries. Check the original text, citation and current law before relying on a note.</p>}
      {mode === "manual" && <p className={common.notice}>You supply this authority and its wording. A.T.A. does not verify the citation or look it up online.</p>}
      {!pick && mode !== "manual" && <SourceList key={mode} session={session} origin={mode} choose={choose} />}
      {!pick && mode === "manual" && <div className={common.form}>
        <label className={common.field}>Authority name<input className={common.input} maxLength={500} value={manual.title} onChange={(e) => setManual({ ...manual, title: e.target.value })} /></label>
        <label className={common.field}>Citation and pinpoint<input className={common.input} maxLength={500} placeholder="Reporter citation and paragraph, or enactment and section" value={manual.citation} onChange={(e) => setManual({ ...manual, citation: e.target.value })} /></label>
        <label className={common.field}>Exact excerpt · up to 3,000 characters<textarea className={common.textarea} maxLength={3000} value={quote} onChange={(e) => setQuote(e.target.value)} /></label>
        <button className={common.primary} disabled={!manual.title.trim() || !manual.citation.trim() || !quote.trim()}
          onClick={() => choose({ source: manual, title: manual.title, location: manual.citation, quote })}>Review excerpt</button>
      </div>}
      {pick && <div className={common.form}>
        <div><strong>{pick.title}</strong><p className={common.muted}>{pick.location}</p>
          <blockquote className={common.textPreview}>{pick.quote}</blockquote>
        </div>
        <div className={styles.modes}>
          {mode === "upload" && <label className={common.field}>Use as<select className={common.select} disabled={busy} value={kind} onChange={(e) => { setKind(e.target.value as HearingPassage["kind"]); setAck(false); }}>
            <option value="record">Matter record</option><option value="authority">Legal authority</option>
          </select></label>}
          <label className={common.field}>Position<select className={common.select} disabled={busy} value={stance} onChange={(e) => { setStance(e.target.value as HearingPassage["stance"]); setAck(false); }}>
            <option value="context">Context</option><option value="supporting">Supporting</option><option value="adverse">Adverse</option>
          </select></label>
        </div>
        <label className={common.field}>Private note · optional<textarea className={common.textarea} disabled={busy} maxLength={1000} value={note} onChange={(e) => { setNote(e.target.value); setAck(false); }} /></label>
        <label className={common.check}><input type="checkbox" disabled={busy} checked={ack} onChange={(e) => setAck(e.target.checked)} />
          Keep this excerpt, source details and note in my private rehearsal. This copy stays even if the original changes or is deleted. I cannot edit or remove it later.</label>
        <ErrorNotice error={error} />
        <div className={common.actions}>
          <button className={common.primary} disabled={busy || !ack} onClick={() => void retain()}>{busy ? "Saving…" : "Keep reference"}</button>
          <button className={common.button} disabled={busy} onClick={() => { setPick(null); setNote(""); setStance("context"); setAck(false); }}>Change passage</button>
        </div>
      </div>}
    </div>
  </Modal>;
}
