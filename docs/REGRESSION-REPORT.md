# Regression checkpoints — latest 15 December 2026

## Hearing Prep Simulator Phase 5 — final controlled validation

On 15 December 2026 all **187 backend tests** passed on disposable PostgreSQL at revision 026, including **16 Hearing Prep tests**. TypeScript, **10 Word bridge tests** and the 21-route production build passed. Local API, web and worker startup succeeded. Optional hearing model selection was off.

Headless Edge passed the synthetic practice and debrief flow at desktop and mobile widths. Controlled checks included interrupted save recovery, keyboard focus, simulated speech and typed fallback. The restored database matched and decrypted all nine synthetic hearing records. Downgrade protection rejected removal of populated follow-ups. See the [final handoff](HEARING-PREP-5-HANDOFF.md) for coverage and limits. Native microphone and live provider acceptance remain open.

## Hearing Prep Simulator Phase 4 — installation checks

The [Phase 4 handoff](HEARING-PREP-4-HANDOFF.md) covers local and optional model-selected follow-ups. Schema 026 was installed after the backup index and checksum were verified. The new table was empty. All 11 API routes imported and the model flag was off. TypeScript and the production build passed with lint checks and 21 routes. No live model call or authenticated rehearsal was run. Phase 5 covers behavioral validation.

## Hearing Prep Simulator Phase 3 — installation checks

The [Phase 3 handoff](HEARING-PREP-3-HANDOFF.md) describes browser speech, scripted interruptions and reviewed dictation. Seven API routes imported. TypeScript and the production build passed, including lint checks and generation of all 21 web routes. Local web, API and worker startup was confirmed. Schema 025 remains current. Microphone use, playback, interruption timing and transcript saves were not exercised. Behavioral validation remains scheduled for Phase 5.

## Hearing Prep Simulator Phase 2 — installation checks

The [Phase 2 handoff](HEARING-PREP-2-HANDOFF.md) covers selected matter passages, library notes, supplied authorities and per-answer references. Migration 025 applied after the schema 024 backup index and checksum were verified. The new table was empty at installation. Seven API routes imported. TypeScript and production build checks passed with 21 routes generated. Startup logs confirmed local API, web and review worker readiness. Behavioral validation remains scheduled for Phase 5.

## Hearing Prep Simulator Phase 1 — installation checks

The [Phase 1 handoff](HEARING-PREP-1-HANDOFF.md) covers private scripted practice. Migration 024 applied after a pre-migration backup with a readable archive index and matching copy checksum. The two new tables were empty at installation. Four routes imported, TypeScript passed and the production web build generated 21 routes. Startup logs confirmed the API, web app and existing review worker were ready. Behavioral verification is deferred to Hearing Prep Phase 5. No rehearsal data was created during installation.

## Review Desk Phase 5 — final controlled validation

**171 backend tests passed**, including 15 Review Desk cases. The 15 passed again after final workbook label and ordering edits. The production web build passed lint and type checks and generated 20 routes. All 10 Word bridge tests passed independently. The rebuilt API, worker and web app started locally on schema 023. Review generation remained disabled.

Headless Edge at desktop and phone widths exposed a nested dialog Escape issue. After the fix both checks passed, including reading a saved cell and downloading the selected review. Both downloaded workbooks reopened with all 11 selected sheets, literal formula-like text, the expected decision, event and four citations. A clean synthetic English, Hindi and Marathi image matched the OCR output. A blank PDF page was flagged without shifting a later quotation.

Controlled worker responses, access changes, evidence history, stale exports and citation accuracy were checked against disposable PostgreSQL data. A second database restored from a custom-format dump matched all nine review tables. Decryption worked and the populated evidence downgrade guard refused data loss. The [final handoff](REVIEW-DESK-5-HANDOFF.md) lists the coverage and limitations. No live model quality, real-device acceptance or uploaded-file recovery is claimed.

## Review Desk Phase 4 — installation checks

