# Review Desk Phase 4 — evidence register and chronology

Updated **13 December 2026**, branch **`backend-global`**. Implements an author-private evidence register, local review candidates and a confirmed-event chronology. No live provider call, shared timeline publication or behavioral test was performed. Build/activation results are recorded below when complete.

## Delivered workflow

Open a private review and choose **Evidence & chronology**:

- **Register:** add statements, events, discrepancies to compare and evidence gaps/follow-ups. Each record has candidate/confirmed/dismissed status, title, detail, optional comparison topic and reviewer notes. Filter by type/status. Dismissal and corrections append revisions; they do not erase history.
- **Source references:** attach up to six exact quotations from up to six retained documents. Character offsets are Unicode code-point offsets, zero-based with the end excluded. Physical pages come only from stored extraction ranges. Related documents can also be linked without claiming a quotation proves a gap. Statements/events require a quotation; discrepancies require two distinct quoted locations. A gap can be recorded without a quote but must describe the follow-up.
- **Confirmed chronology:** displays only confirmed events, dated entries first and undated entries last. Approximate dates are visibly labelled. Source date wording is retained independently of the chosen ISO calendar date. No day/month order is inferred for ambiguous numeric dates, no deadline is calculated, and no event is published to the shared matter timeline.
- **Local checks:** explicitly select up to five retained documents, then scan date patterns and extraction-gap metadata. Confirmed register entries are also checked for uncertain event dates and differently worded statements sharing the same topic. With no documents selected, only the register is checked. No provider request or automatic save occurs.
- **Review and capture:** inspect a candidate, correct its wording/date, attach or adjust excerpts, choose its status and acknowledge the save. Confirmation requires an authored explanation or reviewer note if the candidate's generic detail was left unchanged. Its original candidate wording is retained as provenance.
- **Linked records:** comparison/date-gap candidates reference the exact register revisions they were based on. A later edit or dismissal marks the dependent current record for review. The editor can load updated linked wording for explicit review or remove the link. Older revisions retain the original snapshots.
- **Revision history:** preserves prior content, dates, status, excerpts, related-document fingerprints and linked-record wording. Record revisions are independent of the review's question/manual-answer revisions; the review revision at each save is recorded.

“Confirmed” records the author's review, not independent verification of a fact or legal conclusion. The manual answer grid, generated suggestions, reviewer decisions, shared matter timeline and other products are unchanged.

## Local-check limits

Date matching recognizes ASCII ISO `YYYY-MM-DD`, numeric `D/M/YYYY` or `D.M.YYYY`, and English day/month-name/year patterns. Only valid ISO dates are normalized automatically into candidate dates; other wording remains unresolved for the reviewer. A date mention alone does not identify an event. Unsupported date formats/scripts and unselected documents are not scanned. This phase adds no semantic date/event extractor.

Extraction gaps come from retained `needs_review_pages` metadata, not a fresh inspection of page images. Existing OCR limitations remain. Statement comparison groups confirmed statements by normalized topic and suggests the first differently worded pair per topic where the source locations differ. It does not understand semantic opposition, enumerate every pair, or prove contradictions. Unknown/approximate dates on confirmed events produce follow-up candidates. Missing documents/facts can be recorded manually; there is no automatic exhaustive missing-evidence detector.

Bounds: 300 records/review including dismissed records; 6 excerpts, 6 distinct related documents and 4 linked records/entry; 2,000 characters/excerpt; 3,000 detail and note characters each. Local scans inspect at most five sources, the first 20 date matches/source, and return at most 100 candidates with an explicit limit notice. Existing source limits apply. Previously captured candidate keys are suppressed, including dismissed captures; materially changed linked-record versions produce new candidates. Refresh checks after capture or changes. No background auto-scan is added.

## Access, history and storage

All operations reuse author-private review and current organization/whole-matter checks. Viewer authors may read and inspect local checks; writes require whole-matter editor access, an active review, expected saved-review/record versions and acknowledgment. Folder-only grants and organization-admin bypass remain disallowed. Unsaved question changes block editing in the UI. Failed saves keep the form wording visible; copy it before closing to reload a stale record.

Save validation verifies every excerpt against the retained text and derives physical pages server-side. Related documents must belong to this review. Links must reference the current revision of another entry in the same review; self-links are rejected. A dismissed linked record must be reviewed or removed before confirming the dependent record. Source copies remain immutable under existing APIs. Original candidate provenance cannot be edited through subsequent saves.

Payloads use existing encryption-at-rest helpers. Additive migration **023** creates `review_evidence` and `review_evidence_revisions`, with organization-scoped parent keys, unique captured-candidate keys, unique per-entry revision numbers and version constraints. No backfill, manual-answer rewrite or original-file change occurs. Downgrade refuses while evidence records exist; no downgrade was run. Stable request IDs and fingerprints protect unchanged retries; changed/stale requests conflict. Review/organization locks serialize record limits and writes.

## API and files

Routes under `/api/review-desk/matters/{case_id}/reviews/{review_id}`:

- `GET /evidence`: paginated current records, optional type/status filters and confirmed chronology ordering; counts and current review version.
- `POST /evidence`: explicit create or candidate capture, expected review version and acknowledgment.
- `POST /evidence-checks`: read-only local candidate computation for the selected sources/current register.
- `GET /evidence/{entry_id}`: current private entry.
- `PUT /evidence/{entry_id}`: append a correction/status revision with expected review/entry versions.
- `GET /evidence/{entry_id}/revisions`: paginated immutable history.

Main additions: model/schema/service `review_evidence.py`, service `review_evidence_checks.py`, migration `023_review_evidence.py`, UI `review-evidence.tsx` and `review-evidence-form.tsx`; model registration, API/shared client/types, editor navigation and styles. No dependency or provider-setting change was needed.

## Installation and verification

A genuine pre-023 backup was retained before the migration file was added: `.local/backups/ata-before-review-023-20261213.dump` (**194,983 bytes**, readable archive directory, **348 entries**). Schema **022** was confirmed before the successful **022 → 023** migration. Restore/downgrade were not exercised.

Python syntax/API imports passed (**29 Review Desk routes**) and frontend TypeScript passed. The interruption was checked: the register file existed and its unfinished form was completed before building. Production image build/activation results are pending the current build. Behavioral, authenticated write, browser, local-candidate accuracy, chronology/date, conflict/concurrency and recovery checks remain deferred to Phase 5. No provider request or evidence test record was created. Existing pending work/commits were preserved; no commit/push was performed.

## Next: Phase 5 — export and final validation

**One major phase remains.** Add private reviewed working-copy exports that distinguish manual cells, generated suggestions, human decisions and evidence records. Capture a coherent export snapshot with explicit scope/provenance; preserve approximate/unknown dates, missing coverage and stale-link warnings. Do not silently select conflicting answers, publish to shared matters, send email or begin another product.

Then perform the deferred controlled validation for all Review Desk phases: organization/author/whole-matter isolation, revocation/archive races, stable-ID retries and collisions, stale writes, source/page/Unicode fidelity, OCR fixtures, provider-isolated parsing/evidence checks, generated-job cancellation/leases/restart/multiple workers, reviewer history, evidence links/history/candidate deduplication, chronology ordering and ambiguous dates, keyboard/mobile UI, exports, and synthetic backup recovery. Earlier Studio/Vault test counts do not validate Review Desk. Keep live providers and outbound transports controlled/disabled during tests.
