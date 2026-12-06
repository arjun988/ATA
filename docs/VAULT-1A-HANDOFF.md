# Firm Vault 1A — storage, publication, and access

Updated **5 December 2026**, branch **`backend-global`**. Implementation checkpoint complete; **behavioral tests are deferred until the final Vault phase at the user's request**. This is backend/API groundwork, not the library UI or firm-wide search.

Follow-up: [Vault 1B](VAULT-1B-HANDOFF.md) now implements the library UI and adds a scoped source picker and exact-email member lookup. This file preserves the original 1A checkpoint and storage contract.

## Delivered

- Four additive tables: `vault_collections`, `vault_grants`, `vault_documents`, and `vault_versions`. Composite foreign keys keep document/version ancestry within its collection and organization.
- Private collections (owner only), restricted collections (explicit viewer/editor grants), and organization collections (active verified organization members can read; explicit editors can publish). The owner controls metadata, grants, archive/restore, and ownership transfer.
- No super-admin or administrator bypass for private collections or matter files. All collection/document reads resolve organization and collection access before decrypting content.
- Existing extracted uploads can be explicitly published as separate versioned text snapshots. Matter uploads require the **matter owner**, even when the publisher has editor access to the source matter. Standalone uploads require their uploader. The uploader must belong to the publisher's organization.
- Preview returns the exact extracted text, source identity/version, source fingerprint, collection visibility/revision, and a retained-copy notice. Publishing requires acknowledgement and matching fingerprints/revisions. No fallback to AI summaries when extraction is empty. Text over 1,000,000 characters is rejected, not truncated.
- Collection metadata, published titles, full version snapshots, and withdrawal reasons use the existing application encryption layer. The development configuration can allow plaintext if no encryption key is configured; production requires a key. The existing local Compose configuration supplies a development key.
- Collection creation and publication accept client UUIDs for retry identity. Matching retries return existing records; reused identifiers with different input return 409. Publication retries still require current collection write access and a published document.
- Each publication appends an immutable version. The current document tracks its latest version and a separate optimistic edit revision. Withdrawal hides the document and all historical content from reader endpoints while retaining the stored record.
- Archive hides content even from the owner; the owner can still inspect collection metadata, revoke grants, transfer ownership, and restore. Restoring makes retained published content available to the collection's current audience again.
- Ownership transfer removes explicit grants for both old and new owners; the former owner has no implicit retained access (organization-wide visibility still grants read access). Account deletion is blocked while the user owns any collection, including archived collections.
- Shared TypeScript contracts and `AtaApiClient` methods cover the new endpoints. No web UI changes in this slice.

## Boundaries the UI must explain

**Publication is a separate retained text copy.** Editing or deleting the source upload, deleting its matter, or deleting its uploader does not retract published knowledge. The nullable source FK is cleared when the upload disappears, but encrypted provenance and text remain in the snapshot. Use explicit Vault withdrawal to remove reader access. This is not a permanent data-erasure workflow; retention/purge policy is future work.

Collection visibility is immutable after creation. Publish into a new collection when a different visibility is needed. Owner grant changes intentionally change access to all retained published versions. Removing an editor grant from an organization collection leaves the member's organization-wide read access. Revoking a restricted grant removes access; disabled accounts cannot authenticate.

Only extracted text is copied. Original binaries, storage paths, matter summaries/strategies, AI analysis, and extraction fallback summaries are not published. Existing upload/extraction endpoints remain the ingestion source. No collection or document was seeded or published during implementation.

Withdrawal is terminal in 1A; it has no restore endpoint. Publish a new logical document after a new explicit review if necessary. A withdrawal or metadata edit retried with an old revision requires refreshing; only creation and publication have stable-operation retry handling.

## API contract

All routes require the existing verified session under `/api/vault`. UUID path/body validation is handled by FastAPI/Pydantic. Invalid or inaccessible resources return 404; insufficient permissions within a visible collection return 403; stale revisions or identifier collisions return 409. Lists are paginated with `offset`, `limit` (1–100, default 50), and `{items, next_offset}`. Member grants are returned as an array.

| Route | Purpose |
| --- | --- |
| `GET /collections` | Accessible collections; `include_archived=true` includes the caller's archived collections |
| `POST /collections` | `{id, name, description?, visibility?}`; private by default |
| `GET /collections/{id}` | Metadata and caller's effective role |
| `PATCH /collections/{id}` | Owner: `{version, name, description}` |
| `POST /collections/{id}/archive` | Owner: `{version, archived}` |
| `POST /collections/{id}/owner` | Owner: `{version, user_id}`; target active, verified, same organization |
| `GET /collections/{id}/members` | Owner: explicit grants with member identity and activity state |
| `PUT /collections/{id}/members/{user_id}` | Owner: `{version, role: "viewer" or "editor"}` |
| `DELETE /collections/{id}/members/{user_id}?version=N` | Owner: revoke explicit grant |
| `GET /collections/{id}/sources/{source_id}/publication-preview` | Editor/owner with source ownership: exact text and confirmation tokens |
| `POST /collections/{id}/publications` | Explicit publication, response `{document, publication}` |
| `GET /collections/{id}/documents` | Published document metadata only |
| `GET /collections/{id}/documents/{document_id}` | Current document metadata and full current publication snapshot |
| `GET /collections/{id}/documents/{document_id}/versions` | Paginated publication metadata |
| `GET /collections/{id}/documents/{document_id}/versions/{number}` | Full historical snapshot, subject to current collection access/document status |
| `POST /collections/{id}/documents/{document_id}/withdraw` | Editor/owner: `{version, reason}` |

