# Firm Vault 1B — usable library

Updated **5 December 2026** on **`backend-global`**. The library implementation is complete. **Behavioral tests remain deferred until the final Vault phase at the user's request.** See [VAULT-1A-HANDOFF.md](VAULT-1A-HANDOFF.md) for underlying storage, publication, retention, and authorization rules.

Follow-up: [Vault 2A](VAULT-2A-HANDOFF.md) now adds source search and an explicitly enabled semantic-index path. This file preserves the original 1B checkpoint; use the 2A handoff for current migration and next-phase status.

## Delivered interface

`/vault` is available through **Firm Vault** in the main navigation. The interface uses the existing warm neutral/charcoal palette, quiet borders, serif library headings, and limited maroon accents. It includes responsive layouts, light/dark theme variables, labelled form controls, native modal dialogs with keyboard focus containment, loading/error states, and retry actions.

- Paginated accessible collections, private-by-default creation, archived-owner collections, and role/audience labels.
- Paginated published document lists and a clearly labelled **current-page title filter**. This is not full-text or semantic search.
- Publication from saved eligible sources or the existing private upload service. Upload byte progress transitions to an indeterminate extraction/analysis indicator. Failed or interrupted uploads prompt the user to refresh saved sources before re-uploading.
- Exact stored-text preview, source identity/version, editable publication title, and explicit acknowledgement of audience and retained-copy behavior. No publish request is sent until confirmation.
- New immutable versions of an existing publication, current/historical text reading, paginated history, and explicit whole-document withdrawal with reason and acknowledgement.
- Owner settings: rename/description, exact-email member lookup, viewer/editor grants and revocation, ownership transfer with acknowledgement, archive and restore.
- Conflict recovery through fresh settings/review and re-acknowledgement; unchanged create/publication retries retain their operation UUID while the dialog remains open.
- Published text is rendered as escaped text, not HTML or executable Markdown. Source paths, AI analysis, and original binaries are not presented as published content.

Dialogs prevent closing during an in-flight mutation. Unsaved form closure asks before discarding, and browser unloading warns while there is unsaved work. Form state and operation IDs are held in memory; there is no durable publication-draft recovery across reloads. Client-side route/back navigation behavior is part of the deferred browser acceptance work.

## Backend additions — no new migration

`GET /api/vault/collections/{id}/sources?offset=0&limit=25` requires collection editor/owner access and returns a paginated picker plus configured `max_upload_mb`. Queries restrict uploads to the actor's organization and either their own standalone uploads or undeleted matters they own. Shared-matter editors cannot enumerate those sources for publication. Rows contain filename, content type, case ID, source version, creation time, and one extraction state: `ready`, `empty`, `too_large`, or `unavailable`. It does not return extracted content or analysis. Preview/publication separately recheck source ownership and collection permissions.

`POST /api/vault/collections/{id}/member-lookup` takes `{email}` and requires collection ownership. It resolves only an exact active, verified email in the owner's organization and returns ID, display name, and email. It provides no organization directory and does not create invitations. Organization administrators continue to manage invitations through the existing organization screen. Archived collection owners can use lookup for ownership transfer.

The schema remains at **016**. No schema migration, seed collection, publication, account change, invitation, or email delivery was performed during 1B implementation. The prior pre-016 backup remains `.local/backups/ata-before-vault-016-20261205.dump`.

## Ingestion and indexing boundaries

The new browser upload helper uses `POST /api/research/upload`, which already stores a private `UploadedDocument`, extracts text, and performs configured AI analysis. **A user-triggered upload can use the existing AI provider.** No upload/provider request was executed during implementation. Files are published only through the separate Vault confirmation request.

This preserves the existing pipeline's limits: format/scan quality can affect extraction, and some extractors cap pages, rows, or text. The preview is the exact text being published, not a guarantee of complete original-file transcription. The UI asks the user to compare against the original. Empty, over-limit, or undecryptable text cannot be selected for publication. The upload service is synchronous; it has no persisted job progress or extraction retry endpoint. A clearer replacement is a new private upload. The client does not invent completion percentages for server extraction.

