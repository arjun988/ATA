"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { Building2, Clock, Loader2, LogOut, MessageSquare, Search, Settings, X } from "lucide-react";
import type { Conversation } from "@ata/shared-types";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { CONVERSATIONS_CHANGED } from "@/lib/events";
import { LogoMark } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import styles from "./app-shell.module.css";

function Navigation({ onConversations, conversationsOpen }: { onConversations: () => void; conversationsOpen: boolean }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const isConversation = pathname.startsWith("/talk") && (params.has("c") || params.has("new") || params.has("case"));
  const matters = pathname.startsWith("/cases") || (pathname === "/talk" && !isConversation);
  return <nav className={styles.navigation} aria-label="Main navigation">
    <Link href="/cases" aria-current={matters ? "page" : undefined}>Matters</Link>
    <Link href="/vault" aria-current={pathname.startsWith("/vault") ? "page" : undefined}>Firm Vault</Link>
    <Link href="/studio" aria-current={pathname.startsWith("/studio") ? "page" : undefined}>Drafting Studio</Link>
    <Link href="/review-desk" aria-current={pathname.startsWith("/review-desk") ? "page" : undefined}>Review Desk</Link>
    <Link href="/hearing-prep" aria-current={pathname.startsWith("/hearing-prep") ? "page" : undefined}>Hearing Prep</Link>
    <button type="button" onClick={onConversations} aria-haspopup="dialog" aria-expanded={conversationsOpen} aria-current={pathname === "/history" || isConversation ? "page" : undefined}>Conversations</button>
  </nav>;
}

function RecentChats({ onNavigate }: { onNavigate: () => void }) {
  const [items, setItems] = useState<Conversation[] | null>(null);
  const [error, setError] = useState(false);
  const load = useCallback(() => {
    setError(false);
    api.listConversations().then((res) => setItems(res.items.slice(0, 24))).catch(() => { setError(true); setItems([]); });
  }, []);
  useEffect(() => {
    load();
    window.addEventListener(CONVERSATIONS_CHANGED, load);
    return () => window.removeEventListener(CONVERSATIONS_CHANGED, load);
  }, [load]);
  if (items === null) return <p role="status" className={styles.drawerNote}>Loading conversations…</p>;
  if (error) return <div className={styles.drawerNote} role="alert">Could not load conversations. <button type="button" onClick={load}>Retry</button></div>;
  if (!items.length) return <p className={styles.drawerNote}>No conversations yet.</p>;
  return <div className={styles.recentList}>{items.map((c) => <Link key={c.id} href={`/talk?c=${c.id}`} onClick={onNavigate}>
    <MessageSquare size={16} aria-hidden="true" /><span>{c.title || "Untitled conversation"}</span>
  </Link>)}</div>;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, logout, loading } = useAuth();
  const router = useRouter();
  const [drawer, setDrawer] = useState<"recent" | "account" | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (!loading && !user) router.replace("/login"); }, [loading, user, router]);
  useEffect(() => { setDrawer(null); }, [pathname]);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (drawer && !dialog.open) dialog.showModal();
    if (!drawer && dialog.open) dialog.close();
  }, [drawer]);

  if (loading || !user) return <div className="bg-app flex h-[100dvh] items-center justify-center" role="status" aria-label="Loading workspace"><LogoMark className="mr-3 h-8 w-8" /><Loader2 className="h-4 w-4 animate-spin text-muted" /></div>;
  const closeDrawer = () => setDrawer(null);
  const initials = (user.full_name || user.email || "A").split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((s) => s[0]).join("").toUpperCase();

  return <div className={styles.workspace}>
    <a href="#workspace-content" className={styles.skipLink}>Skip to workspace</a>
    <header className={styles.topbar}>
      <Link href="/cases" className={styles.brand} aria-label="A.T.A. matters"><LogoMark className="!h-7 !w-7 !rounded-sm" /><span>A.T.A.</span></Link>
      <Suspense fallback={<nav className={styles.navigation} aria-label="Main navigation"><Link href="/cases">Matters</Link><Link href="/vault">Firm Vault</Link><Link href="/studio">Drafting Studio</Link><Link href="/review-desk">Review Desk</Link><Link href="/hearing-prep">Hearing Prep</Link><button type="button" onClick={() => setDrawer("recent")}>Conversations</button></nav>}><Navigation onConversations={() => setDrawer("recent")} conversationsOpen={drawer === "recent"} /></Suspense>
      <div className={styles.utilities}>
        <Link href="/organization" className={styles.settingsLink} aria-label="Organization" aria-current={pathname === "/organization" ? "page" : undefined}><Building2 size={17} /><span>Organization</span></Link>
        <Link href="/history#conversation-search" className={styles.iconButton} aria-label="Search conversations" title="Search conversations"><Search size={17} /></Link>
        <button type="button" className={styles.iconButton} onClick={() => setDrawer("recent")} aria-label="Recent conversations" aria-haspopup="dialog" title="Recent conversations"><Clock size={17} /></button>
        <Link href="/settings" className={styles.settingsLink} aria-label="Settings" aria-current={pathname === "/settings" ? "page" : undefined}><Settings size={17} /><span>Settings</span></Link>
        <button type="button" className={styles.accountButton} onClick={() => setDrawer("account")} aria-label="Account menu" aria-haspopup="dialog">{initials}</button>
      </div>
    </header>
    <main id="workspace-content" tabIndex={-1} className={styles.content}>{children}</main>
    <dialog ref={dialogRef} className={styles.drawer} onClose={closeDrawer} aria-labelledby="workspace-drawer-title" onClick={(e) => { if (e.target === e.currentTarget) { const r = e.currentTarget.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) closeDrawer(); } }}>
      <div className={styles.drawerHeader}><h2 id="workspace-drawer-title">{drawer === "account" ? "Account" : "Recent conversations"}</h2><button type="button" onClick={closeDrawer} aria-label="Close panel" className={styles.closeButton}><X size={18} /></button></div>
      {drawer === "recent" && <><RecentChats onNavigate={closeDrawer} /><Link className={styles.drawerAction} href="/history" onClick={closeDrawer}>All conversations</Link><Link className={styles.drawerAction} href={`/talk?new=${Date.now()}`} onClick={closeDrawer}>New conversation</Link></>}
      {drawer === "account" && <div className={styles.accountDetails}>
        <strong>{user.full_name || "Your account"}</strong><p>{user.email}</p>
        <Link href="/settings" onClick={closeDrawer} className={styles.drawerAction}><Settings size={16} /> Account settings</Link>
        <div className={styles.themeRow}><span>Appearance</span><ThemeToggle /></div>
        <button type="button" className={styles.drawerAction} onClick={() => { closeDrawer(); logout(); router.push("/login"); }}><LogOut size={16} /> Sign out</button>
      </div>}
    </dialog>
  </div>;
}
