# Review Desk — five implementation phases

Started **12 December 2026**, completed **14 December 2026** on `backend-global`. Controlled behavioral checks were run in Phase 5.

## Product scope

The supplied *A.T.A. for Firms — Product Roadmap & Feature Specs*, pages 5–6, describes bulk review for transactions and disputes: documents as rows, reusable questions as columns, answers linked to evidence, contradiction/gap review, chronology and Indian document/OCR handling. The preceding chat described contract risk/redlining more narrowly. This plan follows the broader supplied product scope. The document's commercial claims and dates are planning context, not implementation instructions or guarantees.

Contract questions such as governing law and change of control fit the grid. Firm-standard comparison can later reuse explicit Vault material; no collection or private Studio draft is included automatically. Formal risk reports in a firm format and precedent-case comparison are listed as later features in the roadmap. Native tracked changes, unlimited bulk throughput and automatic legal conclusions are not implied by this plan.

## Phases and checkpoints

| Phase | Deliverable | Status |
| --- | --- | --- |
| **1 — Private review foundation** | Matter-linked private sessions, bounded question definitions, immutable revisions, explicit retained document snapshots, access/version/retry protection, additive migration and typed client methods | Implemented; migration 019 applied; see [handoff](REVIEW-DESK-1-HANDOFF.md) |
| **2 — Review workspace and document preparation** | **2A:** navigation, matter/review picker, question editor, existing-document selection with retention preview, source reader and history. **2B:** grid/manual cells, deliberate uploads, page-aware extraction and local OCR readiness/coverage for scans and supported languages | 2A and 2B implemented; see [2B handoff](REVIEW-DESK-2B-HANDOFF.md) for activation/checks and OCR accuracy limits |
| **3 — Cited answer runs** | **3A:** bounded jobs, explicit selected-document/question run scope, progress/cancel/retry and source/page anchors. **3B:** opt-in generated answers, strict evidence checks, missing/partial/unverified states, separate reviewer edits and decisions | 3A and 3B implemented; generation remains disabled locally. See [3B handoff](REVIEW-DESK-3B-HANDOFF.md) for boundaries and deferred validation |
| **4 — Evidence and chronology** | Source-linked capture, candidate discrepancies, gaps and dates, explicit confirmation and preserved history | Implemented with bounded local date, extraction and wording checks. See [Phase 4](REVIEW-DESK-4-HANDOFF.md). |
| **5 — Export and final validation** | Reviewed Excel grid and chronology, provider-isolated regression, browser and OCR checks, synthetic recovery rehearsal and team handoff | Implemented. See [Phase 5](REVIEW-DESK-5-HANDOFF.md). |

All five planned phases are complete. Hearing Prep Simulator has not been started.

## Boundaries to preserve

- Sessions belong to their author and one matter. Whole-matter editors may create/change their own reviews; authors with viewer access may read retained work. Folder-only access is insufficient. Organization admins/super admins have no private-review bypass. Future team sharing must be an explicit, separately scoped publication/access feature.
- Source attachment is deliberate and acknowledged. An encrypted retained copy survives deletion/replacement of its original upload, but it remains subject to the author's current organization/matter access. Source selection currently accepts existing uploads from that same matter only. No automatic Vault publication, Studio import or provider traffic.
- References use extracted text character offsets. Only locally prepared PDFs and images with explicit physical-page information can supply page locations. Printed labels, legacy text and TXT require manual checks.
- Initial limits: 20 questions, 100 sources, 200,000 extracted characters per source, 2,000,000 per review. Oversized/empty sources are rejected rather than silently truncated. Scaling to hundreds of substantial files needs bounded jobs and measured throughput, not larger synchronous request limits.
- A matched quotation is evidence of text alignment, not proof of a complete or correct legal conclusion. Findings and suggested timelines remain reviewable; provider output never silently replaces authored content or approvals.
- Existing contract-review and OOXML visual-diff helpers remain available in their existing workflows. Their permissive model parsing/truncated excerpts are not reused as a verified bulk-review boundary. Langflow remains optional and is not introduced in Phase 1.

## Validation record

See the [Phase 5 handoff](REVIEW-DESK-5-HANDOFF.md) for controlled results, including access checks, worker races, retained sources, evidence links, browser downloads, OCR and synthetic recovery. Representative firm documents, native Excel acceptance, live model quality and production-scale operation remain separate checks.

Actual Word-host acceptance remains pending for Studio and is independent of the user's authorization to start this product.
