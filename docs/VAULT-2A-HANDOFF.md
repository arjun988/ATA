# Firm Vault 2A — permission-aware search

Historical checkpoint. The subsequent [Vault 2B handoff](VAULT-2B-HANDOFF.md) records implemented answers and final controlled validation. Deferred/not-run statements below describe 2A delivery, not the latest status.

Updated **5 December 2026**, branch **`backend-global`**. Search implementation is complete; **behavioral tests remain deferred to the final Vault phase as requested**. The earlier [1A](VAULT-1A-HANDOFF.md) and [1B](VAULT-1B-HANDOFF.md) handoffs describe publication and library behavior.

## Delivered

- **Search Vault** searches across permitted collections; **Search collection** narrows the same retrieval path to one collection. Queries use a POST body rather than URL parameters. No generated answers in this slice.
- Keyword matching over the title and published text, including Unicode/Indic combining marks and single-digit numeric references. English stop words are ignored. Stop-word-only queries return an actionable validation error.
- SQL authorization before loading/decrypting publication or vector payloads. Only the current published version in an unarchived, accessible collection is eligible. Private matter uploads are not a search corpus. Organization admins do not bypass private collection ACLs.
- Search revalidates active/verified membership, collection revisions, and candidate publication identity under the organization lock before returning. If permissions/publications change during retrieval, the result is discarded with 409 and the client asks for a fresh search. Provider and ranking work are outside this lock.
- Up to two non-overlapping excerpts per document, stable publication UUID/version identity, original filename, collection/title, and exact character-position references. The UI renders escaped text, not HTML.
- Clicking an excerpt rechecks current access, current publication, archive status, and withdrawal status. Superseded or inaccessible references return 404. Source context includes up to 400 characters on each side. Returning to search clears the cached results for a fresh request.
- Counts and diagnostics are scoped to accessible current publications. Bounded/incomplete scans are labelled **partial**, with honest empty-result and more-matches messages.
- Semantic retrieval path plus encrypted derived index storage and an explicit indexing command. It remains **disabled locally**. No indexing/provider command was run.

Original extraction does not reliably retain page/section locations. References therefore use **Unicode code-point positions in published text**, displayed one-based and end-inclusive, with version identity. API `start` is zero-based and `end` is exclusive. Do not present these as PDF page numbers. Deleting an original source does not retract the retained published copy; explicit Vault withdrawal does.

## API

| Route | Contract |
| --- | --- |
| `GET /api/vault/search/status` | Authenticated configuration availability; no corpus counts or provider probe. `semantic_available` means configuration allows a request, not that indexing/provider quality has been verified. |
| `POST /api/vault/search` | `{query, collection_id?, mode?: "keyword" or "hybrid", limit?: 1..40}`. Default keyword and 20 excerpts. Query max 500 characters. |
| `GET /api/vault/search/sources/{version_id}?start=N&end=M` | Current, permitted source excerpt/context; maximum requested span 2,000 code points. |

Search and source retrieval use the existing authenticated rate limiter. Responses set `Cache-Control: no-store`. Search payload contains `items`, actual `mode`, `semantic_status`, `eligible_documents`, `searched_documents`, `semantic_documents`, `partial`, `more_matches`, `reference_basis`, and `max_documents`. Scores are ranking values, not confidence probabilities; the UI does not display them as confidence.

The scan considers at most **200 newest accessible publications**, ordered by publication creation/UUID, and at most **8,000,000 encrypted payload characters**. Unreadable snapshots are skipped without using original matter content or AI-summary fallbacks. `partial` is true whenever not all eligible documents were searched. A separate 8,000,000-character budget bounds loaded encrypted indexes. Semantic coverage reports the compatible documents actually used, not the whole corpus. For larger libraries, a scalable permission-aware persistent keyword index is future work; do not advertise exhaustive search from this bounded implementation.

## Optional semantic path

Both `VAULT_SEMANTIC_SEARCH_ENABLED=true` and the existing explicit embedding provider/key configuration are required. Defaults remain disabled; a key alone does not enable embeddings. The UI requires selecting semantic matching for each search session and discloses that the query is sent to the configured embedding provider. Query embedding is requested only when at least one compatible authorized index is available. Missing configuration/indexes or safe provider failures produce keyword fallback with an explicit status.

Index rows are in `vault_search_indexes`, keyed by a cascading `VaultVersion` FK; organization and collection scope are inherited through the publication joins. Stored vectors are encrypted using the existing application encryption layer, which still permits development plaintext if no encryption key is configured. There is no cross-tenant vector pool or unfiltered nearest-neighbor query. Ranking occurs in memory over permitted snapshots/indexes only.

Compatibility requires all of:

- Existing embedding profile `google:gemini-embedding-001:384:retrieval:strip:l2:v1`.
- Chunk profile `vault:codepoints1200:overlap160:title:v1` (1,200 characters, 160 overlap, title prefix for document embedding).
- Digest of the immutable full publication snapshot.
- Exact chunk boundaries, complete chunk coverage, finite normalized 384-dimensional vectors, and no more than 64 chunks.

