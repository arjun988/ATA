# Drafting Studio — four implementation phases

Started **6 December 2026**, branch **`backend-global`**. The user authorized starting Drafting Studio. Keep existing Cockpit/Vault work and defer behavioral tests until the final phase, as requested. Syntax/type checking and safe installation checks still accompany each slice.

## Scope and phase boundaries

The supplied product roadmap (Drafting Studio on pages 4–5) calls for dictated instructions, firm templates/style, citation checks, old-to-new code suggestions, and a Microsoft Word side panel. Its proposed launch gates and timelines are planning context, not instructions overriding the user's request to start. Clause libraries with fallback positions, redlining against a preferred standard, and a dedicated vernacular-to-English workflow remain later features.

| Phase | Deliverable | Status |
| --- | --- | --- |
| **1 — Foundation** | Firm-owned versioned templates with explicit publication; private matter-linked drafts; immutable saved revisions; permissions, API/client contracts, additive storage | Implemented; behavioral validation deferred |
| **2A — Templates and basic editor** | Visible template management/publication, published-template selection, matter picker, private draft editing, explicit saves and archive/restore | Implemented and active locally; final production build passed; behavioral tests deferred |
| **2B — Drafting workflow** | Dictation review buffer; revision browsing/restoration; private autosave/conflict comparison; reviewed saved working-copy downloads using existing document utilities | Implemented and active locally; production build passed; behavioral acceptance deferred |
| **3 — Assisted drafting and review** | Explicit provider opt-in; firm-style draft suggestions separate from authored text; source-linked citation checks with unverified labels; reviewed IPC/CrPC/Evidence Act mapping suggestions | Implemented and active locally; production build passed; AI disabled; behavioral validation deferred; see [handoff](DRAFTING-STUDIO-3-HANDOFF.md) |
| **4 — Word add-in and final validation** | Word task pane using the same authenticated backend; explicit insertion/replacement of selected text; host/document compatibility; final isolated backend/UI/export/provider-controlled tests and handoff | Implemented and active locally; 156 backend and 10 bridge tests passed, selected browser checks and synthetic restore passed; real Word-host acceptance pending; see [handoff](DRAFTING-STUDIO-4-HANDOFF.md) |

Four major phases do not mean four guaranteed sessions. The user split Phase 2 into **2A and 2B** at 32% remaining usage. Phase 4 may likewise split into Word integration and final acceptance. Leave a runnable checkpoint rather than starting a large unfinished change near the limit.

## Existing features to reuse

- `backend/app/services/drafting.py` and `backend/app/api/intelligence.py` already supply built-in AI drafting templates and `/api/intelligence/draft` behavior. They are unchanged by Phase 1.
- Existing matter work products and `apps/web/src/components/cases/analysis-editor.tsx` remain the current Draft/Analysis workflow. Studio drafts do not automatically overwrite or publish into them.
- Existing document export, court-pack utilities, dictation hooks, citation/research services, and statute mapping should be inspected and reused where appropriate. Their availability is not proof of Studio integration or complete legal verification.
- Vault stays an explicitly published library. No private source file is automatically converted into a firm template or provider context.

## Product rules

Firm templates are organization assets. Admins and super admins in that organization manage them; ordinary members see only active published revisions. Saving an edit does not replace the previously published revision until a separate acknowledgment/publish action. There is no cross-organization administrative access.

Working drafts belong to their author and one matter. Whole-matter editors may create/edit their own drafts; authors with remaining whole-matter viewer access may read them. No colleague, matter owner, or organization administrator can read somebody else's private Studio draft by virtue of their role. Folder-only access is insufficient. Future sharing/publication must be explicit, version-bound, and separately scoped.

Creating from a template retains a snapshot of the selected published revision. Subsequent template changes or archiving do not erase the author's working copy. There is no executable template language; plain text/Markdown and style instructions remain data. Generated text will require separate review/apply controls. A matched citation or mapping is not a guarantee of correct legal reasoning, temporal applicability, or a complete filing.

## Final-phase validation scope and remaining acceptance

Updated **12 December 2026**: controlled final validation now covers the earlier phases; their deferred-test labels above describe their original checkpoints. The [Phase 4 handoff](DRAFTING-STUDIO-4-HANDOFF.md) records exact results and limits. The list below is the original validation scope, not a claim that every scenario was exercised. Real Word-host acceptance, broader device/accessibility/dictation coverage, live provider evaluation, and recovery including original files/keys remain outstanding.

- Organization/private-draft isolation, admin boundaries, inactive/unverified users, folder-only shares, and access revocation while requests are running.
- Publish/archive/restore; unpublished edits staying hidden; stale template selection; retained snapshots; account and matter deletion behavior.
- Same-ID retries, conflicting payloads, cross-resource ID collisions, concurrent saves, stale versions, and preserving unsaved browser text.
- At-rest encryption and error/audit hygiene; migration from 017; populated downgrade guard; backup/restore including keys and original files.
- Editor/dictation/recovery, revision selection, export fidelity, keyboard/mobile layouts, Word login/token handling, supported Word hosts, and explicit document writes.
- Controlled generated outputs, provider failures, prompt injection, exact citations, unverified references, old/new law applicability warnings, and no silent provider traffic.

No live provider/indexing traffic, new paid services, external messages, or organization-wide deployment is authorized just by this plan. Langflow is not required for Phase 1 and has not been added.