The API, web app and review worker images built and started locally. Python imports succeeded for all 29 Review Desk routes. The web build passed lint and TypeScript checks and generated all 20 routes. PostgreSQL reported schema 023. The API and review worker both reported generation disabled.

Phase 5 will cover behavioral validation, including source and quotation fidelity, date handling, linked-record changes, reviewer confirmation, permissions and recovery. No authenticated evidence writes or live provider requests were made during activation. See the [Phase 4 handoff](REVIEW-DESK-4-HANDOFF.md).

## Review Desk Phase 3B — implementation/installation checks; behavioral validation deferred

Opt-in generated suggestions, leased provider processing, exact quotation checks and immutable reviewer decisions are implemented. Python syntax/API/worker imports passed (23 Review Desk routes); web TypeScript and production builds passed, including bundled lint/type checks and all 20 web routes. Existing Python dependency layers were reused; tracked diff whitespace checks passed.

Migration **021 → 022** applied after `.local/backups/ata-before-review-022-20261213.dump` (192,151 bytes, readable archive directory, 342 entries). API/web/worker images were activated with existing volumes retained; application startup, web readiness and worker startup were confirmed without transaction errors in the inspected log. Both the API's generation configuration and recreated worker reported **enabled false / available false**. Schema 022 was confirmed; run and decision tables remain empty. See [3B handoff](REVIEW-DESK-3B-HANDOFF.md).

No live provider traffic, behavioral/API-write/browser tests, cancellation/crash/concurrency or reviewer-history exercises, OCR samples or restore/downgrade rehearsal were performed. These remain final-phase acceptance; build success does not validate them. No prior test count establishes Review Desk correctness.

## Review Desk Phase 3A — implementation/installation checks; behavioral validation deferred

Durable local evidence runs and the Evidence runs UI are implemented. Python syntax/API/worker imports passed (20 Review Desk routes), web TypeScript passed, and API/web/worker production images built successfully. The web build passed bundled lint/type checks and generated all 20 routes. Existing constrained Python dependency layers were reused. Tracked diff whitespace checks passed.

Migration **020 → 021** applied after `.local/backups/ata-before-review-021-20261213.dump`, a genuine pre-021 backup with a readable archive directory. After an interruption, the existing database/Redis/Mailpit containers were restarted with volumes preserved. Schema 021 was confirmed; 2 users and 2 matters were observed, with review/source/cell/job/item tables empty. The updated API/web and new worker were activated: application startup complete, web ready, and worker startup without transaction errors in the inspected log. See [3A handoff](REVIEW-DESK-3A-HANDOFF.md).

No behavioral tests, authenticated run creation, cancellation/retry/crash/concurrency exercises, browser acceptance, OCR samples, provider calls or restore exercises were performed. Installation success does not validate those behaviors. Generated answers remain Phase 3B; earlier test counts do not validate Review Desk.

## Review Desk Phase 2B — implementation checks; functional/OCR acceptance deferred

Final installation results: production web/backend images built; bundled web lint/type checks and all 20 routes passed. All 124 constrained Python versions matched the previous backend; `pip check` passed. Network-disabled readiness checks reported local PDF text support and OCR languages eng/hin/mar. Both images were activated locally; web/API startup completed. These checks did not process sample documents or exercise answer/upload workflows.

Manual cells/grid/history and local PDF/image/text preparation are implemented. Python syntax/API import and web TypeScript checks passed. Schema 020 was already applied on resume, with the new cell table empty; a readable **post-migration** checkpoint was retained. No pre-020 backup is claimed. See [2B handoff](REVIEW-DESK-2B-HANDOFF.md) for build, activation and OCR-installation results. No behavioral/API-write/browser/OCR-sample/provider tests were run; OCR language installation does not prove extraction accuracy or page/quotation fidelity. Earlier test counts do not validate Review Desk.

## Review Desk Phase 2A — workspace checks; behavioral validation deferred

