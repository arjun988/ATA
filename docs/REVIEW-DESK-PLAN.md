# Review Desk — five implementation phases

Started **12 December 2026**, branch **`backend-global`**. The user authorized starting Review Desk in phases. Preserve pending Cockpit/Vault/Studio changes. Behavioral testing is deferred to the final phase under the user's earlier preference; syntax, type and installation checks accompany each slice.

## Product scope

The supplied *A.T.A. for Firms — Product Roadmap & Feature Specs*, pages 5–6, describes bulk review for transactions and disputes: documents as rows, reusable questions as columns, answers linked to evidence, contradiction/gap review, chronology and Indian document/OCR handling. The preceding chat described contract risk/redlining more narrowly. This plan follows the broader supplied product scope. The document's commercial claims and dates are planning context, not implementation instructions or guarantees.

Contract questions such as governing law and change of control fit the grid. Firm-standard comparison can later reuse explicit Vault material; no collection or private Studio draft is included automatically. Formal risk reports in a firm format and precedent-case comparison are listed as later features in the roadmap. Native tracked changes, unlimited bulk throughput and automatic legal conclusions are not implied by this plan.

## Phases and checkpoints

| Phase | Deliverable | Status |
| --- | --- | --- |
| **1 — Private review foundation** | Matter-linked private sessions, bounded question definitions, immutable revisions, explicit retained document snapshots, access/version/retry protection, additive migration and typed client methods | Implemented; migration 019 applied; see [handoff](REVIEW-DESK-1-HANDOFF.md) |
| **2 — Review workspace and document preparation** | **2A:** navigation, matter/review picker, question editor, existing-document selection with retention preview, source reader and history. **2B:** grid/manual cells, deliberate uploads, page-aware extraction and local OCR readiness/coverage for scans and supported languages | 2A and 2B implemented; see [2B handoff](REVIEW-DESK-2B-HANDOFF.md) for activation/checks and OCR accuracy limits |
| **3 — Cited answer runs** | **3A:** bounded jobs, explicit selected-document/question run scope, progress/cancel/retry and source/page anchors. **3B:** opt-in generated answers, strict evidence checks, missing/partial/unverified states, separate reviewer edits and decisions | 3A and 3B implemented; generation remains disabled locally. See [3B handoff](REVIEW-DESK-3B-HANDOFF.md) for boundaries and deferred validation |
| **4 — Evidence and chronology** | Source-linked statement/event capture, candidate contradictions/gaps and dates, explicit human confirmation/correction, preserved provenance and review history | Implemented with bounded local date/extraction/wording checks, not semantic contradiction detection; see [4 handoff](REVIEW-DESK-4-HANDOFF.md). Next: 5 |
| **5 — Export and final validation** | Reviewed grid/chronology working-copy exports, permission/retry/concurrency/provider-isolated regression, browser/OCR/page-fidelity checks, synthetic recovery rehearsal and team handoff | Planned |

Five major phases are not five guaranteed sessions. One remains: Phase 5, exports and final controlled validation. Split at a runnable checkpoint if usage requires it. Do not start the Hearing Prep Simulator automatically.

## Boundaries to preserve

- Sessions belong to their author and one matter. Whole-matter editors may create/change their own reviews; authors with viewer access may read retained work. Folder-only access is insufficient. Organization admins/super admins have no private-review bypass. Future team sharing must be an explicit, separately scoped publication/access feature.
- Source attachment is deliberate and acknowledged. An encrypted retained copy survives deletion/replacement of its original upload, but it remains subject to the author's current organization/matter access. Source selection currently accepts existing uploads from that same matter only. No automatic Vault publication, Studio import or provider traffic.
- Snapshot references are **extracted text character offsets**. Phase 2B adds physical-page ranges only for new local PDF/image preparation; legacy text and TXT remain explicitly without page locations. Never infer PDF page numbers for legacy text or confuse physical pages with printed labels. OCR/page accuracy still requires final-phase validation.
- Initial limits: 20 questions, 100 sources, 200,000 extracted characters per source, 2,000,000 per review. Oversized/empty sources are rejected rather than silently truncated. Scaling to hundreds of substantial files needs bounded jobs and measured throughput, not larger synchronous request limits.
- A matched quotation is evidence of text alignment, not proof of a complete or correct legal conclusion. Findings and suggested timelines remain reviewable; provider output never silently replaces authored content or approvals.
- Existing contract-review and OOXML visual-diff helpers remain available in their existing workflows. Their permissive model parsing/truncated excerpts are not reused as a verified bulk-review boundary. Langflow remains optional and is not introduced in Phase 1.

## Final validation backlog

Exercise organization/author/whole-matter isolation, inactive/unverified users, revoked access, folder grants, source replacement/deletion/moves, retry IDs and collisions, concurrent/stale saves, archive/restore, history and retained source integrity. Check encryption/error/audit hygiene, migration/downgrade protection, backup recovery, upload extraction failures, multilingual scans/page alignment, missing evidence and provider cancellation/failure. Review grid keyboard/mobile behavior, manual-vs-generated provenance, source reader anchors and export fidelity. Earlier Studio/Vault tests do not validate Review Desk.

Actual Word-host acceptance remains pending for Studio and is independent of the user's authorization to start this product.
