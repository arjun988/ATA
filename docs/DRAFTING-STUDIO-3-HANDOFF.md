# Drafting Studio Phase 3 - assisted drafting and review

**Historical checkpoint.** Current delivery and final controlled validation are in [Phase 4](DRAFTING-STUDIO-4-HANDOFF.md), updated 12 December 2026. Real Word-host acceptance remains pending.

Updated **6 December 2026**, branch **`backend-global`**. Phase 3 implementation is complete and active locally; build/activation details are below. **Next: Phase 4 - Word add-in and final validation.** Preserve all pending Cockpit, Vault and Studio work. No commit/push, new migration, live provider request, firm-material indexing or outbound message was performed.

## Delivered workflow

Open a saved private Studio draft with whole-matter editor access. The new **Drafting assistance** section works against the current saved revision. Save pending edits and insert/discard dictation before requesting or applying assistance. Archived drafts and read-only matter access do not expose these operations.

1. Optionally search current permitted Vault publications with **keyword-only** retrieval. Select up to six excerpts after inspecting text/context. Search coverage and missing-result limitations remain visible. Neither selection nor local review invokes a provider. Sources are explicitly chosen; no private uploads, whole library, or other matter content is silently added.
2. **Review citations & code references** performs local pattern discovery and exact text comparison against those selected excerpts. A matching reference/quotation is labelled a text match with legal meaning unverified. The source reader rechecks access/current publication and shows surrounding text. Positions refer to published text characters, not original PDF pages.
3. Review old-to-new candidates from the existing bundled IPC/CrPC/Evidence Act map. Full act/provision keys must match; a prefix such as 41 must not stand in for 41A or a subsection. The catalog is limited and unverified. India Code opens for manual lookup; the portal link does not validate the mapping, and equivalence/applicability is not claimed.
4. Once configured, explicitly consent to send the saved wording, private instructions, retained template wording/style, and selected excerpts to the configured AI provider. **Request a draft suggestion** returns separate proposed wording, review items, exact source quotations and local checks. Saved wording remains untouched.
5. Compare saved and proposed wording. Applying a suggestion or one code-reference occurrence requires review acknowledgment and confirmation, plus a fresh server access/revision/source check. It places wording in the editor and **pauses autosave**. Inspect and save explicitly to create a private revision. Earlier saved wording remains in history.

Source-reference notes generated from server metadata are shown as part of proposed wording before apply. They retain publication title/version, character range, and version ID so `[S1]` markers remain identifiable after the temporary panel closes. They are not legal-authority verification or live links. Applying deliberately copies that wording into the author's private draft; later source withdrawal does not erase previously authored text.

## Provider and validation boundaries

`STUDIO_ASSISTANCE_ENABLED=false` is the new default, independently of Vault generation and existing research/drafting features. A configured LLM and explicit per-request `acknowledge_provider=true` are also required. This checkpoint does not enable the setting, add keys, or exercise a provider. `.env.example` documents it. Local review works while AI suggestions are disabled.

The shared provider adapter is reused with web search off, no tools, no-training hints and redacted errors. Provider terms still govern handling; the hints are not a guarantee about external retention. Inputs are serialized as task data separate from system rules. This is not a live prompt-injection evaluation.

Generated output must be bounded JSON. Unknown source IDs, non-verbatim evidence, malformed output, missing evidence for `[S#]` markers, and oversized output are rejected without exposing the rejected text. Valid quotes establish only text identity, not entailment, legal correctness, or applicability. The proposed draft can still contain unverified facts/references and always needs human review.

Limits: six selected excerpts of at most 2,000 characters each; 80,000-character serialized provider input; provider body up to 30,000 characters before server source notes; up to 12 notes/evidence entries; a 50-second provider wait. Local review discovers at most 80 references and 40 quoted passages; excess matches produce a partial warning. Quotation discovery covers straight/curly double quotes of 16-1,200 characters on one line. Detection is incomplete (including case names, aliases, grouped sections, vernacular references, and punctuation variants); no findings never establishes no citations. Code mapping is suggestion-only and does not decide temporal law applicability.