The visible workspace and one additive read-only source-summary route are implemented. Web TypeScript and Python syntax/API import checks passed (11 Review Desk routes). Production build passed, including bundled lint/type checks and all 20 routes; the web image was activated locally and web/API startup completed. Schema stays 019. See [Phase 2A handoff](REVIEW-DESK-2A-HANDOFF.md). No behavioral/browser/authenticated-write/OCR/provider tests were performed for this slice under the user's preference to defer them until the final phase.

## Review Desk Phase 1 — installation checks, behavioral validation deferred

Private review/session/source foundation is implemented. Python syntax and API import passed (10 routes); client and web TypeScript checks passed. Migration 019 applied after retaining a readable pre-migration backup. Sampled existing counts stayed at 2 users, 1 matter, 0 uploads, 0 Studio drafts and 0 Vault documents; three new tables are empty. API reload completed. No behavioral tests, authenticated writes, browser review workflow, provider calls or restore exercise were run for Review Desk. Earlier Studio results below do not validate it. See [Phase 1 handoff](REVIEW-DESK-1-HANDOFF.md).

## Drafting Studio Phase 4 — controlled final validation

**156 backend tests passed** on 6 December, including 19 Studio cases, with no failures/skips. Tests used an isolated synthetic database and controlled/blocked provider/email transports. **10 Word bridge tests passed** against a host double. The production web build passed. Selected synthetic browser workflows passed on 7 December: private draft autosave, citation review, history/restoration, Word-pane proxy login/draft preview, unsupported-host guards and sign-out. Actual Word writes were not exercised.

On 12 December the restored synthetic database matched migration 018 and all four Studio tables (1 template, 1 template revision, 1 draft, 3 draft revisions); restored revision decryption passed. The Phase 4 web image was activated locally and both web/API reported successful startup. Studio/pane/manifest route checks returned 200, unauthenticated identity 401 and non-allowlisted proxy route 404. Manifest XML parsing and tracked diff whitespace checks passed. No full-suite rerun was needed for the documentation/activation completion.

See [DRAFTING-STUDIO-4-HANDOFF.md](DRAFTING-STUDIO-4-HANDOFF.md) for exact coverage and limitations. Real Word-host/certificate/sideload acceptance, broad device/dictation/accessibility testing, live provider quality and complete disaster recovery remain pending. The database restore was synthetic and did not test original-file or key recovery. Earlier deferred-test statements below are historical.

## Drafting Studio Phase 3 — functional tests deferred

Selected Vault evidence, local citation/code-candidate review, opt-in AI suggestions and separate review/apply/save controls are implemented. Python syntax and TypeScript checks passed. Final production build/activation status is in [DRAFTING-STUDIO-3-HANDOFF.md](DRAFTING-STUDIO-3-HANDOFF.md). No functional/browser/API-write/provider/microphone/export-fidelity exercise was run. AI assistance remains disabled by default; schema remains 018. Earlier results below do not validate Phase 3 behavior.

## Drafting Studio 2B — tests deferred

Dictation review, revision restoration, autosave/conflict comparison, and an author-only saved working-copy download route were added. Python syntax and TypeScript checking passed; final production build/deployment status is in [DRAFTING-STUDIO-2B-HANDOFF.md](DRAFTING-STUDIO-2B-HANDOFF.md). No functional/browser/microphone/export-fidelity exercises or live provider calls were performed. These remain Phase 4 acceptance work. No migration in 2B.

## Drafting Studio Phase 1 — tests deferred

**Phase 2A update:** the visible `/studio` workspace was added with template management and basic private drafting. TypeScript and the final production build passed; the image was activated locally and web/API startup completed. Details: [DRAFTING-STUDIO-2A-HANDOFF.md](DRAFTING-STUDIO-2A-HANDOFF.md). No behavioral/browser tests or template/draft write exercises were run; these remain deferred to Phase 4. No new migration in 2A.

