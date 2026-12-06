# A.T.A. — latest team handoff and product summary

Updated: **6 December 2026**. Branch: **`backend-global`**.

This file combines the current engineering handoff with a Markdown product summary. The [detailed implementation handoff](cockpit-handoff.md) contains historical checkpoints, API contracts, and acceptance scenarios. The [two-page PDF](../output/pdf/ATA-product-summary.pdf) remains the earlier Cockpit snapshot; this Markdown includes the newer Firm Vault delivery.

## Latest engineering handoff

**Latest: Drafting Studio 2A is implemented.** Phase 2 was split into **2A (template management/basic editor)** and **2B (dictation, revision recovery, export)**. The `/studio` workspace now exposes organization templates and author-private matter drafting. See [DRAFTING-STUDIO-2A-HANDOFF.md](DRAFTING-STUDIO-2A-HANDOFF.md) for deployment/check status and limits. No new migration; schema remains 018. Behavioral tests are still deferred to Phase 4. **Next: 2B.**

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

The user explicitly selected manual court tracking because no authorized court-data API is available. The original roadmap's automatic court tracker is **not implemented**. Completing these local checkpoints does not establish production readiness or completion of the broader product roadmap.

### Workspace and installation

- Workspace: `C:\Users\Aashwin\Desktop\ATA`.
- Stay on `backend-global`. Current pending work includes Vault 0/1A/1B/2A/2B backend/client/UI changes, regression tests, and documentation. Preserve pending work and inspect Git status at each resume. No commit or push was performed during this checkpoint.
- Latest applied database migration: **`018_drafting_studio.py`**. This adds four empty Studio tables without changing existing work products or Vault data.
- Latest pre-migration backup: `.local/backups/ata-before-drafting-018-20261206.dump`. Its archive directory was readable; restore was not exercised. Backups are ignored local files, not a team backup distribution mechanism.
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
docker compose -p ata -f docker-compose.yml build web
docker compose -p ata -f docker-compose.yml up -d --no-deps api web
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

1. Vault final validation is in [VAULT-2B-HANDOFF.md](VAULT-2B-HANDOFF.md); historical results remain in [REGRESSION-REPORT.md](REGRESSION-REPORT.md). Studio 1 and 2A are implemented with behavioral tests deferred; continue **2B** using [DRAFTING-STUDIO-2A-HANDOFF.md](DRAFTING-STUDIO-2A-HANDOFF.md). User acceptance and pilot gaps remain separate.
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

**Drafting Studio is now underway:** Phase 1 adds its backend foundation and 2A adds template management/private draft editing. Next are 2B's dictation, history/recovery and export; Phase 3's assisted drafting/citation/code review; and Phase 4's Word add-in/final acceptance. Studio is not yet feature-complete.

**Firm Vault** now has collections, reviewed publication, a library UI, permission-filtered search, source-backed answers, and final controlled validation. Semantic indexing and AI synthesis remain explicit opt-ins and disabled locally. Published copies survive source deletion until withdrawn; search is bounded and can be incomplete. Citation checks verify quotations, not the correctness of every interpretation. The wider roadmap proposes **Drafting Studio**, **Review Desk**, and a **Hearing Prep Simulator**. Outlook/Gmail delivery, billing exports, consent-based meeting capture, and enterprise readiness remain separate work.

### Delivery status

Implemented locally on `backend-global`. Final Vault validation passed 137 backend tests, production builds, selected synthetic browser workflows, and a database-only restore rehearsal. Earlier Cockpit acceptance included local Mailpit verification. Full user acceptance, live provider quality, production hosting, provider contracts, security review, and operational recovery remain separate. Provider output requires human review. The regression report distinguishes current checks from historical results.

Keep this file and the detailed handoff current. Markdown pagination depends on the viewer; the linked two-page PDF is an earlier Cockpit snapshot and has not been regenerated for Vault 2B.
