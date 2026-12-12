# Next work — Review Desk

Updated **12 December 2026**, branch **`backend-global`**.

## Current checkpoint

**Phase 2A is implemented:** the visible workspace at `/review-desk` adds private review creation, questions/brief editing, retained document preview/attachment/reading, history and archive/restore. One read-only source-summary endpoint was added; schema remains **019**. TypeScript, Python/API import and production build checks passed. See the [2A handoff](REVIEW-DESK-2A-HANDOFF.md) for local activation and coverage limits. Behavioral tests remain deferred to the final phase.

The underlying [Phase 1 foundation](REVIEW-DESK-1-HANDOFF.md) retains immutable private revisions and source copies. Migration 019 was applied after `.local/backups/ata-before-review-019-20261212.dump`.

## Next: Phase 2B

Add the document/question grid and manual answer cells, then deliberate upload preparation with page-aware extraction and local OCR readiness. Preserve stable question/source identifiers and manual-vs-generated provenance. Existing retained snapshots have no page locations; do not infer PDF pages from extracted text. Any new persistence requires an additive migration and a retained backup first.

Phase 3 covers bounded cited answer runs; Phase 4 evidence/chronology; Phase 5 exports and final controlled validation. See the [five-phase plan](REVIEW-DESK-PLAN.md). Split larger work at runnable checkpoints if needed. Formal risk-report formatting and precedent comparison remain later roadmap scope.

## Earlier product status

Cockpit's seven checkpoints and Vault's five slices are implemented within their documented scopes. Court tracking is deliberately manual. Studio's four implementation phases and controlled validation are complete; real Word-host acceptance still requires certificate/sideload setup and host testing. See [DRAFTING-STUDIO-4-HANDOFF.md](DRAFTING-STUDIO-4-HANDOFF.md). That remaining acceptance does not cancel the user's explicit authorization to start Review Desk. Previous test counts do not validate the new feature.

## Preserve these boundaries

Stay on `backend-global`; preserve all uncommitted work. Organization super admins manage only their own organization and do not bypass private matter/review access. Review Desk sessions are author-private; only whole-matter editors may mutate them, and current whole-matter viewers may read their own retained work. Source copies require explicit retention acknowledgment. No automatic Vault publication, Studio import, provider calls or outbound messages. Back up before schema changes. Langflow remains optional and uninstalled.

## Resume prompt

> Continue A.T.A. on backend-global. Read docs/TEAM-HANDOFF.md, docs/REVIEW-DESK-PLAN.md and docs/REVIEW-DESK-2A-HANDOFF.md. Review Desk Phase 2A implements the visible private review workspace; schema remains 019. Start 2B: grid/manual cells and page-aware document preparation, including deliberate uploads and OCR readiness. Preserve pending work, organization/matter/author access, immutable snapshots, explicit retention, stable question/source IDs and retry/version semantics. Do not fabricate page citations or add silent provider traffic. Keep behavioral tests for the final phase, with appropriate syntax/type/build checks per slice. Studio Word-host acceptance remains separate.
