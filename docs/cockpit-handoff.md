# Voice Matter Cockpit — delivery checkpoint

## Phase 1: matter diary

Implemented on `backend-global`:

- Matter **Diary** tab and an **Open diary** action on the overview.
- Dated, titled, human-authored debriefs; paginated entry list; full-entry reading and editing.
- Whole-matter owners/editors can write; viewers can read. Folder-only shares cannot access the diary. Organization super admins receive no private-matter bypass.
- Organization and matter boundaries checked on every API request.
- Title/body use the existing application encryption mechanism. Audit records contain entry IDs and version metadata, not note text.
- Version-based conflict handling protects concurrent edits. A conflicting draft stays in the editor and can be reloaded or saved as a new entry.
- Stable creation IDs make retries safe after a lost response. No AI generation, voice capture, tasks, time entries, or outbound email in this phase.
- Unsaved text remains mounted when moving between tabs of the same matter. Switching entries/cancelling asks before discarding; browser reload/close warns. Durable draft recovery is Phase 2, so save before navigating away from a matter.

## Database and API

Additive migration: `008_matter_diary` (after `007_organizations`), creating `matter_diary_entries`. Existing meeting notes, evidence chronology, conversations, and work products are not migrated or replaced.

- `GET /api/cases/{case_id}/diary?offset=0&limit=30`
- `POST /api/cases/{case_id}/diary` — `entry_id`, `entry_date`, `title`, `body`
- `GET /api/cases/{case_id}/diary/{entry_id}`
- `PATCH /api/cases/{case_id}/diary/{entry_id}` — `version`, `entry_date`, `title`, `body`

Backend files: `app/models/diary.py`, `app/api/diary.py`, `alembic/versions/008_matter_diary.py`. Frontend: `components/cases/matter-diary.tsx` and its CSS module, mounted by `case-command-center.tsx`. Shared types/client updated in `packages/`.

## Installation

Local installation: migration `008` applied after saving `.local/backups/ata-before-diary-008-20261203.dump`. Docker Desktop had been stopped. Another project's Redis occupied port 6379, so A.T.A.'s ignored `.env` now sets `ATA_POSTGRES_PORT=55432` and `ATA_REDIS_PORT=56379`. Compose supports these optional overrides; internal API connections remain `postgres:5432` and `redis:6379`. Existing volumes are reused. Host-native database/cache tools should use the overridden host ports on this machine.

From the repository root, with Docker Desktop running:

```powershell
docker compose -p ata -f docker-compose.yml up -d postgres redis mailpit
docker compose -p ata -f docker-compose.yml run --rm --no-deps api alembic upgrade head
docker compose -p ata -f docker-compose.yml build web
docker compose -p ata -f docker-compose.yml up -d api web
```

No automated or browser tests are run for this phase, at the user's request. A production build is packaging, not functional verification.

Delivery status: production web image built successfully and activated locally; API started with migration 008. Functional acceptance is left to the user.

## User acceptance checklist

1. Open an existing matter → Diary, save a dated debrief, leave/reopen it, then edit and save.
2. Confirm a whole-matter viewer can read but cannot write, and an unrelated account/folder-only share cannot access diary entries.
3. Open the same entry in two tabs, save different edits in each, and confirm the second tab retains its text and reports the conflict.

## Langflow decision

Langflow is a visual AI workflow builder with API execution: https://docs.langflow.org/concepts-overview

Phase 1 does not need AI execution, so no Langflow service/dependency is introduced. Reassess it in Phase 3 for transcript-to-structured-debrief generation. If adopted, keep it behind a backend service adapter; the A.T.A. API remains responsible for authorization, validation, approval, and database writes. Do not put service credentials or unrestricted database access in the browser or flow.

## Phase 2: dictation and private draft recovery

Implemented on `backend-global`:

