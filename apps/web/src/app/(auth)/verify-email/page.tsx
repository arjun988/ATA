"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { AuthLayout } from "@/components/layout/auth-layout";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import styles from "@/components/layout/auth-layout.module.css";

export default function VerifyEmailPage() {
  const { logout } = useAuth();
  const [token, setToken] = useState("");
  const [invite, setInvite] = useState(false);
  const [ready, setReady] = useState(false);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  useEffect(() => {
    const readLink = () => {
      const params = new URLSearchParams(window.location.hash.slice(1));
      setToken(params.get("token") || "");
      setInvite(params.get("purpose") === "invite");
      setDone(false); setError(""); setMessage(""); setReady(true);
      setName(""); setPassword(""); setAccepted(false);
    };
    readLink();
    window.addEventListener("hashchange", readLink);
    return () => window.removeEventListener("hashchange", readLink);
  }, []);
  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError(""); setMessage("");
    try {
      const result = token
        ? invite ? await api.acceptInvitation({ token, full_name: name, password, privacy_notice_accepted: accepted }) : await api.verifyEmail(token)
        : await api.resendVerification(email);
      setMessage(result.message);
      if (token) { setDone(true); window.history.replaceState(null, "", "/verify-email"); }
    } catch (err) { setError(err instanceof Error ? err.message : "Unable to continue. Try again."); }
    finally { setBusy(false); }
  }
  return <AuthLayout allowAuthenticated>
    <h1 className={styles.heading}>{done ? "You’re ready." : invite ? "Join your organization." : token ? "Verify your email." : "Check your inbox."}</h1>
    <p className={styles.intro}>{invite ? "Your administrator has invited you to A.T.A. Set up your account to accept the assigned role." : "Email verification activates your account. Links expire after 24 hours."}</p>
    {ready && !done && <form className={styles.form} onSubmit={submit}>
      {!token && <Field label="Email"><Input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></Field>}
      {invite && <>
        <Field label="Full name"><Input autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={200} required /></Field>
        <Field label="Password"><Input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} maxLength={72} required /></Field>
        <label className="flex items-start gap-3 text-sm text-muted"><input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} required />I accept the privacy notice. A.T.A. provides general legal information, not legal advice.</label>
      </>}
      <Button className={styles.submit} disabled={busy}>{busy ? "Please wait…" : token ? invite ? "Accept invitation" : "Verify email" : "Resend verification email"}</Button>
    </form>}
    {message && <p role="status" className="mt-5 rounded-lg border border-border p-4">{message}</p>}
    {error && <p role="alert" className="mt-5 text-danger">{error}{invite && " Ask your administrator to send a fresh invitation if the link has expired."}</p>}
    <p className={styles.alternate}><Link href="/login" onClick={logout}>Continue to sign in</Link></p>
  </AuthLayout>;
}
