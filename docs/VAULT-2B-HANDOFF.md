# Firm Vault 2B — source-backed answers and final validation

Updated **6 December 2026** on **`backend-global`**; implementation/validation ran across 5–6 December. This completes the five planned Vault implementation checkpoints: 0, 1A, 1B, 2A, and 2B. Production readiness and live-provider evaluation are separate work. Preserve the pending changes; no commit or push was made.

## Delivered behavior

**Answer from sources** retrieves up to six excerpts from current publications the signed-in user may read. By default it returns the original quotations with publication title, version, and a **Read evidence** control. That control revalidates access and opens the cited text with surrounding context. References identify published-text character positions, not original PDF pages.

Optional AI synthesis requires both `VAULT_ANSWERS_ENABLED=true` and a configured LLM, plus explicit consent in the request/UI to send the question and permitted excerpts to that provider. The default is **false**. Semantic search is an independent opt-in and remains disabled locally. No live AI/embedding request, firm-material indexing, or email delivery was performed during this checkpoint's validation.

Generated responses must use a bounded JSON structure, known source identifiers, and exact contiguous quotations. Unknown citations, fabricated quotations, invalid output, timeouts, or provider errors fall back to original quotations. An explicit insufficient-evidence response does not pretend to answer. These checks establish quote identity, **not that an AI interpretation logically follows from its quotes**; the UI states this limitation.

Questions, titles, and source passages remain untrusted data, separate from system instructions. Generation disables web search and does not invoke tools. Source text and rejected model output are not included in error responses. Answers are not persisted. Search coverage and partial-result warnings remain visible.

Permissions/publications are checked again before returning an answer. Provider work runs outside the organization lock so a concurrent revocation can complete; a changed authorized candidate set causes a 409 response and discards the answer. The source reader performs its own current-access check.

## Source-integrity fix

Final review found that `analyze_upload` could replace text extracted from a non-image file with the model's `extracted_text` field, including paraphrased content or the stub provider's prompt echo. Non-image uploads now retain deterministic extracted text separately from AI analysis. TXT/CSV cases and the actual stub pipeline have regression coverage. Existing image OCR behavior and extraction limits remain; this is not proof of complete extraction for every format. Previously stored source text is not rewritten automatically and should be reviewed before publication.

## Contracts and files

- `POST /api/vault/answers`: `query` (maximum 500 characters), optional `collection_id`, `mode` (`keyword` or `hybrid`), `synthesis` (`extractive` or `generated`), and `acknowledge_provider`. Authentication, rate limiting, and `Cache-Control: no-store` apply.
- Response includes `status`, `claims`, `sources`, `coverage`, and `notice`. Statuses: `extractive`, `generated`, `insufficient_sources`, `insufficient_evidence`, `generation_disabled`, `provider_unavailable`, `invalid_grounding`.
- `GET /api/vault/search/status` now includes `generation_available`; this is configuration availability, not a live provider-health probe.
- Backend: `backend/app/services/vault_answers.py`, Vault API/schema/config, and `backend/app/services/document_analysis.py`.
- UI/contracts: `apps/web/src/components/vault/vault-search.tsx`, shared types, and API client.
- Regression coverage: `backend/tests/test_vault_workflows.py`; strengthened external-service isolation in `backend/tests/conftest.py`.
- Guarded synthetic browser setup: `backend/tests/vault_browser_fixture.py`. Its public test credentials must only be used on a disposable `ata_org_test_` database.

## Backend and build checks

**137 backend tests passed in 96.37 seconds**, with no failures or skips in the final run after the extraction fix. This includes the earlier Cockpit/organization/retrieval suites and 35 new Vault workflow/grounding/extraction cases. A fresh disposable database was migrated through 001–017.

