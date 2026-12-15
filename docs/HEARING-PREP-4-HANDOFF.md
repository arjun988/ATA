# Hearing Prep Simulator · Phase 4 handoff

**15 December 2026 · `backend-global` · Phase 4 of 5**

## Practise a follow-up

1. Open [Hearing Prep](http://localhost:3000/hearing-prep) and start or resume a private rehearsal. Retain a passage or answer the first question to make **Add follow-up** available.
2. Choose **Local rules** and select up to three retained passages and two saved answers. Try an adverse authority alongside your earlier position. An R-number identifies a retained passage. An A-number identifies the answer to that question.
3. Choose **Preview selection**. Check the current role and question, the exact input text and the source labels. Confirm the selection and choose **Create local challenge**.
4. Read the challenge and excerpts. If browser speech is enabled, **Read follow-up** reads the question. Answer the original question and follow-up in the same response. Select the citations you relied on separately. You can dismiss the challenge before saving and continue with the scripted question.
5. Saving or skipping stores the challenge with that turn. The transcript distinguishes local and model-selected questions. The original five questions, scripted interruptions and manual citation links remain independent.

Only one follow-up can be active on a turn. It remains available after closing and reopening the rehearsal. If another tab changes it, refresh saved progress before continuing. Unsaved response text stays in the open editor only.

## Scope and limitations

- Local rules prioritize adverse material and select passages using wording shared with the question or another selection. One source can prompt a challenge about context, foundation, limits or distinguishing an authority. Two can prompt a comparison. The simulator never infers that the two sources actually conflict.
- **Optional AI is disabled locally.** When enabled, the model selects an angle and one or two exact excerpts. A.T.A. checks the labels, quotation matches and angle compatibility, then uses a role-specific question template. The model cannot insert a new authority or write a free-form legal conclusion into the follow-up. The feature does not search for new case law.
- The preview shows the matter-specific input. The model request also contains fixed task instructions. The selected role, current question, labels, classifications and selected text can include confidential details. The unsaved answer, audio, private notes, document files and unselected passages are excluded. Confirm the displayed model and processing terms separately for each request.
- Offsets count Unicode characters in the selected passage or answer from zero, with the end excluded. If words recur, the first exact match is shown. Verify the underlying record, any library summary or manually supplied authority, and the surrounding context.

## Engineering

The four routes below extend `/api/hearing-prep/matters/{case_id}/sessions/{session_id}`. Each requires the author and current whole-matter editing access. Authors with viewer access can still read their saved transcript.

| Method | Suffix | Purpose |
| --- | --- | --- |
| POST | `/followups/preview` | Rebuild selected context from saved rows and return the model, availability and a scope token. |
| POST | `/followups` | Confirm the exact scope, version and model. Save a local challenge or schedule one model selection. |
| GET | `/followups/current` | Check current status without downloading the entire transcript. |
| POST | `/followups/{id}/dismiss` | Cancel pending work or dismiss a ready or failed request. |

The existing turn endpoint accepts an optional `followup_id`. It binds the exact active challenge to the answer or skip in the same transaction. Earlier typed and dictated requests keep their retry fingerprints. The application stores request details and checked results with its existing encryption helpers. Dismissal is a state change. It does not erase the request history.

The application flag `HEARING_ADAPTIVE_ENABLED` defaults to false. `HEARING_ADAPTIVE_MODEL` falls back to `LITELLM_MODEL`. A matching configured provider key and explicit user approval are both required. No key is included in the preview. The in-process background task checks access and scope before the provider request and again before storing a result. No database transaction spans the model call. A duplicate request ID cannot schedule a second call. Cancellation prevents late publication but cannot recall data already sent or reverse charges. Pending work expires after 90 seconds. If the API restarts or a provider fails, dismiss the pending or failed request to continue. No automatic resend occurs.

Relevant files include `backend/app/services/hearing_followups.py`, `backend/app/services/hearing_questions.py`, the Hearing Prep schemas, models and routes, and `apps/web/src/components/hearing-prep/followup.tsx`.

## Installation

The pre-026 backup is `.local/backups/ata-before-hearing-026-20261215.dump` (207,379 bytes, 377 archive entries). The archive directory was readable and the retained copy matched the original checksum. A restore was not attempted. Migration 026 added `hearing_followups` with one active request per turn and downgrade protection. Older turns were left intact. Schema 026 and zero follow-up rows were confirmed during installation. All 11 Hearing Prep routes imported, TypeScript passed and the model flag was off.

The production build passed with lint and type checks and generated all 21 pages. API, web and review worker images were activated locally with existing volumes preserved. Startup logs confirmed all three services were ready. No live model calls or authenticated rehearsal checks were run.

## Remaining phase

**Phase 5** adds a weak-point report, proposed outline, controlled validation and final handoff. Include stale previews, wrong-session references, duplicate request IDs, concurrent turns, rejected model quotations, late responses, access loss, cancellation, expiration, voice fallback and older transcript compatibility. Use synthetic data and controlled providers. See the [five-phase plan](HEARING-PREP-PLAN.md).