Publication body:

```json
{
  "version_id": "client-generated UUID for this publication attempt",
  "document_id": "client-generated UUID for a new document, or existing document UUID",
  "expected_document_version": 0,
  "collection_version": 1,
  "source_document_id": "existing upload UUID",
  "source_token": "64-character SHA-256 value from the preview",
  "title": "Reviewed document title",
  "acknowledged": true
}
```

Use `expected_document_version: 0` only to create a new logical document. For a new version of an existing document, send its current **`version` revision**, not its `current_version` publication number. Keep the same publication UUID and exact request body for a network retry. Generate a new publication UUID after making changes or refreshing a stale preview. Preview fields must not be reused after the source or collection revision changes.

Writes lock organization, then collection, following organization membership/account-deletion serialization. Source publication locks the matter before the upload and rechecks the upload association. Audit entries contain identifiers, revisions, and action metadata, not published text or withdrawal reasons. The existing request session commits atomically or rolls back on an exception.

## Files and installation

- `backend/alembic/versions/016_firm_vault.py`: additive migration, based on 015.
- `backend/app/models/vault.py`, `schemas/vault.py`, `services/vault.py`, `api/vault.py`: storage, commands, ACL/source handling, routes.
- `backend/app/models/__init__.py`, `app/main.py`: registration.
- `backend/app/api/auth.py`: ownership guard before any account-data deletion.
- `packages/shared-types/src/index.ts`, `packages/api-client/src/index.ts`: frontend contracts and request methods.

Migration **016 was applied to the local main database** using `docker exec ata-api alembic upgrade head`, which reported `015 -> 016`. Before applying, a custom-format dump was created and copied to **`.local/backups/ata-before-vault-016-20261205.dump`** (143,319 bytes). PostgreSQL successfully read its archive contents; a restore exercise was not performed. Keep this ignored local backup secure and retain the matching encryption configuration separately.

The API's existing auto-reloader reported **Application startup complete** after route registration. No HTTP smoke requests, synthetic publications, pytest runs, browser tests, TypeScript checks, frontend builds, paid-provider calls, or reindex commands were run in 1A. Prior Vault 0's 102 passing tests are historical and **do not validate 1A**.

For another installation: back up first, then run `alembic upgrade head` with the updated backend before exposing the routes. Existing tables and rows are not backfilled or modified by migration 016.

### Rollback

Prefer reverting just the Vault route/client integration while retaining the additive tables and data. Keep the account-deletion ownership guard while any collections exist. Do not reset the entire working tree: earlier Vault 0 work is still uncommitted.

A schema downgrade to 015 refuses if **any collection exists**, including an empty or archived collection. Only plan it with the API stopped and after checking retention/export needs and taking a fresh backup. Do not delete collections merely to bypass the guard. Restoring the pre-016 dump is a separate controlled recovery operation and would lose subsequent database writes; never restore over the live database casually. No rollback or restore was executed here.

## Final-phase validation backlog — not executed

1. Migration on a disposable 015 database; check constraints, empty downgrade, populated downgrade refusal, and backup restore.
2. Two organizations, owner/editor/viewer/super-admin accounts: lists, previews, content, historical versions, and IDs must not expose other tenants or private collections. Check disabled/deleted/unverified users.
3. Restricted grant add/revoke, organization editor downgrade, private grant rejection, archive/restore, transfer, and deletion guard (including archived owners). Exercise concurrent membership changes and stale collection revisions.
4. Publish from an owned standalone upload and owned matter; reject shared-matter editors/viewers, wrong-tenant uploads, empty extraction, oversized text, stale source tokens, stale document revisions, and missing acknowledgement.
5. Repeat identical creation/publication requests, altered UUID retries, parallel requests, append versions, withdraw, and delete sources/accounts. Check retained text, FK behavior, current/historical access, and transaction rollback.
6. Encryption round trips including Unicode and literal `ata1:` text; no plaintext document content in audit records; decryption failures must fail closed.
7. Run the existing regression suite plus new Vault coverage, shared/client TypeScript checks, UI build and end-to-end publication/access scenarios after 1B/2A/2B, respecting the user's request to defer execution until the final phase.

## Next checkpoint — Vault 1B

Build the restrained library UI using these contracts: collections, role-aware actions, source selection/ingestion progress, exact-text preview, publication confirmation, version history, withdrawal, and archive/restore. Add a narrowly scoped member picker/lookup for collection owners; organization membership administration currently requires an organization admin, and the Vault grants endpoint only lists already-granted users. Expose explicit upload/extraction states; do not claim firm semantic indexing exists yet. Preserve the restrained neutral design with limited maroon accents.

After 1B, Vault 2A adds permission-filtered retrieval and Vault 2B adds grounded answers/pilot preparation and the deferred validation work. Langflow remains optional; no need to introduce it into collection authorization or publication transactions.