- Diary composers offer language selection, Start dictation, Stop & review, interim speech preview, and an editable transcript. The speech adapter is shared with existing conversation voice capture; diary dictation does not create conversation sessions.
- Microphone errors leave typing available. Recognition stops when leaving the diary tab or hiding the browser tab. Availability and recognition quality depend on the browser's speech service and microphone permission; that service may process audio remotely. A.T.A. stores text, not audio recordings.
- Private drafts autosave after 700 ms of inactivity and can be resumed or discarded when reopening a matter. One draft is stored per user and matter, with encrypted content and existing organization/matter write permissions. Other users, including organization administrators, cannot read another person's draft through these endpoints.
- Draft versions prevent stale tabs from replacing newer text; cleared rows retain version counters. Publication uses the existing entry version checks and stable creation IDs. A recovered draft matching an already-published entry is recognized instead of duplicated.
- Save entry remains an explicit action that publishes to whole-matter readers. Draft recovery does not generate AI output, tasks, billing entries, or email.
- Editor state is keyed by signed-in user and matter. Drafts are stored on the server, not in browser local storage. Wait for **Private draft saved** before navigating away. Offline edits, pending recognition, and text not yet synced are not guaranteed to survive page closure; reload/close warns while edits remain unsynced. This replaces Phase 1's memory-only recovery limitation.

Additive migration `009_diary_drafts.py` (revision `009`, after `008`) creates `matter_diary_drafts`. It does not change published diary entries or other business tables.

- `GET /api/cases/{case_id}/diary-draft` — own private draft and version
- `PUT /api/cases/{case_id}/diary-draft` — expected `version` and `draft` (`entry_id`, optional edit `entry_version`, `entry_date`, `title`, `body`)
- `DELETE /api/cases/{case_id}/diary-draft?version=...` — version-checked discard

Backend: `app/api/diary_drafts.py`, `app/models/diary.py`, router registration and migration `009`. Frontend: `use-diary-dictation.ts`, `use-diary-draft.ts`, `lib/speech-recognition.ts`, diary composer and CSS. Shared API client/types include draft operations.

