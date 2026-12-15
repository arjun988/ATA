# A.T.A. — latest team handoff and product summary

Updated **15 December 2026** on `backend-global`.

**Team presentation:** [Five-page overview of Cockpit, Firm Vault, and Drafting Studio](../output/pdf/ATA-three-feature-team-overview.pdf), updated 6 December 2026 through Studio 2B. Covers purpose, users, current capabilities, workflows, and future plans. Rebuild with `docs/generate-three-feature-overview.py`.

This file combines the current engineering handoff with a Markdown product summary. The [detailed implementation handoff](cockpit-handoff.md) contains historical checkpoints, API contracts, and acceptance scenarios. The [two-page PDF](../output/pdf/ATA-product-summary.pdf) remains the earlier Cockpit snapshot; this Markdown includes the newer Firm Vault delivery.

## Latest engineering handoff

**Hearing Prep Simulator is complete through Phase 5 of 5.** Open [Hearing Prep](http://localhost:3000/hearing-prep), choose a matter and rehearse as counsel before the bench or against opposing counsel. Finish five turns or select **View debrief**. Review skipped questions, citation gaps and flagged dates alongside the saved text. **Argument outline** organizes the next rehearsal. See the [final handoff](HEARING-PREP-5-HANDOFF.md) for checks and limits. Optional model selection remains off.

### Previous product · Review Desk

**All five Review Desk phases are implemented.** Open a private review and choose **Export** to download an Excel working copy. Select the manual answer grid, confirmed evidence and chronology, or one finished generated run with its latest decisions. Preview counts and warnings, then confirm private handling. The workbook keeps suggestions, manual answers and reviewer decisions separate.

The [Review Desk Phase 5 handoff](REVIEW-DESK-5-HANDOFF.md) documents 171 passing backend tests, 10 Word bridge checks, synthetic browser and OCR checks, recovery results and limits at schema 023. These checks predate Hearing Prep.

### Previous engineering checkpoints

**Phase 3B activation complete:** API, web and worker images built and started successfully; schema 022 is installed. Syntax/import/type/build checks passed. Generation remains disabled in both API and worker, with no generated runs or reviewer records created during implementation. Functional validation remains Phase 5 work.

**Latest: Review Desk Phase 3B implements opt-in generated suggestions and reviewer decisions.** Exact-model consent, bounded source context, quotation checks, leased processing and cancellation fencing keep suggestions separate from the manual grid. Human decisions have immutable history and stale-question/conflict checks. Generation remains **disabled locally**; no live provider requests or behavioral tests were run. Schema **022** applied after a pre-migration backup. See [REVIEW-DESK-3B-HANDOFF.md](REVIEW-DESK-3B-HANDOFF.md) for activation and validation. **Two phases remain: 4 (evidence/chronology), then 5 (exports/final validation).** Earlier “next” statements below are historical.

**Phase 3A activation complete:** API/web/worker images are running locally. API startup, web readiness and worker startup were confirmed. Existing database and upload volumes were retained. Behavioral run/retry/cancellation acceptance remains deferred; see the 3A handoff below.

**Latest: Review Desk Phase 3A implements durable local evidence runs.** The Evidence runs tab captures selected saved documents/questions, displays progress and source excerpts, and supports cancellation plus separate retries of unfinished pairs. Keyword candidates do not generate or overwrite answers. Migration **021** applied after a genuine pre-migration backup; Python imports, TypeScript and production image builds passed. See [REVIEW-DESK-3A-HANDOFF.md](REVIEW-DESK-3A-HANDOFF.md) for activation, worker setup and deferred validation. **Next: 3B — opt-in generated answers and evidence/reviewer controls.** Earlier checkpoint paragraphs are historical.

**Phase 2B activation verified, 13 December:** both production images built and are running locally. Web/API startup completed; TypeScript and Python import checks passed. OCR readiness reports English/Hindi/Marathi. All 124 constrained Python versions match the prior backend and dependency compatibility checks passed. Functional/OCR accuracy acceptance remains deferred, as detailed in the current handoff below.

**Latest: Review Desk Phase 2B implements the manual answer grid and local document preparation.** Manual cells retain question/source provenance, exact excerpts and immutable history; question changes mark answers for review. A separate acknowledged matter upload supports local PDF/text extraction and optional English/Hindi/Marathi OCR, with explicit physical-page references and missing-text warnings. No generated answer runs were added. Schema is **020**, found already applied at resume; the saved database checkpoint is post-migration, not a pre-020 backup. See [REVIEW-DESK-2B-HANDOFF.md](REVIEW-DESK-2B-HANDOFF.md) for build/activation, limits and deferred validation. **Next: 3A — bounded cited-answer job orchestration.** Earlier checkpoint paragraphs below are historical.

**Latest: Review Desk Phase 2A is implemented and active locally at `/review-desk`.** It adds private review navigation, question/brief editing, explicit saves, retained document preview/attachment/reading, revision history and archive/restore. One read-only retained-source summary endpoint was added; schema remains **019**. TypeScript, Python/API import and production build checks passed; web/API startup completed. Details and remaining acceptance are in [REVIEW-DESK-2A-HANDOFF.md](REVIEW-DESK-2A-HANDOFF.md). Behavioral tests remain deferred. **Next: 2B — grid/manual cells and page-aware document preparation.** Earlier checkpoint paragraphs below are historical.

**Current: Review Desk Phase 1 is implemented and installed**, following the user's authorization to start it in phases. It adds author-private matter review sessions, bounded questions, immutable revisions and explicitly retained document snapshots. Migration **019** applied after `.local/backups/ata-before-review-019-20261212.dump`; sampled existing counts were unchanged. Python/API import and client/web TypeScript checks passed; behavioral tests are deferred to the final phase. **No Review Desk screen yet. Next: Phase 2A, the visible review workspace.** Read [REVIEW-DESK-PLAN.md](REVIEW-DESK-PLAN.md) and [REVIEW-DESK-1-HANDOFF.md](REVIEW-DESK-1-HANDOFF.md). The Studio status below remains its latest checkpoint; actual Word-host acceptance is still pending.

**Latest: Drafting Studio Phase 4 implementation and controlled validation are complete, and the web image is active locally.** The Word pane adds authenticated private-draft preview, explicit target preview/insertion/replacement and selected-text import into a new private draft. **156 backend tests and 10 Word bridge tests passed**, along with selected synthetic browser workflows, production build and a database-only restore/decryption check. **Next: real Word-host acceptance**, requiring the local certificate and sideload setup; this has not been performed. See [DRAFTING-STUDIO-4-HANDOFF.md](DRAFTING-STUDIO-4-HANDOFF.md) and [Word setup](WORD-ADDIN-SETUP.md). AI suggestions remain disabled; schema remains 018. The linked five-page PDF remains the historical presentation snapshot through 2B.

The underlying [Studio Phase 1](DRAFTING-STUDIO-1-HANDOFF.md) added organization-owned templates, explicit publication, author-private matter drafts, and saved revisions. Migration **018** applied after backup; syntax and TypeScript checks passed. Phase 2A now adds its first UI. Existing Draft/Analysis routes remain unchanged. The Vault results below are historical and do not validate Studio.

**Prior checkpoint: Vault 2B is implemented and final controlled validation is complete.** See [VAULT-2B-HANDOFF.md](VAULT-2B-HANDOFF.md): source-backed answers, exact citations, optional AI synthesis, an upload source-integrity fix, **137 passing backend tests**, successful production builds, selected browser acceptance, and a synthetic database restore. All five planned Vault slices are implemented. Keyword search and quoted-source answers are defaults; semantic search and AI synthesis remain disabled. The [Vault pilot checklist](VAULT-PILOT-CHECKLIST.md) remains separate acceptance work while the user-authorized Drafting Studio implementation proceeds.

The underlying [Vault 1A checkpoint](VAULT-1A-HANDOFF.md) added collection permissions, retained text publications, immutable versions, archive/ownership transfer/withdrawal, and API contracts. Migration 016 applied after a local backup; 1B requires no additional migration.

The prior [Vault 0 checkpoint](VAULT-0-HANDOFF.md) removed hash-based pseudo-embeddings, preserved existing legal chunks, added explicit keyword fallback, and fixed folder-scoped AI context/source gaps. Its **102 passing backend tests are historical and do not validate 1A**. Embeddings remain disabled locally, with 21 legacy vectors retained and excluded from semantic ranking. No live provider request or main-database reindex was run in this checkpoint.

### Delivered checkpoint

| Phase | Implemented capability |
| --- | --- |
| 1 | Matter diary and dated notes |
| 2 | Dictation and recoverable private diary drafts |
| 3 | Structured debrief suggestions, human review, approval, and history |
| 4 | Matter tasks and conversion of approved follow-ups |
| 5A | Private time drafts, explicit minutes/classification, and source links |
| 5B | Self-approval of time, immutable approval snapshots, corrections, voiding, and minute totals |
| 6 | Private client-email drafts, saved AI suggestions, approval history, and withdrawal |
| 7 | **Manual** court tracking with source provenance and retained observations |
| Vault 0 | Explicit embedding profile, safe keyword fallback, non-destructive seeding, and deliberate reindex tooling |
| Vault 1A | Organization collections, explicit retained text publications, version/access controls, and client contracts |
| Vault 1B | Library UI, source picker/upload progress, publication review, document history/withdrawal, and owner access management |
| Vault 2A | Permission-filtered keyword search, exact source context, bounded encrypted semantic-index path, and search UI |
| Vault 2B | Quoted-source answers, optional citation-checked synthesis, final regression coverage, and pilot preparation |
| Drafting Studio 1 | Backend template publication, private matter drafts, immutable saved revisions, permissions, and client contracts; no UI yet; behavioral tests deferred |
| Drafting Studio 2A | Visible template management, published-template preview, matter selection, private draft editor, explicit saves, archive/restore; behavioral tests deferred |
| Drafting Studio 2B | Reviewed dictation insertion, revision restoration, autosave/conflict comparison, private saved working-copy download; behavioral tests deferred |
| Drafting Studio 3 | Explicit Vault evidence selection, local citation/code review, opt-in suggestions with separate review/apply/save; behavioral tests deferred |
| Drafting Studio 4 | Word pane, restricted authenticated proxy, explicit document operations and new-draft import; controlled final validation passed; real Word-host acceptance pending |
| Review Desk 1 | Author-private matter reviews, question definitions, retained source snapshots and immutable revisions |
| Review Desk 2A | Workspace, question editor, document reader, saved history and archive controls |
| Review Desk 2B | Manual grid, exact excerpts, historical cells, uploads, physical page ranges and English, Hindi and Marathi OCR |
| Review Desk 3A | Local evidence jobs, progress, cancellation, unfinished-pair retries and source excerpts |
| Review Desk 3B | Optional cited suggestions, quotation checks and separate human decisions. Generation remains disabled locally. |
| Review Desk 4 | Private evidence register, local date and wording checks, confirmed chronology, changed-link warnings and corrections |
| Review Desk 5 | Private Excel working copies, scope preview, download checks and controlled validation |
| Hearing Prep 1 | Private scripted bench and opposing-counsel practice with five typed turns, pause, resume and transcript review |
| Hearing Prep 2 | Selected record and authority passages, supporting or adverse classification, private notes and citations per answer |
| Hearing Prep 3 | Optional browser speech, scripted interruptions, editable dictation and reviewed voice-assisted responses |
| Hearing Prep 4 | Follow-ups based on selected passages and earlier answers, exact quotation checks, optional model selection and transcript links |
| Hearing Prep 5 | Private debrief, linked transcript and source review, role-specific argument outline and controlled validation |

Deferred-test labels in the earlier Studio rows describe their delivery dates. Phase 4 provides the current controlled validation for those phases; see its handoff for coverage limits.

The user explicitly selected manual court tracking because no authorized court-data API is available. The original roadmap's automatic court tracker is **not implemented**. Completing these local checkpoints does not establish production readiness or completion of the broader product roadmap.

### Workspace and installation

- Workspace: `C:\Users\Aashwin\Desktop\ATA`.
- Stay on `backend-global`. Preserve pending Hearing Prep changes and inspect Git status at each resume. No commit or push was performed during this checkpoint.
- The latest applied migration is `026_hearing_followups.py`. It preserves existing turn payloads.
- The latest pre-migration backup is `.local/backups/ata-before-hearing-026-20261215.dump`. The archive index was readable and the copy checksum matched. The backup remains local and has not been restored.
- The Vault 2B production web build passed, including bundled type/lint checks, and was activated locally at `/vault`. Final validation passed 137 backend tests and selected synthetic browser publication/answer/source-reader workflows. A disposable database restore matched all five Vault tables and migration 017; the main database, original files, and key-recovery process were not restored. See the 2B handoff for bounded coverage.
- Local app: `http://localhost:3000`; API: `http://localhost:8000`; Mailpit: `http://localhost:8025`.
- Compose project: `ata`, using root `docker-compose.yml`. PostgreSQL host port is `55490`; Redis host port is `56379`. Internal service ports remain unchanged. Preserve existing volumes and unrelated containers; never use `down -v`.
- **Historical 4 December result:** 69 backend tests, frontend checks, local Mailpit verification, and selected browser workflows passed. The newer Vault final run passed **137 tests** without live provider or email traffic. See [REGRESSION-REPORT.md](REGRESSION-REPORT.md) for distinct scopes and the earlier baseline's possible provider-request incident. These checks do not establish exhaustive coverage or production readiness.

For an existing local installation with Docker running:

```powershell
git status --short
git branch --show-current
docker compose -p ata -f docker-compose.yml up -d postgres redis mailpit
# Back up the database and retain the dump before applying a new migration.
docker compose -p ata -f docker-compose.yml run --rm --no-deps api alembic upgrade head
docker compose -p ata -f docker-compose.yml --profile review-worker build api web review-worker
docker compose -p ata -f docker-compose.yml --profile review-worker up -d --no-deps api web review-worker
```

### Phase 7 behavior to preserve

- **Matter → Court tracker** stores one court profile per matter: court name/level, case number and/or CNR, optional court URL, and notes. CNR syntax is validated; case identity is not checked against a live court service.
- Editors record hearing, cause-list, order, and status observations with a source reference, source type, explicit check time, and acknowledgement. Portal reports require an HTTPS URL; paper orders can use a document reference.
- Hearing reports require a date or an explicit “no next date” choice. Cause-list and order reports require their event date. The source-check time is distinct from the event date and recording timestamp.
- Observations retain the court profile revision and author/source details. Any saved profile change starts a new revision; older reports remain in history and no longer supply the current hearing summary.
- The hearing summary uses the latest source-check time among active hearing reports for the current profile. Withdrawing a report may reveal an earlier active report. Past reported dates ask the team to recheck the source.
- Whole-matter readers may read; whole-matter editors may record or withdraw observations with reasons. Folder-only shares are excluded. Organization administrators have no private-matter bypass.
- Stable creation IDs and version checks protect retries and concurrent changes. Original observation content is retained after withdrawal. These are application-level history protections, not external WORM storage.
- Court forms save explicitly. Save before navigating away from a matter. **Refresh saved records** reloads A.T.A. storage only. There is no automatic court fetch, scraping, order download, reminder, calendar event, or outbound message.

Main Phase 7 files:

- Backend: `backend/app/api/court_tracking.py`, `backend/app/models/court_tracking.py`, `backend/alembic/versions/015_court_tracking.py`.
- Frontend: `apps/web/src/components/cases/matter-court-tracker.tsx`, command-center integration, and shared matter styling.
- Contracts: `packages/shared-types/src/index.ts`, `packages/api-client/src/index.ts`.
- Summary generator: `docs/generate-product-summary.py`.

### Open work and constraints

1. Vault final validation is in [VAULT-2B-HANDOFF.md](VAULT-2B-HANDOFF.md); historical results remain in [REGRESSION-REPORT.md](REGRESSION-REPORT.md). Studio 1/2A/2B/3 are implemented with behavioral tests deferred; continue **Phase 4** using [DRAFTING-STUDIO-3-HANDOFF.md](DRAFTING-STUDIO-3-HANDOFF.md). User acceptance and pilot gaps remain separate.
2. Automatic court synchronization needs authorized provider access and a documented API contract. Do not bypass CAPTCHA or access controls, or present portal links/manual entries as a live feed.
3. Client-email approval does not send messages. Task notifications, Outlook/Gmail delivery, WhatsApp, billing exports, and calendar integrations are separate work.
4. Vault 0 replaced the missing SDK/pseudo-vector path with an opt-in REST adapter and explicit profile matching. Existing untagged vectors are retained but excluded. Live provider quality and deliberate reindex activation remain outstanding; do not silently mix embedding spaces.
5. Keep organization boundaries, whole-matter permissions, and author-only private drafts intact. Super admins manage only their own organization.
6. No Langflow service has been added. Do not add paid providers, send messages, or begin a new product without the next requested scope.

## Product summary — page 1 content

### What A.T.A. is

**Awaaz · Tathya · Adhikar** is a voice-enabled legal workspace for Indian law firms. Its Voice Matter Cockpit turns reviewed meeting or hearing notes into an organized matter record, team actions, recorded time, and client communication drafts.

The aim is less repeated entry and a clearer record of who reviewed what. Approving a debrief does not automatically assign work, estimate time, or contact a client.

### Who uses it

Partners and associates work inside matters. An organization super admin manages their own firm's users and roles; admins and members have narrower permissions. Administrative status does not unlock private matters. Whole-matter editors can contribute; viewers read shared records. Private drafts stay with their author.

### What it contains today

- **Matter workspace:** documents, parties, issues, exhibits, chronology, research/drafting tools, and linked conversations. Existing AI research and analysis remain review aids; source quality and provider configuration affect results.
- **Diary and debrief:** type or dictate notes, recover private drafts, request structured suggestions, select/edit them, and explicitly approve. Original notes and approval history are retained.
- **Tasks:** create work directly or from an included approved follow-up; choose an eligible teammate, due date, priority, and status. Assignment does not grant new matter access.
- **Time:** privately record the work date, actual whole minutes, narrative, and billable choice. Approve your own record to share it; reasoned corrections and voids retain history. Totals show minutes, not invoices.
- **Client updates:** write manually or request wording from an approved debrief. Review saved AI suggestions separately, then approve the exact recipient and email text. Copy approved text; A.T.A. does not send it.
- **Court tracker:** link case/CNR details and manually record hearing dates, cause-list notes, order links, and status observations with source-check times.
- **Firm Vault:** organize private, selected-team, or organization collections; review and publish retained text copies; search permitted current versions; open exact source citations. Answers quote source passages by default. Optional AI interpretations require enablement and consent and still need human review.

### A typical daily workflow

1. Sign in to your organization and open the correct matter.
2. After a meeting or hearing, dictate or type a diary note; correct it and save.
3. Review structured debrief suggestions and approve only the intended content.
4. Create tasks, record actual time, and prepare a client update as separate reviewed actions.
5. Check the court source and record any new hearing, cause-list, order, or status information.

## Product summary — page 2 content

### Court tracking now

Phase 7 is a manual tracking foundation, selected because no authorized court-data API is connected. The interface states this explicitly; refreshing A.T.A. reloads saved team records, not court data.

**Set up:** add one court case per matter using court name/level and a case number or 16-character CNR. A saved court link is optional. CNR syntax is checked; case identity is not independently verified.

**Check and record:** open [eCourts Services](https://services.ecourts.gov.in/ecourtindia_v6/) or the relevant court portal, complete its search, and inspect the source. Record the observation, event date, source URL/document reference, and the local time you checked it. A hearing report may explicitly say that no next date was provided.

**Review and correct:** matter readers see the report and its source details. Editors can withdraw an incorrect observation with a reason and record another. Original content remains in history. Profile changes start a new revision; older reports do not supply the current hearing summary.

### Current limits

There is no live court synchronization, automatic order download, hearing reminder, statutory deadline calculation, or external client-message delivery. A past hearing date asks the team to recheck the source. Source labels and check times are team-reported, not independent certification. Court forms save explicitly; private diary/time/client drafts autosave, but unsynced offline edits can still be lost.

### What can be added to this feature later

- **Authorized data connection:** provider access and an agreed data contract, then scheduled refreshes, source timestamps, change detection, retries, and duplicate-safe updates.
- **Reviewed alerts:** hearing/order changes, calendar connections, and team notifications with configurable recipients and approval controls.
- **Richer court files:** multiple linked court proceedings per matter, retained order documents, cause-list item/bench fields, and reviewed extraction into diary or tasks.

These are future work, not currently enabled or scheduled.

### Beyond the Cockpit

**Drafting Studio's four implementation phases are delivered:** foundation, template/private draft workspace, dictation/recovery/export, selected Vault evidence and opt-in reviewed suggestions, plus the Word pane. Controlled final validation passed; actual Word-host acceptance remains the Phase 4 gate before a Word pilot. AI suggestions remain disabled locally. Future clause-library, redlining and dedicated translation work is outside this delivery.

**Firm Vault** supports reviewed publication, permission-filtered search and source-backed answers. **Drafting Studio** supports drafting and review. **Review Desk** organizes document questions, evidence and exports. **Hearing Prep** uses selected materials for private practice and a source-linked debrief. These five products have reached their planned local implementation checkpoints. Native device acceptance, integration work and rollout readiness remain separate.

### Delivery status

Implemented locally on `backend-global`. Latest Studio validation passed 156 backend tests, 10 controlled Word bridge tests, a production build, selected synthetic browser workflows and a database-only restore/decryption rehearsal. Earlier Cockpit acceptance included local Mailpit verification. Real Word-host acceptance, full user acceptance, live provider quality, production hosting, provider contracts, security review and complete operational recovery remain separate. Provider output requires human review. The regression report distinguishes current checks from historical results.

Keep this file and the detailed handoff current. Markdown pagination depends on the viewer; the linked two-page PDF is an earlier Cockpit snapshot and has not been regenerated for Vault 2B.
