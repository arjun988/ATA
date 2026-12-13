# Voice Matter Cockpit — delivery checkpoint

For the team-readable current checkpoint and product overview in one Markdown file, see [TEAM-HANDOFF.md](TEAM-HANDOFF.md).

## Resume here — current handoff

**Latest Review Desk checkpoint (13 December):** [Phase 4](REVIEW-DESK-4-HANDOFF.md) adds a private source-linked evidence register, local date/extraction/wording candidates, explicit reviewer confirmation/correction, linked-record change warnings and confirmed chronology. Schema **023** applied after backup. No shared timeline publication, provider request or behavioral test occurred. **Next and last major phase: 5 — exports/final validation.** Earlier next-phase notes are historical.

**Latest Review Desk checkpoint (13 December):** [3B](REVIEW-DESK-3B-HANDOFF.md) adds opt-in generated suggestions, bounded provider context, exact quotation validation, leases/cancellation fencing and immutable human decisions. Manual answers stay separate; generation remains disabled locally. Schema **022** applied after backup. Behavioral tests remain deferred. **Next: Phase 4 (evidence/chronology); Phase 5 then covers exports/final validation.** Earlier “next” notes below are historical.

**Latest Review Desk checkpoint (13 December):** [3A](REVIEW-DESK-3A-HANDOFF.md) adds durable local keyword-evidence runs, explicit saved scope, progress, cancellation and separate unfinished-pair retries. Manual answers remain separate. Schema **021** applied after a genuine pre-021 backup. Syntax/import/type and production build checks passed; see the handoff for worker activation and deferred validation. **Next: 3B — opt-in generated answers and evidence/reviewer controls.** Prior next-task notes below are historical.

**Latest Review Desk checkpoint (13 December):** [2B](REVIEW-DESK-2B-HANDOFF.md) adds manual answer cells/grid/history and separate local upload preparation with PDF page ranges and optional English/Hindi/Marathi OCR. Schema 020 was already applied when resumed; a post-migration checkpoint was captured. Behavioral/OCR-accuracy tests remain deferred; see the handoff for build/activation. **Next: 3A — bounded cited-answer jobs.** Prior next-task notes below are historical.

**Latest Review Desk checkpoint:** [Phase 2A](REVIEW-DESK-2A-HANDOFF.md) implements the visible private review workspace, questions, retained source preview/reader and saved history at `/review-desk`. Schema stays 019; behavioral tests remain deferred. See its handoff for build/activation status. **Next: Phase 2B — grid/manual cells and page-aware document preparation.** Earlier “next 2A” notes describe prior checkpoints.

**Current Review Desk checkpoint (12 December):** the user authorized starting the next product in phases. [Phase 1](REVIEW-DESK-1-HANDOFF.md) implements private review sessions, question definitions, retained source snapshots, immutable revisions and client contracts. Migration **019** applied after a backup; syntax/import and client/web TypeScript checks passed. Behavioral testing is deferred; the visible UI is next in **2A**. Use [REVIEW-DESK-PLAN.md](REVIEW-DESK-PLAN.md). Studio's real Word-host acceptance remains pending independently.

**Latest Studio checkpoint (12 December):** [Phase 4](DRAFTING-STUDIO-4-HANDOFF.md) adds the Word pane and explicit document operations. Implementation and controlled validation are complete: 156 backend tests, 10 bridge tests, production build, selected synthetic browser checks and restore/decryption passed. The new web image is active locally; schema remains 018 and AI suggestions remain disabled. **Next: real Word-host acceptance**, after the documented certificate/sideload setup. Earlier checkpoints below are historical.

**Current Studio checkpoint (6 December):** [Drafting Studio Phase 1](DRAFTING-STUDIO-1-HANDOFF.md) is implemented as backend/storage/contracts, with migration **018** applied after `.local/backups/ata-before-drafting-018-20261206.dump`. Syntax and TypeScript checks passed; behavioral tests are deferred to Studio Phase 4. Next is **Phase 2 — usable drafting workspace**. See [DRAFTING-STUDIO-PLAN.md](DRAFTING-STUDIO-PLAN.md) for all four phases. Earlier Vault/Cockpit results below do not validate Studio.

**Latest 6 December update:** All planned Vault implementation slices, including 2B, are complete; see [VAULT-2B-HANDOFF.md](VAULT-2B-HANDOFF.md). Quoted-source answers and optional citation-checked AI synthesis are implemented. Final validation passed 137 backend tests, production builds, selected synthetic browser workflows, and a database-only restore rehearsal. Migration remains 017; the updated web image is active locally. Semantic search and AI synthesis remain disabled. Next: the [controlled pilot checklist](VAULT-PILOT-CHECKLIST.md), then proposed Drafting Studio work in [NEXT-PHASES.md](NEXT-PHASES.md).

The earlier [Vault 0 checkpoint](VAULT-0-HANDOFF.md) passed 33 focused / 102 total backend tests. Those historical results do not validate 1A. Vault 0 removes pseudo-embedding fallback, preserves existing chunk IDs/vectors, introduces an explicit embedding profile and deliberate reindex tooling, and fixes folder-scoped AI context/source access. Locally embeddings remain disabled and 21 legacy vectors remain unchanged.

