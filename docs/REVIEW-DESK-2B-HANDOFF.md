# Review Desk Phase 2B — manual answer grid and local document preparation

**Later checkpoint:** [Phase 3A](REVIEW-DESK-3A-HANDOFF.md) now adds durable local evidence runs and schema 021. Next is 3B. The delivery details and “next 3A” section below record the original 2B checkpoint.

Updated **13 December 2026**, branch **`backend-global`**. This slice is implemented and active locally: manual answer grid, historical cell states and local page-aware document preparation. **Generated answer runs remain Phase 3.** Behavioral tests remain deferred to the final phase as requested.

## Delivered workflow

- The **Answer grid** displays retained documents as rows and saved questions as columns, five documents per page. Open a cell to record an answer, not-found/not-applicable state, notes and up to three exact source excerpts. Clearing a cell appends an unanswered revision instead of deleting history.
- Entries are explicitly acknowledged and saved as **manual** work. They are not AI results or certification of legal correctness. Yes/no questions accept Yes or No; dates and amounts retain user-entered wording rather than implying validated dates or currencies.
- Each saved cell retains its question wording/fingerprint, retained-source fingerprint, citations and review version. Changing a question marks previous answers as needing review. Removing a question hides its current column, while earlier review revisions retain its historical grid. Reordering questions preserves their IDs.
- Source excerpts are selected from retained text. Backend validation checks exact text at Unicode character offsets; page references are derived only from stored extraction ranges. CRLF/Unicode offsets are mapped back to the original retained string in the UI. Matching an excerpt establishes traceability, not the truth/completeness of the answer.
- **Saved history → Read answers at this revision** reconstructs the latest cell state at or before that review revision. Reusing old questions does not discard current source copies or silently replace answers.
- **Documents → Upload and prepare a matter document locally** accepts PDF, PNG, JPEG and UTF-8 text. The user acknowledges matter sharing: this upload is accessible through existing matter permissions. Retaining a private Review Desk copy still requires a separate preview and retention acknowledgment. No provider analysis, Vault publication or existing original-file replacement occurs.
- Local PDF extraction records physical page numbers and character ranges. Optional local OCR covers English (`eng`), Hindi (`hin`) and Marathi (`mar`), with choices for pages without text or all pages. Image OCR records the image as physical page 1. TXT and existing legacy text-only snapshots do not gain fabricated page locations.
- The retained source reader supports physical-page selection, extraction method labels and explicit missing-text page lists. OCR and embedded-text output must be compared with the original, especially for stamps, mixed scan/text pages, tables and handwriting. Printed page labels are not interpreted.

## Bounds and permissions

The existing author-private, organization and whole-matter restrictions apply to every grid/read/write/upload operation. Administrative status is not a private-review bypass. Archived reviews are read-only. Unsaved questions must be saved before editing answers or uploading from the review. The cell editor retains unsaved values on failed saves; it does not silently overwrite a newer revision. Copy unsaved cell wording before closing to reload a stale review.

Limits: 20 questions; 100 retained sources; 200,000 extracted characters/source; 2,000,000 characters/review; 5,000 answer characters, 3,000 note characters and three excerpts of at most 2,000 characters/cell. Uploads are at most 10 MB, PDFs at most 50 pages, with at most 10 OCR pages/upload. Limits fail explicitly rather than truncate. Empty extraction is rejected; mixed readable/empty pages remain visibly incomplete. Existing PDFs without page metadata require deliberate preparation of a new copy if page references are needed.

The local Linux/container worker has a 120-second overall wall limit, per-render/OCR timeouts, address-space/CPU/file-size bounds and two concurrent preparation slots per API process. OCR thread count is limited; timeout cleanup kills the worker process group. This is bounded synchronous preparation, not Phase 3's durable bulk-job queue or a production sandbox/security audit. Native Windows extraction outside Docker is not supported by this worker.

Upload permissions are checked before extraction, organization/matter locks are released during expensive processing, and fresh actor/matter permission is checked before saving. Original bytes and extraction metadata use existing encryption-at-rest helpers; temporary plaintext is scoped to a temporary directory removed after extraction. Files use UUID storage names and checked format signatures. Original-file creation uses exclusive creation, and an ambiguous DB-commit failure retains the encrypted file for recovery rather than deleting a possibly committed original. Reconcile such orphans before retrying with a new ID; no automatic filesystem cleanup job was added.

