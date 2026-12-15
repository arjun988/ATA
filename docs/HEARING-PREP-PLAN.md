# Hearing Prep Simulator · Five-phase plan

Started 14 December 2026 on `backend-global`. All five phases reached their local implementation checkpoint on 15 December 2026. The product goal from pages 6–7 of the supplied *A.T.A. for Firms — Product Roadmap & Feature Specs* is spoken practice against a simulated bench or opposing counsel, with a review of weak points afterwards.

| Phase | What the lawyer can do | Status |
| --- | --- | --- |
| 1 · Private rehearsal | Choose a matter, prepare a brief, practise five scripted questions in either role, save or skip each response, resume and read the transcript. | [Implemented](HEARING-PREP-1-HANDOFF.md) |
| 2 · Matter record and authorities | Select a passage from a matter upload or library note, or supply a cited authority. Classify it, retain an exact copy and link it to a response. | [Implemented](HEARING-PREP-2-HANDOFF.md) |
| 3 · Spoken practice | Play a question, interrupt playback, dictate and correct an answer, or trigger a scripted challenge manually or on a timer. Typed input remains available. | [Implemented](HEARING-PREP-3-HANDOFF.md) |
| 4 · Adaptive questioning | Select a prior answer, record passage or counter-authority. Preview the scope, request a local or optional model-selected challenge and keep checked excerpts with the turn. | [Implemented](HEARING-PREP-4-HANDOFF.md) |
| 5 · Debrief and final validation | Review gaps, possible date discrepancies and a suggested argument outline. Inspect the saved turns and excerpts. | [Implemented](HEARING-PREP-5-HANDOFF.md) |

## Delivery boundaries

- Rehearsals remain private to the author within one organization and matter. Recheck access on every request. Sharing a matter does not share a rehearsal.
- A source copy requires explicit selection and a clear retention notice. Avoid automatic copying from conversations, Review Desk, Vault or Studio. Never invent a source, pinpoint reference or counter-authority.
- Keep the microphone off by default. Disclose where voice input and text go before enabling speech or model features. Preserve a working typed path. No automatic provider traffic, publication or outbound messaging.
- A practice challenge is a question for the lawyer to examine. It does not establish a conflict, certify advice or predict a judge's decision. Court reasoning analytics, Studio submissions and training workflows are outside this initial sequence.

## Final-phase acceptance

Use disposable synthetic records and controlled transports. Cover permission changes and cross-organization isolation, concurrent submissions, interrupted saves, repeated identifiers, transcript order and history, source retention and page/Unicode fidelity. Check voice permission refusal, cancellation, interruption, fallback, stale provider responses and unsupported citations. Exercise keyboard and mobile use, report traceability, downgrade protection and backup recovery. Run the behavioral suite at the final checkpoint. Record any native device or live-service acceptance still outstanding.