- Workspace: `C:\Users\Aashwin\Desktop\ATA`. Branch: **`backend-global`**. Stay on this branch; do not reset, clean, or overwrite pending changes.
- Implemented: Phase 1 diary, Phase 2 dictation/private drafts, Phase 3 debrief reviews/history, Phase 4 tasks, Phase 5 time capture/approval/history, Phase 6 client-update drafts/approval, and **Phase 7 manual court tracking**. The user explicitly chose manual tracking because they have no authorized court-data API access. Automatic synchronization remains future work. See the Phase 7 checkpoint below.
- Latest applied migration: **018**. Latest main pre-migration backup: `.local/backups/ata-before-drafting-018-20261206.dump`. Prior Vault synthetic restore archive: `.local/backups/ata-vault-final-validation-20261205.dump`. These ignored local backups are separate from team backup distribution.
- Current pending work contains Vault 0/1A/1B/2A/2B backend, client, and UI changes, regression tests, and documentation; inspect `git status` before changing anything and preserve unrelated changes. No commit/push was performed in these checkpoints.
- **Earlier 4 December verification: 69 backend tests passed**, frontend TypeScript checking passed, and the Docker web build succeeded using cached layers. The user explicitly changed the earlier no-tests preference. Selected authenticated browser workflows and real SMTP verification through local Mailpit passed on a disposable database. See [REGRESSION-REPORT.md](REGRESSION-REPORT.md) for that scope, gaps, and the initial baseline run's possible provider requests. The 5 December Vault 0 result above supersedes the backend count. Full user acceptance is still pending. Older phase-specific “not tested” notes below describe their original delivery dates.
- **The seven Cockpit checkpoints and five planned Vault checkpoints are implemented, with court tracking deliberately manual.** Drafting Studio, Review Desk, and Hearing Prep Simulator remain later products. Delivery integrations, enterprise readiness, user acceptance, and later Cockpit features remain separate outstanding work.
- Preserve organization isolation and whole-matter ACLs. Super admins manage their own organization; their role never bypasses private-matter permissions. Avoid heavy maroon; extend the existing restrained interface.
- Existing AI provider configuration is present (key values must never be printed). Vault 0 removed the missing-SDK/hash-vector path. Embeddings are a separate opt-in, and old untagged vectors are excluded from semantic ranking without being deleted. Do not mix profiles or silently reindex. Historical embedding warnings below predate that fix.
- No Langflow service was added. Time capture does not need a new AI workflow. No notification sending, billing integrations, or external account actions are authorized by this checkpoint.

Local operations, if needed:

```powershell
git status --short
git branch --show-current
docker compose -p ata -f docker-compose.yml up -d postgres redis mailpit
# Before a new migration, create a pg_dump backup and copy it to .local/backups/.
# Only continue if both backup commands succeed.
docker compose -p ata -f docker-compose.yml run --rm --no-deps api alembic upgrade head
docker compose -p ata -f docker-compose.yml build web
docker compose -p ata -f docker-compose.yml up -d --no-deps api web
```

Use project name `ata` and root `docker-compose.yml`; preserve the existing volumes. Do not use `down -v`. The ignored `.env` now has host-port overrides for this machine (`55490` PostgreSQL, `56379` Redis); internal services still use their normal Docker ports. Windows reserved the previous PostgreSQL port `55432` after Docker restarted, so only its host mapping changed; the existing database volume was retained. Do not stop unrelated containers. Mailpit is available on localhost:8025.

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

### Part 1 — extraction and human review (historical checkpoint)

Part 2 below supersedes the temporary preview and append-to-private-draft flow described in this checkpoint.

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

### Part 2 — durable reviews and approval history (implemented)

Current flow: open a saved Diary entry → **Structure debrief** → review/edit/exclude items → wait for **Private review saved** → acknowledge review → **Approve & publish**. Reopening the entry resumes your pending review. There is one pending review per user and entry; discard it before generating another. Previously generated Part 1 browser-only previews cannot be recovered or migrated.

- Migration `010` adds `matter_diary_reviews`. Encrypted payloads hold the original source snapshot, validated generation, reviewer edits, selected publication text, and the approver name snapshot. Original suggestions/source are immutable; edits are stored separately. No existing diary, draft, or organization tables are replaced.
- Pending reviews, excluded suggestions, stale/discarded reviews, and review edits are private to the author with current whole-matter write access. Organization admins have no private-review bypass. Review records are scoped to organization, matter, entry, and author on every private operation.
- The reviewer may be any current whole-matter owner/editor; this is an explicit self-review workflow, not a two-person or super-admin approval requirement.
- Edits autosave after 700 ms with optimistic review versions. Cross-tab conflicts retain local text and offer reopening the server copy; identical retries are safe. Save failures are visible, and unsynced edits warn before leaving/reloading. Wait for the saved indicator: offline/unacknowledged edits are not durable.
- States are `pending`, `approved`, `discarded`, and `stale`. Editing/publishing a diary entry marks its pending reviews stale in the same transaction. Stale/approved/discarded records are read-only. Approval checks the source version and current review revision again under row locks.
- Approval appends selected text below the original source, updates the diary version, saves approver/time/resulting version, marks other pending reviews stale, and writes the audit event in one committed transaction. A retry of the same approved review revision returns its recorded publication version without appending again. Retries can return a newer current entry; the UI labels that distinction.
- An existing private diary draft blocks approval for that user and matter under the same draft lock used by draft writes. The draft is never cleared or replaced by approval. Save/discard that draft first; any saved source change will require a new review.
- Whole-matter readers can view paginated **Approval history**, containing only approved text, source snapshot, approver, time, and source/publication versions. Excluded suggestions/private edits are omitted. Historical approvals remain historical after later edits and are not shown as approval of the current version.
- No task assignment, billing/time entry, email delivery, external action, or Langflow dependency is introduced.

API, relative to `/api/cases/{case_id}/diary/{entry_id}/debrief`:

- `POST` with `{version}` generates and persists an owned pending review. It now returns a durable review record rather than the Part 1 preview shape.
- `GET ?offset=0&limit=20` lists the current user's reviews; `GET /{review_id}` opens one.
- `PUT /{review_id}` with `{version, items}` saves reviewer edits; item IDs must exactly match the original generation.
- `POST /{review_id}/discard` with `{version}` marks a pending review discarded.
- `POST /{review_id}/approve` with `{version, acknowledged: true}` publishes atomically; returns `published_version`, `already_published`, and the current diary entry.
- `GET /history?offset=0&limit=10` exposes only approved history to authorized whole-matter readers.

