"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, ArrowUpRight, ChevronDown, Menu, X } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import styles from "./marketing.module.css";

const navigation = [
  { label: "Platform", href: "#platform" },
  { label: "Capabilities", href: "#capabilities" },
  { label: "Our approach", href: "#trust" },
  { label: "About", href: "#about" },
];

const capabilities = [
  { name: "Research", body: "Find relevant legal sources and develop your analysis." },
  { name: "Review", body: "Summarize documents, examine key clauses and explore potential issues." },
  { name: "Draft", body: "Prepare and refine brief outlines, notices and client updates." },
];

function Brand({ footer = false }: { footer?: boolean }) {
  return (
    <a className={styles.brand} href="#top" aria-label="A.T.A. home">
      {/* Provisional SVG interpretation of the Equilibrium direction. */}
      <svg viewBox="0 0 64 40" fill="currentColor" aria-hidden="true" className={styles.brandMark}>
        <path d="M15 2h34l4 7H36v29h-8V9H11l4-7Z" />
        <path d="M10 12h9l7 16v10h-6l-6-14-7 14H0l10-26Zm35 0h9l10 26h-8l-7-14-6 14h-5V28l7-16Z" />
      </svg>
      <span className={styles.brandName}>A.T.A.</span>
      {footer && <span className={styles.brandExpansion}>Awaaz. Tathya. Adhikar.</span>}
    </a>
  );
}

function Backdrop({ scene }: { scene: "statue" | "courtroom" }) {
  return (
    <div className={`${styles.backdrop} ${scene === "courtroom" ? styles.courtBackdrop : ""}`} aria-hidden="true">
      <div className={styles.imageFrame}>
        <Image
          src={scene === "statue" ? "/marketing/justice-statue.jpg" : "/marketing/courtroom.jpg"}
          alt="" fill sizes="100vw"
          priority={scene === "statue"}
          className={styles.sceneImage}
        />
        <div className={styles.imageWash} />
      </div>
    </div>
  );
}

