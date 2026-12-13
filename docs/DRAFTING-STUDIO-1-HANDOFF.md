# Drafting Studio Phase 1 — foundation handoff

Historical checkpoint: [Phase 2A](DRAFTING-STUDIO-2A-HANDOFF.md) subsequently adds the visible template/private-draft workspace. The no-UI statements below describe Phase 1 delivery.

Updated **6 December 2026**. Branch **`backend-global`**. Phase 1 of [four planned phases](DRAFTING-STUDIO-PLAN.md) is implemented as a backend/storage/client-contract checkpoint. **The visible workspace is Phase 2; no Studio navigation or editor was added yet.** Existing Draft/Analysis functionality is unchanged.

## Delivered

- Four additive tables: `studio_templates`, `studio_template_revisions`, `studio_drafts`, `studio_draft_revisions`.
- Organization-owned templates with encrypted content/name/category/style notes. Only that organization's admins/super admins create, edit, publish, archive, or restore templates. Members can retrieve only active published content.
- Separate template save and publication: edits preserve the previously published revision; publication requires the reviewed current revision, optimistic version, and explicit organization-sharing acknowledgment. Archive hides a template from members and prevents new drafts from it. Admins retain history access.
- Author-private drafts linked to one matter, created either manually or from a specific current published template. Template body and provenance are copied server-side; caller-supplied provenance is not accepted. These are retained copies, so later template changes do not alter drafts.
- Draft title, Markdown, instructions, language, template provenance, and revision state are stored in encrypted JSON using the existing at-rest layer. Development still permits plaintext if the application encryption key is unset; non-development encryption rules remain unchanged.
- Every save adds an immutable content revision. Optimistic versions reject conflicting saves; stable caller UUIDs handle unchanged retries. Reusing IDs across resources/content is rejected. Once a create has advanced beyond its original version, its retry requires a refresh instead of silently resurrecting the initial state.
- Draft archive/restore is a new saved revision. Old revisions can be read but cannot be modified; restoring old wording is an explicit new save using the latest version.
- Whole-matter permissions checked on every draft operation; authors need viewer access to read and editor access to write. Other authors' drafts remain inaccessible even to matter owners/admins. Revoked/folder-only access is denied. No silent conversion to shared matter work products.
- Organization membership is refreshed under the existing organization lock order. Matter/share rows are locked during draft transactions to serialize against existing share updates/deletions. No provider I/O occurs under these locks because this phase makes no provider calls.
- Rate limiting, `Cache-Control: no-store`, bounded input/page sizes, and identifier-only audit entries for template/draft reads and mutations.

## API and client contracts

All routes start with `/api/studio`; all require authentication.

| Route | Behavior |
| --- | --- |
| `GET/POST /templates` | Scoped template listing / admin create |
| `GET/PUT /templates/{id}` | Current visible template / save unpublished admin revision |
| `POST /templates/{id}/publish` | Publish reviewed current revision to organization |
| `POST /templates/{id}/archive` | Archive or restore with optimistic version |
| `GET /templates/{id}/revisions[/{number}]` | Admin-only revision metadata or full content |
| `GET/POST /matters/{case_id}/drafts` | Own private draft listing / create |
| `GET/PUT /matters/{case_id}/drafts/{id}` | Read / save own draft |
| `GET /matters/{case_id}/drafts/{id}/revisions[/{number}]` | Own revision history or snapshot |

Creation requires a caller UUID `id`. Saves require `request_id` and the parent record's current `version`. Reuse the same request ID and unchanged body only when retrying that save. Template `version` includes publication/archive state changes, while `revision` identifies a content snapshot; their numbers may differ or have gaps. Draft detail includes both current `version` and selected `revision`; historical `revision_archived` is distinct from current `archived`.

Template creation/saves use `content: {name, category, body_markdown, style_notes}`. Draft content is `{title, body_markdown, instructions, language}`. Creating from a template requires both `template_id` and `template_revision` and an empty manual body. Saving preserves the original template snapshot. Template body limit: 100,000 characters; draft body: 150,000; style notes: 6,000; draft instructions: 10,000. Lists default to 30/max 50, with pagination. No HTML execution or placeholder evaluation is implemented.

Typed structures and methods are in `packages/shared-types/src/index.ts` and `packages/api-client/src/index.ts`. Backend files are `app/models/drafting_studio.py`, `app/schemas/drafting_studio.py`, `app/services/drafting_studio.py`, and `app/api/drafting_studio.py`.

## Installation and checks actually performed

- Saved `.local/backups/ata-before-drafting-018-20261206.dump` before applying migration. `pg_restore -l` could read its archive directory. **This backup was not restored.**
- Applied additive migration **018**; `alembic current` reported `018 (head)`. No existing work products, templates, legal vectors, Vault publications, or documents were backfilled or replaced.
- The API reloader reported **Application startup complete** with the new routes.
- Python syntax compilation passed for the new modules/migration. Frontend/shared-client **TypeScript checking passed** with `--noEmit --incremental false`.
- **No behavioral tests, new API write exercises, or Studio browser tests were run**, following the user's deferral to the final phase. Earlier 137-test Vault results do not validate Studio. No new frontend deployment was needed because this phase adds no UI.
- No AI/embedding calls, Langflow service, external emails, or paid integrations were introduced. No commit/push was made; all earlier pending changes remain.

## Retention, rollback, and next

Templates belong to the organization and survive deletion of their creator (author references become null). Private drafts follow existing account/matter hard-deletion semantics through cascading foreign keys; soft-deleted matters become inaccessible. Archiving is not deletion. Templates and draft revisions are not a separate compliance archive or backup system.

Migration downgrade refuses if any Studio template or draft exists. Disable/remove the new route/UI integration while retaining additive storage if a code rollback is necessary. Do not discard data to bypass the guard; restoring the pre-018 database would lose subsequent writes.

**Next: Phase 2 — usable drafting workspace.** Build admin template management plus author-private matter editing/history, clear audience/review states, unsaved-change handling, dictation reuse, and export. Keep Markdown escaped/sanitized; show template snapshots honestly. Do not expose private drafts through existing generic work-product endpoints. Phase 3 adds AI/citation/code suggestions; Phase 4 adds Word integration and deferred validation. Word is still a core planned deliverable, not completed by the web editor.