Files: `backend/alembic/versions/010_diary_reviews.py`, `backend/app/models/diary.py`, `backend/app/services/diary_reviews.py`, `backend/app/api/diary_debriefs.py`, stale-review invalidation in `backend/app/api/diary.py`; `use-debrief-review.ts`, review/history UI, diary integration, and shared types/client.

Local installation: A.T.A.'s database/cache/Mailpit were stopped and were restarted. The first migration attempt failed to connect and made no database changes. Backup then succeeded at `.local/backups/ata-before-reviews-010-20261203.dump`, followed by successful migration `009 → 010`. The API started successfully. Production web packaging passed, including bundled Next.js type/lint checks, and the new web container was activated locally. No test suites, browser tests, or live AI requests were run.

Interruption check: the rejected multi-operation patch did not alter the old API file; the complete replacement was subsequently written and inspected. `git diff --check` found no whitespace errors. No commits or branch changes were made; branch remains `backend-global`.

Configuration update: `Settings.has_llm_provider` is now **true** in the running API. This confirms configuration only, not provider availability. Startup also reported an existing embedding dependency issue: `backend/app/legal/embeddings.py` imports `google.generativeai`, which is absent from `backend/requirements.txt`. That unchanged code catches the failure and uses deterministic pseudo-embeddings, so semantic retrieval quality is limited. Phase 3 extraction uses the separate LiteLLM path and no embedding retrieval. The embedding dependency/model migration and any required reindexing are separate outstanding maintenance; do not silently mix embedding spaces.

Part 2 user acceptance (left to the user):

1. Generate, edit, wait for private save, leave/reopen the matter, and resume the same review. Confirm another member cannot access its private API record.
2. Approve a selected subset. Confirm the original note remains, only selected wording is appended, and readers see the approval snapshot without excluded suggestions.
3. Retry the same approval request/revision; confirm no duplicate append. Change the diary afterward and confirm the older approval is labelled historical.
4. Edit review text in two tabs or change its source in another tab; confirm stale/conflicting writes cannot publish. Confirm an existing private diary draft blocks approval without losing the draft.

### Langflow decision for Phase 3

Part 1 uses one extraction call through A.T.A.'s existing provider boundary. No Langflow service/dependency is needed for that scope. Langflow exposes authenticated flow execution APIs ([official documentation](https://docs.langflow.org/api-flows-run)); it can replace the extraction implementation later if visual multi-step workflows become useful. Keep ACL, source-version checks, schema validation, approval, and persistence in A.T.A.'s backend regardless of runner. Do not give a flow unrestricted database access or expose its credentials to the frontend.

### Part 1 user acceptance (left to the user)

1. With a provider configured, structure a saved debrief with explicitly mentioned facts, an owner, and timing. Check source excerpts and edit/exclude suggestions before acknowledging the review.
2. Add the reviewed selection to the draft, confirm the original note remains, wait for private sync, then save explicitly. Reopen the entry to inspect the published text.
3. Change the saved source from another tab while generating/reviewing and confirm stale application is blocked. Confirm viewers/folder-only shares/unrelated organizations cannot generate from the entry.
4. Check missing-key, provider failure, denied microphone, and invalid AI output behavior independently; failed generation should not change the diary or create downstream actions.

## Phase 4 — matter tasks and handoff

Implemented on `backend-global`. Open **Matter → Tasks**, or **Open tasks** on the matter overview.

- Create/edit tasks with title, details, assignee, optional calendar due date, priority, and status (`open`, `in_progress`, `done`, `cancelled`). Mark done/reopen actions retain completion actor/time while completed. Cancelling is reversible; there is no task-delete endpoint.
- Filter active/all/specific-status tasks or **Assigned to me**, with pagination, matter-wide status counts, and overdue labels calculated using the browser's local calendar date. Due dates are date-only; this is not a statutory deadline calculator.
- **Approved follow-ups** lists only included follow-up items from approved debrief reviews. Choose one to prefill task wording, then explicitly choose the assignee and due date. Owner/timing hints are displayed as source text, never automatically resolved into a user account or calendar date. Unassigned/no due date are valid choices.
- One task per approved review item is enforced with a database uniqueness constraint, including simultaneous requests. Existing tasks can be opened from their source cards. Cancelling a task does not free its source for duplication; reopen the same task instead. Stable client task IDs make identical creation retries safe.
- Source snapshots preserve approved wording, owner/timing hints, entry/review/item IDs, approval time, and source/publication versions. Current/historical source status is recalculated on read. Tasks may deliberately be created from historical approved follow-ups after the user reviews that label; no task is changed automatically when its source later changes.
- Whole-matter viewers can read; whole-matter owners/editors can create/update. Folder-only shares are excluded. Every request checks organization and matter access. Assignments are limited to active, verified members of the same organization with existing whole-matter owner/editor access; assignment grants no new access.
- An existing assignee who later loses access is marked unavailable. Editors can keep that historical assignment while updating/completing the task or explicitly reassign/unassign it; the unavailable person still cannot access the matter. Cross-organization member names are not exposed.
- Titles, descriptions, and source snapshots are encrypted with the existing application mechanism. Audit records include IDs/status/version/assignee, not task content. Edits use optimistic versions and reject conflicting updates while retaining local form text. Identical retries do not create extra versions.
- Task forms save explicitly (no task-draft autosave in this checkpoint). They remain mounted when switching tabs within the same matter; changing tasks/discarding asks about unsaved edits, and closing/reloading warns. Save before navigating away from the matter.
- No notification email, WhatsApp, billing/time entry, new AI call, or change to the diary approval transaction is introduced. Approving a debrief alone still does not create tasks.