Keyword score weights text coverage .85 and title coverage .15. Hybrid ranking adds .4 times cosine similarity when similarity is at least .45; semantic-only hits require that threshold. These are initial deterministic ranking choices, **not empirically validated relevance or legal-quality measures**. Final-phase evaluation must measure them before a real firm pilot.

### Operator indexing procedure — not executed

First obtain authorization for sending the specific firm's published material to the configured embedding provider and review residency/retention settings. This command is for a trusted backend operator; organization members do not receive a bulk indexing API. Back up before applying index changes. Do not add this command to startup or the publication transaction.

From the backend environment, replace the UUID placeholders with the exact organization and current publication UUID:

```text
python -m app.scripts.index_vault --organization-id ORG_UUID --version-id PUBLICATION_UUID --max-chunks 16
```

The default is a **read-only, provider-free plan** showing identifiers, profiles, required chunk count, configuration, budget eligibility, and compatibility. It does not print document text, titles, filenames, or secrets. A document must fit the whole budget; there is no partial embedding index. The maximum permitted budget is 64 chunks. Longer publications remain keyword searchable.

After explicit provider/firm authorization and configuration, apply only that version:

```text
python -m app.scripts.index_vault --organization-id ORG_UUID --version-id PUBLICATION_UUID --max-chunks 16 --apply --expect-profile google:gemini-embedding-001:384:retrieval:strip:l2:v1
```

Apply generates the complete bounded set before writing, then rechecks the current publication and digest under an organization lock. It refuses stale/concurrently changed inputs and preserves an already-compatible index. All-or-nothing database writes do not undo usage from provider calls already completed if a later request fails. An identifier-only audit event records a successful write. Publishing a new version never automatically indexes it; old indexes are excluded by the current-version filter.

## Installation and validation status

- Migration **017** applied locally after saving `.local/backups/ata-before-vault-017-20261205.dump`. PostgreSQL read the archive listing successfully; restore was not exercised.
- Migration creates one empty derived-index table and performs no document backfill or provider requests. Prior publication tables and encrypted snapshots remain intact.
- The API reload log reported **Application startup complete** after search routes were added.
- The production web build **passed**, including normal compiler/type/lint checks. The new image was activated with `docker compose -p ata -f docker-compose.yml up -d --no-deps web`; its startup log reported ready. Search buttons are available at `http://localhost:3000/vault`. This is deployment evidence, not behavioral acceptance.
- No search HTTP request, source preview exercise, new publication, provider call, indexing plan/apply, pytest suite, or browser test was run in this phase. Prior Vault 0 results do not validate this work.

## Final-phase checks — not run

Carry forward all 1A/1B checks, then add:

1. Cross-organization, private/restricted/organization collection searches; owners/admins/viewers; inactive/deleted/unverified actors; exact source metadata/count/snippet isolation. Include empty unauthorized collections and malformed UUID/range/query inputs.
2. Revocation, transfer, archive, withdrawal, and replacement during query embedding/ranking; expect discarded stale search results. Open old references after replacement and confirm 404. Original-source deletion should preserve an explicitly retained publication.
3. Keyword case/Unicode/Indic/numeric queries, title-only hits, repeated/overlapping excerpts, deterministic ordering, limits, corrupted encrypted data, and partial scans beyond document/payload budgets.
4. Stubbed semantic query/document embeddings: no call for disabled/keyword/no-compatible-index cases; profile/digest/boundary/dimension checks, encrypted vector round trips, provider-failure fallback, and actual coverage diagnostics.
5. Index plan must be read-only and provider-free. Apply budget/profile guards, full-batch rollback, stale source/withdrawal races, concurrent compatible indexing, retained previous index on failure, and no plaintext audit output.
6. UI query submission, cancellation/stale responses, source revalidation, partial/empty states, collection narrowing, navigation, responsive appearance, accessibility, and no request persistence in URL/local storage. Compare keyword/hybrid relevance on approved fixtures before enabling live semantic usage.
7. Disposable-database migration/downgrade/restore, full backend regression suite and final frontend/browser acceptance. Do not run these against real firm data.

## Rollback and next

Disable `VAULT_SEMANTIC_SEARCH_ENABLED` to keep keyword search without provider traffic. Removing the search routes/UI can leave additive table 017 intact. Downgrade refuses when derived indexes exist; stop the API and preserve data before planning a schema rollback. Do not delete indexes merely to bypass the guard. A pre-017 full restore would lose subsequent writes and is a separate recovery operation.

**Next: Vault 2B — grounded answers and pilot preparation, including the deferred tests.** Reuse permitted current-version excerpts and source revalidation; keep source text separate from instructions, cite actual excerpts, report uncertainty, and do not treat retrieval scores as factual certainty. This is the final planned Vault implementation slice; later product modules and production readiness remain separate.
