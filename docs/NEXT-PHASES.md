# Next work — firm acceptance

Updated **15 December 2026** on `backend-global`.

## Current checkpoint

**All five planned Hearing Prep phases are implemented.** Open [Hearing Prep](http://localhost:3000/hearing-prep) and choose **View debrief** on a completed rehearsal. See the [final handoff](HEARING-PREP-5-HANDOFF.md).

Local rules are available with no model call. Optional model selection is disabled locally. Speech remains optional and may use the browser's remote speech service. Verify authority text separately.

Migration **026** added hearing follow-ups. The pre-migration backup is `.local/backups/ata-before-hearing-026-20261215.dump`. Existing Review Desk jobs still use the `review-worker` Compose profile.

## Recommended next checkpoint

Run a supervised pilot with approved sample matters. Have lawyers check the source links, challenge wording and usefulness of the proposed outline. Compare both roles and capture missed or misleading warnings.

Check microphone permissions, dictation accuracy, playback and cancellation on the firm's actual browsers and devices. Keep external services disabled unless separately approved.

## Earlier product status

Cockpit, Firm Vault, Drafting Studio and Review Desk have reached their planned implementation checkpoints. Court tracking remains manual. Native Word acceptance and representative firm documents still require separate checks. See the [Studio handoff](DRAFTING-STUDIO-4-HANDOFF.md) and [Review Desk handoff](REVIEW-DESK-5-HANDOFF.md).

## Preserve these boundaries

Stay on `backend-global`; preserve all pending work and existing commits. Organization super admins have no private-matter/review bypass. Reviews remain author-private with current whole-matter access required. Uploading adds a matter document visible to authorized matter members; retaining a private source copy is a separate acknowledgment. Old snapshots without page metadata must stay honestly unpaged. OCR installation does not establish accuracy. No automatic Vault publication, Studio import, provider traffic or outbound messages. Back up before schema changes. Langflow remains optional and uninstalled.

## Resume prompt

> Continue A.T.A. on `backend-global`. Read `docs/TEAM-HANDOFF.md` and `docs/HEARING-PREP-5-HANDOFF.md`. The five planned product implementations have reached their local checkpoints. Preserve pending work, private access boundaries and disabled external transports. Confirm the pilot scope before working with firm data.