Additive migration: `011_matter_tasks.py`, after `010`, creating `matter_tasks`. Backup: `.local/backups/ata-before-tasks-011-20261203.dump`. Backup and migration `010 → 011` succeeded locally. API startup caught a missing closing parenthesis in the new assignee query; it was corrected and the final router reload completed successfully. The production web build passed its bundled type/lint checks and the web container was activated locally. No automated tests, browser tests, or live AI requests were run; functional acceptance remains with the user.

API relative to `/api/cases/{case_id}/tasks`:

- `GET ?status=active&mine=false&offset=0&limit=30` — scoped tasks and matter status counts.
- `GET /assignees` — eligible matter members only (editors/owners may request it).
- `GET /follow-ups?offset=0&limit=10` — included follow-ups, paginated by approved reviews, with existing task IDs.
- `GET /{task_id}` — full task and source snapshot.
- `POST` — explicit task content, stable `task_id`, optional paired `source_review_id`/`source_item_id`.
- `PATCH /{task_id}` — full editable content and expected `version`; source provenance is immutable.

Files: `backend/app/models/task.py`, `backend/app/api/tasks.py`, migration `011`, model/router registration, `matter-tasks.tsx` and CSS, command-center tab/overview action, shared types and API client. Prior Phase 3 uncommitted edits are preserved.

User acceptance, not run by Codex:

1. Create a manual task, assign an eligible teammate, set a due date, edit it, mark it done, and reopen it. Check filters and completion details.
2. Create a task from an included approved follow-up. Confirm the owner/date remain unset until chosen. Repeat from another tab and confirm no duplicate task is created.
3. Confirm viewers can read but cannot mutate, folder-only shares/unrelated organizations cannot access tasks, and ineligible assignees are rejected server-side.
4. Change the same task in two tabs and confirm stale edits do not overwrite newer content. Confirm private/unapproved/excluded review items never appear in follow-up choices.

## Phase 5 — billable time capture, split into two checkpoints

The original split is retained below. Both 5A and 5B are implemented; their delivery checkpoints supersede the original planning notes.

### Phase 5A — original scope (implemented; delivery details below)

Deliverable: a **Time** tab where an authorized member records and recovers their own private time drafts. No entry is approved, invoiced, or counted as approved billable time in this part.

1. Add organization/matter/user-scoped storage for work date, explicitly entered duration in whole minutes, narrative, billable/non-billable choice, version, timestamps, and optional source references. Use encrypted narrative/source snapshots, existing ACLs, and content-free audit metadata. Check the actual migration head before choosing the next revision (currently `011`).
2. Add create/edit/list/discard and recoverable private drafts with stable creation IDs and version conflict protection. Scope writes and private reads to the current user with whole-matter edit access. Organization administrators receive no private-draft bypass.
3. Allow starting from scratch or deliberately linking an approved debrief or accessible matter task. Prefill source wording as a draft narrative only; preserve its provenance and label historical source versions. Do not alter tasks or diary entries.
4. Require the user to supply duration and choose billable/non-billable. Incomplete drafts may be saved, but duration must not be inferred from dictation length, task due dates, or AI guesses. Use integer minutes rather than floating-point hours. Do not introduce rates, currency, tax, invoices, or monetary totals.
5. Use a stable request ID to prevent retry duplicates. Unlike task conversion, allow multiple genuine time records linked to one source (for example, work on different days); source IDs must not be a blanket uniqueness rule.
6. Show clear draft/save states and recovery behavior. Any displayed draft-minute total must be labelled unapproved. Do not show an enabled approval/publish action until Part 5B implements its server transaction.

Stop after 5A. Record its final schema/API, migration/backup, source-link behavior, and remaining 5B work. No tests or live AI calls are required by the user's current preference.

### Phase 5A — delivery checkpoint

Open **Matter → Time**, or **Record time** on the overview. Whole-matter editors/owners can create, resume, edit, and discard their own private time drafts. All private reads and writes filter by signed-in user, organization, and matter; an organization administrator cannot access another member's drafts or bypass private-matter permissions. Viewers and folder-only shares cannot use these endpoints.

- Work date defaults to the local calendar date and is editable/clearable. Minutes and billable choice initially remain unset. Incomplete drafts can be saved. Supplied minutes must be an integer from 1 to 1,440; the backend rejects fractional/string/boolean duration values. Narrative is limited to 30,000 characters. No duration is inferred from a source.
- Autosave runs after 700 ms of inactivity. Saved drafts recover from the server; no draft text is stored in browser local storage. Moving between matter tabs keeps the editor mounted. Changing/closing drafts first attempts a save, then asks before leaving unsynced edits. Reload/close warns while unsynced. Offline edits and edits not yet saved are not guaranteed to survive navigation or closure.
- Stable creation UUIDs plus a request fingerprint prevent duplicate creation on retry. Update versions reject conflicting changes without replacing local text. Identical update retries return the stored result. Discard clears narrative, date, minutes, billable choice, and source snapshot while retaining an ID/version tombstone, so delayed saves cannot recreate discarded content.
- A user may explicitly link a matter task or approved debrief. Only approved debrief wording is copied, never private/excluded review items. Source versions are checked on creation; the encrypted original snapshot stays immutable and is labelled historical/unavailable when appropriate. Multiple real time drafts may link to the same source. Linking changes neither tasks nor diary entries and never supplies minutes or billable status.
- The list and total include only the current user's active private drafts. Totals are labelled **unapproved minutes**. No approval, rates, amounts, invoices, exports, messages, AI call, or Langflow workflow is included.
- Narrative and source snapshots use the existing encryption mechanism. Audit metadata contains record/matter/organization IDs, status, and version, not narrative or duration.

Migration `012_private_time.py` (after `011`) adds `matter_time_entries`, with draft/discarded status constraints, nullable date/minutes/billable fields, encrypted narrative/source snapshot, creation fingerprint, version, timestamps, and an organization/matter/user/status index. The backup `.local/backups/ata-before-time-012-20261203.dump` was saved before migration `011 → 012` succeeded. There are no approved time records or approval columns yet.

