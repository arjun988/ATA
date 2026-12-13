# Review Desk Phase 1 — private review foundation

**Historical checkpoint.** The visible workspace is now implemented in [Phase 2A](REVIEW-DESK-2A-HANDOFF.md). Its build/activation and validation limits are recorded there.

Updated **12 December 2026**, branch **`backend-global`**. The user authorized starting Review Desk in phases. Phase 1 implements backend/storage/client contracts. **There is no new Review Desk screen yet; Phase 2A is next.** The five-phase scope is in [REVIEW-DESK-PLAN.md](REVIEW-DESK-PLAN.md).

## Implemented

- Author-private reviews tied to a single matter and organization; title, purpose and up to 20 uniquely identified questions. Question answer types are text, yes/no, date and amount. These are definitions, not generated answers.
- Whole-matter editor access for create/save/source attachment; current whole-matter viewer access for reading one's own review. Folder-only users, unrelated organizations and other authors cannot access reviews through administrative status.
- Immutable encrypted revision payloads, saved-version conflicts, stable request IDs and payload fingerprints, explicit archive/restore and paginated lists/history. Archival blocks source additions; restoring an archived review must retain its content before further edits.
- Existing matter-upload picker API; preview the full bounded extracted text, then acknowledge retention and attach using the server snapshot fingerprint. Source changes invalidate that fingerprint. Each attachment creates a revision and a retained encrypted source copy. Original uploads are not changed.
- A retained copy survives original-upload deletion/replacement. It is not a live link or a firm publication. It remains private and requires current whole-matter access. Review removal follows physical account/matter/organization deletion via cascading foreign keys; soft-deleted matters become inaccessible. There is no independent permanent-delete or sharing workflow yet.
- Limits: 100 retained sources/review, 200,000 characters/source, 2,000,000 characters/review. Empty, unreadable and oversized extraction is rejected; no silent truncation. One original document ID may be retained once per review; replacement uploads with a different ID can be separately reviewed and attached.
- No generated answers, OCR runs, job queues, source removal UI, provider calls, outbound messages or automatic upload analysis were introduced.

## API/client contracts

All routes are under `/api/review-desk/matters/{case_id}` and use existing authentication, rate limiting and transaction handling. Successful responses are marked `Cache-Control: no-store`.

| Route | Behavior |
| --- | --- |
| `GET /sources` | Paginated existing same-matter upload candidates; preview determines extraction eligibility |
| `POST /sources/{source_id}/preview` | Recheck permissions and return bounded source snapshot, fingerprint and retention notice |
| `GET /reviews` / `POST /reviews` | List own reviews / create with client UUID and question content |
| `GET /reviews/{id}` / `PUT /reviews/{id}` | Read / save content and archive state with request UUID and expected version |
| `GET /reviews/{id}/revisions` | Paginated saved revision metadata |
| `GET /reviews/{id}/revisions/{number}` | Historical question content/source IDs and historical archive state alongside current version/archive state |
| `POST /reviews/{id}/sources` | Attach previewed source with expected review version, request UUID, source token and retention acknowledgment |
| `GET /reviews/{id}/sources/{source_id}` | Read the private retained snapshot after current access checks |

Question IDs are stable client UUIDs. Adding a source uses the request UUID as its retained source ID. Identical retries succeed only while that request remains the current revision; later changes produce a conflict. An ID reused across resources/payloads is rejected. Source IDs on a revision describe its original source set.

Snapshot fields include original document ID/version, filename/content type, extracted text, `reference_basis: extracted_text_characters` and `page_locations_available: false`. **Page citations are not implemented in this slice.** UI must display this limitation and retention notice. OCR/page-aware preparation is planned for 2B.

New files: `backend/app/models/review_desk.py`, `schemas/review_desk.py`, `services/review_desk.py`, `api/review_desk.py`, migration `019_review_desk.py`. Registration is in models/main; shared types and API methods are in the existing packages. Existing Studio organization-lock/storage primitives are reused without altering their behavior. Audit events contain action/resource/organization identifiers, not document or question content.

## Installation and verification

Migration **019** adds only `review_sessions`, `review_revisions` and `review_sources`, with scoped keys, constraints and indexes. No backfill or existing table rewrite. Downgrade refuses when review sessions exist; no downgrade was run.

Before applying it, a PostgreSQL custom-format backup was copied to ignored `.local/backups/ata-before-review-019-20261212.dump` (169,544 bytes); its archive directory was readable. Migration 018 → 019 completed successfully. This archive has not been restore-tested. Sampled existing counts were unchanged: 2 users, 1 matter, 0 uploads, 0 Studio drafts and 0 Vault documents. All three new Review Desk tables are empty. This count comparison does not establish comprehensive data-integrity validation.

Python syntax/API import, API-client and web TypeScript checks passed. Ten Review Desk routes registered; API reload completed successfully. Tracked diff whitespace checks passed. Behavioral/API-write/browser/provider tests are deferred until the final phase per the user's preference; previous Studio results do not validate this feature. No new UI bundle is required for this backend-only phase. No commit or push was performed.

## Resume

Start **2A: visible private review workspace**. Preserve pending work and current access/retention/revision boundaries. Keep source text separate from instructions, present saved revisions clearly, and preserve unsaved content on conflicts. Build a usable matter/review picker, question editor, source preview/attach/reader and history before starting generation. Leave source removal, grid-cell decisions and page/OCR changes as explicit subsequent scope, not silent changes to retained history.
