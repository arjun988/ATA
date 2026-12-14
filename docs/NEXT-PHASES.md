# Next work — Review Desk

Updated **14 December 2026** on `backend-global`.

## Current checkpoint

**Review Desk is complete through Phase 5.** The [final handoff](REVIEW-DESK-5-HANDOFF.md) covers private Excel exports, isolated validation, installation and remaining limitations.

Open **Review Desk → select a matter → Open review → Export**. Select manual answers, confirmed evidence and chronology, or a finished generated run. Preview the selection and confirm private handling before downloading.

Migration **023** added the evidence register and its history. The pre-migration database backup is `.local/backups/ata-before-review-023-20261213.dump`. The existing `review-worker` Compose profile handles evidence and answer runs.

## Next decision

No further Review Desk implementation phase is scheduled. Before wider deployment, check representative firm scans and workbook readability in the team's spreadsheet application. Any live provider exercise requires an explicit decision about data and costs.

Hearing Prep Simulator is the next proposed product. It has not been started. See the [five-phase record](REVIEW-DESK-PLAN.md) and [validation report](REGRESSION-REPORT.md).

## Earlier product status

Cockpit's seven checkpoints and Vault's five slices are implemented within their documented scopes. Court tracking is deliberately manual. Studio's four implementation phases and controlled validation are complete; real Word-host acceptance still requires certificate/sideload setup and host testing. See [DRAFTING-STUDIO-4-HANDOFF.md](DRAFTING-STUDIO-4-HANDOFF.md). Previous test counts do not validate Review Desk.

## Preserve these boundaries

Stay on `backend-global`; preserve all pending work and existing commits. Organization super admins have no private-matter/review bypass. Reviews remain author-private with current whole-matter access required. Uploading adds a matter document visible to authorized matter members; retaining a private source copy is a separate acknowledgment. Old snapshots without page metadata must stay honestly unpaged. OCR installation does not establish accuracy. No automatic Vault publication, Studio import, provider traffic or outbound messages. Back up before schema changes. Langflow remains optional and uninstalled.

## Resume prompt

> Continue A.T.A. on `backend-global`. Read `docs/TEAM-HANDOFF.md` and `docs/REVIEW-DESK-5-HANDOFF.md`. Review Desk has completed its five planned phases. Preserve private reviews, existing work and provider defaults. Confirm the next product scope before implementation.