There is no semantic indexing job or Firm Vault search in 1B. Vault 2A will add permission-filtered retrieval. Publication/source states should not be labelled “indexed.” Withdrawing hides every published version while retaining records; source deletion is not publication withdrawal. Removing an organization collection's editor grant still leaves organization-wide read access.

## Main files

- `apps/web/src/app/(app)/vault/page.tsx`: route.
- `apps/web/src/components/vault/`: library, collection view, publication dialog, reader, settings, common hooks/dialogs, and CSS.
- `apps/web/src/components/layout/app-shell.tsx` and `.module.css`: navigation and tablet spacing.
- `backend/app/api/vault.py`, `backend/app/schemas/vault.py`: scoped source listing and member lookup.
- `packages/shared-types/src/index.ts`, `packages/api-client/src/index.ts`: new contracts and upload progress helper.

## Installation status

The final production web build **passed**, including its bundled compiler/type/lint checks and generation of `/vault`. The updated `ata-web` image was activated with `docker compose -p ata -f docker-compose.yml up -d --no-deps web`. The API and its existing dependencies were started after Docker Desktop was found stopped; the API log reported **Application startup complete**. Open `http://localhost:3000/vault` after signing in. No separate test suite, browser acceptance run, HTTP smoke request, or live upload exercise was performed.

The first build passed; a second build incorporated final tablet-navigation spacing and dialog scrolling changes before activation. No checks were disabled. Existing startup seeding reported the demo account already present and used the Vault 0 seed behavior; no Vault publication or reindex command was invoked.

## Deferred final-phase acceptance

Carry forward the complete [1A validation backlog](VAULT-1A-HANDOFF.md). In addition:

1. Browser workflows for collection creation, source selection, uploads, text review/acknowledgement, retry after an ambiguous connection, new versions, history pagination, and withdrawal. Check both normal documents and empty/oversized/unreadable extraction states.
2. Viewer/editor/owner/organization-admin behavior across two organizations; source enumeration and exact-email lookup must not expose unauthorized metadata. Check archived access, transfer, grant revocation, suspension, and stale previews.
3. Slow and failed requests, closing/reopening dialogs, browser refresh/back navigation, unsaved metadata, pagination, no-data states, and repeated clicks. Verify stable operation IDs on unchanged create/publication retries.
4. Desktop/tablet/mobile layout, dark/light contrast, keyboard-only dialogs, focus restoration, announcements, long filenames/titles, long text, and screen-reader labels. Visual inspection has not been run yet.
5. Backend regression coverage and new 1A/1B tests on a disposable migrated database; shared/client build checks and full UI acceptance after later Vault slices.

Do not claim historical Vault 0 tests validate 1A/1B. A successful production build only establishes compilation, not runtime authorization or workflow correctness.

## Next checkpoint

**Vault 2A — permission-aware search.** Add authorized current-version text retrieval with clear references and explicit keyword/semantic availability. Exclude archived collections, withdrawn documents, superseded versions, revoked members, and other organizations before returning snippets or counts. Preserve retained copies and keep provider activation/reindexing deliberate. After 2A, **Vault 2B — grounded answers and pilot preparation**, including the deferred validation work, remains.

Langflow is still optional and has not been added. No court-data, client-email delivery, calendar, or billing integration is part of this slice. Preserve all prior uncommitted work; no commit or push was made.

## Rollback

To hide the interface, remove the Firm Vault navigation/route or reinstall the previous web image while retaining stored Vault data and migration 016. The added picker/lookup routes are additive; they can be removed with their callers. Keep the 1A ownership/account-deletion guard while collections exist. A rollback must not delete private uploads or published versions. No rollback was executed.
