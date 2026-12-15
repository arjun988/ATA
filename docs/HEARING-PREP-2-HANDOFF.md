# Hearing Prep Simulator · Phase 2 handoff

**14 December 2026 · `backend-global` · Phase 2 of 5**

## Bring a passage into a rehearsal

Open [Hearing Prep](http://localhost:3000/hearing-prep), choose a matter and start or resume a rehearsal. Under **References**, choose **Add passage**. The five scripted questions still work without references.

| Source | What you can select | What to verify |
| --- | --- | --- |
| Matter documents | Search filenames and open extracted text from this matter. Highlight a passage or select the full text of a short document. Choose matter record or legal authority. | Compare wording with the original. Physical pages are shown only where available. Check flagged pages for extraction gaps. |
| Legal library | Search local titles, provision references and passage text. Select a passage from a library note. | The library includes summaries. Check the official text, citation, current law and applicability. Publisher links may lead to a general site. |
| Enter authority | Supply the name, citation with pinpoint and exact excerpt. | The lawyer supplies these details. A.T.A. does not retrieve or verify the authority. |

Review the excerpt, mark it **Supporting**, **Adverse** or **Context**, and optionally add a private note. Confirm retention and choose **Keep reference**. The resulting R-number identifies a fixed copy in this rehearsal. It cannot be edited or removed through Hearing Prep, and changing or deleting the source does not update it.

Use **Cite R… in this response** on the passages relevant to an answer. Remove a pending citation using its checkbox or the × beside its number. A reference can remain available without being cited. Save the response to record its links. Open a citation in the transcript to inspect the original retained text and provenance. Skipped questions carry no citations.

**Limits** are 20 references per rehearsal, 3,000 characters per passage, 1,000 per private note and six citations per answer. Search returns ten items at a time. Text previews reject empty sources and sources over 200,000 characters. Existing Phase 1 transcripts display empty reference lists until material is added to an active session. Completed transcripts remain read-only.

## Implementation

The UI lives in `apps/web/src/components/hearing-prep/`. The backend uses `backend/app/services/hearing_references.py` with the hearing session service, router, schemas and models. Shared client methods and types live under `packages/`.

The following POST routes extend `/api/hearing-prep/matters/{case_id}/sessions/{session_id}`.

| Suffix | Behavior |
| --- | --- |
| `/sources/search` | Searches same-matter upload filenames or the shared local legal index. The search stays in the request body. |
| `/sources/preview` | Returns source text, provenance, any physical-page mapping, extraction warnings and a session-bound token. |
| `/references` | Requires a stable request ID, current turn version, source selection, quoted text and explicit retention acknowledgment. Re-reads the source before retaining. |
| `/turns` | Accepts optional `reference_ids` for a typed answer. Every ID must belong to that session. Prior Phase 1 retry fingerprints remain supported. |

- Access follows the [Phase 1](HEARING-PREP-1-HANDOFF.md) author, organization and whole-matter checks. Only the author with editor or owner access can add references. A viewer can read their own retained transcripts. Organization administration alone grants no access.
- A selected upload or library passage is checked against exact Unicode character offsets, counted from zero with an exclusive end. The browser accounts for normalized line breaks and UTF-16 selections. The application retains the selected excerpt, source details, fingerprint, location, classification and note. Manually supplied excerpts carry the supplied citation without an invented page range.
- Retention uses the application encryption helpers and the configured local Docker key. The reference table has an independent sequence per session. Adding material cannot advance the question number. Session locks serialize reference writes and answers. Source text and notes stay out of audit metadata.
- No documents are imported automatically. No microphone, external search, model, embedding or mail service runs in this workflow. The scripted questions remain independent of selected passages until the adaptive phase.

## Installation

Migration **025** adds `hearing_references` without modifying historical turn payloads. Downgrade refuses to discard retained passages. The pre-migration backup is `.local/backups/ata-before-hearing-025-20261214.dump` (205,232 bytes, 372 archive entries). Its index was readable and SHA-256 matched the original container copy. A restore was not attempted.

The local database reported schema 025 with zero reference and session rows at installation. All seven API routes imported. Behavioral verification is deferred to Phase 5. Include stale preview rejection, wrong-session IDs, repeated submissions, moved or deleted uploads, Hindi and Marathi quotations, non-BMP characters, CRLF offsets, blank pages, nested dialogs, mobile text selection, interrupted saves, viewer downgrades and earlier transcript compatibility.

TypeScript and the production build passed, including bundled lint checks and 21 generated routes. The updated local API, web app and review worker started successfully with the existing database and upload volumes preserved.

## Next phase

**Three phases remain.** Phase 3 adds opt-in spoken practice, interruption handling and review of dictated text before save. Keep typing, source inspection and manual citation selection working independently of microphone access. See the [implementation plan](HEARING-PREP-PLAN.md).