The user authorized starting Drafting Studio after Vault. Migration 018 applied after backup; Python syntax compilation, TypeScript checking, and API startup passed. **No Studio behavioral tests or browser/API write exercises were run.** The prior 137-test result below does not validate Studio or migration 018. Final-phase backlog: [DRAFTING-STUDIO-PLAN.md](DRAFTING-STUDIO-PLAN.md).

## Final Vault validation — 5–6 December 2026

The deferred tests ran in the final Vault 2B phase. **137 backend tests passed in 96.37 seconds**, with no failures or skips after the source-integrity fix. Production web builds passed compiler/type/lint checks. Selected synthetic browser publication, retained-reader, quoted-answer, and citation-opening workflows passed. A disposable database backup restored successfully with matching Vault row counts/digests and migration 017. No live AI/embedding calls or email delivery were performed during this validation.

Detailed coverage, test isolation, browser limitations, restore boundaries, and remaining pilot work are recorded in [VAULT-2B-HANDOFF.md](VAULT-2B-HANDOFF.md). Semantic/generated behavior used controlled providers, not a live relevance evaluation. A source-integrity defect found during review was fixed: model analysis no longer replaces deterministic extracted text for non-image uploads. Existing stored text is not rewritten. Main firm data was not used as test data.

## Historical baseline — 4 December 2026

The remaining sections describe the earlier baseline only. Vault 0 subsequently passed 102 tests; the final Vault run above supersedes the count. Historical provider-request concerns below belong to the initial baseline, not the isolated final Vault run.

Branch: `backend-global`. Requested scope: use the remaining session allowance to test the implemented work and prepare the next checkpoint. This request supersedes the earlier instruction to leave testing to the user.

## Result

**69 backend tests passed in 39.20 seconds**, with no skips or failures in the final run. Frontend TypeScript checking passed. The production Docker web image built successfully using cached build layers. Authenticated browser smoke checks passed against an isolated API and database. This is bounded regression coverage, not proof that every feature or production condition is correct.

No product-code defect was established by these checks, and no application behavior or database schema was changed. Added reusable regression coverage and external-service isolation. One newly written assertion initially expected a second task creation to succeed for an already-converted follow-up; the API correctly rejected it. The corrected test now checks both identical-ID retry success and different-ID duplicate rejection.

The team handoff and two-page product summary now reflect these results. Both PDF pages were rendered and inspected after updating the delivery status. A PDF binary attribute was added to prevent Git line-ending conversion from damaging the generated artifact on Windows.

## Automated coverage

- Existing language/clarification pipeline and voice-state tests, using the stub provider.
- Registration, verification expiry/replacement/single use, invitations/revocation, role boundaries, last-super-admin protection, suspension, login/refresh, email failure rollback, and cross-organization matter sharing.
- Whole-matter owner/editor/viewer reads; folder-only, unrelated organization, unrelated super-admin, inactive, unverified, and anonymous denial where applicable.
- Author-only time/client drafts, including rejected writes by another editor. Record IDs cannot be reused under another matter belonging to the same owner.
- Diary recovery/version conflicts, clearing a private draft, approved debrief publication/history, and repeat approval.
- Task assignment eligibility, source conversion deduplication, stale updates, completion, and reopening.
- Time validation, concurrent saves, discarded-draft tombstones, source-change acknowledgement, approval, correction, voiding, and active minute totals.
- Client suggestions preserved separately from authored text, idempotent generation, explicit apply/approval, concurrent-edit protection, provider failure recovery, invalid recipient rejection, encrypted stored content, and withdrawal history.
- Manual court profile validation, observation retries, source-check ordering, profile revisions, withdrawal, and stale profile rejection.
- Migration rehearsal from an empty database through 001–015, plus the existing downgrade-to-006/upgrade-to-head test retaining user/matter/share/conversation/message counts. This is not a populated production backup/restore rehearsal.

The new coverage is in `backend/tests/test_cockpit_regression.py`. `backend/tests/conftest.py` clears configured AI keys and blocks the live LLM completion/stream methods and normal email sender; individual tests explicitly substitute controlled responses or message capture. Pytest uses an explicit function-scoped asyncio loop setting.