## Storage and API

Migration **020** adds only `review_cell_revisions`, with scoped parent keys, immutable API write behavior, version constraints and lookup indexes. It does not rewrite existing review/source snapshots. Downgrade refuses if answers exist; no downgrade was run.

Added routes under `/api/review-desk`:

- `GET /preparation/status`: installed local extraction/OCR availability and limits.
- `POST /matters/{case_id}/uploads`: acknowledged local multipart upload, stable upload UUID, selected OCR mode/languages. Unchanged retries resolve the same saved document; changing file/options creates a distinct request. No automatic retry.
- `GET /matters/{case_id}/reviews/{id}/grid`: saved revision, paginated documents/questions and latest cell states at that revision; maximum ten rows/request.
- `PUT /matters/{case_id}/reviews/{id}/cells/{source_id}/{question_id}`: manual entry with stable request UUID, expected review version and review acknowledgment. Each successful save appends both a cell revision and review revision.

Prepared matter-upload metadata is encrypted under `analysis.review_preparation`; legacy analysis/ingestion paths are unchanged. Existing source preview/retention copies this metadata only when its text exactly matches the upload's extracted text. Snapshots without it keep `page_locations_available: false`.

Main files: migration `020_review_cells.py`; `review_cells.py`, `review_uploads.py`, `review_extract_worker.py`; Review Desk models/schema/API/service; shared types/client; `review-grid.tsx`, `review-upload.tsx`, source reader/editor/history/style integration. Backend Docker now installs Poppler, Tesseract and English/Hindi/Marathi language data. `backend/constraints.txt` records the running backend's 124 Python package versions, and Docker installs requirements with those constraints to prevent incidental dependency upgrades from the OCR rebuild. Review/update these constraints deliberately for future dependency changes.

## Installation and verification

On resuming 13 December, the live database was **already at 020**. No migration command was run in this resume, and the available logs did not establish when it was applied. A current checkpoint was captured as `.local/backups/ata-review-020-checkpoint-20261213.dump` (180,343 bytes); its archive directory was readable. **This is a post-migration checkpoint, not a pre-020 backup**, and restore was not exercised. Existing `.local/backups/ata-before-review-019-20261212.dump` predates Review Desk schema 019, not 020.

Observed counts on resume: 2 users, 1 matter, no uploads/review sessions/review sources/review revisions/cell revisions. These are aggregate observations, not proof of complete data integrity. The earlier approval-review usage-limit failure blocked a Docker status command; that command was retried successfully on this resume.

Python syntax/API import passed (15 Review Desk routes); web TypeScript and the production web build passed, including bundled lint/type checks and generation of 20 routes. The final backend image built successfully. A network-disabled image check matched all **124 constrained Python versions** to the prior running backend; `pip check` reported no broken requirements. Local readiness reported PDF text support and OCR languages **eng, hin, mar**. These installation checks did not process documents or invoke a provider. Both images were activated locally with existing volumes retained; the web reported ready and the API reported application startup complete. Tracked diff whitespace checks passed. No further migration ran during activation.

No behavioral tests, authenticated answer/upload writes, PDF/OCR sample accuracy tests, browser grid acceptance, provider calls or native Word acceptance were performed. Final-phase acceptance must cover permissions/revocation, retries, stale questions/saves, historical reconstruction, original-file integrity, Unicode/CRLF quotations, page ranges, mixed/scanned multilingual files, timeouts and export fidelity. No commit or push was performed by this slice; existing branch commits were preserved.

## Next: Phase 3A

Build bounded, durable cited-answer job orchestration: explicit saved document/question scope, source-page anchors, progress, cancellation and retry handling. Preserve manual entries as distinct, reviewed records; do not overwrite them with generated output. Actual opt-in generated answers and evidence validation belong to 3B. Read [REVIEW-DESK-PLAN.md](REVIEW-DESK-PLAN.md) before continuing.