API relative to `/api/cases/{case_id}/time-drafts`:

- `GET ?offset=0&limit=20` — own active draft summaries, count, and unapproved minute total.
- `POST` — stable `draft_id`, optional work date and paired source kind/ID/version; minutes and billable start unset.
- `GET /sources?kind=task|debrief&offset=0&limit=10` — accessible task or approved debrief wording and provenance.
- `GET /{draft_id}` — own saved draft and its source snapshot.
- `PUT /{draft_id}` — full editable content and expected version; source reference cannot be changed.
- `POST /{draft_id}/discard` — expected version; clears content and retains the tombstone.

Files: `backend/app/models/time_entry.py`, `backend/app/api/time_entries.py`, migration `012`, model/router registration, `apps/web/src/hooks/use-time-draft.ts`, `matter-time.tsx` and CSS, command-center tab/overview action, shared types and API client.

Packaging status: the final production web image built successfully, including its bundled type/lint checks, and was activated locally. API startup completed successfully. Docker Desktop was stopped; it was restarted. PostgreSQL's old host port was reserved by Windows, so the ignored `.env` mapping was changed to `55490`, preserving its volume and the internal `postgres:5432` connection. Startup still reported the previously documented missing Google embedding SDK/fallback. No automated tests, browser tests, or live AI requests were run. Functional acceptance remains with the user.

User acceptance, not run by Codex: create an incomplete draft, enter explicit minutes and classification, wait for save and reopen; try a linked task/debrief including a historical source; confirm another user cannot read the private record; check stale-tab conflict and delayed-save-after-discard behavior. Minute totals should include only own active drafts and remain labelled unapproved.

### Phase 5B — original scope (implemented; delivery details below)

Deliverable: a member can review and approve their time record, with immutable approval history and clear approved totals.

1. Add server-side approval that requires complete narrative, explicit billable/non-billable choice, valid work date, and a positive integer duration. A proposed per-entry range is 1–1,440 minutes; this is validation, not billing rounding or an automatic estimate.
2. Follow the existing Cockpit self-review model by default: the author must still have whole-matter write access and explicitly approve their own record. This is not a two-person finance approval system. Do not infer a new firm-wide super-admin bypass or permission to approve another person's private draft.
3. Commit approval and its actor/time/content snapshot atomically. Version-check it, and make repeated approval requests idempotent. Unsaved edits must not be accidentally approved. A source becoming historical should be clearly disclosed; it must not silently change already recorded work.
4. Keep approved records immutable. Corrections need an explicit void/supersede reason and a linked replacement draft; preserve the original approval history. Do not silently edit approved minutes or delete the audit trail.
5. Expose approved records/history to authorized whole-matter readers, consistent with existing diary/task access. Keep other people's drafts private. Show approved billable and non-billable minute totals separately, excluding drafts and voided/superseded records. Clearly label recorded time as time, not an invoice or charge.
6. Update the handoff and stop. Billing exports/integrations, timers, automatic time estimation, reminders, client email, and WhatsApp delivery remain separate future work.

Original implementation starting point was migration `012` with draft/discarded statuses. Migration `013` and the delivery details below now supersede that state.

### Phase 5B — delivery checkpoint

Open **Matter → Time**. Editors/owners see **My private drafts** and **Approved history**; whole-matter viewers see history only. Private draft APIs remain filtered by author, organization, and matter. The history API explicitly excludes all private/discarded drafts and permits only current whole-matter readers. Folder-only shares are excluded. Organization administrators have no private-matter bypass and cannot approve/correct another author's time.

- **Review for approval** flushes pending saves, fetches the saved record, and displays the exact date, minutes, classification, narrative, linked source, and correction reason. Inputs are locked during review. The author must acknowledge the content and choose **Approve and share**. Approval requires all fields, 1–1,440 whole minutes, an expected draft version, and the reviewed source-state token. A source becoming historical/unavailable between review and approval requires a new review. Historical sources may be deliberately approved with the original snapshot.
- Approval saves an encrypted snapshot of content, author ID/name, timestamp, source provenance/status, and any correction link/reason. Subsequent draft edit/discard endpoints reject approved, voided, and superseded records. History reads render that immutable approval snapshot, rather than reinterpreting newer source content. This is application-enforced immutability, not an external archival/WORM system; existing matter deletion behavior remains unchanged.
- Approval and void use row locks plus expected versions. Retrying approval with the original approved draft version returns the retained record without another approval. Retrying the same void version/reason returns the existing void result. Audit rows carry IDs/status/version, not narrative, duration, or reasons.
- **Start / resume correction** requires a reason and creates an author-only replacement draft, initially copying the approved content for explicit review. Stable UUID/fingerprint retries and a unique replacement link prevent duplicate correction drafts. A different retry ID resumes an existing replacement without changing its saved reason. To change that reason, discard the replacement and start again. Discard clears its replacement link and reason while retaining the tombstone.
- The original remains active and counted while a correction is private. Approving the replacement atomically marks the original superseded and records the replacement approval, actor/time/reason/link. The original content is retained. History links permit navigating forward/back through approved corrections; private replacement IDs/content are not returned to readers. A replacement cannot be approved if the original has meanwhile been voided; discard it and review history.
- **Void record** requires a nonblank reason and explicit confirmation. Only the author with current whole-matter edit access can use it. It permanently removes the record from active totals and retains the original approval plus void actor/time/reason. It does not create a replacement automatically and cannot be undone. Starting a separate new draft remains possible.
- History shows all approved/voided/superseded records with pagination. Matter-wide active billable and non-billable minute totals are separate and exclude drafts, voided records, and superseded records. These are recorded minutes, not charges or invoices. History errors have refresh/retry paths; unsent correction reasons remain in the mounted form and warn before browser closure, but are not autosaved until creating the correction.

