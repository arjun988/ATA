# Review Desk Phase 3B — generated suggestions and reviewer decisions

**Later checkpoint:** [Phase 4](REVIEW-DESK-4-HANDOFF.md) now adds the evidence register and chronology; schema is 023. Next is Phase 5. The next-step notes below record the original 3B delivery.

Updated **13 December 2026**, branch **`backend-global`**. Implemented and installed locally: opt-in generated answer runs, exact quotation checks, leased processing and immutable reviewer decisions. **Generation remains disabled locally.** No live provider request or behavioral test was performed.

## What the team can use

In **Review Desk → private review → Evidence runs**, choose local evidence candidates or generated answer suggestions. Local matching remains the default. Generated runs require deployment enablement, a matching configured provider key, selected saved documents/questions, a scope acknowledgment and separate provider consent. The displayed model must match the server configuration at submission; configuration changes require refreshing and acknowledging again.

Each selected document/question pair considers at most **6,000 retained characters**. For documents up to that length, the retained text is supplied in up to three 2,000-character segments. Larger documents use at most three keyword-matched windows; omitted text is explicitly reported. If no candidate text is available, an insufficient-evidence result is stored without calling a provider. The original files, filenames, other matters, Vault material and Studio drafts are not included in provider payloads. No web search/tools or automatic model fallback are used.

Suggestions display statements with exact source excerpts, character offsets, physical pages where recorded, extraction gaps and coverage. They have **answered, partial, insufficient or unverified** states. Even a provider's “answered” response becomes partial when only excerpts were considered or extraction has known gaps. “Full retained text” does not certify the original file was extracted completely. Missing evidence is never automatically converted into a “not found” manual answer.

The response contract allows up to four claims, each with one to three quotations. Server checks require known excerpt IDs, exact contiguous quotations within those excerpts, and alignment with the retained source. Invalid structures, contradictory states or unsupported quotations produce an unverified result; raw rejected model output is not displayed or persisted. These checks establish quotation alignment, **not semantic entailment or legal correctness**. No generated result is automatically treated as approved.

**Review suggestion** lets the author edit and accept a supported answer with selected supporting excerpts, reject it, or mark it for further review. An acknowledgment is required. Insufficient/unverified results cannot be accepted as supported answers. Changed/removed questions block new acceptance; earlier decisions remain visible with a stale-question warning. Reviewer wording is free text, including for date/amount/yes-no questions, and must be checked by the reviewer.

Every decision is a separate encrypted, immutable record. Decision history preserves prior wording, notes, selected excerpts and the review revision at the time. A newer rejected/needs-review decision supersedes acceptance in the current decision display without deleting history. Concurrent decisions use an expected decision number; stale saves retain the editor text and report a conflict. **Suggestions and decisions do not overwrite the manual grid.** The grid points users to Evidence runs for these separate records. Export reconciliation belongs to Phase 5.

## Worker, retries and access

The existing `review-worker` service supports both local matching and separately enabled generation. A generated pair is claimed under the existing organization/matter/review lock ordering with a unique token and a **90-second lease**. Only one unexpired generated claim per run is allowed. Existing limits still apply: 100 pairs/run, one active run/review, four active runs/organization. Each worker processes one provider call at a time.

The claim transaction commits before provider I/O. The request uses the exact captured model, an explicit matching key, zero SDK retries, a 40-second SDK timeout, a 45-second outer timeout and a 2,500-token output budget. No automatic fallback model is used. Shutdown grants the worker 70 seconds; interrupted claims remain durable.

Before publication the worker reacquires locks and rechecks active/verified organization membership, private ownership, whole-matter editor access, archive state, source fingerprint, original question scope, configured model, token, lease and run state. Cancelled, blocked, expired or superseded claims cannot publish a late answer. Current question edits do not alter an already captured scope; results stay historical and stale acceptance is blocked separately.

Expired processing claims are marked failed with `provider_interrupted`, **not automatically sent again**. A provider may have already processed/billed an interrupted request. Explicit retry creates a new run for unfinished/failed pairs, requires fresh provider acknowledgment and keeps the original model/scope. A changed configured model requires a new run. Cancellation prevents further publication/processing, but cannot recall text already sent or guarantee a provider stops billing. Provider errors are reduced to fixed error codes; no exception text or rejected response is stored in job history.

All reads/writes continue to require the current author's organization and whole-matter grant. Organization admins have no private-review bypass. Viewer access permits reading but not starting/retrying/cancelling/reviewing. Archiving blocks processing and new decisions. Source and result text uses the existing encryption configuration. Reviewer decisions never grant broader visibility or publish to another product.

