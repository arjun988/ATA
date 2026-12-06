# Vault 0 — retrieval foundation

Updated **5 December 2026**. Branch: **`backend-global`**. Implementation checkpoint complete; semantic indexing has **not** been activated or run against existing data.

## Delivered behavior

- Removed the missing `google.generativeai` dependency path, deterministic hash fallback, average-pooling, and vector padding. An embedding request now returns a validated real vector or an explicit safe error code.
- Added an opt-in Gemini REST adapter using the already-installed `httpx`. The selected profile is `google:gemini-embedding-001:384:retrieval:strip:l2:v1`. It uses query/document task types separately, requests 384 dimensions, strips outer whitespace, and applies L2 normalization. Wrong-length, zero, non-finite, Boolean, and string-valued vectors are rejected.
- `EMBEDDING_PROVIDER=disabled` is the default. Existing LLM keys do not opt the application into embedding traffic. `EMBEDDING_TIMEOUT_SECONDS` defaults to 10 seconds per HTTP timeout phase. No automatic provider retries were added.
- Public-law search uses only vectors with the exact profile, document task type, current content SHA-256, and a valid vector. Old untagged vectors remain stored and are excluded from semantic scoring. Missing vectors are never generated during search.
- Disabled/missing configuration, unavailable indexes, provider errors, and vector-query errors fall back to keyword matching with response diagnostics. Failed pgvector SQL is isolated in a savepoint so keyword retrieval can still use the transaction. Unrelated hash similarities and unconditional rank bonuses no longer manufacture hits.
- Matter document retrieval is explicitly keyword-based until a durable authorized index is implemented. It handles Unicode combining marks, filters documents before decryption, returns no zero-match chunks, and makes no embedding requests. Existing request/response fields remain available.
- Startup seeding inserts missing public-law documents with pending/null embeddings. It no longer deletes/recreates existing legal chunks or silently updates their text/vectors; stable chunk IDs and citations survive restarts. Dataset updates now need an explicit maintenance operation.
- Added a read-only reindex plan and an explicitly requested, bounded apply command. It generates a batch before writing, preserves IDs, rechecks source content and metadata under row locks, and commits all writes in that batch together. Provider failure or a concurrent source change leaves that batch's old vectors intact.

The model/task/dimension contract follows Google's [embedding guide](https://ai.google.dev/gemini-api/docs/embeddings) and [REST embedContent reference](https://aistudio.google.com/api-reference/embeddings/embed-content), consulted 4 December 2026. The provider documents 384 within the supported dimension range; this choice preserves the existing database column. It is not a claim that 384 is the best quality setting for the future Vault. Changing the model, dimensions, normalization, preprocessing, or task pairing requires a new profile and an explicit index transition.

## Permission fixes found during this checkpoint

The existing AI context assembly had gaps beyond the low-level retrieval filter. Matter ask could include source references derived from documents outside a folder share, and a single-document intelligence request could select an inaccessible document inside a shared matter. These paths now filter against the current grant before text/source use. Folder-scoped matter ask also excludes whole-matter summary, strategy, parties, issues, exhibits, and timeline from its fallback context. Whole-matter users retain their existing context access.

Regression cases exercise both a matching query and a no-match fallback with private sentinel content, and check that forbidden document text/source references never reach the controlled answer function. This is a targeted fix, not a claim that every legacy endpoint has received a complete security audit.

## Existing paths to reuse in Vault 1A

| Area | Current implementation | Boundary for later work |
| --- | --- | --- |
| Matter uploads | `backend/app/api/cases.py`, existing multi-format extraction/analysis services | Keep upload behavior and matter ownership intact; do not automatically publish matter files to the firm. |
| Standalone uploads | `backend/app/api/research.py` | Owner-scoped documents; collection sharing is not implemented. |
| Stored documents | `UploadedDocument` in `backend/app/models/research.py` | Existing version/parent/folder metadata and encrypted extracted text; no persistent per-document chunk/vector index. |
| Matter retrieval | `backend/app/services/vault_rag.py` | In-memory 900-character chunks with 120-character overlap, capped at 80 chunks per document; keyword matching only. No page-accurate citations or full-corpus recall guarantee. |
| Public-law corpus | `LegalDocument` / `LegalChunk`, `backend/app/legal/retrieval.py` | Public curated corpus, separate from organization knowledge; `Vector(384)` and existing JSON metadata. |
| Provider adapter | `backend/app/legal/embeddings.py` | Explicit profile, validated responses, safe errors, sync/async entry points. No new SDK or Langflow dependency. |
| Seed / reindex | `ingest_statutes.py` / `reindex_legal.py` | Startup seeds missing documents only; reindex is a separate operator task. |

No schema migration was needed. The database remains at **015**. No existing matter, approval, time entry, or client update was migrated. The schema and source-of-truth design for firm collections, publication, revocation, and versioned ingestion jobs belong to Vault 1A.

## Diagnostics and index metadata

Authenticated `GET /api/legal/retrieval-status` reports configuration, selected model/dimensions/profile, public-law chunk/vector counts, and the matter retrieval mode. It does not expose organization document counts or text, and it makes no provider request. `configured_not_probed` means configuration is present, not that the provider has been tested.

