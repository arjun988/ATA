"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Loader2, MessageSquare, Search, Trash2 } from "lucide-react";
import { SUPPORTED_LANGUAGES, type Conversation } from "@ata/shared-types";
import { api } from "@/lib/api";
import { notifyConversationsChanged } from "@/lib/events";
import { buttonVariants } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";
import styles from "@/components/layout/workspace-index.module.css";

function langName(code?: string | null) {
  return SUPPORTED_LANGUAGES.find((l) => l.code === code)?.native || code?.toUpperCase() || "";
}

function bucket(date: Date) {
  const days = Math.floor((Date.now() - date.getTime()) / 86_400_000);
  if (days < 1) return "Today";
  if (days < 2) return "Yesterday";
  if (days < 7) return "This week";
  if (days < 30) return "This month";
  return "Earlier";
}

export default function HistoryPage() {
  const [items, setItems] = useState<Conversation[] | null>(null);
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const confirm = useConfirm();

  async function load() {
    setError(null);
    try {
      const res = await api.listConversations();
      setItems(res.items);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load");
      setItems([]);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function remove(id: string) {
    const title = items?.find((c) => c.id === id)?.title;
    const ok = await confirm({
      title: "Delete this conversation?",
      description: `${title ? `"${title}" ` : "This conversation "}and all its messages will be permanently removed.`,
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!ok) return;
    setItems((cur) => cur?.filter((c) => c.id !== id) ?? null);
    await api.deleteConversation(id).catch(() => undefined);
    notifyConversationsChanged();
  }

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = (items || []).filter((c) => !q || c.title.toLowerCase().includes(q) || (c.jurisdiction || "").toLowerCase().includes(q));
    const map = new Map<string, Conversation[]>();
    for (const c of filtered) {
      const key = bucket(new Date(c.updated_at));
      map.set(key, [...(map.get(key) || []), c]);
    }
    return [...map.entries()];
  }, [items, query]);

  return <div className={styles.page}><div className={styles.inner}>
    <header className={styles.heading}>
      <div><p className={styles.eyebrow}>Workspace</p><h1>Conversations</h1><p>Return to a question, review a response, or continue your work.</p></div>
      <div className={styles.actions}><Link href="/talk?new=1" className={buttonVariants()}><MessageSquare size={16} /> New conversation</Link></div>
    </header>
    <div className={styles.search}><Search size={16} aria-hidden="true" /><input id="conversation-search" type="search" aria-label="Search conversations or jurisdictions" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search conversations or jurisdictions" /></div>
    {error && <div className={styles.error} role="alert"><p>{error}</p><button type="button" onClick={() => void load()}>Reload conversations</button></div>}
    {items === null ? <p role="status" className={styles.empty}><Loader2 size={18} className="inline animate-spin" /> Loading conversations…</p>
      : !items.length && !error ? <div className={styles.empty}><MessageSquare size={25} /><h3>No conversations yet</h3><p>Your saved conversations will appear here.</p><Link href="/talk?new=1">Start a conversation</Link></div>
      : !groups.length && !error ? <p className={styles.empty}>No conversations match “{query}”.</p>
      : groups.map(([label, list]) => <section key={label} className={styles.group}><h2>{label}</h2><div className={styles.conversationRows}>
        {list.map((c) => <div key={c.id} className={styles.conversationRow}>
          <Link href={'/talk?c=' + c.id}><span className={styles.conversationTitle}>{c.title}</span><span className={styles.conversationMeta}>
            <span>{new Date(c.updated_at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</span>
            {c.language && <span>{langName(c.language)}</span>}{c.jurisdiction && <span>{c.jurisdiction}</span>}
          </span></Link>
          <button type="button" aria-label={'Delete ' + (c.title || 'conversation')} onClick={() => void remove(c.id)}><Trash2 size={16} /></button>
        </div>)}
      </div></section>)}
  </div></div>;
}