export function MarketingHome() {
  const { user } = useAuth();
  const ctaHref = user ? "/talk" : "/register";
  const [menuOpen, setMenuOpen] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    };
    const onPointerDown = (event: PointerEvent) => {
      if (!headerRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    const wideScreen = window.matchMedia("(min-width: 1050px)");
    const onResize = () => { if (wideScreen.matches) setMenuOpen(false); };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    wideScreen.addEventListener("change", onResize);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
      wideScreen.removeEventListener("change", onResize);
    };
  }, [menuOpen]);

  return (
    <div className={styles.site} id="top">
      <a href="#main" className={styles.skipLink}>Skip to content</a>
      <div className={styles.opening}>
        <Backdrop scene="statue" />
        <header
          className={styles.header} ref={headerRef}
          onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setMenuOpen(false); }}
        >
          <div className={styles.headerInner}>
            <Brand />
            <nav className={styles.desktopNav} aria-label="Main navigation">
              {navigation.map((item) => <a key={item.href} href={item.href}>{item.label}</a>)}
            </nav>
            <div className={styles.headerActions}>
              {!user && <Link className={styles.signIn} href="/login">Sign in</Link>}
              <Link className={styles.headerCta} href={ctaHref}>Try A.T.A.<ArrowUpRight size={16} aria-hidden="true" /></Link>
              <button
                className={styles.menuButton} type="button" ref={menuButtonRef}
                aria-label={menuOpen ? "Close navigation" : "Open navigation"}
                aria-expanded={menuOpen} aria-controls="marketing-mobile-nav"
                onClick={() => setMenuOpen(!menuOpen)}
              >
                {menuOpen ? <X size={23} /> : <Menu size={23} />}
              </button>
            </div>
          </div>
          <nav className={styles.mobileNav} id="marketing-mobile-nav" aria-label="Mobile navigation" hidden={!menuOpen}>
            {navigation.map((item) => (
              <a key={item.href} href={item.href} onClick={() => setMenuOpen(false)}>{item.label}<ArrowUpRight size={18} aria-hidden="true" /></a>
            ))}
            {!user && <Link href="/login" onClick={() => setMenuOpen(false)}>Sign in<ArrowRight size={18} aria-hidden="true" /></Link>}
          </nav>
        </header>

        <main id="main" tabIndex={-1}>
          <section className={styles.hero} aria-labelledby="hero-title">
            <p className={styles.eyebrow}><span />AI LEGAL INTELLIGENCE<span /></p>
            <h1 id="hero-title">AI for legal research,<br className={styles.headlineBreak} /> review and drafting.</h1>
            <p className={styles.heroDescription}>A.T.A. brings research, document analysis and drafting into one AI workspace for law firms, legal teams and individuals.</p>
            <div className={styles.heroActions}>
              <Link href={ctaHref} className={styles.primaryButton}>Try A.T.A.<ArrowUpRight size={19} aria-hidden="true" /></Link>
              <a href="#platform" className={styles.textLink}>Explore the platform<ArrowRight size={20} aria-hidden="true" /></a>
            </div>
          </section>

          <section id="capabilities" tabIndex={-1} className={styles.capabilities} aria-label="Capabilities">
            {capabilities.map((item, index) => (
              <article key={item.name}>
                <span className={styles.capabilityNumber}>0{index + 1}</span>
                <h2>{item.name}</h2>
                <p>{item.body}</p>
              </article>
            ))}
          </section>

          <div className={styles.chapter}>
            <Backdrop scene="courtroom" />
            <section id="platform" tabIndex={-1} className={styles.section} aria-labelledby="platform-title">
              <p className={styles.sectionLabel}>THE PLATFORM</p>
              <div className={styles.splitHeading}>
                <h2 id="platform-title">One AI workspace.<br />Across your legal work.</h2>
                <p className={styles.sectionDescription}>Bring sources, documents and drafts together. Ask follow-up questions, compare information and work through the details.</p>
              </div>
              <figure className={styles.example} aria-label="Illustrative request, not a live demonstration">
                <figcaption><span>Example request</span><span>Illustrative workflow</span></figcaption>
                <blockquote>Compare these agreements and highlight the material differences.</blockquote>
              </figure>
            </section>

            <section id="trust" tabIndex={-1} className={`${styles.section} ${styles.trustSection}`} aria-labelledby="trust-title">
              <p className={styles.sectionLabel}>OUR APPROACH</p>
              <div className={styles.splitHeading}>
                <h2 id="trust-title">AI assistance.<br />Professional judgment.</h2>
                <p className={styles.sectionDescription}>Review the sources, assess the analysis and keep control of the final work.</p>
              </div>
            </section>
          </div>

          <section id="about" tabIndex={-1} className={`${styles.section} ${styles.aboutSection}`} aria-labelledby="about-title">
            <p className={styles.sectionLabel}>OUR PURPOSE</p>
            <div className={styles.aboutGrid}>
              <div>
                <h2 id="about-title">Legal knowledge.<br />Made more useful.</h2>
                <p>We’re building AI that helps people and organizations understand legal information and put it to work.</p>
              </div>
              <div className={styles.constitution}>
                <Image src="/marketing/constitution-india.jpg" alt="Decorated opening page of the Constitution of India" width={746} height={1000} sizes="(max-width: 640px) 200px, 230px" />
              </div>
            </div>
          </section>

          <section className={styles.closing} aria-labelledby="closing-title">
            <h2 id="closing-title">Put legal AI to work.</h2>
            <Link href={ctaHref} className={styles.primaryButton}>Try A.T.A.<ArrowUpRight size={19} aria-hidden="true" /></Link>
          </section>
        </main>

        <footer className={styles.footer}>
          <div className={styles.footerTop}>
            <div><Brand footer /><p className={styles.brandDescriptor}>AI for legal work.</p></div>
            <nav aria-label="Footer navigation">{navigation.map((item) => <a key={item.href} href={item.href}>{item.label}</a>)}</nav>
            <a href="#top" className={styles.backToTop}>Back to top<ChevronDown size={18} aria-hidden="true" /></a>
          </div>
          <div className={styles.footerBottom}>
            <p>© {new Date().getFullYear()} A.T.A.</p>
            <p>General legal information · not a substitute for a lawyer</p>
          </div>
        </footer>
      </div>
    </div>
  );
}
