# Hearing Prep Simulator · Phase 3 handoff

**14 December 2026 · `backend-global` · Phase 3 of 5**

## Spoken practice

Open [Hearing Prep](http://localhost:3000/hearing-prep), choose a matter and start or resume your private rehearsal. Typed responses and citations are available without speech.

1. Read the disclosure before selecting **Enable browser speech**. The browser may send voice input or prompt text to its speech service. Use approved material only. Playback can include the party, issue or relief in the brief. Enabling the controls does not start the microphone.
2. Choose **Read question** for playback. Use **Stop playback** or **Interrupt and dictate** to cut in. Questions and challenges are in English. Select English (India), Hindi or Marathi for dictation where supported.
3. Choose **Start dictation**. The browser may ask for microphone permission. A capture lasts up to two minutes and may end earlier. Choose **Stop dictation** to review the captured words.
4. Use **Challenge me** for a scripted interruption, or select 20 or 40 seconds before starting a capture. The timer starts when listening begins. Each question has one optional interruption from the selected role. It stops dictation and displays a follow-up. Where available it also requests playback once capture ends. The microphone never restarts automatically.
5. Correct the unsaved text and choose **Add to response**. This appends to existing text. **Discard dictation** leaves the response untouched. Dictate another segment if needed. Keep the combined response within 6,000 characters.
6. Review the final response and selected references. Confirm the review checkbox and choose **Save and continue**. Changing text or citation selection clears confirmation. The private transcript records the saved response, any interruption and the linked citations.

If access is denied, the browser lacks support or audio fails, continue typing. Switching off speech stops playback or capture and keeps already displayed text available for review. Unsubmitted words are held in the open editor only. Closing the session resets consent.

## Engineering

- The hearing-specific hook in `apps/web/src/components/hearing-prep/use-hearing-speech.ts` uses the existing browser recognition adapter. Playback uses browser synthesis and prefers a local English voice where offered. Speech support depends on browser, device and language. Offline processing is not guaranteed.
- `spoken-practice.tsx` and `practice.tsx` manage the consent, review buffer, typed answer and transcript. The timer, captures and utterances stop on page hide, session close or unmount. Capture callbacks are scoped to the active instance. A pending dictation must be handled before save, skip or progress refresh.
- The existing session response includes `next_interruption`. The turn request accepts optional `origin`, `reviewed_dictation` and `interruption`. A voice-assisted answer requires explicit review. The API checks the challenge against the current role and turn, then stores its exact text with the answer in the existing encrypted payload. The origin is client-declared. Review is an acknowledgment by the user.
- Typed requests without interruptions retain their earlier retry fingerprints. Earlier turns receive a null interruption on read. Existing author, organization, whole-matter and source checks apply. No migration is needed beyond schema 025.
- Hearing Prep does not upload audio, call A.T.A.'s speech synthesis endpoint, activate a model or change the chat and diary speech hooks. No automatic evaluation of answers occurs. The [Phase 2 handoff](HEARING-PREP-2-HANDOFF.md) documents the retained sources.

## Installation

The existing seven Hearing Prep routes imported successfully. TypeScript and the production web build passed with lint checks and 21 generated routes. The web app, API and existing review worker were rebuilt and started locally with volumes preserved. No new migration or dependency was needed.

## Deferred acceptance

Behavioral testing remains scheduled for Phase 5. Include permission denial, unsupported browsers, interim revisions, late events, tab visibility, timing and playback cancellation, failed saves, typed fallback, mixed-language text, review invalidation, source links, stale turns and retry compatibility. Use controlled speech doubles first. Real microphone capture, speaker behavior and browser service processing require separate device acceptance with approved material.

## Next phase

**Two phases remain.** Phase 4 adds optional adaptive follow-ups grounded in selected references and previous answers. Preserve the scripted path and explicit provider consent. Phase 5 covers the debrief, validation and final handoff. See the [plan](HEARING-PREP-PLAN.md).
