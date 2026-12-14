# Review Desk · Phase 5 handoff

**14 December 2026 · `backend-global` · All five planned phases implemented**

This release adds a private Excel working copy. A reviewer can compare answers across a matter, check the source wording behind an entry, and read confirmed events in date order. The export leaves the shared matter, Vault and Drafting Studio unchanged.

## Using the working copy

1. Open [Review Desk](http://localhost:3000/review-desk), choose a matter and open your review. Save question changes first.
2. Choose **Export**. Include the manual grid, confirmed evidence and chronology, or both. Optionally select one finished generated run. Selecting a run reads its stored results without making a provider call.
3. Choose **Preview workbook**. Check unanswered cells, changed questions and links, incomplete pairs, missing page mapping and pages needing review. The preview shows counts. Inspect the records in the review before relying on them.
4. Confirm the selection and choose **Download workbook**. The downloaded XLSX is **unencrypted**. Keep it in approved private storage. Revoking application access cannot recall an existing file.

| Sheets | How to read them |
| --- | --- |
| Working copy | Review ID, saved revision, selected sections, UTC creation time, counts, warnings and optional model/run details |
| Questions, Answer grid, Manual | Current prompts, document by question matrix, original question at save, notes, answer state and changed-question flags. Blank work and explicit “not found” entries remain distinct. |
| Confirmed, Chronology | Confirmed statements, gaps, discrepancies and events. Chronology contains events only. Source wording and date precision are preserved, with undated entries last. Inspect changed references before use. |
| Generated, Claims, Decisions | One selected run, including incomplete pairs, sent character counts, generated claims, latest human decisions and chosen citations. No answer wins automatically. |
| Citations, Sources | Match the record or pair ID to its excerpts and the retained source ID to its filename, upload version, fingerprint and page coverage. Character ranges start at zero and exclude the end. Physical pages may differ from printed labels. |

Candidates, dismissed entries, previous revisions, the private brief and complete source files are excluded. Excerpts and reviewer notes can still contain sensitive material. Formula-like text is written as literal cell text. Text that cannot be preserved in Excel causes an explicit error. Expand long cells to read them in full.

## Engineering handoff

- The two POST routes append `/export-preview` and `/export` to `/api/review-desk/matters/{case_id}/reviews/{review_id}`. Send `version`, `grid`, `chronology` and optional `generated_run_id`. Download also requires the preview token and `acknowledge_review: true`.
- Both routes require the author, active verified membership and current whole-matter access. Viewer access allows the author to export saved work. Folder access and organization administration alone grant no access. A preview token grants no permissions.
- The token binds scope, review version, evidence revisions and selected run decisions. The API releases database locks while building the workbook and rechecks access and saved state before returning it. Refresh and preview again on a conflict. The response disables caching. The audit event `review_desk.working_copy_exported` records identifiers without document contents.
- The current limits remain 100 retained sources, 20 questions, 300 evidence records and at most 100 pairs in a run. Rendering is limited to two simultaneous workbooks per API process. No schema or dependency change was required. Schema **023** remains current. The local API, web app and review worker were rebuilt and activated with existing volumes retained. Review generation remains disabled.
- Frontend changes include the Export tab and shared dialog cancellation handling. Escape now dismisses only the innermost dialog. Backend implementation lives in `review_export.py` and `review_workbook.py` under `backend/app/services`. The regression cases live in `backend/tests/test_review_desk.py`.

## Controlled validation

**171 backend tests passed**, including 15 Review Desk cases. All 15 passed again after the final workbook section labels and date ordering changes. The production web build, lint and type checks passed with all 20 routes generated. **10 Word bridge tests passed** independently.

- The isolated PostgreSQL suite covered author and organization boundaries, folder grants, inactive and unverified accounts, revoked access during rendering, archive and restore, competing saves, retries and collisions, changed or moved uploads and retained text after deletion.
- Worker checks used controlled responses and independent transactions. They covered cancellation, late results, concurrent claims, expired leases, access changes, unsupported quotations, provider failure, incomplete coverage and decision history. Live providers and email delivery were disabled.
- Evidence checks covered ambiguous dates, deduplication, reviewer confirmation, revision conflicts, changed links, chronology order and stale export rejection. Workbook checks read back literal formula-like text, Unicode, independent decisions and exact citation offsets.
- A three-page PDF with a blank middle page preserved the page-three quotation and flagged page two. Local OCR read the English PDF fixture and reproduced a clean synthetic image in English, Hindi and Marathi.
- Headless Edge at 1366 × 844 and 390 × 844 used the production web build with API requests routed to an isolated synthetic backend. Keyboard grid opening, retained text, nested Escape, evidence navigation, preview, consent and download passed. The export dialog and page fit both widths.
- A PostgreSQL custom-format dump was restored to a second disposable database. Rows matched across all nine Review Desk tables. Encrypted review payloads and extracted text were readable. A downgrade from 023 to 022 was correctly refused with evidence history present. This exercise covered database recovery only.

Run the backend tests only with a disposable migrated PostgreSQL database named with the `ata_org_test_` prefix. Point `ORG_TEST_DATABASE_URL`, `DATABASE_URL` and the synchronous migration URL at that test database. Fixtures truncate organization data and the migration rehearsal changes schema versions. Use synthetic encryption settings, isolated uploads and disabled external transports. From `backend`, use `pytest -q` or `pytest -q tests/test_review_desk.py`. OCR tests require the tools and language packs in the API image.

## Remaining acceptance

Real firm scans, poor handwriting, native Excel rendering, physical phones, other browser engines, high-volume throughput, live model quality, a full database-plus-file recovery and independent security review remain outside these checks. Verify source wording and legal interpretation with a human reviewer. Earlier [Phase 4 notes](REVIEW-DESK-4-HANDOFF.md) describe the local checks and their limits.

No further Review Desk phase is scheduled. The proposed Hearing Prep Simulator has not been started.
