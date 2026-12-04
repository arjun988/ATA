# A.T.A. — latest team handoff and product summary

Updated: **4 December 2026**. Branch: **`backend-global`**.

This file combines the current engineering handoff with a Markdown version of the two-page product summary. The [detailed implementation handoff](cockpit-handoff.md) contains historical checkpoints, API contracts, and acceptance scenarios. The [two-page PDF](../output/pdf/ATA-product-summary.pdf) is the presentation version of the summary.

## Latest engineering handoff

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

The user explicitly selected manual court tracking because no authorized court-data API is available. The original roadmap's automatic court tracker is **not implemented**. Completing these local checkpoints does not establish production readiness or completion of the broader product roadmap.

### Workspace and installation

- Workspace: `C:\Users\Aashwin\Desktop\ATA`.
- Stay on `backend-global`. The worktree was clean when the regression task began; the current pending changes are regression tests and documentation. Preserve pending work and inspect Git status at each resume. No commit or push was performed during this regression task.
- Latest applied database migration: **`015_court_tracking.py`**, after `014_client_updates.py`.
- Latest pre-migration backup: `.local/backups/ata-before-court-015-20261204.dump`. Backups are ignored local files, not a team backup distribution mechanism.
- Production web build passed, including its bundled type/lint checks, and was activated locally. API startup completed successfully.
- Local app: `http://localhost:3000`; API: `http://localhost:8000`; Mailpit: `http://localhost:8025`.
- Compose project: `ata`, using root `docker-compose.yml`. PostgreSQL host port is `55490`; Redis host port is `56379`. Internal service ports remain unchanged. Preserve existing volumes and unrelated containers; never use `down -v`.
- **The user subsequently authorized regression testing.** Final result: **69 backend tests passed**, frontend TypeScript checking passed, and the Docker web build succeeded with cached layers. Local Mailpit verification and authenticated browser smoke checks passed on a disposable database. See [REGRESSION-REPORT.md](REGRESSION-REPORT.md) for exact coverage, limitations, and the initial run's possible provider-request incident. These checks do not establish exhaustive coverage or production readiness.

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

1. Regression checks are complete for the scope in [REGRESSION-REPORT.md](REGRESSION-REPORT.md). User acceptance and its listed coverage gaps remain outstanding. The proposed next feature is Firm Vault, starting with retrieval reliability; see the bounded checkpoints in [NEXT-PHASES.md](NEXT-PHASES.md).
2. Automatic court synchronization needs authorized provider access and a documented API contract. Do not bypass CAPTCHA or access controls, or present portal links/manual entries as a live feed.
3. Client-email approval does not send messages. Task notifications, Outlook/Gmail delivery, WhatsApp, billing exports, and calendar integrations are separate work.
4. The existing embedding path has a missing Google SDK dependency and falls back to pseudo-embeddings. Treat remediation and any necessary reindexing as separate maintenance; do not silently mix embedding spaces.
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

The wider roadmap proposes **Firm Vault** for permission-aware firm knowledge, **Drafting Studio** for firm-style drafting and Word integration, **Review Desk** for bulk document review, and a **Hearing Prep Simulator** for spoken practice. Outlook/Gmail delivery, billing exports, consent-based meeting capture, and enterprise readiness remain separate work.

### Delivery status

Implemented locally on `backend-global`. The subsequent regression checkpoint passed 69 backend tests, frontend type checking, a cached Docker build, local Mailpit verification, and selected authenticated browser workflows. Full user acceptance, live provider quality, production hosting, provider contracts, security review, and operational validation remain separate. Provider output requires human review. The regression report records limits and the initial baseline run that may have attempted provider requests.

Update this file, the detailed handoff, and the PDF summary when delivered behavior changes. Markdown pagination depends on the viewer; the linked PDF is the fixed two-page version.
