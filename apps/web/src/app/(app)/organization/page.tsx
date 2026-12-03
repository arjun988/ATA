"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { Building2, MailPlus, ShieldCheck, Users } from "lucide-react";
import type { User } from "@ata/shared-types";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/input";
import styles from "./page.module.css";

type Role = User["organization_role"];
const labels: Record<Role, string> = { super_admin: "Super admin", admin: "Admin", member: "Member" };
type Invitation = Awaited<ReturnType<typeof api.organizationInvitations>>[number];

function MemberRow({ member, canManage, superAdmin, busy, update }: {
  member: User; canManage: boolean; superAdmin: boolean; busy: boolean;
  update: (member: User, role: Role, active: boolean) => void;
}) {
  const [role, setRole] = useState(member.organization_role);
  useEffect(() => setRole(member.organization_role), [member.organization_role]);
  return <tr>
    <td><strong>{member.full_name}</strong><span>{member.email}</span></td>
    <td>{canManage && superAdmin ? <Select aria-label={`Role for ${member.email}`} value={role} disabled={busy} onChange={(e) => setRole(e.target.value as Role)}>{Object.entries(labels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</Select> : labels[member.organization_role]}</td>
    <td><span className={styles.status}>{!member.is_active ? "Suspended" : member.email_verified_at ? "Active" : "Awaiting verification"}</span></td>
    <td><div className={styles.rowActions}>{canManage && <>
      {role !== member.organization_role && <Button size="sm" disabled={busy} onClick={() => update(member, role, member.is_active)}>Save role</Button>}
      <Button size="sm" variant="outline" disabled={busy} onClick={() => update(member, member.organization_role, !member.is_active)}>{member.is_active ? "Suspend" : "Restore"}</Button>
    </>}</div></td>
  </tr>;
}

export default function OrganizationPage() {
  const { user, refreshUser } = useAuth();
  const [org, setOrg] = useState<Awaited<ReturnType<typeof api.organization>> | null>(null);
  const [members, setMembers] = useState<User[]>([]);
  const [invites, setInvites] = useState<Invitation[]>([]);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("member");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const admin = user?.organization_role === "admin" || user?.organization_role === "super_admin";
  const superAdmin = user?.organization_role === "super_admin";
  const load = useCallback(async () => {
    const organization = await api.organization(); setOrg(organization); setName(organization.name);
    if (organization.role !== "member") {
      const [people, invitations] = await Promise.all([api.organizationMembers(), api.organizationInvitations()]);
      setMembers(people); setInvites(invitations);
    } else { setMembers([]); setInvites([]); }
  }, []);
  useEffect(() => { load().catch((e) => setError(e.message)); }, [load]);
  async function perform(action: () => Promise<unknown>, success: string) {
    setBusy(true); setError(""); setMessage("");
    try { await action(); setMessage(success); await refreshUser(); await load(); }
    catch (err) { setError(err instanceof Error ? err.message : "Unable to save. Please try again."); }
    finally { setBusy(false); }
  }
  function invite(e: FormEvent) { e.preventDefault(); void perform(async () => { await api.inviteMember(email, role); setEmail(""); }, "Invitation sent. The recipient will receive an email to activate their access."); }
  return <div className={styles.page}>
    <header className={styles.header}><div className={styles.eyebrow}><Building2 size={16} /> Organization</div><h1>{org?.name || "Your workspace"}</h1><p>Manage your team and the access they need.</p><span className={styles.role}><ShieldCheck size={15} />{user ? labels[user.organization_role] : "Loading…"}</span></header>
    {error && <div role="alert" className={styles.error}>{error} {!org && <button onClick={() => { setError(""); void load().catch((e) => setError(e.message)); }}>Retry</button>}</div>}
    {message && <div role="status" className={styles.notice}>{message}</div>}
    {!admin && org && <section className={styles.card}><h2>Your organization membership</h2><p>You have member access. Your administrator manages invitations and roles. Matters remain private unless explicitly shared with you.</p></section>}
    {admin && <>
      <div className={styles.columns}>
        <section className={styles.card}><h2><MailPlus size={19} />Invite a team member</h2><p>They will receive a secure invitation, valid for 24 hours.</p><form onSubmit={invite} className={styles.form}>
          <Field label="Email address"><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="colleague@organization.com" required /></Field>
          <Field label="Organization role"><Select value={role} onChange={(e) => setRole(e.target.value as Role)} disabled={busy}>{(superAdmin ? ["member", "admin", "super_admin"] as Role[] : ["member"] as Role[]).map((value) => <option key={value} value={value}>{labels[value]}</option>)}</Select></Field>
          <Button disabled={busy}>{busy ? "Please wait…" : "Send invitation"}</Button>
        </form></section>
        <section className={styles.card}><h2><ShieldCheck size={19} />Access within your organization</h2><dl className={styles.permissions}><dt>Super admin</dt><dd>Manage organization settings, all roles, and team access.</dd><dt>Admin</dt><dd>Invite members and suspend or restore member access.</dd><dt>Member</dt><dd>Use the tool and access their own or explicitly shared matters.</dd></dl><p>Administrative roles do not automatically grant access to private matters or conversations.</p></section>
      </div>
      <section className={styles.card}><h2><Users size={19} />Team members <small>{members.length}</small></h2><div className={styles.tableWrap}><table><thead><tr><th>Member</th><th>Role</th><th>Status</th><th>Actions</th></tr></thead><tbody>{members.map((member) => <MemberRow key={member.id} member={member} superAdmin={superAdmin} canManage={superAdmin || member.organization_role === "member"} busy={busy} update={(person, newRole, active) => { void perform(() => api.updateMember(person.id, newRole, active), "Member access updated."); }} />)}</tbody></table></div></section>
      <section className={styles.card}><h2>Pending invitations <small>{invites.length}</small></h2>{invites.length ? <div className={styles.invites}>{invites.map((invitation) => <div key={invitation.id}><div><strong>{invitation.email}</strong><p>{labels[invitation.role]} · Expires {new Date(invitation.expires_at).toLocaleString()}</p></div>{(superAdmin || invitation.role === "member") && <Button variant="outline" size="sm" disabled={busy} onClick={() => { void perform(() => api.revokeInvitation(invitation.id), "Invitation revoked."); }}>Revoke</Button>}</div>)}</div> : <p>No pending invitations. Use the form above to invite your team.</p>}</section>
      {superAdmin && <section className={styles.card}><h2>Organization settings</h2><form className={styles.rename} onSubmit={(e) => { e.preventDefault(); void perform(() => api.renameOrganization(name), "Organization name updated."); }}><Field label="Organization name"><Input minLength={2} maxLength={200} value={name} onChange={(e) => setName(e.target.value)} required /></Field><Button variant="outline" disabled={busy || name === org?.name}>Save name</Button></form></section>}
    </>}
  </div>;
}