Covered paths include private/restricted/organization access, cross-organization and admin non-bypass, inactive/unverified users, source ownership, publication retries and concurrency, preview/version conflicts, retained copies after source deletion, archive/transfer/withdrawal, source-reference invalidation, keyword Unicode/numeric behavior, incomplete/corrupt snapshots, controlled semantic indexes, compatibility and budget checks, provider fallback, revocation during retrieval/generation, grounding rejection/refusal, HTTP upload with a controlled extractor, and populated-downgrade guards. The source-instruction test verifies prompt separation with a controlled provider; it is not a live prompt-injection robustness evaluation.

Tests cleared AI keys, disabled semantic search/generation by default, blocked live LLM/email functions and real HTTP transports, and explicitly substituted controlled responses where needed. Database access used disposable PostgreSQL data. Production frontend builds passed compiler/type/lint checks for both the main image and isolated browser image.

## Browser acceptance

The isolated browser app used ports 3001/8001, a disposable database, blank AI keys, disabled embeddings/answers, and a non-delivering SMTP configuration. Synthetic records only:

- Signed in, created a private collection, selected a saved synthetic source, reviewed the exact text/audience, acknowledged the retained copy, and published.
- Opened the published-text reader and version-history controls.
- Requested **Answer from sources** for `notice`, verified the quoted passage and version citation, and opened its revalidated source context.
- Inspected the answer/evidence layout at the default viewport and evidence at requested mobile/desktop viewport sizes; no console errors were reported in the final inspected session. The embedded browser clipped the desktop screenshot, so this is a limited responsive smoke check, not a complete visual/accessibility audit.

A browser-tool timeout was recovered without repeating publication. An ambiguous automation locator was narrowed to the publication dialog. Neither was an established application defect. Browser file-picker upload, every permission-management control, all breakpoints, cancellation races, and all empty/error layouts were not manually exercised; relevant API paths have the bounded coverage above.

## Restore and local installation

- Latest schema remains **017**; 2B adds no migration. The pre-017 main backup remains `.local/backups/ata-before-vault-017-20261205.dump`.
- Synthetic source DB: `ata_org_test_vault_final_20261205`; restored into separate `ata_org_test_vault_restore_20261205` using `pg_dump -Fc` / `pg_restore --exit-on-error`.
- Restore succeeded. Full-row digests and counts matched for all five Vault tables: 2 collections, 2 documents, 2 versions, 0 grants, 0 indexes; both databases report migration 017. This rehearsal does not establish recovery of populated grants/indexes, original upload files, encryption-key recovery, or the main production database.
- Retained synthetic archive: `.local/backups/ata-vault-final-validation-20261205.dump` (ignored local file). Both disposable databases remain for inspection; they contain synthetic accounts and must never be promoted to production.
- The main `ata-web` image was rebuilt and activated; Next.js reported ready at `http://localhost:3000`. Backend files are bind mounted into the existing API. Main database test writes were avoided.
- Temporary browser containers `ata-vault-browser-api` and `ata-vault-browser-web` were removed after acceptance. Existing main services/volumes remain. Do not use `down -v`.

## Limits, rollback, and next

The 2A retrieval bounds still apply: at most 200 newest accessible publications, an 8,000,000-character encrypted-payload budget, a separate bounded index budget, and at most two excerpts per document. Source extraction can omit/truncate content. Older versions and withdrawn/archived publications are excluded. Keyword retrieval and controlled vector fixtures do not measure real legal relevance.

To disable optional synthesis, leave/set `VAULT_ANSWERS_ENABLED=false` and restart the API as required by configuration loading. Leave semantic search disabled unless separately approved. The quoted-source path needs no new tables; UI/API rollback can preserve additive 016/017 storage. Populated migration downgrades intentionally refuse destructive rollback. A full backup restore would lose later writes and requires a separate recovery decision.

Next recommended work is a small controlled firm pilot using [VAULT-PILOT-CHECKLIST.md](VAULT-PILOT-CHECKLIST.md), then the next product module. Live provider quality/cost, tenant security review, realistic load, full document-format acceptance, original-file/key backup recovery, email delivery, and production operations remain unverified here. See [NEXT-PHASES.md](NEXT-PHASES.md).
