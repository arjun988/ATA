# Review Desk Phase 4 — evidence register and chronology

Updated **14 December 2026** on `backend-global`. Phase 4 adds an author-private evidence register, local review candidates and a chronology of confirmed events. Local checks use retained documents and saved register records. They do not call a provider or publish to the shared matter timeline.

## Delivered workflow

Open a private review and choose **Evidence & chronology**:

- **Register:** add statements, events, discrepancies to compare and evidence gaps/follow-ups. Each record has candidate/confirmed/dismissed status, title, detail, optional comparison topic and reviewer notes. Filter by type/status. Dismissal and corrections append revisions; they do not erase history.
- **Source references:** attach up to six exact quotations from up to six retained documents. Character offsets are Unicode code-point offsets, zero-based with the end excluded. Physical pages come only from stored extraction ranges. Related documents can also be linked without claiming a quotation proves a gap. Statements/events require a quotation; discrepancies require two distinct quoted locations. A gap can be recorded without a quote but must describe the follow-up.
- **Confirmed chronology:** displays only confirmed events, dated entries first and undated entries last. Approximate dates are visibly labelled. Source date wording is retained independently of the chosen ISO calendar date. No day/month order is inferred for ambiguous numeric dates, no deadline is calculated, and no event is published to the shared matter timeline.
- **Local checks:** explicitly select up to five retained documents, then scan date patterns and extraction-gap metadata. Confirmed register entries are also checked for uncertain event dates and differently worded statements sharing the same topic. With no documents selected, only the register is checked. No provider request or automatic save occurs.
- **Review and capture** shows the source filename and character range for each excerpt. For comparisons, it also shows the wording and revision of each linked statement. Correct the wording or date, adjust excerpts and choose a status. To confirm a candidate, write an explanation or your own reviewer note. Prefilled notes do not count. The register keeps the original candidate for reference.
- **Linked records:** comparison/date-gap candidates reference the exact register revisions they were based on. A later edit or dismissal marks the dependent current record for review. The editor can load updated linked wording for explicit review or remove the link. Older revisions retain the original snapshots.
- **Revision history:** preserves prior content, dates, status, excerpts, related-document fingerprints and linked-record wording. Record revisions are independent of the review's question/manual-answer revisions; the review revision at each save is recorded.

“Confirmed” records the author's review, not independent verification of a fact or legal conclusion. The manual answer grid, generated suggestions, reviewer decisions, shared matter timeline and other products are unchanged.

## Local-check limits

Date matching recognizes ASCII ISO `YYYY-MM-DD`, numeric `D/M/YYYY` or `D.M.YYYY`, and English day/month-name/year patterns. Only valid ISO dates are normalized automatically into candidate dates; other wording remains unresolved for the reviewer. A date mention alone does not identify an event. Unsupported date formats/scripts and unselected documents are not scanned. This phase adds no semantic date/event extractor.

Extraction gaps come from the retained list of pages marked for review. Check the original page images to assess OCR errors. For each topic, local checks compare the first confirmed statement with later statements and flag the first difference in wording supported by distinct quoted locations. Reviewers decide whether those statements conflict. The check skips further pairs for that topic. A confirmed event with an unknown or approximate date produces a follow-up candidate. Reviewers can also record missing documents or facts manually.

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

The backend imported all 29 Review Desk routes. The pre-023 archive is still present. On 14 December, PostgreSQL reported schema 023, zero evidence entries and revisions, and no active review jobs. No migration was needed on resume.

The API, web app and worker were rebuilt and activated on 14 December using the existing database and upload volumes. The web build passed lint and TypeScript checks and generated all 20 routes. Startup logs confirmed API startup, web readiness and worker startup. Review Desk generation was disabled in both the API and worker.

Behavioral validation remains scheduled for Phase 5. No provider request or evidence test record was created during this step.

## Historical plan for Phase 5

Completed on 14 December 2026. See the [Phase 5 handoff](REVIEW-DESK-5-HANDOFF.md) for delivery and validation. The following was the scope at the end of Phase 4.

**One major phase remains.** Add private reviewed working-copy exports that distinguish manual cells, generated suggestions, human decisions and evidence records. Capture a coherent export snapshot with explicit scope/provenance; preserve approximate/unknown dates, missing coverage and stale-link warnings. Do not silently select conflicting answers, publish to shared matters, send email or begin another product.

Then perform the deferred controlled validation for all Review Desk phases: organization/author/whole-matter isolation, revocation/archive races, stable-ID retries and collisions, stale writes, source/page/Unicode fidelity, OCR fixtures, provider-isolated parsing/evidence checks, generated-job cancellation/leases/restart/multiple workers, reviewer history, evidence links/history/candidate deduplication, chronology ordering and ambiguous dates, keyboard/mobile UI, exports, and synthetic backup recovery. Earlier Studio/Vault test counts do not validate Review Desk. Keep live providers and outbound transports controlled/disabled during tests.
