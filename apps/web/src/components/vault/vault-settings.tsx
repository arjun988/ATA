"use client";

import { useCallback, useRef, useState } from "react";
import type { VaultCollection, VaultMemberCandidate } from "@ata/shared-types";
import { api } from "@/lib/api";
import { audiences, ErrorNotice, message, Modal, useLeaveWarning, useResource } from "./vault-common";
import styles from "./vault.module.css";

export function VaultSettings({ initial, onClose, onTransferred }: {
  initial: VaultCollection; onClose: () => void; onTransferred: () => void;
}) {
  const [row, setRow] = useState(initial);
  const [name, setName] = useState(initial.name);
  const [description, setDescription] = useState(initial.description);
  const [email, setEmail] = useState("");
  const [candidate, setCandidate] = useState<VaultMemberCandidate | null>(null);
  const [role, setRole] = useState<"viewer" | "editor">("viewer");
  const [transferAck, setTransferAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const lock = useRef(false);
  const load = useCallback(() => api.vaultMembers(initial.id), [initial.id]);
  const members = useResource(load);
  const dirty = name !== row.name || description !== row.description;
  useLeaveWarning(dirty || busy);
  const close = () => { if (!busy && (!dirty || window.confirm("Discard unsaved collection details? Saved access changes will remain."))) onClose(); };
  async function run(work: () => Promise<void>) {
    if (lock.current) return; lock.current = true; setBusy(true); setError(""); setNotice("");
    try { await work(); } catch (err) { setError(message(err)); }
    finally { lock.current = false; setBusy(false); }
  }
  function apply(value: VaultCollection) { setRow(value); members.reload(); }
  return <Modal title="Access & collection settings" onClose={close} busy={busy}>
    <div className={styles.notice}><strong>{audiences[row.visibility]}</strong><br />The owner manages access. Editors can publish and withdraw documents; viewers can read. Visibility cannot be changed after creation.</div>
    <ErrorNotice error={error} />{notice && <p className={styles.status} role="status">{notice}</p>}
    <button className={styles.textButton} disabled={busy} onClick={() => void run(async () => {
      if (dirty && !window.confirm("Reload settings and discard unsaved collection details?")) return;
      const fresh = await api.vaultCollection(row.id);
      if (fresh.role !== "owner") { onTransferred(); return; }
      apply(fresh); setName(fresh.name); setDescription(fresh.description); setCandidate(null); setTransferAck(false);
    })}>Reload latest settings</button>
    <form className={`${styles.form} mt-4`} onSubmit={(event) => { event.preventDefault(); void run(async () => {
      const updated = await api.updateVaultCollection(row.id, { version: row.version, name: name.trim(), description: description.trim() });
      apply(updated); setName(updated.name); setDescription(updated.description); setNotice("Collection details saved.");
    }); }}>
      <label className={styles.field}>Name<input className={styles.input} required maxLength={200} value={name} disabled={busy || !!row.archived_at} onChange={(event) => setName(event.target.value)} /></label>
      <label className={styles.field}>Description<textarea className={styles.textarea} maxLength={4000} value={description} disabled={busy || !!row.archived_at} onChange={(event) => setDescription(event.target.value)} /></label>
      <div><button className={styles.primary} disabled={busy || !!row.archived_at || !name.trim() || !dirty}>Save details</button></div>
    </form>
    <section className={styles.section}><h3>Explicit member access</h3>
      {row.visibility === "private" ? <p className={styles.muted}>Private collections have no member grants. Only the owner may read their contents.</p> : <>
        <p className={styles.muted}>{row.visibility === "organization" ? "All active, verified organization members can read. Removing an editor grant leaves that organization-wide read access." : "Adding a member gives access to all published documents and retained versions. Removing a grant removes collection access."}</p>
        <ErrorNotice error={members.error} retry={members.reload} />
        {members.loading && <p className={styles.status} role="status">Loading grants…</p>}
        {members.data?.map((member) => <div className={styles.member} key={member.id}><span>{member.full_name}<small>{member.email} · {member.role}{!member.is_active ? " · inactive" : ""}</small></span>
          <button className={styles.button} disabled={busy} onClick={() => void run(async () => {
            if (!window.confirm(`Remove ${member.full_name}’s explicit grant?${row.visibility === "organization" ? " Organization-wide read access will remain." : " They will lose access to published documents."}`)) return;
            apply(await api.revokeVaultMember(row.id, member.id, row.version)); setNotice("Explicit grant removed.");
          })}>Remove grant</button></div>)}
        {members.data && !members.data.length && <p className={styles.status}>No explicit member grants.</p>}
      </>}
    </section>
    <section className={styles.section}><h3>Find an organization member</h3><p className={styles.muted}>Enter their exact email. The account must already be active and verified in your organization. New invitations are managed by your organization administrator.</p>
      <form className={`${styles.form} mt-3`} onSubmit={(event) => { event.preventDefault(); void run(async () => {
        setCandidate(null); setTransferAck(false);
        const found = await api.lookupVaultMember(row.id, email.trim());
        if (found.id === row.owner_id) throw new Error("This person already owns the collection.");
        setCandidate(found);
      }); }}>
        <label className={styles.field}>Member email<input type="email" className={styles.input} required value={email} disabled={busy} onChange={(event) => { setEmail(event.target.value); setCandidate(null); setTransferAck(false); }} /></label>
        <div><button className={styles.button} disabled={busy || !email.trim()}>Find member</button></div>
      </form>
      {candidate && <div className={styles.notice}><strong>{candidate.full_name}</strong><p className={styles.muted}>{candidate.email}</p>
        {row.visibility !== "private" && !row.archived_at && <div className={`${styles.form} mt-4`}>
          <label className={styles.field}>Collection role<select className={styles.select} value={role} disabled={busy} onChange={(event) => setRole(event.target.value as "viewer" | "editor")}><option value="viewer">Viewer — read published documents</option><option value="editor">Editor — publish and withdraw documents</option></select></label>
          <button className={styles.button} disabled={busy} onClick={() => void run(async () => {
            apply(await api.grantVaultMember(row.id, candidate.id, row.version, role)); setNotice("Member access saved.");
          })}>Save member access</button>
        </div>}
        <div className={styles.section}><h3>Transfer ownership</h3><p className={styles.muted}>The recipient will control this collection and can read its retained documents after restoring it if archived. Your owner access and explicit grant will be removed. Organization-wide read access still applies.</p>
          <label className={`${styles.check} mt-3`}><input type="checkbox" checked={transferAck} disabled={busy} onChange={(event) => setTransferAck(event.target.checked)} />Make {candidate.full_name} the new owner.</label>
          <button className={`${styles.danger} mt-3`} disabled={busy || !transferAck} onClick={() => void run(async () => {
            if (dirty && !window.confirm("Transfer ownership and discard unsaved collection details?")) return;
            await api.transferVaultCollection(row.id, row.version, candidate.id); onTransferred();
          })}>Transfer ownership</button>
        </div>
      </div>}
    </section>
    <section className={styles.section}><h3>{row.archived_at ? "Restore collection" : "Archive collection"}</h3>
      <p className={styles.muted}>{row.archived_at ? "Restoring makes retained published content available to the current audience again." : "Archiving hides document content from everyone. You can still manage ownership and restore the collection later."}</p>
      <button className={`${styles.button} mt-3`} disabled={busy} onClick={() => void run(async () => {
        if (!window.confirm(row.archived_at ? "Restore this collection and its audience’s access to published documents?" : "Archive this collection and hide its published documents?")) return;
        apply(await api.archiveVaultCollection(row.id, row.version, !row.archived_at));
        setNotice(row.archived_at ? "Collection restored." : "Collection archived.");
      })}>{row.archived_at ? "Restore collection" : "Archive collection"}</button>
    </section>
    <div className={styles.footer}><button className={styles.primary} disabled={busy} onClick={close}>Done</button></div>
  </Modal>;
}
