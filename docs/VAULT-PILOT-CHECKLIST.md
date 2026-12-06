# Firm Vault — controlled pilot checklist

Prepared 6 December 2026. Implementation checkpoint: [Vault 2B](VAULT-2B-HANDOFF.md). This is a readiness checklist, not a record of completed production acceptance.

## Pilot A — quoted sources, providers disabled

- [ ] Name one pilot organization, its owner, participating users, and the small approved document set. Define who may publish and review each collection's audience.
- [ ] Review actual file extraction against originals, especially scans, tables, Indic text, footnotes, and large files. Existing stored text may predate the source-integrity fix. Record omissions; do not publish an AI summary as original source text.
- [ ] Exercise owner/editor/viewer access, restricted invitations/grants, suspension, revocation, archive, transfer, withdrawal, and superseded references with actual pilot roles. Super-admin status must not bypass private collections or another organization.
- [ ] Evaluate representative questions with expected documents/quotes, including no-answer, conflicting-source, numeric/Indic, and adversarial-instruction cases. Record missed relevant material and misleading excerpts. Do not interpret a no-match result as proof of absence.
- [ ] Finish browser acceptance for file upload/progress, empty/error states, slow requests/cancellation, keyboard focus, contrast, narrow screens, and supported browsers.
- [ ] Measure latency and memory against realistic library sizes. Search currently caps the newest eligible documents and payload size; decide whether a persistent permission-aware keyword index is needed before expanding the corpus.
- [ ] Review deployment secrets, encryption enforcement, authentication/session settings, tenant ACLs, audit/error output, upload handling, retention, and rate limits with an independent security reviewer.
- [ ] Rehearse environment recovery including populated grants/indexes, original upload storage, database, encryption keys, and application configuration. Document restore time and acceptable data loss. The synthetic database-only rehearsal does not cover these.

Keep `VAULT_ANSWERS_ENABLED=false` and semantic/embedding configuration disabled for this first pilot. Set an acceptance owner and record defects before widening access.

## Pilot B — optional providers, after explicit approval

- [ ] Approve the provider, cost cap, specific permitted data, hosting/retention terms, and operational ownership. Supplying a key alone is not authorization to send firm material.
- [ ] Start semantic indexing with one explicitly approved publication and a provider-free plan. Review profile/chunk budget; apply only that publication after approval. Keep keyword fallback available.
- [ ] Compare keyword and semantic results on the approved question set; measure missed/wrong results rather than treating similarity as confidence.
- [ ] Enable AI synthesis only for the controlled exercise, with the UI disclosure and request acknowledgment. Judge each generated interpretation against its exact citations: quote validation alone does not establish entailment or legal correctness.
- [ ] Exercise real timeout, refusal, unavailable-provider, invalid-output, and revocation behavior within the cost cap. Check logs for source/credential exposure.
- [ ] Record acceptance results, known limitations, rollback owners, and the decision to keep disabled or widen the pilot.

## Next product module

After the pilot decision, the proposed next module is Drafting Studio: first define manual template/version/review behavior, then add firm-style AI drafting, then document-editor integration. Review Desk and Hearing Prep Simulator remain later scopes. Langflow is optional; adopt it only for a concrete workflow need, while authorization and validated writes stay in A.T.A.'s backend.