Migration `013_time_approval.py` adds approval timestamp/version/encrypted snapshot, encrypted invalidation snapshot, unique self-referencing replacement ID, and encrypted correction reason to `matter_time_entries`. It expands statuses and adds an approval completeness constraint and history index. Downgrade refuses to erase existing approval history. Backup `.local/backups/ata-before-time-013-20261203.dump` was retained before migration `012 → 013` succeeded.

New API relative to `/api/cases/{case_id}/time-records`:

- `GET ?offset=0&limit=20` — whole-matter history summaries and active billable/non-billable minute totals.
- `GET /{record_id}` — retained approval snapshot, invalidation details, and approved correction links; never private drafts.
- `POST /{record_id}/approve` — author only, expected draft `version`, `acknowledged: true`, and nullable `source_token` from the latest draft detail.
- `POST /{record_id}/correction` — author only, expected active approval `version`, nonblank `reason` (max 2,000 characters), and stable `draft_id`; returns the private replacement draft.
- `POST /{record_id}/void` — author only, expected active approval `version` and nonblank `reason`.

Private draft detail additionally returns `source_token`, `replaces_id`, and `correction_reason`; private lists and reads retain their existing author-only scope. Prior APIs are otherwise preserved.

Files: `backend/app/api/time_history.py`, updates to `time_entries.py` and `models/time_entry.py`, router registration, migration `013`, `apps/web/src/components/cases/time-history.tsx`, Time UI/CSS/hook, command-center viewer access, and shared types/client.

Packaging: the production web build passed, including its bundled type/lint checks, and the new web container was activated locally. API reload after route registration completed successfully. No automated tests, browser tests, or live AI requests were run, as requested. Functional acceptance remains with the user.

User acceptance, not run by Codex: approve a complete own draft and retry after a lost response; confirm viewers see only approved history and another author cannot mutate it; start a correction, discard it, then create/approve another and confirm only the replacement contributes to totals; void with a reason and confirm original content/history remain; change a draft/source in another tab and confirm stale approval is rejected. Confirm a voided original blocks approval of an outstanding replacement.

## Phase 6 — client-update drafts and approval

Implemented on `backend-global`. Open **Matter → Client updates**, or the overview action. This follows the PDF's client-update requirement: draft an email from a debrief and require approval. It implements composition and approval, not an email delivery integration. Existing auth/invitation Mailpit flows are unchanged.

- Editors/owners create manual drafts or link a selected approved debrief. Source choices include only approved wording; excluded/private review items are not exposed. Linked source snapshots are retained, with current/historical/unavailable labels. Source links are immutable; start a new draft to use another source. Multiple updates may link to one debrief.
- Recipient name, one recipient email, subject, plain-text body, and draft language (English/Hindi/Marathi) autosave after 700 ms. Incomplete drafts are allowed. Recipient addresses are entered explicitly and are never inferred or supplied by AI. Server drafts, recipient details, source snapshots, and suggestions are encrypted with the existing mechanism. Private endpoints always scope by user + organization + matter with whole-matter edit access. Organization admins have no bypass.
- Stable draft UUIDs and fingerprints make creation retries safe. Versions protect concurrent edits. Identical save retries return the saved result. Discard clears payload and leaves a tombstone to reject late writes. Saved drafts and suggestions recover after reopening; pending/offline text and unsent withdrawal reasons are not guaranteed to survive navigation. Browser close warns while local edits are unsynced; replacing/closing a draft first attempts a save and asks before losing unsynced text.
- **Suggest from debrief** is an explicit provider call using only the linked approved debrief and chosen language, without search, retrieval, recipients, conversation context, or tools. It uses the existing provider boundary with no-training hints and a 60-second overall timeout (75-second client timeout), plus five requests/minute per user using the existing fail-open Redis limiter. No Langflow is added. Missing configuration/provider failures leave manual editing available and saved text unchanged. Application no-training hints do not establish a provider's contractual guarantees.
- AI output has a bounded schema, a subject, plain-text paragraphs with verbatim source excerpts, and separate reviewer notes. Excerpts are validated against the approved source. This is provenance checking, not semantic fact-checking or a guarantee of confidentiality. Prompt instructions prohibit invented facts/dates/commitments and ask for internal strategy to be omitted; the lawyer still reviews every paragraph.
- Suggestions are durably saved separately from the editable email; they never automatically overwrite it. **Use subject and wording** explicitly replaces subject/body/language, with confirmation when existing wording is present; recipients remain untouched. **Dismiss suggestion** retains authored content. Both are versioned and retry-safe. The request ID/base version/source token is retained so a retried generation cannot resurrect an applied/dismissed suggestion. Resolve the pending suggestion before approving.
- No database lock is held during AI generation. After the provider call, the API rechecks user activity/organization, whole-matter permissions, draft version/status, and linked-source state before persisting. Concurrent edits or source-state changes reject stale results. Starting/failing/saving generation and subsequent actions are audited with IDs/status/version, not email addresses or content.
- **Review for approval** flushes edits and fetches the saved record. The exact recipient, subject, body, and source status are displayed with editing locked. The author explicitly acknowledges facts, recipient, and confidentiality before **Approve · do not send**. Backend approval requires a valid single email address (syntax validation only; no deliverability lookup), a nonblank one-line subject/body, no pending suggestion, expected version, and reviewed source-state token.
- Approval atomically stores an encrypted immutable content/source/author/time snapshot and removes the draft from private listings. Identical approval retries return the saved approval. Whole-matter readers can read approved/withdrawn history, never another author's private draft or saved suggestion. This is application-enforced immutability, not WORM storage; existing matter deletion behavior remains unchanged.
- History explicitly says **Approved · not sent**. **Copy approved email** re-reads current permissions/status and copies the approved recipient/subject/body to the local clipboard only. It does not open a mail client or send anything. A later external send is not tracked. Only the author with current edit access may withdraw approval with a nonblank reason and confirmation; the original snapshot and actor/time/reason remain in history. Withdrawal disables the copy action and cannot recall external copies. Corrections are new drafts after withdrawal, not edits to the original snapshot.

