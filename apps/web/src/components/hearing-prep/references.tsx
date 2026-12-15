"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import type { HearingReference, HearingSession } from "@ata/shared-types";
import { ReferencePicker } from "./reference-picker";
import common from "@/components/vault/vault.module.css";
import styles from "./hearing.module.css";

function Reference({ item }: { item: HearingReference }) {
  const source = item.source;
  return <details className={styles.reference}>
    <summary>
      <span className={styles.tag} data-stance={item.stance}>R{item.number} · {item.stance}</span>
      <strong>{source.title}</strong>
      <small>{item.kind === "record" ? "Matter record" : "Authority"} · {source.origin === "manual" ? "Entered manually" : source.origin === "library" ? "Library note" : `Upload v${source.version}`}</small>
    </summary>
    {source.origin === "manual" ? <p>{source.citation} · Supplied by you, unverified</p> : <>
      {source.origin === "library" && <>
        <p>{[source.provision_ref, source.publisher, source.jurisdiction, source.version_info].filter(Boolean).join(" · ")}</p>
        <p>Library text may be a summary. Verify the original.</p>
        {source.source_url && /^https?:\/\//i.test(source.source_url) &&
          <a href={source.source_url} className={common.textButton} target="_blank" rel="noopener noreferrer">Publisher link ↗</a>}
      </>}
      <p>{source.origin === "upload" && (source.pages.length ? `Physical pages ${source.pages.join(", ")} · ` : "No page mapping · ")}
        Characters {source.start}–{source.end} (end excluded)</p>
      {source.needs_review_pages.length > 0 && <p>Check extraction on pages {source.needs_review_pages.join(", ")} of the document.</p>}
    </>}
    <blockquote>{item.quote}</blockquote>
    {item.note && <p className={styles.reply}><strong>Your note</strong><br />{item.note}</p>}
    <small>Retained {new Date(item.created_at).toLocaleString()} · Saved copy</small>
  </details>;
}

export function TurnReferences({ ids, references }: { ids: string[]; references: HearingReference[] }) {
  if (!ids.length) return null;
  return <section className={styles.turnRefs} aria-label="Cited passages">
    {ids.map((id) => {
      const item = references.find((ref) => ref.id === id);
      return item ? <Reference key={id} item={item} /> : <p key={id}>Cited passage unavailable</p>;
    })}
  </section>;
}

export function ReferencePanel({ session, editable, busy, selected, select, added }: {
  session: HearingSession; editable: boolean; busy: boolean; selected: string[];
  select: (ids: string[]) => void; added: (item: HearingReference) => void;
}) {
  const [showPicker, setShowPicker] = useState(false);
  const items = session.references;
  return <section className={styles.references}>
    <div className={styles.line}><h3>References · {items.length}/20</h3>
      {editable && <button className={common.button} disabled={busy || items.length >= 20} onClick={() => setShowPicker(true)}>
        <Plus size={14} />Add passage</button>}
    </div>
    <p className={common.muted}>{!items.length ? "No passages retained." : editable ?
      "Open a passage to inspect it. Cite up to six in this response." : "Open a passage to inspect the retained text."}</p>
    <div className={styles.refList}>
      {[...items].reverse().map((item) => {
        const checked = selected.includes(item.id);
        return <div key={item.id} className={styles.refCard}>
          <Reference item={item} />
          {editable && <label className={common.check}>
            <input type="checkbox" checked={checked} disabled={busy || (!checked && selected.length >= 6)}
              onChange={() => select(checked ? selected.filter((id) => id !== item.id) : [...selected, item.id])} />
            Cite R{item.number} in this response
          </label>}
        </div>;
      })}
    </div>
    {showPicker && <ReferencePicker session={session} close={() => setShowPicker(false)} added={(item) => {
      setShowPicker(false); added(item);
    }} />}
  </section>;
}