`POST /api/legal/search` retains `query`, `hits`, and `uncertainty`, adding `retrieval_mode`, `embedding_status`, and nullable `embedding_profile`. Keyword fallback is explained in `uncertainty`. Downstream corpus-hit dictionaries and matter prompt excerpts carry retrieval notes; this checkpoint adds no separate frontend diagnostics panel.

Each indexed legal chunk stores these keys in its existing `meta` JSON:

- `embedding_profile`: the exact versioned profile string.
- `embedding_content_sha256`: SHA-256 of UTF-8 source text after outer-whitespace stripping.
- `embedding_task`: `RETRIEVAL_DOCUMENT`.
- `embedding_state`: `ready` after successful indexing; new seed chunks use `pending`.
- `embedding_indexed_at`: UTC timestamp.

Matching tags alone do not establish readiness: search and the full plan also check source hashes and vector validity. No metadata is backfilled merely by assuming that an old vector was real or came from a particular model.

Observed local read-only result on 5 December: **21 chunks, 21 retained untagged vectors, 0 compatible vectors, 21 pending, 0 blocked inputs; updated 0**. Keyword search for `unpaid wages` returned one corpus hit. Provider configuration remained disabled. Existing vectors were not rewritten or relabelled.

## Deliberate reindex procedure

This procedure is prepared for a later operator-controlled activation; it was **not executed** in this checkpoint. It applies only to the public-law corpus, not matter uploads or future firm collections.

1. Review provider/data handling and the selected profile. Back up the database, retain the dump, and verify it can be read before any apply. A reindex is a data change even though no schema migration is involved.
2. Inspect the current read-only plan. This needs neither a provider key nor an enabled provider:

   ```powershell
   docker exec ata-api python -m app.scripts.reindex_legal --limit 25
   ```

3. If activation is intended, set `EMBEDDING_PROVIDER=gemini` and the existing Gemini key in the deployment's secret configuration, then recreate the API service so it loads that environment. Never paste keys into logs or a handoff. Keep the provider disabled until this deliberate step. Enabling embeddings still does not trigger startup reindexing.
4. Apply a small batch only after reviewing the plan and backup. This command sends the selected public-law text to the configured provider and can incur provider usage:

   ```powershell
   docker exec ata-api python -m app.scripts.reindex_legal --apply --limit 25 --expect-profile 'google:gemini-embedding-001:384:retrieval:strip:l2:v1'
   ```

5. Inspect the plan again. Repeat deliberately as needed; there is no automatic loop. Verify representative retrieval queries and source citations. Do not use a successful mocked test or `configured_not_probed` as a provider-quality result.

The maximum batch size is 100. Planning scans the public-law chunks and chooses eligible pending rows by ID. Empty or over-8,000-character inputs are reported as blocked rather than silently truncated. The character cap is not a token guarantee; provider rejection is handled explicitly. Fully compatible rows are skipped on repeat runs. A failed batch can have consumed provider usage before failing, even though its database writes roll back.

Rollback: disable embeddings to return to keyword retrieval immediately while retaining source data. Restore the backed-up vector/metadata values if reverting an applied batch is necessary. Do not assign the new profile to old vectors or combine vectors from different profiles. A future dimension change needs a separately reviewed schema/index migration; this command cannot change column dimensions.

## Verification and remaining limits

- **33 focused Vault 0 tests passed** in 3.01 seconds.
- **102 total backend tests passed**, zero failures or skips, in the final 34.80-second run, including the last missing-grant guard and chunk-bound cleanup. All database fixtures used `ata_org_test_regression_20261204`; provider contracts used controlled HTTP responses. The default test fixture also disables embeddings.
- Tests cover separate opt-in, query/document request bodies, normalization, invalid vectors, redacted provider failures, timeouts, metadata/content mismatch, Unicode keyword matching, legacy exclusion, real pgvector retrieval, savepoint recovery, read-only planning, bounded apply/repeat, provider failure rollback, concurrent source edits, startup preservation, and folder-scoped context/source protection.
- Local startup and read-only corpus retrieval succeeded. API health returned HTTP 200 with application, database, and Redis OK. Machine-readable results: `backend/.pytest_cache/vault0-20261205.xml` (ignored local artifact).
- No live embedding-provider request, paid quality evaluation, main-database apply, migration, or new frontend build was performed. This checkpoint changes backend retrieval and tests; the prior browser checks are historical and were not rerun here.

Still needed: retrieval relevance evaluation with a real configured provider; safe activation/reindex review; persistent matter/firm indexes; scalable candidate selection; exact document/page citations; collection publishing/revocation; and broader legacy endpoint/security and document-format acceptance. Current public-law keyword candidates are capped at 120 and vector candidates at `max(limit * 8, 40)`; these are bounded heuristics, not exhaustive search. A stale or invalid high-ranked vector may consume a candidate slot but cannot contribute a semantic score.

## Next checkpoint

**Vault 1A — organization-scoped storage and access.** Define firm knowledge collections and document-version/publication metadata using the existing upload services. Keep private matter content private until explicitly published, enforce organization and collection grants on every operation, and create the migration/backup/rollback checkpoint. See [NEXT-PHASES.md](NEXT-PHASES.md) for the remaining four slices. Do not combine library UI or live provider activation into that storage slice by default.
