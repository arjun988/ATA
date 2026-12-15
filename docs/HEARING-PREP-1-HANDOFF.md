# Hearing Prep Simulator · Phase 1 handoff

**14 December 2026 · `backend-global` · Phase 1 of 5**

## Running a private rehearsal

1. Open [Hearing Prep](http://localhost:3000/hearing-prep) and choose a matter.
2. Choose **Practise before the bench** or **Face opposing counsel**. The bench asks about relief, the disputed issue, record support, authority and a narrower order. Opposing counsel challenges assumptions, contrary evidence and the scope of relief.
3. Name the rehearsal, state whom you represent, identify the issue and enter the outcome sought. An optional outline stays beside the questions.
4. Type a response and choose **Save and continue**. Use **Skip question** with an empty response to record an unanswered question. Every saved turn is permanent within the transcript. Closing the panel preserves saved progress. Unsaved text stays in memory only.
5. Return through **Your rehearsals** to resume. After the fifth turn, review the answer count, skipped questions and transcript. Start another session to try a different position.

The five prompts use a fixed script and the supplied brief. They do not evaluate answers, read the matter file or retrieve judgments. No microphone, provider, automatic score or weak-point report is active in this phase.

## Implementation

The API base is `/api/hearing-prep/matters/{case_id}/sessions`.

| Method and suffix | Purpose |
| --- | --- |
| GET collection | List the author's sessions by last activity with offset and limit. |
| POST collection | Start with a stable UUID, mode, title, represented party, issue, relief and optional outline. |
| GET `/{session_id}` | Read the original brief, ordered transcript and next question. |
| POST `/{session_id}/turns` | Append an answer or skip with a request UUID and current version. |

- Active, verified authors need whole-matter editor or owner access to create and continue. With whole-matter viewer access the author can still read saved work. Organization roles never grant access to another person's rehearsal.
- Session setup includes the original five prompts. Turn numbers are unique per session. A new session starts at version 1. An accepted turn increments that version. Exact request retries return current progress. Conflicting or stale submissions return 409. The editor retains unsaved text while checking saved progress.
- Setup and answers use the existing application encryption helpers with the local Docker key. Audit events carry identifiers and action names. API responses disable caching. The simulator adds no records to the shared matter timeline.
- Backend files are named `hearing_prep.py` in the API, schemas, services and models directories. The workspace and practice dialog live in `apps/web/src/components/hearing-prep`. Shared contracts and API client methods live under `packages`.

## Installation and validation

The local pre-024 backup is `.local/backups/ata-before-hearing-024-20261214.dump` (199,850 bytes, 359 archive entries). The archive directory was readable. A restore was not attempted. Migration 024 added `hearing_sessions` and `hearing_turns` without backfilling existing matters. Downgrade refuses to drop populated sessions. Preserve the backup and encryption configuration.

Schema 024 was confirmed with zero rehearsal and turn rows. The backup checksum matched the container copy. All four API routes imported and TypeScript passed. The production web build passed lint and type checks and generated 21 routes. The updated web app, API and existing review worker all started locally with existing volumes preserved. Behavioral tests are deferred to Phase 5 at the user's request. The earlier Review Desk test results do not cover this module.

## Next phase

**Four phases remain.** Phase 2 adds explicit matter sources and authority excerpts. Keep saved Phase 1 transcripts readable and maintain the private access boundary. See the [five-phase plan](HEARING-PREP-PLAN.md) and [team checkpoint](TEAM-HANDOFF.md).
