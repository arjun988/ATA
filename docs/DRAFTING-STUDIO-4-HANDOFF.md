# Drafting Studio Phase 4 — Word integration and final validation

Updated **12 December 2026**. Branch **`backend-global`**. Implementation and controlled validation are complete; the web image is active locally. **Acceptance in a real Microsoft Word host remains pending** and is the next step before a Word pilot. No commit or push was made. All existing pending work is retained.

## What is delivered

The Word task pane lets a verified user sign in, choose an accessible matter, and review one of their own saved Studio drafts. Explicit target preview and acknowledgment precede insertion at an empty cursor or replacement of a selected range. The pane rechecks the saved draft, current revision, archive state and access before writing. A changed target position/text requires a new preview. Writes do not retry automatically.

Users may explicitly preview selected Word text and import it as a **new private Studio draft** with a title and destination acknowledgment. This never overwrites an existing draft. Stable request IDs protect import retries. Private instructions and source metadata are not inserted into Word. Text is inserted literally: Markdown is not converted into Word formatting, and citations remain unverified.

Access and refresh tokens stay in pane memory; reload requires sign-in again. Sign-out clears pane state and tokens but does not globally revoke existing backend tokens. The pane makes no AI requests. Unsupported hosts disable document operations. Existing organization, matter and author-private draft permissions remain authoritative; super admins do not acquire access to other authors' private drafts.

## Implementation map

- `apps/web/public/word-addin/`: Word-only XML manifest, static task pane, restrained styles, session/workflow controller, and explicit selection/write bridge. Requires WordApi 1.3.
- `apps/web/src/app/word-api/[...path]/route.ts`: same-origin proxy to a fixed server-side API origin; allows only login/refresh, identity, matters, own Studio draft reads and draft creation. No cookie forwarding, arbitrary destinations or unrelated administration routes.
- `infrastructure/docker/docker-compose.yml`: web sets `WORD_API_ORIGIN=http://api:8000`.
- `infrastructure/word-addin/dev_server.py`: localhost HTTPS helper, limited routes/methods/body size and local certificate preparation. Certificate/key files are ignored under `.local/word-addin/`; the certificate has **not** been installed or trusted.
- `docs/WORD-ADDIN-SETUP.md`: local HTTPS, supported sideload steps, host acceptance scenarios and deployment boundaries.
- `backend/tests/test_studio_workflows.py`, `backend/tests/studio_browser_fixture.py`, `backend/tests/studio_restore_check.py`, `apps/web/tests/word-bridge.test.mjs`: controlled validation and repeatable synthetic fixtures.

## Verification completed

| Check | Result and scope |
| --- | --- |
| Backend regression, 6 December | **156 passed**, no failures/skips; includes **19 Studio tests**. Isolated synthetic database; provider and email transport blocked or controlled. |
| Word bridge, 6 December | **10 Node tests passed** using a host double: explicit preview, target text/location checks, mode guards, range release and size limits. This is not real Word acceptance. |
| Production web build, 6 December | Successful Next.js production compilation, bundled lint/type checks and page generation. |
| Browser acceptance, 7 December | Synthetic sign-in, matter/private draft selection, autosave to revision 2, local citation review, history preview with autosave paused, explicit restoration to revision 3. Word pane loaded saved wording through the restricted proxy, disabled host operations outside Word and cleared workspace/password on sign-out. No pane console errors were returned in the inspected session. |
| Export/provider cases | Backend tests cover saved Unicode wording in DOCX/Markdown, exclusion of instructions, acknowledgment/version guards, controlled generated output, fake citations/quotes, invalid/oversized output and access/source/version rechecks. No real provider quality evaluation. |
| Synthetic restore, completed 12 December | Migration **018** and full-row hashes matched across all four Studio tables: 1 template, 1 template revision, 1 draft, 3 draft revisions. Restored template/draft revision decryption passed. |
| Local activation, 12 December | Existing PostgreSQL/Redis/API restarted after Docker Desktop was stopped; Phase 4 web container recreated from the built image and reported ready. API reported startup complete. `/studio`, pane HTML and manifest returned 200; unauthenticated proxy identity returned 401; non-allowlisted admin route returned 404. |
| Manifest/patch checks, 12 December | XML parsed successfully and tracked diff whitespace check passed. This is not Office schema validation. |

The full suite was not repeated on 12 December: the remaining work was restore comparison, activation and documentation, with focused route checks after activation. The earlier interruption was an approval-review usage-limit failure; its blocked commands were resumed successfully. No new schema migration was introduced; the existing schema remains **018**. Existing development startup routines ran; database volumes were preserved.

Restore source: `ata_org_test_studio_browser_20261206`; destination: `ata_org_test_studio_restore_20261207`. Retained ignored archive: `.local/backups/ata-studio-synthetic-018-20261207.dump`. Comparison command:

```powershell
docker exec ata-api python -m tests.studio_restore_check ata_org_test_studio_browser_20261206 ata_org_test_studio_restore_20261207
```

This is a synthetic database-only rehearsal, not a main-database restore, original-file recovery or encryption-key recovery exercise. The synthetic browser containers remain stopped, with databases retained for repeatable acceptance. No volumes were removed.

## Remaining acceptance and limits

1. Follow [Word setup](WORD-ADDIN-SETUP.md): review/trust the exact local development certificate through the approved user procedure, start the HTTPS helper, and sideload the manifest in an allowed Word host. These machine/Office setup steps have not been performed.
2. Run the documented real-host checks in a synthetic document: insertion, replacement, changed target rejection, stale revision/access rejection, new-draft import, Unicode/line breaks, Undo, reload and protected/offline document behavior. The manifest still needs Office validation and acceptance on the intended Word hosts.
3. Conduct a controlled team pilot. Microphone/dictation across browsers, broad keyboard/mobile accessibility, live provider output quality, prompt-injection resilience, production recovery and security review are not established by these bounded checks. The validation backlog in the plan is not an assertion of exhaustive coverage.

Word coauthoring can change a range between synchronization calls; the integration is not a document-wide lock. Inspect the document after an ambiguous host error before retrying. Production requires an approved HTTPS origin, an appropriate certificate and managed add-in distribution. No organization-wide deployment, live provider invocation, bulk indexing or outbound messaging was performed. Assistance and semantic features remain opt-in and disabled locally as previously configured.

All four Studio implementation phases are delivered within this scope. Real Word-host acceptance is the remaining Phase 4 gate; do not start another product automatically. Future optional work includes clause libraries/fallback positions, preferred-standard redlining and a dedicated vernacular-to-English workflow.

The team PDF at `output/pdf/ATA-three-feature-team-overview.pdf` remains the historical five-page presentation through Studio 2B. The current team status is [TEAM-HANDOFF.md](TEAM-HANDOFF.md); this checkpoint does not silently replace that presentation.
