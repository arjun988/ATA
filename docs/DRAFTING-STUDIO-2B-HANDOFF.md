# Drafting Studio 2B — dictation, revision recovery, working-copy export

Historical checkpoint. The latest implementation is [Phase 3](DRAFTING-STUDIO-3-HANDOFF.md); next is Phase 4 (Word add-in and final validation). Remaining references to Phase 3 below describe the 2B delivery point.

Updated **6 December 2026**, branch **`backend-global`**. This completes the planned Phase 2 implementation slices (2A and 2B). Functional acceptance remains deferred to Phase 4. **Next: Phase 3 — assisted drafting, citation review, and old-to-new code suggestions.**

## Delivered workflow

### Dictation

Studio reuses the existing browser speech-recognition hook. The author explicitly acknowledges the browser speech service and starts the microphone. Audio may be processed remotely by that browser's provider; A.T.A. does not record/store audio in this path. The microphone stops on page hiding/unmount, and controls prevent saves, downloads, or editor closure while recognition is finishing.

Recognized text goes into an editable **review buffer**, not directly into saved instructions/body. After stopping, the author chooses whether to append reviewed text to private drafting instructions or draft wording. Insertion refuses to exceed the destination limit rather than silently truncating. The buffer is not durable and is not part of autosave. The language code controls recognition locale; this does not add translation or generated drafting. Unsupported/denied/offline recognition remains a typed workflow.

### Revision history and recovery

- Paginated saved-revision history for author-private drafts and admin-managed templates, using existing permission-checked endpoints.
- Historical text and saved fields can be inspected. **Use this revision in the editor** replaces editor fields only after unsaved-text confirmation. It does not mutate history; a new save creates the next revision. Template restoration remains unpublished until separately reviewed/published. Draft template provenance and archive state are not copied from the historical revision.
- Draft autosave is on by default and debounced for 2.5 seconds after a typing pause. It creates private immutable revisions through the existing optimistic-version API. It waits while dictating, holding uninserted captured text, working, comparing a conflict, or carrying invalid required fields.
- A failed save pauses autosave and retains local text. Stable request IDs support unchanged retries. **Compare latest saved version** fetches the current server copy without replacing editor wording. After review, **Keep my wording for the next save** adopts the current version as the baseline while preserving local content; autosave stays off until re-enabled. The backend still rejects any further concurrent change.
- Reload asks before discarding local wording. Historical restore pauses autosave for explicit review. Closing/unloading warns about unsaved text, microphone activity, or uninserted dictation.

Recovery is from the last successful server revision. Pending edits, crashes, offline changes, expired sessions, and uninserted dictation can still lose unsynced content. No plaintext browser-storage backup, unload-time network guarantee, or full offline editor is claimed. Template edits remain explicitly saved rather than autosaved. Revision retention growth from autosave needs final-phase load review.

### Private working-copy download

The author can review and download the current saved revision as **Word (.docx)** or **Markdown (.md)**. An acknowledgment and clean editor are required. The server accepts only identifiers, expected version, format, and acknowledgment; it loads the actual saved snapshot itself and rechecks author/matter/organization access. A changed current version returns 409.

Files are clearly marked **PRIVATE WORKING COPY — not approved for filing or sending; citations unverified**, with draft ID, saved revision/time, and template name/revision when present. Private drafting instructions, template style notes, and full template snapshots are excluded. Drafts are not shared with another person and no message is sent. Existing approval-controlled outbound exports are unchanged; this download is not a second-reviewer approval or a citation verification result.

The DOCX path reuses `build_docx_bytes` with no synthesized citations. It supports the helper's basic headings/lists, not complete Markdown or firm Word-layout fidelity. More than 5,000 line breaks or unsupported Word characters produce an actionable error; Markdown is available as the text-preserving alternative. The Markdown file includes provenance followed by saved wording. No PDF or final filing export was added here. Phase 4 must inspect document fidelity in actual readers.

## Contracts and files

New authenticated, rate-limited route:

`POST /api/studio/matters/{case_id}/drafts/{draft_id}/working-copy`

Body: `{version: number, format: "docx" | "markdown", acknowledge_review: boolean}`. Binary attachment response with safe identifier-based filename, `Cache-Control: no-store`, and `X-Content-Type-Options: nosniff`. Other authors' private drafts remain inaccessible even to matter owners/admins. Audit contains identifiers, not draft text. Archive/history data stays retained; archived drafts can be read/downloaded by their author while matter access remains.

Main files:

- `apps/web/src/components/studio/studio-editors.tsx`: autosave, comparison, dictation review, download controls.
- `apps/web/src/components/studio/studio-history.tsx`: reusable paginated template/draft history.
- `apps/web/src/hooks/use-diary-dictation.ts`: reused behavior; three error messages made neutral about the type of text.
- `backend/app/api/drafting_studio.py`, `backend/app/schemas/drafting_studio.py`: private working-copy endpoint/request.
- `packages/api-client/src/index.ts`: authenticated binary download method.

No migration; schema remains **018**. No new dependencies, Langflow service, provider keys, bulk indexing, or external-message integrations. Existing source records and shared matter work products were not rewritten.

## Checks and deployment

Python syntax compilation and frontend TypeScript checking passed. The **final production Docker build passed**, including compilation, lint/type checks, and generation of `/studio`. The new web image was activated locally at `http://localhost:3000/studio`; the API reload reported application startup complete. **No behavioral tests, browser/microphone exercises, actual file-export acceptance, or live provider calls were run**, following the user's deferral until Phase 4. Earlier Vault results do not validate Studio. No commit or push was performed.

## Final-phase acceptance additions

Exercise autosave after typing, invalid fields, rapid save/close, connection loss, rate limits, stale versions, lost responses, archive and access revocation. Confirm comparison/rebase never discards local wording implicitly and historical restore creates a new revision without changing provenance or publication state.

Exercise dictation consent, permission denial, stop/timeout/visibility/unmount, interim/final text, language support, append limits, discarded buffers, and unsaved warnings. Confirm no unreviewed dictation is automatically inserted/saved.

Exercise export author-only and cross-organization denial, stale version/acknowledgment guards, saved-content integrity, no private-instruction leakage, Unicode/control characters, line limits, attachment headers, and actual DOCX/Markdown fidelity. Preserve the existing outbound approval workflow separately.

## Resume prompt

> Continue A.T.A. on backend-global. Read docs/DRAFTING-STUDIO-PLAN.md and docs/DRAFTING-STUDIO-2B-HANDOFF.md. Phases 1, 2A, and 2B are implemented; start Phase 3 with explicit provider opt-in, separate generated suggestions/review/apply, source-linked citation checks with honest unverified labels, and reviewed old-to-new code suggestions. Preserve private-draft/template permissions, autosave/recovery behavior, existing approval-controlled exports, and pending changes. Keep functional tests deferred to Phase 4; perform syntax/type/build checks for each checkpoint. Do not enable live provider traffic or silently ingest firm material.
