# Hearing Prep Simulator · Final handoff

**15 December 2026 · `backend-global` · Phase 5 of 5 · Schema 026**

## Rehearse and review

1. Open [Hearing Prep](http://localhost:3000/hearing-prep), choose a matter and select **Practise before the bench** or **Face opposing counsel**. Describe your position, issue and requested order.
2. Retain only the passages you need. Check the original page, citation and confidentiality before confirming. A retained copy stays in the private rehearsal even if the original changes. Mark contrary material as adverse.
3. Type or optionally dictate a response. Check the text and select the passages you rely on. Use **Add follow-up** to challenge an earlier answer or compare it with a passage. A follow-up selection does not automatically cite the material in your answer.
4. Choose **Save and finish** on question five, or **View debrief** from a completed session. **Review points** shows what to revisit. Follow **View question** to the original turn, challenge, interruption and citations. **Back to debrief** returns to the review.
5. **Argument outline** brings the requested order and issue together with five speaking prompts and excerpts of your answers. Practise the narrower order before the bench or a safeguard against opposing counsel. Start a fresh rehearsal to revise your answers. Saved turns remain unchanged.

## How to interpret the report

- The checks flag skips, answers under six words, missing record links on question three, missing authority or adverse classification on question four, unused adverse references and extraction warnings. Retained candidates may be offered for inspection. Only explicit links count as citations. A missing link cannot establish that an answer lacks support.
- The date check compares an answer with each record passage cited in that answer. It requires one recognized date on each side and at least two shared terms nearby. It handles ISO dates and day–English month–year dates. It skips ambiguous slash formats and multiple recognized dates. Different dates can describe different events. Other contradictions may go undetected.
- The outline uses the saved brief, the opening part of each response and role-specific coaching prompts. Read shortened excerpts in context. The tool does not establish legal correctness, validate authorities, predict a ruling or file a document.

## Operation and privacy

`GET /api/hearing-prep/matters/{case_id}/sessions/{session_id}/debrief` checks the author, organization and current whole-matter access. A viewer can review their own completed rehearsal. Editing requires editor or owner access. An incomplete session returns 409. A successful read is audited by ID with organization metadata. The response uses private no-store caching.

The report is computed from the saved transcript and retained sources on each read. It adds no tables, model calls or outbound messages. Optional model selection for follow-ups remains disabled locally. Browser speech is opt-in and may use a remote speech service. Review browser policy before using confidential material.

## Validation

- **187 backend tests passed**, including 16 in [test_simulator.py](../backend/tests/test_simulator.py). Coverage includes access changes, tenant isolation, concurrent submissions, retries, stale sources, Unicode, PDF pages, local challenges, controlled provider responses, invalid quotations, cancellation, expiry and traceable review points.
- TypeScript, **10 Word bridge tests** and the production web build passed. The rebuilt API, web app and Review Desk worker started locally. No new migration was needed.
- A disposable database migrated to 026. A separate restored copy matched one session, five turns, two references and one follow-up. All nine encrypted payloads decrypted using the synthetic key. Downgrade to 025 correctly refused to remove populated follow-ups. The main database, original files and real key recovery were outside this exercise.
- Headless Edge at 1366 × 844 and 390 × 844 used the built web app and a synthetic API. Both passed keyboard jumps, citation inspection, outline navigation, local follow-up, manual authority, skip, completion and horizontal overflow checks. A simulated connection loss after the first successful save preserved the draft. Retrying advanced to question two without duplicating the turn.
- Simulated speech covered permission refusal, cancelling playback to dictate, manual and accelerated timed interruptions, editing and confirming dictation, and typed fallback when recognition was unavailable. No microphone audio, real provider or outbound mail was used.

## Remaining acceptance

The [five-phase implementation](HEARING-PREP-PLAN.md) is complete. Before rollout, verify native speech, browser permissions, mobile keyboards and recognition accuracy on approved devices. Ask lawyers to assess missed conflicts, date warnings and outline usefulness on representative material. A live model evaluation would require a separate approved provider and data scope. [Next work](NEXT-PHASES.md) covers the recommended pilot.
