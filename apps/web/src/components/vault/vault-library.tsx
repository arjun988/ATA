"use client";

import { useCallback, useRef, useState } from "react";
import { BookOpen, Plus, RefreshCw, Search, Shield } from "lucide-react";
import type { VaultCollection, VaultCollectionCreate, VaultVisibility } from "@ata/shared-types";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { audiences, ErrorNotice, message, Modal, useLeaveWarning, useResource } from "./vault-common";
import { VaultCollectionPanel } from "./vault-collection";
import { VaultSearch } from "./vault-search";
import styles from "./vault.module.css";

export function VaultLibrary() {
  const { user } = useAuth();
  return user ? <Library key={user.id} /> : null;
}

function Library() {
  const [offset, setOffset] = useState(0);
  const [archived, setArchived] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [searching, setSearching] = useState(false);
  const load = useCallback(() => api.vaultCollections(offset, 30, archived), [offset, archived]);
  const resource = useResource(load);
  const changed = () => resource.reload();
  return <div className={styles.library}>
    <header className={styles.heading}>
      <div><div className={styles.eyebrow}>Your organization’s knowledge</div><h1>Firm Vault</h1><p>A considered library of the work your team chooses to share. Keep sources private until they are reviewed and published.</p></div>
      <div className={styles.actions}><button className={styles.button} onClick={() => setSearching(true)}><Search size={16} /> Search Vault</button><button className={styles.primary} onClick={() => setCreating(true)}><Plus size={16} /> New collection</button></div>
    </header>
    <div className={styles.layout}>
      <aside className={styles.sidebar} aria-label="Collections">
        <div className={styles.sidebarTitle}><span>COLLECTIONS</span><button className={styles.iconButton} onClick={resource.reload} disabled={resource.loading} aria-label="Refresh collections"><RefreshCw size={14} /></button></div>
        <label className={`${styles.check} px-2 pb-4`}><input type="checkbox" checked={archived} onChange={(event) => { setArchived(event.target.checked); setOffset(0); }} /> Include my archived collections</label>
        <ErrorNotice error={resource.error} retry={resource.reload} />
        {resource.loading && <p className={styles.status} role="status">Loading collections…</p>}
        {resource.data?.items.map((item) => <button key={item.id} className={styles.collectionLink} aria-current={selected === item.id ? "true" : undefined} onClick={() => setSelected(item.id)}>
          <strong>{item.name}</strong><small>{item.archived_at ? "Archived · " : ""}{audiences[item.visibility]}</small>
        </button>)}
        {resource.data && !resource.data.items.length && <p className={styles.status}>No collections on this page.</p>}
        {(offset > 0 || resource.data?.next_offset != null) && <div className={styles.pagination}>
          <button className={styles.textButton} disabled={offset === 0 || resource.loading} onClick={() => setOffset(Math.max(0, offset - 30))}>Previous</button>
          <button className={styles.textButton} disabled={resource.loading || resource.data?.next_offset == null} onClick={() => setOffset(resource.data?.next_offset ?? offset)}>Next</button>
        </div>}
      </aside>
      {selected ? <VaultCollectionPanel key={selected} id={selected} onChanged={changed} onLeave={() => { setSelected(null); changed(); }} /> :
        <div className={styles.empty}><BookOpen size={38} strokeWidth={1.25} /><h2>Knowledge, deliberately shared.</h2><p>Choose a collection to read published documents, or create a space for your team’s reference material.</p><span className={styles.badge}><Shield size={13} /> Access follows each collection’s permissions</span></div>}
    </div>
    <p className={styles.status}>Published text is available to the collection’s audience. Source files stay in their original location. Search Vault finds excerpts in current publications; collection title filters apply to the displayed page.</p>
    {searching && <VaultSearch onClose={() => setSearching(false)} onOpenCollection={(id) => { setSearching(false); setSelected(id); }} />}
    {creating && <CreateCollection onClose={() => setCreating(false)} onCreated={(row) => { setCreating(false); setSelected(row.id); setOffset(0); resource.reload(); }} />}
  </div>;
}

function CreateCollection({ onClose, onCreated }: { onClose: () => void; onCreated: (row: VaultCollection) => void }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [visibility, setVisibility] = useState<VaultVisibility>("private");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const attempt = useRef<{ key: string; body: VaultCollectionCreate } | null>(null);
  const dirty = !!name || !!description || visibility !== "private";
  useLeaveWarning(dirty || busy);
  const close = () => { if (!busy && (!dirty || window.confirm("Discard this new collection form?"))) onClose(); };
  return <Modal title="New collection" onClose={close} busy={busy}>
    <form className={styles.form} onSubmit={async (event) => {
      event.preventDefault(); if (lock.current) return; lock.current = true; setBusy(true); setError("");
      const values = { name: name.trim(), description: description.trim(), visibility };
      const key = JSON.stringify(values);
      if (attempt.current?.key !== key) attempt.current = { key, body: { id: crypto.randomUUID(), ...values } };
      try { onCreated(await api.createVaultCollection(attempt.current.body)); } catch (err) { setError(message(err)); }
      finally { lock.current = false; setBusy(false); }
    }}>
      <label className={styles.field}>Collection name<input className={styles.input} autoFocus required maxLength={200} value={name} disabled={busy} onChange={(event) => setName(event.target.value)} placeholder="e.g. Commercial precedents" /></label>
      <label className={styles.field}>Description<textarea className={styles.textarea} maxLength={4000} value={description} disabled={busy} onChange={(event) => setDescription(event.target.value)} placeholder="What belongs in this collection?" /></label>
      <label className={styles.field}>Who may read published documents?<select className={styles.select} value={visibility} disabled={busy} onChange={(event) => setVisibility(event.target.value as VaultVisibility)}>
        <option value="private">Only me</option><option value="restricted">Selected members</option><option value="organization">Everyone in my organization</option>
      </select></label>
      <p className={styles.muted}>Visibility is fixed after creation. Selected-member collections start with just you; add members in Access & settings. Administrators do not automatically gain access to private collections.</p>
      <ErrorNotice error={error} />
      <div className={styles.footer}><button type="button" className={styles.button} onClick={close} disabled={busy}>Cancel</button><button className={styles.primary} disabled={busy || !name.trim()}>{busy ? "Creating…" : "Create collection"}</button></div>
    </form>
  </Modal>;
}
