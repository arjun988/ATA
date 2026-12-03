"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { ArrowRight, Check, Loader2 } from "lucide-react";
import { SUPPORTED_LANGUAGES } from "@ata/shared-types";
import { useAuth } from "@/lib/auth-context";
import { AuthLayout } from "@/components/layout/auth-layout";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import styles from "@/components/layout/auth-layout.module.css";

export default function RegisterPage() {
  const { register } = useAuth();
  const [organizationName, setOrganizationName] = useState("");
  const [sent, setSent] = useState(false);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [language, setLanguage] = useState("en");
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!accepted) {
      setError("Please accept the privacy notice to continue.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await register({ email, password, full_name: fullName, preferred_language: language, organization_name: organizationName });
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed");
    } finally {
      setLoading(false);
    }
  }

  const strength = password.length >= 12 ? 3 : password.length >= 8 ? 2 : password.length > 0 ? 1 : 0;

  if (sent) return <AuthLayout><h1 className={styles.heading}>Check your email.</h1><p className={styles.intro}>We sent a verification link to {email}. Verify your email to activate your organization and sign in.</p><Link href="/verify-email" className={styles.alternate}>Need a new verification email?</Link><p className={styles.alternate}><Link href="/login">Return to sign in</Link></p></AuthLayout>;

  return (
    <AuthLayout>
      <h1 className={styles.heading}>Create your A.T.A. account.</h1>
      <p className={styles.intro}>Create an organization workspace. Invited team members should use their email invitation.</p>

      <form onSubmit={onSubmit} className={styles.form}>
        <Field label="Organization name"><Input autoComplete="organization" minLength={2} maxLength={200} value={organizationName} onChange={(e) => setOrganizationName(e.target.value)} required /></Field>
        <Field label="Full name">
          <Input className="h-10" autoComplete="name" placeholder="Priya Sharma" value={fullName} onChange={(e) => setFullName(e.target.value)} required />
        </Field>
        <Field label="Email">
          <Input className="h-10" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </Field>
        <div className={styles.passwordRow}>
          <Field label="Password">
            <Input
              className="h-10"
              type="password"
              autoComplete="new-password"
              placeholder="Min. 8 characters"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={8}
              required
            />
            <div className="mt-1.5 grid grid-cols-3 gap-1">
              {[1, 2, 3].map((i) => (
                <span
                  key={i}
                  className={cn(
                    "h-0.5 rounded-full transition",
                    strength >= i ? (strength === 1 ? "bg-danger" : strength === 2 ? "bg-rose" : "bg-success") : "bg-surface-2",
                  )}
                />
              ))}
            </div>
          </Field>
          <Field label="Language">
            <Select className="h-10" value={language} onChange={(e) => setLanguage(e.target.value)}>
              {SUPPORTED_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.native}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <button
          type="button"
          onClick={() => setAccepted((a) => !a)}
          className={`${styles.consent} flex w-full items-start gap-2.5 border border-border bg-surface px-3 py-2.5 text-left text-muted transition hover:border-accent/40`}
        >
          <span
            className={cn(
              "mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-[5px] border transition",
              accepted ? "border-accent bg-accent text-accent-foreground" : "border-border",
            )}
          >
            {accepted && <Check className="h-3 w-3" strokeWidth={3} />}
          </span>
          I accept the privacy notice. A.T.A. gives general legal information, not legal advice.
        </button>
        {error && <p className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}
        <Button className={`w-full ${styles.submit}`} disabled={loading}>
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <>Create account <ArrowRight className="h-4 w-4" /></>}
        </Button>
      </form>

      <p className={styles.alternate}>
        Already have an account?{" "}
        <Link href="/login" className="font-semibold text-accent hover:underline">
          Sign in.
        </Link>
      </p>
    </AuthLayout>
  );
}
