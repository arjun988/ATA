"use client";

import { useCallback, useState } from "react";
import { BookOpen, FileText, Plus, RefreshCw, Search, Settings2 } from "lucide-react";
import type { VaultDocument } from "@ata/shared-types";
import { api } from "@/lib/api";
import { audiences, dateLabel, ErrorNotice, useResource } from "./vault-common";
import { VaultPublish } from "./vault-publish";
import { VaultSettings } from "./vault-settings";
import { VaultReader } from "./vault-reader";
import { VaultSearch } from "./vault-search";
import styles from "./vault.module.css";

export function VaultCollectionPanel({ id, onChanged, onLeave }: { id: string; onChanged: () => void; onLeave: () => void }) {
  const [offset, setOffset] = useState(0);
  const [filter, setFilter] = useState("");
  const [settings, setSettings] = useState(false);
  const [searching, setSearching] = useState(false);
  const [publishing, setPublishing] = useState<{ document?: VaultDocument } | null>(null);
  const [reading, setReading] = useState<string | null>(null);
  const load = useCallback(async () => {
    const collection = await api.vaultCollection(id);
    const documents = collection.archived_at ? { items: [], next_offset: null } : await api.vaultDocuments(id, offset, 25);
    return { collection, documents };
  }, [id, offset]);
  const resource = useResource(load);
  const refresh = () => { resource.reload(); onChanged(); };
  const row = resource.data?.collection;
  const documents = resource.data?.documents;
  const canEdit = !!row && row.role !== "viewer" && !row.archived_at;
  return <section className={styles.panel} aria-label="Selected collection">
    <ErrorNotice error={resource.error} retry={resource.reload} />
    {resource.loading && <p className={styles.status} role="status">Loading collection…</p>}
    {row && <>
      <header className={styles.panelHeader}><div><h2>{row.name}</h2><div className={styles.badges}><span className={styles.badge}>{audiences[row.visibility]}</span><span className={styles.badge}>Your access: {row.role}</span>{row.archived_at && <span className={styles.badge}>Archived</span>}</div></div>
        <div className={styles.actions}><button className={styles.iconButton} onClick={resource.reload} aria-label="Refresh collection"><RefreshCw size={15} /></button>{row.role === "owner" && <button className={styles.button} onClick={() => setSettings(true)}><Settings2 size={15} /> Access & settings</button>}</div>
      </header>
      {row.description && <p className={styles.description}>{row.description}</p>}
      {row.archived_at ? <div className={styles.notice}><strong>This collection is archived.</strong> Its documents are hidden. Restore it in Access & settings to make published content available to its audience again.</div> : <>
        <div className={styles.toolbar}><label className={styles.field}>Filter this page by title<input className={styles.input} type="search" value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Document title" /></label>
          <div className={styles.actions}><button className={styles.button} onClick={() => setSearching(true)}><Search size={15} /> Search collection</button>{canEdit && <button className={styles.primary} onClick={() => setPublishing({})}><Plus size={15} /> Publish document</button>}</div></div>
        {documents?.items.length ? <div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>Document</th><th>Version</th><th>Added</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>
          {documents.items.filter((doc) => doc.title.toLowerCase().includes(filter.toLowerCase())).map((doc) => <tr key={doc.id}>
            <td><button className={styles.documentTitle} onClick={() => setReading(doc.id)}><FileText size={16} />{doc.title}</button></td><td>{doc.current_version}</td><td>{dateLabel(doc.created_at)}</td><td>{canEdit && <button className={styles.textButton} onClick={() => setPublishing({ document: doc })}>New version</button>}</td>
          </tr>)}
        </tbody></table>{!documents.items.some((doc) => doc.title.toLowerCase().includes(filter.toLowerCase())) && <p className={styles.status}>No titles match on this page. Clear the filter or browse another page.</p>}</div> : <div className={styles.empty}><BookOpen size={30} strokeWidth={1.3} /><h3>No published documents here</h3><p>{canEdit ? "Choose an existing source or upload a file, review its text, then decide what to publish." : "Published documents will appear here when a collection editor adds them."}</p></div>}
        <div className={styles.pagination}><span>Page {Math.floor(offset / 25) + 1}</span><button className={styles.button} disabled={offset === 0} onClick={() => { setOffset(Math.max(0, offset - 25)); setFilter(""); }}>Previous</button><button className={styles.button} disabled={documents?.next_offset == null} onClick={() => { setOffset(documents?.next_offset ?? offset); setFilter(""); }}>Next</button></div>
      </>}
      {settings && <VaultSettings initial={row} onClose={() => { setSettings(false); refresh(); }} onTransferred={onLeave} />}
      {searching && <VaultSearch collection={row} onClose={() => setSearching(false)} onOpenCollection={() => setSearching(false)} />}
      {publishing && <VaultPublish collection={row} document={publishing.document} onClose={() => setPublishing(null)} onPublished={() => { setPublishing(null); setOffset(0); refresh(); }} />}
      {reading && <VaultReader collection={row} documentId={reading} onClose={() => setReading(null)} onWithdrawn={() => { setReading(null); refresh(); }} />}
    </>}
  </section>;
}