Migration `014_client_updates.py` adds `matter_client_updates` (draft/discarded/approved/withdrawn), scoped index, version/fingerprint, encrypted draft payload, approval timestamp/version/snapshot, withdrawal snapshot, and completeness constraints. Backup `.local/backups/ata-before-client-updates-014-20261203.dump` was saved before migration `013 → 014` succeeded. Downgrade refuses to erase approval history.

API relative to `/api/cases/{case_id}/client-updates`:

- `GET /drafts`, `POST /drafts`, `GET /drafts/{id}`, `PUT /drafts/{id}`, `POST /drafts/{id}/discard` — author-only lifecycle; create accepts stable `draft_id` and optional approved `source_id`/`source_version` pair.
- `GET /sources` — paginated approved debriefs.
- `POST /drafts/{id}/generate` — expected version, stable generation `request_id`, and source token; returns a privately saved suggestion without replacing authored content.
- `POST /drafts/{id}/suggestion` — expected version and `choice: apply|dismiss`.
- `POST /drafts/{id}/approve` — expected version, nullable source token, and `acknowledged: true`; never sends.
- `GET /history`, `GET /history/{id}` — whole-matter approval/withdrawal history, excluding drafts.
- `POST /history/{id}/withdraw` — author only, expected version and reason (max 2,000 characters).

Files: `backend/app/models/client_update.py`, `backend/app/api/client_updates.py`, `backend/app/services/client_updates.py`, migration `014`, model/router registration; `use-client-update-draft.ts`, `matter-client-updates.tsx`, `client-update-editor.tsx`, `client-update-history.tsx`, shared matter styling, command-center tab/action, shared types/client.

Packaging: the production web build passed, including its bundled type/lint checks, and the new web container was activated locally. API startup after route registration succeeded. No automated tests, browser tests, or live AI/provider calls were run. Functional acceptance remains with the user.

User acceptance, not performed by Codex: save/recover a manual draft; link an approved debrief and generate/apply/dismiss a suggestion; approve the exact recipient/wording and verify no email appears in Mailpit; verify reader access to history but not private drafts; copy approved text then withdraw with a reason; check stale-tab saves/approvals, missing-provider fallback, and recovery after interrupted generation.

## Remaining roadmap scope

The local seven-phase implementation sequence now includes a **manual Phase 7 court-tracking foundation**, as explicitly selected by the user on 4 December 2026. The original PDF's automatic next-hearing/cause-list/order tracking is still pending authorized data access and a separate integration. Never present the current manual entries or portal links as live synchronization. Do not bypass CAPTCHA or access controls.

The PDF's five product phases are a different scale: Cockpit, Firm Vault, Drafting Studio, Review Desk, and Hearing Prep Simulator. The four products after Cockpit still need their own scoped implementation plans and readiness gates. Task email/WhatsApp delivery, Outlook/Gmail integration, billing export, later evidence/meeting features, security/procurement readiness, and functional acceptance remain separate outstanding scope; completing the seven local feature phases does not establish a production-ready firm rollout.

## Phase 7 — manual court tracker (delivered scope)

