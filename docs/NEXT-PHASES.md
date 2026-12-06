# Next work — Drafting Studio

Updated **6 December 2026**, branch `backend-global`.

## Current checkpoint

**Latest: Phase 2A implemented; next is 2B.** The user split Phase 2 at 32% remaining usage. Read [DRAFTING-STUDIO-2A-HANDOFF.md](DRAFTING-STUDIO-2A-HANDOFF.md): `/studio` now provides template management, published-template selection, and private matter draft editing. **2B** covers dictation, revision history/recovery, stronger unsaved-work handling, and export. Migration remains 018; behavioral tests stay deferred to Phase 4. Phase 1 notes below describe the underlying foundation.

The underlying **Phase 1** provides backend templates, explicit firm publication, private matter drafts, immutable revisions, and typed client contracts. Its historical delivery is recorded in [DRAFTING-STUDIO-1-HANDOFF.md](DRAFTING-STUDIO-1-HANDOFF.md); Phase 2A now supplies the first Studio UI.

Migration **018** applied after `.local/backups/ata-before-drafting-018-20261206.dump`. Python syntax and TypeScript checks passed; API startup completed. Behavioral tests are deferred until the final phase. Earlier Vault tests do not validate Studio.

## Four phases

1. **Foundation — implemented:** storage, permissions, template publication, private drafts/revisions, API/client contracts.
2. **Drafting workspace — split:** 2A template management/basic editing is implemented; 2B dictation, revision recovery, and reviewed export is next.
3. **Assisted drafting and review:** firm-style suggestions, explicit apply, citation review with unverified labels, old-to-new code suggestions.
4. **Word add-in and final validation:** Word task pane, authenticated access, explicit document writes, then deferred backend/UI/export/host acceptance and handoff.

See [DRAFTING-STUDIO-PLAN.md](DRAFTING-STUDIO-PLAN.md) for scope, existing components, and acceptance backlog. Split larger phases into smaller checkpoints if usage is tight. Four phases are not a guarantee of four sessions or a particular five-hour allowance.

## Earlier Vault status

All five planned Vault slices are implemented. Final controlled validation passed 137 backend tests, production builds, selected browser workflows, and a synthetic database-only restore. Exact coverage: [VAULT-2B-HANDOFF.md](VAULT-2B-HANDOFF.md). Semantic search and AI synthesis remain disabled. The [controlled pilot checklist](VAULT-PILOT-CHECKLIST.md) remains separate acceptance work; it does not block the user's explicit request to start Studio.

## Preserve these boundaries

Stay on `backend-global` and preserve uncommitted work. Organization super admins manage only their own organization; administrative status does not unlock private matters, collections, or Studio drafts. Keep Cockpit APIs, retained publications, private drafts, and restrained UI. Back up before schema changes.

Reuse existing Draft/Analysis, dictation, export, research, and code-map components where appropriate; do not silently overwrite existing work products. Word integration remains in Studio scope. Langflow is optional and uninstalled. Paid provider traffic, bulk firm indexing, and external messages need an explicitly agreed scope.

## Resume prompt

> Continue A.T.A. on backend-global. Read docs/TEAM-HANDOFF.md, docs/DRAFTING-STUDIO-PLAN.md, and docs/DRAFTING-STUDIO-2A-HANDOFF.md. Start 2B: dictation, revision history/recovery, stronger unsaved-work handling, and reviewed export. Preserve the new /studio workspace, existing Draft/Analysis tools, permissions, and pending changes. Keep providers disabled and behavioral tests deferred until Phase 4, with syntax/type/build checks at each checkpoint. Update the handoff with actual work and limits.