## Configuration and local operation

Settings added to `.env.example`:

```dotenv
REVIEW_ANSWERS_ENABLED=false
REVIEW_ANSWER_MODEL=
```

An empty model setting uses `LITELLM_MODEL`. This phase accepts explicit `gemini/`, `openai/` and `anthropic/` prefixes with the matching existing key setting. Other prefixes/models need deliberate adapter support. Both API and worker must receive the same enablement/model configuration. Compose passes the relevant existing key variables to the worker, but its default feature flag is false. No new key was created or printed. Do not enable production use until firm/provider terms, privacy/residency requirements and Phase 5 acceptance have been reviewed; metadata hints do not guarantee provider retention/training policy.

After intentionally changing configuration, recreate API and worker; settings are cached per process. Existing general chat/Studio/Vault enablement is unchanged. Langflow remains optional and uninstalled.

```powershell
docker compose -p ata -f docker-compose.yml --profile review-worker build api web review-worker
# Back up before any unapplied migration; preserve existing volumes.
docker compose -p ata -f docker-compose.yml run --rm --no-deps api alembic upgrade head
docker compose -p ata -f docker-compose.yml --profile review-worker up -d --no-deps api web review-worker
```

## Storage/API

Migration **022** adds a run mode (existing runs default to evidence), processing leases and the `review_decisions` table. It expands the item state constraint to include processing. Decision numbers are unique per item with scoped foreign keys. No manual cells/source snapshots are rewritten. Downgrade refuses if generated runs or decisions exist; no downgrade was performed. Pre-3B evidence create/retry fingerprints are preserved for unchanged requests.

Existing create/retry APIs accept `mode`, provider acknowledgment and the expected `provider_model`. New routes under `/api/review-desk`:

- `GET /generation/status`: enablement/availability, model and disclosure; no key values.
- `POST /matters/{case}/reviews/{review}/runs/{run}/items/{item}/decisions`: stable UUID, expected review/decision versions, decision, edited text, selected citation IDs, notes and acknowledgment.
- `GET` on the same decision path: paginated immutable history.

Run detail includes generated result types, current decision and question-change flags. Generated scope captures engine `cited_answer_v1`, exact model and consent; result coverage and source fingerprints remain tied to that scope.

Main additions: `review_generation.py`, `review_generation_jobs.py`, `review_decisions.py`, migration `022_review_generation.py`, `review-suggestion.tsx`; changes to run storage/service/worker, schemas/API, config/Compose, shared client/types and the Evidence runs UI.

## Verification checkpoint

Before adding migration 022, PostgreSQL was backed up to `.local/backups/ata-before-review-022-20261213.dump` (**192,151 bytes**, readable archive directory with **342 entries**). The database was confirmed at **021** before the successful **021 → 022** migration. Restore/downgrade were not exercised.

Python syntax/API/worker imports passed (**23 Review Desk routes**), frontend TypeScript passed, and generation status reported **enabled false / available false**. API/web/worker production images built successfully; the web build passed bundled lint/type checks and generated all 20 routes. Python dependency installation layers were reused. Tracked diff whitespace checks passed.

All three images were activated with existing database/upload volumes retained. The API reported application startup complete, the web reported ready and the worker reported startup with no transaction errors in the inspected log. The recreated worker again reported **generation enabled false / available false**. Database schema was confirmed at **022**, with zero runs and zero reviewer decisions. These are installation checks, not workflow acceptance.

Behavioral, browser, provider, crash/concurrency/cancellation, reviewer-history and recovery exercises remain deferred to Phase 5. No live provider traffic, authenticated generated runs or decision writes were performed. Existing pending work and commits remain preserved; no commit/push was made.

## Next: Phase 4, then Phase 5

**Two major phases remain:** Phase 4 adds source-linked evidence/event capture, candidate contradictions/gaps, chronology and explicit human confirmation/correction. Phase 5 adds reviewed working-copy exports and final controlled validation. Do not start a different product automatically.

Phase 5 must include provider-isolated strict-parser/quote checks; unsupported IDs, duplicate/ambiguous quotes, Unicode offsets and mixed page extraction; exact-model consent and configuration changes; access/archive/cancellation races before and after I/O; multiple workers, lease expiry and late responses; explicit retry ambiguity; decision conflicts/history/staleness; manual/generated provenance; keyboard/mobile workflows; exports and backup recovery. No earlier Studio/Vault test count validates Review Desk or this phase.
