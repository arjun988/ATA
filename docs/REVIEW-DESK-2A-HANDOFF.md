# Review Desk Phase 2A — visible private workspace

**Historical checkpoint:** manual grid and local document preparation are now implemented in [Phase 2B](REVIEW-DESK-2B-HANDOFF.md), updated 13 December 2026. Read that handoff for current installation and validation limits.

Updated **12 December 2026**, branch **`backend-global`**. The user authorized the next Review Desk slice. Phase 2A is implemented and active locally at **`/review-desk`**. This is the document/question preparation workflow; manual answer cells, page-aware extraction/OCR and generated answers remain subsequent scope.

## Delivered workflow

1. Open **Review Desk** from the main navigation and choose a matter. List only your own reviews, include archived reviews when needed, and create a private review with a title. Whole-matter viewers may read their existing work; creation/editing requires whole-matter editor access. Folder-scoped access is excluded by the backend.
2. In **Questions & brief**, edit the title/purpose and up to 20 questions. Each question has a stable identifier, column label, full prompt and answer format (text, yes/no, date, amount). Questions can be reordered or removed from the working version. Save explicitly to create a revision; no autosave/provider request occurs.
3. In **Documents**, choose an existing same-matter upload and inspect its extracted text. The retention acknowledgment explains that deleting the original upload does not remove the private review copy. Attachment rechecks the reviewed source fingerprint and saved review version. Unsaved question changes must be saved first.
4. Read retained documents by filename. The source reader displays saved upload version, character count and retention time. Text is rendered as plain text, never executable markup. It explicitly says page locations are unavailable and asks the reviewer to check original wording. Original files are not changed or published.
5. In **Saved history**, inspect earlier questions, archival state and the document set retained at that revision. An earlier set of questions can be brought into the editor for a new explicit save. **Current retained documents stay attached**; this is not a destructive restoration of the old document set.
6. Archive/restore with explicit confirmation. Failed saves retain editor text and expose a latest-saved comparison. Choosing “Keep my questions” rebases only the next explicit save; loading saved content requires confirmation when unsaved work exists. Closing with unsaved work warns, and browser unload uses the existing leave warning. The modal keeps ordinary background navigation unavailable while editing.

Lists, source candidates, retained sources and history paginate. Loading, empty, failed-read, stale-write and read-only states are presented. Requests use stable IDs for unchanged mutation retries; uncertain creation can be checked by its original ID. Session state is scoped by signed-in user and selected matter. No browser storage of review text was added. Unsaved text does not survive a browser crash.

## Contracts and implementation

One additive read-only API was added: `GET /api/review-desk/matters/{case_id}/reviews/{review_id}/sources?offset=0&limit=20` (maximum 30). It applies the existing author/organization/whole-matter checks and returns retained source ID, original document ID/version, filename, character count and retained time. It does not return full source bodies. Individual retained-source reads keep using the Phase 1 endpoint.

No new migration or dependency: schema stays **019**. Existing write behavior and Cockpit/Vault/Studio routes remain in place. Models, provider configuration and outbound approvals were not changed. Existing development services were restarted after they were found stopped; volumes were preserved.

Files: `apps/web/src/app/(app)/review-desk/page.tsx`; `components/review-desk/review-workspace.tsx`, `review-editor.tsx`, `review-sources.tsx`, `review-history.tsx`, `review.module.css`; main navigation in `components/layout/app-shell.tsx`; the additive API route plus shared type/client method. Styling follows the existing neutral workspace, with responsive layouts and restrained accents.

## Verification and activation

Web TypeScript checking passed. Python syntax and API import passed; 11 Review Desk routes registered. The production Docker web build passed compilation, bundled lint/type checks and generation of all 20 routes, including `/review-desk`. The new web image was activated locally and reported ready; API startup completed. Tracked diff whitespace checks passed. Branch remains `backend-global`.

As requested, behavioral tests remain deferred to the final phase. No authenticated review writes, browser workflow tests, upload/OCR tests, provider calls or native Word testing were performed in this slice. Build/type success does not establish functional acceptance. No commit or push was performed.

## Next: Phase 2B

Add the document/question grid and manual cells, then deliberate upload preparation with trustworthy page extraction and local OCR readiness. Preserve manual-vs-generated provenance, stable question/source identifiers, explicit retention and immutable history. Existing snapshots have **no page locations**; do not synthesize page citations from their text offsets. Plan a bounded migration if cell or page metadata needs new storage, and back up before applying it. Provider answer runs remain Phase 3.
