# Drafting Studio 2A — templates and basic editor

Historical checkpoint. [Phase 2B](DRAFTING-STUDIO-2B-HANDOFF.md) subsequently implements dictation review, revision restoration, draft autosave/conflict comparison, and private working-copy download. Pending-feature statements below describe 2A delivery.

Updated **6 December 2026**, branch **`backend-global`**. Phase 2 was split at the user's request to keep the remaining session bounded:

- **2A:** template management, published-template selection, private draft list and basic editing.
- **2B:** dictation, revision browsing/recovery, stronger unsaved-work recovery, and reviewed export.

The overall plan still has four major phases; Phase 2 now has two checkpoints. Phases 3 (assisted drafting/citation/code review) and 4 (Word add-in/final validation) remain separate.

## Delivered in 2A

- New `/studio` workspace and **Drafting Studio** navigation link. Neutral surfaces and serif document text follow the existing restrained theme. Navigation can scroll on narrow screens.
- **Firm templates:** paginated list, published/unpublished/archived indicators, admin creation/editing, explicit save, publication acknowledgment, archive/restore, and member read-only template view.
- Admin edits show the working revision, while creating a draft previews the actual published revision even when newer unpublished edits exist. Selection is bound to its loaded template ID; the backend rejects publication changes before creation.
- **My drafts:** matter selector, author-private paginated list, archived filter, and current-access refresh. Folder-only access is explained; creation/editing requires whole-matter editor access.
- New draft from a blank page or reviewed published template. The backend retains the selected template's text/style snapshot. Draft editor supports title, Markdown/plain text, language code, private instructions, explicit save, archive/restore, and reload.
- Dirty-state labels, close/discard confirmation, browser unload warnings, disabled controls during writes, and synchronous duplicate-submit guards. Reload asks before replacing unsaved text. No automatic save or browser storage of sensitive text was added.
- Stable creation IDs prevent duplicate records on retry. Failed template creation can reload its saved attempt; failed draft creation can open its saved attempt after a lost response. Save request IDs are reused only for unchanged request bodies; conflicts retain current editor text for review.
- All template/draft text is rendered as escaped text, with no HTML injection or executable placeholder interpolation. Style notes and language codes are descriptive; they do not apply formatting or translation automatically.

## Files and installation

- `apps/web/src/app/(app)/studio/page.tsx`
- `apps/web/src/components/studio/studio-workspace.tsx`
- `apps/web/src/components/studio/studio-editors.tsx`
- `apps/web/src/components/studio/studio.module.css`
- App-shell navigation and responsive navigation CSS.

This slice uses the existing Phase 1 `/api/studio` contracts. **No backend or schema changes; migration remains 018.** No provider calls or external messages were introduced. Existing Draft/Analysis and Vault workflows remain separate.

## Validation status

TypeScript checking passed. The **final production Docker build passed**, including compilation, lint/type checks, and generation of the `/studio` page. The final editor submit guards are included in that image. It was activated locally at **http://localhost:3000/studio**; Next.js reported ready and the API reported application startup complete. PostgreSQL, Redis, and Mailpit were healthy after Docker was restarted. No schema change was needed.

Functional/browser tests remain deferred to Phase 4 at the user's request. These build/startup checks are not UI acceptance. Prior Vault's 137 tests do not validate Studio. No synthetic or real draft/template records were created during this slice. The earlier usage-limit interruption prevented one build attempt from executing; the resumed build/deployment completed successfully.

## Remaining work

**Next is 2B:** integrate existing dictation with explicit microphone controls, browse saved revisions, restore selected wording as a new revision, recover from conflicts/unsaved navigation without silently overwriting text, and export through the existing document utilities with source/provenance and fidelity review. Current unload/close warnings are not durable recovery; browser back navigation, crashes, expired sessions, or offline edits can still lose unsaved text.

2A does not include generated drafting, citation validation, code mapping, Word integration, rich Word formatting, or publication into shared matter work products. Keep those boundaries visible in the UI and retain server-side permissions. Do not make archived/history content editable without an explicit new save.

## Resume prompt

> Continue A.T.A. on backend-global. Read docs/DRAFTING-STUDIO-PLAN.md and docs/DRAFTING-STUDIO-2A-HANDOFF.md. Phase 2A adds /studio template management and private matter drafting. Start 2B: dictation, revision history/recovery, stronger unsaved-work handling, and reviewed export. Preserve existing APIs, tenant/private-draft boundaries, pending changes, and restrained UI. Keep behavioral tests deferred to Phase 4, with syntax/type/build checks at each checkpoint. Do not enable provider traffic or overwrite shared work products implicitly.