Local database backup: `.local/backups/ata-before-drafts-009-20261203.dump`. Migration `009` applied successfully. The production web image built successfully (including Next.js's bundled type/lint checks) and was activated locally. No automated test suites or browser tests run, at the user's request; the build does not establish functional correctness.

## Phase 2 user acceptance

1. Open a matter's Diary, start an entry, select the spoken language, dictate, stop, correct the text, and explicitly save the entry.
2. Leave an unpublished entry after **Private draft saved**, reopen the matter, and resume or discard it. Confirm another user cannot recover it.
3. Edit a private draft from two tabs and confirm stale writes report a conflict without overwriting the newer draft. Published-entry version conflicts remain separately enforced.
4. Deny microphone permission or use a browser without speech support; typing should remain available. Interrupted connectivity should show an unsynced draft rather than report a successful save.

## Phase 3 split: two resumable parts

### Part 1 — extraction and human review (implemented)

Open a saved Diary entry, choose **Structure debrief**, review/edit/exclude suggested items, check the review acknowledgement, and choose **Add reviewed selection to draft**. The selected text is appended after the original note. Phase 2's private draft autosave takes over; **Save entry** is still required to publish it.

- A preview contains summary, reported facts, issues, decisions, follow-ups, and clarification questions. Names/timing remain text hints; they do not create assignments or deadlines.
- Each extracted item includes a source excerpt. The backend validates the JSON schema, bounded sizes, excerpt presence in the source (whitespace normalized), and owner/timing hints against the excerpt. This is not semantic fact-checking; reviewers must still assess accuracy. Clarification questions are separately labelled and are not extracted facts.
- The original note remains intact when the selection is appended. No matter documents, conversation history, unrelated entries, or other organizations' content are included in the prompt.
- Generation requires whole-matter write access and the saved entry's expected version. Permission/account and entry-version checks run again after the model call; applying a preview rechecks the source version, and publication retains the existing optimistic version check.
- A per-user limit of five generation requests per minute uses the existing Redis rate limiter (which fails open if Redis is unavailable). Provider calls have a 60-second overall timeout; the browser stops waiting after 75 seconds. Missing keys, unavailable providers, invalid structure, or unmatched excerpts return errors without replacing diary content. The generic chat stub is intentionally excluded.
- Audit records track generation requested/generated/invalid/unavailable/stale with IDs, source version, and prompt version, never source/response text. Existing model routing remains in use with web search disabled and no-training hints. These application hints do not establish a provider's contractual retention/training guarantees.
- Part 1 previews/review edits are temporary. They stay mounted when switching tabs inside the same matter, but are not recoverable after leaving the entry/reloading. Changing entries or entering the original editor asks before discarding a preview; reload/close warns. Add the selection to the private draft and wait for **Private draft saved** for durable recovery.
- No database migration, task creation, time capture, client email, or separate approval workflow is included in Part 1.

API: `POST /api/cases/{case_id}/diary/{entry_id}/debrief` with `{ "version": 1 }`. Response: preview ID, source ID/version, UTC generation time, prompt version, and validated suggestions. The preview ID is recorded in audit metadata, not a persisted review record.

Files: `backend/app/services/diary_debrief.py` (provider boundary/schema/prompt), `backend/app/api/diary_debriefs.py` (ACL/version/audit), `apps/web/src/components/cases/diary-debrief-review.tsx` and CSS module (review), diary composer integration, and shared API/types. The existing LLM service gains an optional exception-redaction flag used by this flow; other callers retain their previous behavior.

Local configuration: on 2026-12-03, `Settings.has_llm_provider` was **false** in `ata-api`. Add a valid provider key to the ignored root `.env` locally (for the default Gemini model, `GEMINI_API_KEY`; another supported provider also needs its matching `LITELLM_MODEL`). Do not commit or paste keys into the handoff. Recreate the API container after changing environment variables:

```powershell
docker compose -p ata -f docker-compose.yml up -d --no-deps --force-recreate api
```

The production web image built successfully, including Next.js's bundled type/lint checks, and was activated locally. No live model requests, automated test suites, or browser tests were run. Packaging success does not establish functional correctness; live extraction still needs a configured provider.

### Part 2 — durable reviews and approval history (next checkpoint)

1. Add an encrypted, organization/user/matter-scoped review record: original source snapshot/version, generated suggestions, reviewer edits/selections, prompt version, and timestamps.
2. Recover in-progress reviews; expose explicit review states (pending, approved, discarded, stale). Recheck matter access on every operation and do not make a person's pending private review visible to colleagues by default.
3. Publish approved content through an idempotent, version-checked backend action. Record who approved what and when, link it to the resulting diary version, prevent duplicate append on retry, and mark reviews stale when their source changes.
4. Replace Part 1's temporary-preview warning and browser-only acknowledgement with the durable lifecycle. Preserve the original source and existing private draft behavior. Do not present historical approval as approval of later edits.
5. Stop at that checkpoint. Tasks, billing/time capture, client-email approval/sending, and court integrations remain later Cockpit work; none should be silently activated by accepting a debrief.

### Langflow decision for Phase 3

Part 1 uses one extraction call through A.T.A.'s existing provider boundary. No Langflow service/dependency is needed for that scope. Langflow exposes authenticated flow execution APIs ([official documentation](https://docs.langflow.org/api-flows-run)); it can replace the extraction implementation later if visual multi-step workflows become useful. Keep ACL, source-version checks, schema validation, approval, and persistence in A.T.A.'s backend regardless of runner. Do not give a flow unrestricted database access or expose its credentials to the frontend.

### Part 1 user acceptance (left to the user)

1. With a provider configured, structure a saved debrief with explicitly mentioned facts, an owner, and timing. Check source excerpts and edit/exclude suggestions before acknowledging the review.
2. Add the reviewed selection to the draft, confirm the original note remains, wait for private sync, then save explicitly. Reopen the entry to inspect the published text.
3. Change the saved source from another tab while generating/reviewing and confirm stale application is blocked. Confirm viewers/folder-only shares/unrelated organizations cannot generate from the entry.
4. Check missing-key, provider failure, denied microphone, and invalid AI output behavior independently; failed generation should not change the diary or create downstream actions.

## Next task

**Phase 3 Part 2 only:** implement the durable review lifecycle and approval history described above. Continue on `backend-global`, preserve all prior uncommitted work, and do not run tests unless the user changes that preference.
