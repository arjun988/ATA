# Proposed next work — Firm Vault

Prepared 4 December 2026 on `backend-global`. This is a plan, not an implemented feature or authorization to connect external services. The current request was regression testing and planning; the broader product roadmap still contains four later products after the Cockpit: Firm Vault, Drafting Studio, Review Desk, and Hearing Prep Simulator.

## Start with the retrieval foundation

The recommended next implementation checkpoint is **Vault 0: retrieval reliability and scope**. Existing document uploads, extraction grids, and retrieval code already cover parts of this area. Inspect and reuse them before adding another storage or upload system. The known pseudo-embedding fallback must be addressed before describing firm-wide semantic retrieval as reliable.

| Checkpoint | Deliverable | Completion boundary |
| --- | --- | --- |
| Vault 0 — foundation | Inventory existing document/retrieval paths, select one supported embedding configuration, make unavailable-provider behavior explicit, and document index model/dimensions/version plus a safe reindex plan. | Deterministic retrieval checks pass; failed embedding generation is visible; no silent mixing of old/new vector spaces. Preserve existing data and do not start a bulk reindex without a concrete migration checkpoint. |
| Vault 1A — storage and access | Organization-scoped knowledge collections, document metadata and versions, private/shared visibility, and reusable existing ingestion services. | Cross-organization, unauthorized collection, and revoked-access requests fail; matter-private material is not automatically promoted to the firm collection. |
| Vault 1B — usable library | Restrained library UI, upload progress, extraction/indexing states, retryable failures, document preview, and explicit publishing into authorized collections. | A user can add, find, preview, and manage a synthetic document; another authorized member sees only shared content. |
| Vault 2A — permission-aware search | Keyword and semantic retrieval with permission filtering, version identity, and source page/section references where extraction supports them. | Unauthorized snippets/counts are not exposed; deleted or superseded content is excluded appropriately; empty results are handled honestly. |
| Vault 2B — grounded answers and pilot | Answers linked to permitted source excerpts, clear uncertainty, retrieval evaluation fixtures, and a small firm pilot checklist. | Grounding and refusal cases are reviewed; the response distinguishes sources from inference; handoff includes measured limitations and rollback steps. |

These are proposed implementation slices, to refine against the original feature specification at each kickoff. They are not a guarantee of session duration or usage consumption. Start with Vault 0 only; each later slice should remain independently reviewable and resumable.

## Keep each session resumable

At the end of each slice, leave a runnable checkpoint, targeted verification results, exact pending work, migration/backup status, and updated team handoff. Avoid beginning the next schema change or long reindex near the end of a session. A saved checkpoint matters more than estimating the remaining usage percentage.

Keep the `backend-global` branch unless the user changes it. Organization super admins remain scoped to their own organization, and their role never grants automatic access to private matters. Preserve current cockpit APIs and private drafts. Additive storage changes need a backup and rollback plan.

Langflow remains optional and has not been added. Decide whether an adapter is useful when a concrete retrieval/generation workflow needs it; authorization, validated writes, and approval stay in A.T.A.'s backend. Provider availability and cost need a controlled exercise separate from deterministic regression tests.

## Separate follow-up acceptance

The [regression report](REGRESSION-REPORT.md) records the checks completed and the remaining gaps. Before a real firm pilot, prioritize document upload/extraction/export coverage, live dictation and conversation streaming, controlled provider-quality evaluation, retrieval remediation, production configuration/security review, and backup restoration. Automatic court synchronization remains dependent on authorized API access. Sending client emails, task reminders, calendar sync, billing exports, and meeting recording remain separate scopes.

## Resume prompt

> Continue A.T.A. on backend-global. Read docs/TEAM-HANDOFF.md, docs/REGRESSION-REPORT.md, and docs/NEXT-PHASES.md. Start Vault 0 only: inspect existing ingestion/retrieval and resolve the documented embedding fallback safely, with explicit index identity and a reviewable reindex plan. Preserve organization/matter boundaries and current cockpit functionality. Do not silently reindex existing data or add email delivery or automatic court integrations. Finish a bounded checkpoint with focused checks and an updated handoff.
