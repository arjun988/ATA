# Next work — Review Desk

Updated **13 December 2026**, branch **`backend-global`**.

## Current checkpoint

**Phase 3B is implemented:** separately enabled generated suggestions, bounded selected source context, strict quotation checks, leased provider calls and immutable reviewer decisions. The Evidence runs tab keeps local candidates, suggestions and human decisions distinct from manual answers. Generation remains **disabled locally**. See [REVIEW-DESK-3B-HANDOFF.md](REVIEW-DESK-3B-HANDOFF.md) for activation and validation status.

Phase 2B's manual grid, historical cells and local PDF/image/text preparation remain available. Its installation checks did not establish OCR accuracy. Behavioral validation remains deferred to Phase 5.

Schema **022** applied after `.local/backups/ata-before-review-022-20261213.dump`. Generation mode, leases and reviewer decisions are separate from manual cells. The optional Compose `review-worker` profile runs local preparation and explicitly enabled generation; interrupted provider calls are never automatically resent.

## Next: Phase 4

Implement source-linked evidence/event capture, candidate contradictions/gaps, chronology and explicit human confirmation/correction. Preserve original source and question provenance, private matter access and immutable history. Treat model-extracted statements and dates as review candidates; do not silently publish them into the matter timeline or mark discrepancies as established facts. Split this phase if needed at a usable checkpoint.

**Two major phases remain: 4 and 5.** Phase 5 provides reviewed working-copy exports and final controlled validation. See the [five-phase plan](REVIEW-DESK-PLAN.md). Formal risk-report formatting and precedent comparison remain later roadmap scope.

## Earlier product status

Cockpit's seven checkpoints and Vault's five slices are implemented within their documented scopes. Court tracking is deliberately manual. Studio's four implementation phases and controlled validation are complete; real Word-host acceptance still requires certificate/sideload setup and host testing. See [DRAFTING-STUDIO-4-HANDOFF.md](DRAFTING-STUDIO-4-HANDOFF.md). Previous test counts do not validate Review Desk.

## Preserve these boundaries

Stay on `backend-global`; preserve all pending work and existing commits. Organization super admins have no private-matter/review bypass. Reviews remain author-private with current whole-matter access required. Uploading adds a matter document visible to authorized matter members; retaining a private source copy is a separate acknowledgment. Old snapshots without page metadata must stay honestly unpaged. OCR installation does not establish accuracy. No automatic Vault publication, Studio import, provider traffic or outbound messages. Back up before schema changes. Langflow remains optional and uninstalled.

## Resume prompt

> Continue A.T.A. on backend-global. Read docs/TEAM-HANDOFF.md, docs/REVIEW-DESK-PLAN.md and docs/REVIEW-DESK-3B-HANDOFF.md. Review Desk 3B implements opt-in generated suggestions, exact quotation checks, leased processing and separate immutable reviewer decisions; schema is 022 and generation is disabled locally. Start Phase 4: source-linked evidence/event capture, candidate contradictions/gaps, chronology and explicit human confirmation/correction. Preserve private matter access, manual/generated provenance, stable IDs, immutable history and explicit provider scope. Keep behavioral tests for Phase 5; run appropriate syntax/type/build checks per slice. Do not invoke live providers or publish to shared matter records automatically. Studio Word-host acceptance remains separate.
