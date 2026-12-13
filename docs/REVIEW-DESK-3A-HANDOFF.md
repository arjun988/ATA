# Review Desk Phase 3A — durable evidence runs

**Later checkpoint:** [Phase 3B](REVIEW-DESK-3B-HANDOFF.md) adds separately enabled generated suggestions, leases and reviewer history; schema is now 022. The default generation flag remains false. The implementation/next-step details below describe the original 3A delivery.

Updated **13 December 2026**, branch **`backend-global`**. Implemented and active locally: bounded local evidence preparation with durable progress, cancellation and retries. **Generated answers remain Phase 3B.** Behavioral validation is deferred to the final phase under the user's preference.

## Delivered workflow

Open a private review at `/review-desk` and choose **Evidence runs**. Select retained documents and saved questions, inspect the pair count, acknowledge the selection and start. Nothing runs on opening a review. A run captures its saved review revision, original questions, source names and source fingerprints. Editing the review afterward does not change that run; its detail view flags a changed revision and displays the original scope.

The local worker searches for at most twelve non-stop-word terms from each question and retains at most three matching text windows per document/question pair. Excerpts contain exact Unicode character offsets and physical pages where the retained snapshot has page ranges. Legacy/TXT sources remain unpaged. Extraction gaps remain visible. Keyword matching is deliberately limited: it does not understand semantics, establish completeness or generate legal answers. No matches are **not** a finding that information is absent. Read the retained source before using candidates.

Saved run details show progress, failed pairs and source excerpts. Active details refresh every three seconds while visible; closing the panel does not cancel a durable job. Poll errors clear the displayed detail and require an explicit refresh. A worker that is not running leaves jobs queued, with that wait explained in the interface.

Cancel stops remaining queued work and keeps completed results. A currently processing local pair commits before cancellation acquires the locks. Retry requires explicit confirmation of the original saved scope and creates a separate run containing only queued/failed pairs; the original run remains available. Retrying does not incorporate newly edited questions or newly retained documents. Repeating the same request ID/content resolves the same run; changed content with the same ID conflicts. There is no automatic mutation retry.

The manual answer grid and `review_cell_revisions` are never written by this worker. No AI/provider request, email, Vault publication or Studio import was added.

## Scope and concurrency

- Up to 20 selected documents, 20 selected questions and 100 document/question pairs per run. Existing source text limits still apply. One active run per review; four active runs per organization. Quota checks hold the existing organization lock.
- Runs remain author-private. All endpoints check current organization membership and whole-matter access; starting, retrying and cancelling require editor access. Readers can inspect their retained runs. Organization administrators have no private-review bypass.
- The worker rechecks active/verified membership, author ownership, whole-matter editor access and archive state before each pair. Revoked access or an archived review marks the run blocked. Restore access/the review before retrying. Immutable retained sources are checked against captured fingerprints before results are stored.
- Scope and excerpt results use existing encryption-at-rest helpers. Audit entries contain action/resource identifiers and organization metadata, not source text. Worker transaction errors log a fixed message without SQL parameters, credentials or document content.
- Each bounded local pair and its progress update are one database transaction. Lock order follows organization → matter/access → review → run → item. A crash rolls back the pair; the next worker process finds the still-queued item, including jobs whose overall state is running. Several workers cannot publish the same pair simultaneously. This behavior is implemented but crash/concurrency scenarios have not yet been exercised.
- **Do not put provider calls inside this transaction.** Phase 3B must add leased claims, bounded I/O, fresh access/source checks before publication, and cancellation fencing. Current atomic local matching is not a distributed provider-job implementation or a throughput benchmark.

## Storage, API and files

Additive migration **021**, following 020, creates `review_jobs` and `review_job_items`; no backfill or rewrite of existing data. Parent scopes, pair uniqueness, state and count constraints are enforced in the schema. Downgrade refuses when run history exists; no downgrade was performed.

Routes under `/api/review-desk/matters/{case_id}/reviews/{review_id}`:

- `GET /runs`: paginated run summaries, 20 maximum.
- `POST /runs`: stable UUID, expected saved revision, selected source/question IDs and scope acknowledgment.
- `GET /runs/{job_id}`: captured scope, progress and paginated pair results, 10 maximum.
- `POST /runs/{job_id}/cancel`: idempotent cancellation of active work; terminal results are returned unchanged.
- `POST /runs/{job_id}/retry`: stable new UUID and acknowledgment; new run for unfinished pairs only.

Main files: `backend/app/models/review_jobs.py`, `backend/app/services/review_jobs.py`, `backend/app/workers/review_desk.py`, `backend/alembic/versions/021_review_jobs.py`; API/schema/model registration; shared client/types; `apps/web/src/components/review-desk/review-runs.tsx`, editor/styles; Compose worker service.

## Local installation

The optional Compose profile **`review-worker`** adds `ata-review-worker`, built from the same backend Dockerfile and dependency constraints as the API. Its command is `python -m app.workers.review_desk`. It mounts backend code read-only and receives the local database/encryption configuration. No provider credentials are explicitly supplied by the service, and its implementation makes no provider calls. Production deployment must supply its own matching database/encryption configuration; the Compose credentials are development defaults.

```powershell
docker compose -p ata -f docker-compose.yml --profile review-worker build api web review-worker
# Preserve existing database volumes. Back up before any unapplied migration.
docker compose -p ata -f docker-compose.yml up -d postgres redis mailpit
docker compose -p ata -f docker-compose.yml run --rm --no-deps api alembic upgrade head
docker compose -p ata -f docker-compose.yml --profile review-worker up -d --no-deps api web review-worker
```

Stopping the worker pauses processing without deleting run history. Do not use `down -v`. No new Redis queue, dependency package or Langflow service is required for this local phase.

## Verification checkpoint

A genuine **pre-021** database backup was taken before the migration file was added: `.local/backups/ata-before-review-021-20261213.dump` (180,343 bytes). Its archive directory was readable, with 327 entries. The database was confirmed at 020 before applying `alembic upgrade head`, which successfully applied **020 → 021**. Restore/downgrade were not exercised. This is separate from the earlier post-020 checkpoint.

Python syntax/API/worker imports passed (20 Review Desk routes). Web TypeScript passed. API, web and worker images built successfully; the production web build passed bundled lint/type checks and generated all 20 routes. Existing constrained Python installation layers were reused. Tracked diff whitespace checks passed. The API reported application startup complete, the web reported ready, and the worker reported startup with no transaction errors in the inspected startup log.

An initial build command was not executed because automatic approval review hit a usage limit; it succeeded after the user asked to continue. The existing local stack had stopped during that interruption. PostgreSQL's recorded exit was clean; its existing container and volume were restarted, along with Redis and Mailpit. API/web were recreated from the new images and the worker was added; original database/upload volumes were retained. Schema was confirmed at **021**. Observed after the restart: 2 users, 2 matters, and no review sessions/sources/cells/jobs/items. These aggregate observations are not a complete data-integrity check; the earlier 2B checkpoint recorded only one matter, so unchanged matter counts are not claimed.

No behavioral tests, authenticated run writes, browser workflows, cancellation/retry/concurrency/crash exercises, OCR sample checks, provider requests or Word-host acceptance were performed. Earlier Studio/Vault test results do not validate Review Desk. No commit or push was performed.

## Next: Phase 3B

Implement opt-in generated answers with explicit provider scope, bounded/leased processing, strict evidence validation and honest missing/partial/unverified states. Keep suggestions and reviewer decisions distinct from manual answers; never silently overwrite them. Preserve historical question/source provenance, stable request IDs, permissions and cancellation semantics. Phase 4 covers evidence/chronology; Phase 5 covers exports and final controlled validation. Do not start the Hearing Prep Simulator automatically.

Final validation must cover author/organization/folder isolation; access revocation and archive races; UUID collisions and ambiguous retries; queue quotas and multiple workers; cancellation during work and process restart; changed questions/sources; source deletion/replacement; encrypted payload failures; exact Unicode/page anchors and missing extraction; responsive/keyboard UI; and migration/backup recovery. Provider-specific boundaries must be added alongside 3B.
