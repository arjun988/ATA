"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Briefcase, Loader2, MessageSquare, Plus } from "lucide-react";
import type { Case } from "@ata/shared-types";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import styles from "@/components/layout/workspace-index.module.css";

export default function CasesPage() {
  const router = useRouter();
  const [items, setItems] = useState<Case[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState("");
  const [jurisdiction, setJurisdiction] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    setError(null);
    try { setItems(await api.listCases()); }
    catch (e) { setError(e instanceof Error ? e.message : "Failed to load matters"); setItems([]); }
  }
  useEffect(() => { void load(); }, []);

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    if (!title.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const created = await api.createCase({ title: title.trim(), jurisdiction: jurisdiction.trim() || undefined });
      setTitle(""); setJurisdiction(""); setCreating(false);
      router.push(`/cases/${created.id}`);
    } catch (err) { setError(err instanceof Error ? err.message : "Could not create matter"); }
    finally { setBusy(false); }
  }

  return <div className={styles.page}>
    <div className={styles.inner}>
      <header className={styles.heading}>
        <div><p className={styles.eyebrow}>Workspace</p><h1>Matters</h1><p>Documents, analysis and work product, organized by matter.</p></div>
        <div className={styles.actions}>
          <Button variant="outline" onClick={() => router.push(`/talk?new=${Date.now()}`)}><MessageSquare size={16} /> New conversation</Button>
          <Button onClick={() => setCreating((v) => !v)} aria-expanded={creating} aria-controls="new-matter-form"><Plus size={16} /> New matter</Button>
        </div>
      </header>
      {creating && <form id="new-matter-form" onSubmit={onCreate} className={styles.createForm}>
        <h2>New matter</h2>
        <div className={styles.formFields}>
          <Field label="Matter title"><Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Enter the matter name" autoFocus required disabled={busy} /></Field>
          <Field label="Jurisdiction (optional)"><Input value={jurisdiction} onChange={(e) => setJurisdiction(e.target.value)} placeholder="State, court or jurisdiction" disabled={busy} /></Field>
        </div>
        <div className={styles.actions}><Button type="button" variant="outline" onClick={() => setCreating(false)} disabled={busy}>Cancel</Button><Button type="submit" disabled={busy || !title.trim()}>{busy && <Loader2 size={16} className="animate-spin" />}{busy ? "Creating…" : "Create matter"}</Button></div>
      </form>}
      {error && <div className={styles.error} role="alert"><p>{error}</p><button type="button" onClick={() => void load()}>Reload matters</button></div>}
      <div className={styles.listLabel}><h2>All matters</h2>{items && <span>{items.length} {items.length === 1 ? "matter" : "matters"}</span>}</div>
      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead><tr><th scope="col">Matter</th><th scope="col" className={styles.jurisdiction}>Jurisdiction</th><th scope="col">Documents</th><th scope="col" className={styles.updated}>Updated</th><th scope="col" className={styles.status}>Status</th></tr></thead>
          <tbody>
            {items === null && <tr><td colSpan={5} className={styles.empty}><span role="status"><Loader2 size={18} className="inline animate-spin" /> Loading matters…</span></td></tr>}
            {items && items.length === 0 && !error && <tr><td colSpan={5} className={styles.empty}><Briefcase size={25} /><h3>No matters yet</h3><p>Create a matter to keep its documents and work together.</p><button type="button" onClick={() => setCreating(true)}>Create your first matter</button></td></tr>}
            {items?.map((c) => <tr key={c.id}>
              <td className={styles.matterName}><Link href={`/cases/${c.id}`}>{c.title}</Link><span className={styles.mobileMeta}>{c.jurisdiction || "Jurisdiction not set"}</span></td>
              <td className={styles.jurisdiction}>{c.jurisdiction || "—"}</td>
              <td className={styles.count}>{c.document_count}</td>
              <td className={styles.updated}>{new Date(c.updated_at).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}</td>
              <td className={styles.status}>{c.status}</td>
            </tr>)}
          </tbody>
        </table>
      </div>
    </div>
  </div>;
}
