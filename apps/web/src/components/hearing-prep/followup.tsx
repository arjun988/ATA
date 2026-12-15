"use client";

import { useEffect, useRef, useState } from "react";
import { MessageSquarePlus, Volume2 } from "lucide-react";
import type { HearingFollowup, HearingFollowupPreview, HearingFollowupScope, HearingSession } from "@ata/shared-types";
import { api } from "@/lib/api";
import { ErrorNotice, message, Modal } from "@/components/vault/vault-common";
import common from "@/components/vault/vault.module.css";
import styles from "./hearing.module.css";

type ConfigureProps = { session: HearingSession; close: () => void; apply: (job: HearingFollowup) => void };

function Configure({ session, close, apply }: ConfigureProps) {
  const [scope, setScope] = useState<HearingFollowupScope>({
    version: session.version, mode: "local", reference_ids: [], turn_ids: [],
  });
  const [preview, setPreview] = useState<HearingFollowupPreview | null>(null);
  const [reviewed, setReviewed] = useState(false), [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const request = useRef(""), lock = useRef(false);
  const model = scope.mode === "model";
  const answers = session.turns.filter((t) => t.action === "answer");
  const count = scope.turn_ids.length + scope.reference_ids.length;
  function change(next: Partial<HearingFollowupScope>) {
    setScope({ ...scope, ...next }); setPreview(null); setReviewed(false); setConsent(false); setError("");
    request.current = "";
  }
  function option(field: "reference_ids" | "turn_ids", id: string, label: string, text: string) {
    const ids = scope[field], checked = ids.includes(id);
    const full = ids.length >= (field === "turn_ids" ? 2 : 3);
    return <label key={id} className={common.check}>
      <input type="checkbox" checked={checked} disabled={busy || (!checked && full)}
        onChange={() => change({ [field]: checked ? ids.filter((v) => v !== id) : [...ids, id] })} />
      <span><strong>{label}</strong><br />{text.length > 180 ? text.slice(0, 180) + "…" : text}</span>
    </label>;
  }
  async function run() {
    if (lock.current || !count) return;
    lock.current = true; setBusy(true); setError("");
    try {
      if (!preview) {
        setPreview(await api.previewHearingFollowup(session.case_id, session.id, scope));
        return;
      }
      if (!reviewed || !preview.available || (model && !consent)) return;
      if (!request.current) request.current = crypto.randomUUID();
      apply(await api.createHearingFollowup(session.case_id, session.id, {
        ...scope, request_id: request.current, token: preview.token, model: preview.model,
        acknowledge_scope: reviewed, acknowledge_provider: model && consent,
      }));
    } catch (err) { setError(message(err)); }
    finally { lock.current = false; setBusy(false); }
  }
  return <Modal title="Build a follow-up" busy={busy} wide onClose={() => { if (!lock.current) close(); }}>
    <div className={styles.followForm}>
      {!preview ? <>
        <p>Choose a passage or a saved answer to challenge. This adds a question to your current turn.</p>
        <div className={common.actions}>
          {(["local", "model"] as const).map((mode) => <button key={mode} disabled={busy} aria-pressed={scope.mode === mode}
            className={scope.mode === mode ? common.primary : common.button} onClick={() => change({ mode })}>
            {mode === "local" ? "Local rules" : "Optional AI"}</button>)}
        </div>
        <p className={common.muted}>{model ? "Preview the material and check model availability before deciding whether to send it." :
          "Local rules prioritize adverse material and compare wording with your current question. No external model is used."}</p>
        <h3>Retained passages · {scope.reference_ids.length}/3</h3>
        {!session.references.length && <p className={common.muted}>Use Add passage in your rehearsal to bring in a record or authority.</p>}
        {session.references.map((ref) => option("reference_ids", ref.id,
          `R${ref.number} · ${ref.kind} · ${ref.stance} · ${ref.source.title}`, ref.quote))}
        <h3>Earlier answers · {scope.turn_ids.length}/2</h3>
        {!answers.length && <p className={common.muted}>Saved answers will appear here after the first response.</p>}
        {answers.map((turn) => option("turn_ids", turn.id, `A${turn.number} · Answer to question ${turn.number}`, turn.answer))}
      </> : <>
        <div className={styles.line}><h3>{model ? "Model input preview" : "Local input preview"}</h3>
          <button className={common.textButton} disabled={busy} onClick={() => change({})}>Change selection</button>
        </div>
        <p className={common.muted}>Only the role, current question and selected items shown below are included. Check the wording for confidential details. Draft text, audio, private notes and original files are excluded.</p>
        <div className={styles.scope}>
          <strong>{preview.context.role === "bench" ? "Bench" : "Opposing counsel"} · Current question</strong>
          <p>{preview.context.question}</p>
          {preview.context.items.map((item) => <div key={item.label}>
            <strong>{item.label} · {item.kind} · {item.stance} · {item.origin.replaceAll("_", " ")}</strong>
            <p>{item.text}</p>
          </div>)}
        </div>
        {model && !preview.available && <div className={common.notice}>AI selection is unavailable. You can use the same material with local rules.
          <button className={common.textButton} onClick={() => change({ mode: "local" })}>Use local rules</button>
        </div>}
        {preview.available && <>
          <label className={common.check}><input type="checkbox" checked={reviewed} disabled={busy} onChange={(e) => setReviewed(e.target.checked)} />
            I reviewed this selection for this rehearsal.</label>
          {model && <label className={common.check}><input type="checkbox" checked={consent} disabled={busy} onChange={(e) => setConsent(e.target.checked)} />
            I authorize sending the displayed input to {preview.model} for one challenge. The provider selects the angle and quotations. Its terms and charges may apply.</label>}
        </>}
      </>}
      <ErrorNotice error={error} />
      {error && <p className={common.muted}>If a request may have succeeded, close this panel and refresh saved progress before starting another request.</p>}
      <div className={common.actions}>
        <button className={common.primary} disabled={busy || !count || (!!preview && (!preview.available || !reviewed || (model && !consent)))}
          onClick={() => void run()}>{busy ? "Working…" : !preview ? "Preview selection" : model ? "Send approved input" : "Create local challenge"}</button>
        <button className={common.button} disabled={busy} onClick={close}>Cancel</button>
      </div>
    </div>
  </Modal>;
}

export function Challenge({ job, session }: { job: HearingFollowup; session: HearingSession }) {
  const challenge = job.challenge;
  if (!challenge) return null;
  return <div className={styles.followup}>
    <p className={common.eyebrow}>{job.mode === "local" ? "Local" : "AI-selected"} follow-up · {challenge.angle}</p>
    <p className={styles.followQuestion}>{challenge.question}</p>
    {challenge.anchors.map((a) => {
      const source = session.references.find((r) => "R" + r.number === a.label);
      return <div className={styles.anchor} key={a.label}>
        <strong>{a.label} · {source ? `${source.stance} ${source.kind} · ${source.source.title}` : `Earlier answer ${a.label.slice(1)}`}</strong>
        <blockquote>{a.quote}</blockquote>
        <small>Characters {a.start}–{a.end} in the {source ? "retained passage" : "saved answer"}</small>
      </div>;
    })}
    <p className={common.muted}>Considered {job.labels.join(", ")}{job.model && ` · ${job.model}`}. Only the selected text was checked. Verify the surrounding record and any authority. A challenge does not establish a contradiction.</p>
  </div>;
}

type FollowupProps = {
  session: HearingSession; disabled: boolean; editable: boolean;
  update: (job: HearingFollowup | null) => void; setBusy: (busy: boolean) => void;
  read?: (text: string) => void;
};

export function Followup({ session, disabled, editable, update, setBusy, read }: FollowupProps) {
  const [show, setShow] = useState(false), [error, setError] = useState("");
  const job = session.followup;
  const { id, case_id: caseId, version } = session;
  const pending = job?.state === "pending";
  useEffect(() => {
    if (!pending || !editable || disabled || error) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const result = await api.currentHearingFollowup(caseId, id);
        if (!live) return;
        if (result.version !== version || result.followup?.id !== job?.id) {
          setError("The rehearsal changed. Refresh saved progress."); return;
        }
        if (result.followup?.state === "pending") timer = setTimeout(refresh, 3000);
        else update(result.followup);
      } catch (err) { if (live) setError(message(err)); }
    }
    timer = setTimeout(refresh, 2000);
    return () => { live = false; clearTimeout(timer); };
  }, [caseId, id, version, job?.id, pending, editable, disabled, update, error]);

  async function dismiss() {
    if (!job || disabled) return;
    setBusy(true);
    try { await api.dismissHearingFollowup(caseId, id, job.id); update(null); setError(""); }
    catch (err) { setError(message(err)); }
    finally { setBusy(false); }
  }
  if (!job && !editable) return null;
  const hasInput = session.references.length > 0 || session.turns.some((t) => t.action === "answer");
  return <section className={styles.followForm} aria-label="Optional follow-up">
    {job ? <>
      <Challenge session={session} job={job} />
      {pending && <p className={common.muted} role="status">Selecting a challenge… Cancelling discards late results. A request already sent may still be billed.</p>}
      <ErrorNotice error={error || job.error || ""} retry={pending && error ? () => setError("") : undefined} />
      {editable && <div className={common.actions}>
        {read && job.challenge && <button className={common.button} disabled={disabled} onClick={() => read(job.challenge!.question)}><Volume2 size={15} />Read follow-up</button>}
        <button className={common.textButton} disabled={disabled} onClick={() => void dismiss()}>{pending ? "Cancel challenge" : "Dismiss follow-up"}</button>
      </div>}
    </> : <>
      <div className={common.actions}>
        <button className={common.button} disabled={disabled || !hasInput} onClick={() => setShow(true)}>
          <MessageSquarePlus size={16} />Add follow-up</button>
        {!hasInput && <span className={common.muted}>Retain a passage or save your first answer to begin.</span>}
      </div>
      {show && <Configure session={session} close={() => setShow(false)} apply={(value) => { setShow(false); update(value); }} />}
    </>}
  </section>;
}