Suggestions, selected sources, check results and review acknowledgments are **temporary UI state**, not separate durable work products. Closing/reloading or saving a new revision resets the panel. Applied wording and source notes persist only via the normal explicit draft save. No automatic generation retry, background drafting, sharing, final approval, or filing was added. Existing working-copy exports stay labelled unapproved and citations unverified.

## Access, concurrency and APIs

All routes use existing Studio authentication, rate limits and no-store responses. Author, organization, whole-matter editor permission, archived state and expected saved version are checked. Each selected source is loaded server-side by version/range with current Vault access; client-supplied quotations are not trusted. Organization administrative status remains no bypass.

Before provider I/O, the read transaction commits and releases organization/matter locks, allowing revocation or other saves to complete. Afterwards every session identity is expired and current user/matter/draft/source state is reloaded. Changed access/version/publication causes the result to be withheld. A final client apply request revalidates again; normal save optimistic checks remain the final write guard.

- `GET /api/studio/assistance/status`: configuration availability only, no provider probe.
- `POST /api/studio/matters/{case_id}/drafts/{draft_id}/review`: `{version, sources:[{version_id,start,end}]}`; returns bounded findings, source context and catalog candidates.
- `POST /api/studio/matters/{case_id}/drafts/{draft_id}/suggest`: same request plus `acknowledge_provider`; returns separate suggestion and findings, never writes a draft revision.

Audit events contain resource/organization identifiers only: `draft_reviewed`, `suggestion_requested`, `suggestion_returned`. No prompts, draft wording, source passages or rejected provider output are added to application audit/error text.

Main files: `backend/app/services/studio_assistance.py`, Studio API/schema, `backend/app/core/config.py`, `.env.example`, shared/client contracts, `apps/web/src/components/studio/studio-assistance.tsx`, editor integration and Studio CSS. Existing legacy drafting and citation-scoring services remain unchanged; the loose legacy checker is not reused as a verification claim. No dependency or schema changes; migration stays **018**.

## Checks and local activation

Python syntax/compilation and frontend TypeScript checks passed. The final Docker production build passed compilation, lint/type checks and page generation; `/studio` is 16.9 kB / 128 kB first load. The new web image was activated at `http://localhost:3000/studio` and reported ready. No functional tests, browser acceptance, API-write exercises, live provider calls, microphone or file-fidelity tests were run, as requested. Previous Vault test totals do not validate Studio.

Activation found the existing API container exited after a Docker bind-mount WatchFiles I/O error; PostgreSQL/Redis were also stopped. Started the existing services with their volumes preserved. Normal startup ran the existing migration/seed entrypoint (demo account already present), and the API reported **Application startup complete**. Final compilation succeeded inside the running API container. No watcher configuration or application rollback was needed. This establishes local startup, not functional acceptance.

## Phase 4 acceptance additions

Alongside the existing Phase 1/2 backlogs, exercise cross-organization/private-draft and Vault source access, viewer/folder-only denial, inactive/deleted users, archived drafts, revocation and stale versions both during generation and before apply/save. Use controlled providers to cover valid/invalid JSON, unknown source IDs, fabricated quotes, missing markers, timeouts, excess limits and provider error hygiene.

Exercise template/style selection, exact text matching limitations, empty/partial findings, code prefixes/subsections/aliases, multiple candidate occurrences, Unicode code-point replacement (including emoji before a reference), and source-reference notes surviving save/export. Verify no provider request without both configuration and consent, no automatic replacement/save, conflicts preserving editor text, and safe keyboard/mobile layouts. Evaluate legal mapping quality separately against authoritative sources before pilot reliance.

## Resume prompt

> Continue A.T.A. on backend-global. Read docs/DRAFTING-STUDIO-PLAN.md and docs/DRAFTING-STUDIO-3-HANDOFF.md. Phases 1, 2A, 2B and 3 are implemented. Start Phase 4: authenticated Word task pane with explicit document writes, then final isolated Studio functional/export/host validation and handoff. Split into 4A Word integration and 4B final validation if usage is tight. Preserve all pending work, organization/private-draft boundaries, explicit AI/source consent, review/apply/save separation and existing outbound approvals. Keep live providers disabled unless separately authorized. Do not treat earlier Vault tests or production builds as Studio functional acceptance.