Open **Matter → Court tracker**, or the overview action. The user confirmed: **“No API access—build manual tracking first.”** Official eCourts lookup currently presents a CNR search and CAPTCHA; no CAPTCHA workarounds, scraping, private API calls, paid provider setup, or external credentials were introduced. Official research references: [eCourts Services](https://services.ecourts.gov.in/ecourtindia_v6/) and [PIB description of departmental NJDG API access](https://www.pib.gov.in/PressReleasePage.aspx?PRID=1947489&lang=2&reg=3). Portal inspection was on 4 December 2026. These establish context, not access authorization for A.T.A.

- One tracked court profile per matter: court name/level, court case number and/or CNR, optional HTTPS court URL and notes. CNR is normalized to uppercase and validated as 16 ASCII alphanumeric characters; there is no independent case-identity lookup. HTTPS links reject credentials, spaces/control whitespace, and backslashes; they are never fetched by the backend. Team-entered links and source labels are not certified as official.
- Whole-matter readers can view profiles and observations. Editors/owners can save profiles, publish observations, and withdraw any incorrect shared observation with a reason. Folder-only shares are excluded. Organization admins receive no bypass; all queries and writes retain organization/matter boundaries. There are no private court drafts: these explicit-save forms publish to matter readers.
- Profile saves use expected versions (0 for initial creation). Identical retries are safe. Every changed profile, including notes, starts a new revision. Existing observation snapshots retain the prior court identity; only active reports for the current revision supply the hearing summary. The UI warns about this before changing an existing profile.
- Observation kinds: **Next hearing**, **Cause list**, **Court order**, and **Case status**. Each requires a title, source reference, source type, explicit source-check time, and acknowledgement. Notes and a source URL are available. Portal reports require HTTPS URLs; paper/document references do not. Cause-list/order dates are mandatory. Hearing reports require a date or explicit confirmation that the source gives no next date. The application does not calculate statutory deadlines or infer hearing dates.
- Source-check time is timezone-aware, stored in UTC, rendered locally, and may not be more than five minutes in the future. It is a user-reported time, distinct from the server-recorded creation timestamp. The UI starts it blank and offers an explicit “I checked it just now” action.
- Observations are immutable through the application API. They retain the court profile/version, recorded author ID/name, event date, notes, source URL/reference/type, check time, and creation time. Content and snapshots use existing encryption; IDs/status/date/check-time metadata remain queryable. Audit records contain IDs/version, not court details or source text.
- Stable observation IDs/fingerprints prevent retry duplicates. Creation locks/checks the profile revision. A stale profile rejects the new observation and keeps browser form text for review. Withdrawals are version-checked and idempotent for the same actor/request, preserving original content and a reason/actor/time snapshot. No delete or content-edit endpoint is added.
- The hearing summary selects the active hearing report for the current profile with the latest **source-check time**, then creation time and ID. Older reports entered later cannot displace a more recently checked report. An explicit “no next date” report supersedes earlier dates. Withdrawal may reveal an earlier active report; the confirmation explains this. Past reported dates ask the user to check again, without implying a new date is known.
- History is paginated and filterable by kind, with withdrawn and earlier-profile reports retained. Details show both check and recording timestamps and the original profile. CNR can be copied to the clipboard. Links open official portal entry points or the team-entered source in a new tab. **Refresh saved records** only reloads A.T.A. storage. UI/API explicitly report `manual` mode and `automatic_sync: false`.
- Forms save explicitly, remain mounted across matter tabs, ask before abandoning unsaved changes when opening another record/form, and warn before browser close. Save before navigating away from a matter; unsaved forms are not durably recovered. No AI generation, external court fetch, background sync, order downloads, reminders, email, or calendar events are introduced.

Migration `015_court_tracking.py` adds `matter_court_tracking` and `matter_court_observations`, with scoped index, immutable observation payloads, version/fingerprint fields, and withdrawal history. Backup `.local/backups/ata-before-court-015-20261204.dump` was retained before migration `014 → 015` succeeded. Downgrade refuses to erase existing observation history. Docker Desktop was stopped at the start and was restarted; existing volumes and host ports were preserved.

API relative to `/api/cases/{case_id}/court-tracking`:

- `GET` — profile, latest active hearing report, latest recorded source-check time, explicit manual mode.
- `PUT /profile` — full profile content and expected version; returns the saved revision.
- `GET /observations?kind=hearing|cause_list|order|status&offset=0&limit=20` — shared history, with kind optional.
- `GET /observations/{id}` — retained source/profile details and withdrawal metadata.
- `POST /observations` — stable `observation_id`, expected `profile_version`, observation/source fields, aware `checked_at`, and `acknowledged: true`.
- `POST /observations/{id}/withdraw` — expected version and nonblank reason (max 2,000 characters); whole-matter editors only.

Files: `backend/app/models/court_tracking.py`, `backend/app/api/court_tracking.py`, migration `015`, model/router registration, `apps/web/src/components/cases/matter-court-tracker.tsx`, shared matter styling, command-center tab/action, shared types and API client.

Packaging: production web build passed, including its bundled type/lint checks, and the new web container was activated locally. API startup completed successfully. No automated tests, browser tests, authenticated API exercises, or live AI calls were run. The user remains responsible for functional acceptance.

User acceptance, not run by Codex: set up a profile; record a next hearing and a no-date report; record a cause-list/order with source details; check current-vs-earlier-profile history after changing the profile; withdraw a report and inspect retained history; confirm stale profile versions reject writes, retry IDs prevent duplicates, viewers cannot mutate, and folder-only/unrelated-organization accounts cannot access the tracker. Refresh must not appear to contact the court.

### Product summary delivered alongside this handoff

- `output/pdf/ATA-product-summary.pdf`: exactly two pages covering what A.T.A. is, who uses it, the daily workflow, implemented features, manual court-tracker usage, current limitations, future additions, and wider product direction.
- `docs/generate-product-summary.py`: reproducible ReportLab source for the summary. Both pages were rendered and visually inspected. These document layout checks are not application tests.
- Future court work: authorized provider access and documented API contract; automatic refresh/change detection/retry handling; reviewed reminders/calendar integrations; multiple court proceedings per matter; retained order documents and reviewed extraction. No schedule or API access is promised.

### Ready-to-paste resume instruction

> Continue A.T.A. in C:\Users\Aashwin\Desktop\ATA on backend-global. Read docs/TEAM-HANDOFF.md, docs/REGRESSION-REPORT.md, and docs/NEXT-PHASES.md. Phases 1–6 and the user-authorized manual Phase 7 are implemented; automatic court synchronization is not. The subsequent authorized regression checkpoint passed 69 backend tests and selected browser workflows. Preserve pending work and organization/matter/private-draft boundaries. Follow the next specific request; do not infer permission to add paid providers, send messages, or start a new product. Use focused isolated tests for changes, back up before migrations, and update the handoff when behavior changes.

## Next task

**Current next task: Review Desk Phase 3A.** Read [REVIEW-DESK-2B-HANDOFF.md](REVIEW-DESK-2B-HANDOFF.md) and preserve manual answers, immutable source/review history, actor/matter access checks and explicit provider scope. Prior next-task notes below are historical.

**Latest next task: Review Desk Phase 2B.** Phase 2A is implemented; read [REVIEW-DESK-2A-HANDOFF.md](REVIEW-DESK-2A-HANDOFF.md) and [REVIEW-DESK-PLAN.md](REVIEW-DESK-PLAN.md). The following next-task notes are historical.

**Current next task: Review Desk Phase 2A**, under the user's subsequent authorization. Phase 1 is installed with migration 019; use [REVIEW-DESK-1-HANDOFF.md](REVIEW-DESK-1-HANDOFF.md). The following paragraph records the earlier Studio next-step checkpoint.

**Manual Phase 7, all five Vault slices, and all four Drafting Studio implementation phases are delivered within their documented scopes.** Next: **real Word-host acceptance**, using [DRAFTING-STUDIO-4-HANDOFF.md](DRAFTING-STUDIO-4-HANDOFF.md) and [Word setup](WORD-ADDIN-SETUP.md). Latest controlled validation passed 156 backend and 10 Word bridge tests, selected browser workflows and synthetic restore/decryption. Automatic court integration, live provider evaluation, controlled pilot and production acceptance remain separate.
