"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { Logo } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import styles from "./auth-layout.module.css";

export function AuthLayout({ children, allowAuthenticated = false }: { children: React.ReactNode; allowAuthenticated?: boolean }) {
  const { user, loading } = useAuth();
  const router = useRouter();

  const checked = useRef(false);

  // Only bounce users who arrive already signed in; after a fresh login/register
  // the page itself decides where to go (e.g. /onboarding).
  useEffect(() => {
    if (loading || checked.current || allowAuthenticated) return;
    checked.current = true;
    if (user) router.replace("/talk");
  }, [loading, user, router, allowAuthenticated]);

  return (
    <div className={styles.page}>
      <div className={styles.backdrop} aria-hidden="true">
        <Image src="/marketing/ceiling-art.jpg" alt="" fill priority sizes="100vw" className={styles.artwork} />
      </div>
      <header className={styles.header}>
        <Link href="/" aria-label="A.T.A. home" className={styles.logo}>
          <Logo />
        </Link>
        <div className={styles.headerActions}>
          <Link href="/" className={styles.backLink}><ArrowLeft size={16} aria-hidden="true" /> Back to website</Link>
          <ThemeToggle />
        </div>
      </header>
      <main className={styles.main}>
        <div className={styles.panel}>{children}</div>
      </main>
      <footer className={styles.footer}>
        <span className={styles.identity}>Awaaz. Tathya. Adhikar.</span>
        <p>General legal information · not a substitute for a lawyer</p>
      </footer>
    </div>
  );
}