## Local SMTP and browser checks

The temporary API used `ata_org_test_regression_20261204`, Redis database 15, blank AI keys, and local Mailpit. Its UI ran on port 3001 and API on 8001. All authored records were synthetic.

- Real local SMTP delivery to Mailpit: registration returned 201, unverified login 403, received verification token accepted with 200, verified login 200, synthetic matter creation 201. No email was delivered to an external mailbox.
- Browser login, matter listing/opening, no redundant matter breadcrumb, initially hidden conversation panels, top navigation drawer opening from the right, styled matter conversation composer, and both panels closing.
- Diary creation and save, task creation and persisted display.
- Private time editing, explicit review/approval, and 30 non-billable minutes displayed in shared history.
- Manual client update editing/review/approval and the explicit “Approved · not sent” history state.
- Court profile creation, manually recorded no-next-date observation, source reference/history, and the explicit no-automatic-sync notice.
- Organization super-admin screen showing the synthetic organization's members, role choices, invitation controls, and settings.
- Court tracker inspected at 390 × 844; document width equaled viewport width (390 px). This is one narrow-screen smoke check, not a full mobile-device matrix.
- Browser error/warning log was empty at the inspected checkpoints.

Temporary API and frontend processes were stopped after checking. Normal app services remain running on ports 3000/8000, with Mailpit on 8025. The disposable database and synthetic Mailpit message remain local; the final automated suite replaced browser fixtures in that disposable database. No existing matter was used for these exercises.

## Limits and incident record

An initial baseline run inherited configured AI settings before isolation was added. It was stopped after 20 passing tests and **may have attempted provider requests**; successful requests or associated cost were not established. Subsequent automated runs used the isolation fixture; browser testing used blank provider keys. Do not describe the whole session as having made zero possible live AI requests.

Not established here: live model answer/citation quality, live speech recognition/TTS or microphone permission behavior, document extraction/OCR and every upload/export format, full conversation streaming, all legacy analysis/research workflows, accessibility conformance, load/performance, multi-device/browser behavior, production SMTP/delivery, full backup restoration, or independent security review. Approval workflows were checked with deterministic generated suggestions; real provider quality still needs a separately controlled acceptance exercise.

The previously documented embedding dependency/pseudo-embedding fallback remains unresolved. No reindexing or embedding-model change was made. Automatic court feeds and client-message sending remain unimplemented.

## Reproduce backend checks

Run sequentially from the repository root with the normal local services available. **Use only a disposable database whose name starts with `ata_org_test_`: the integration fixtures truncate organizations and related records. Never point these tests at `ata`.** The existing regression database already exists; use a fresh name for a new run if desired.

```powershell
docker exec ata-postgres createdb -U ata ata_org_test_new_run
docker exec -e DATABASE_URL_SYNC=postgresql+psycopg://ata:ata@postgres:5432/ata_org_test_new_run ata-api alembic upgrade head
docker exec -e ORG_TEST_DATABASE_URL=postgresql+asyncpg://ata:ata@postgres:5432/ata_org_test_new_run ata-api pytest -q --junitxml=/app/.pytest_cache/regression.xml
```

Run one suite at a time against a given database. Without `ORG_TEST_DATABASE_URL`, integration tests skip, so a default green pytest result does not establish their coverage. The final local machine-readable result is `backend/.pytest_cache/regression-20261204.xml` (ignored by Git).

Frontend checks used `node node_modules/typescript/bin/tsc --noEmit -p apps/web/tsconfig.json` and `docker compose -p ata -f docker-compose.yml build web`. The pnpm launcher initially failed to resolve its registry metadata; direct execution of the installed TypeScript compiler passed. Docker build success reused cached compilation, not a clean uncached rebuild.

Next implementation proposal: [NEXT-PHASES.md](NEXT-PHASES.md).
