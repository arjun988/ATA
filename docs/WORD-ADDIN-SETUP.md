# Drafting Studio for Word - local setup

This development add-in uses the same Studio API and permissions. It reads only an explicitly previewed Word selection and writes only after review and a button click. Tokens remain in pane memory, including refresh tokens; closing/reloading requires sign-in again. Word content is not sent to an AI provider by the pane. Insertion is plain text, not Markdown/Word-layout conversion. Imported selections create new private drafts, never overwrite existing drafts.

## Files and requirements

- Manifest: `apps/web/public/word-addin/manifest.xml` (stable add-in ID, Word-only, WordApi 1.3, ReadWriteDocument).
- Page: `/word-addin/taskpane.html`, with Office.js from Microsoft's current production CDN.
- Local HTTPS endpoint: `https://localhost:3443/word-addin/taskpane.html`.
- Same-origin, allowlisted API bridge: `/word-api/…`; server-only `WORD_API_ORIGIN` points to the existing API (`http://api:8000` in Docker). It does not forward arbitrary URLs, cookies, delete requests or unrelated API routes.
- Microsoft Word supporting WordApi 1.3, add-ins allowed by the host/tenant, and network access to the Microsoft Office.js CDN. Actual host acceptance is distinct from controlled bridge tests.

## Start the local HTTPS endpoint

Start the normal Docker app. Run these from the repository root using Python with `cryptography` installed (available in the bundled Codex runtime and backend dependencies):

```powershell
python infrastructure/word-addin/dev_server.py --prepare
python infrastructure/word-addin/dev_server.py
```

Preparation creates a 90-day, localhost-only self-signed server leaf certificate (not a certificate authority) under ignored `.local/word-addin/`. Existing certificate/key files are not replaced automatically. The server binds `127.0.0.1:3443`, forwards only to `127.0.0.1:3000`, and avoids request/body logging. Keep the private key local. For a synthetic test web app on port 3001, use `--upstream-port 3001` instead.

## Certificate trust and sideloading - local administrator/user action

The certificate is **not automatically installed or trusted**. Review `.local/word-addin/localhost.cer` and its fingerprint. If you choose to trust this local development certificate, install that exact certificate for your current Windows user using your organization's approved procedure. Do not bypass browser certificate warnings. For managed devices, ask the administrator rather than changing policy. Remove this exact certificate when development ends; renew deliberately after expiry. Never deploy this certificate to production.

Use Microsoft's supported sideload process for your host:

- [Windows desktop sideloading](https://learn.microsoft.com/en-us/office/dev/add-ins/testing/create-a-network-shared-folder-catalog-for-task-pane-and-content-add-ins): place the manifest in a development shared-folder catalog, configure that catalog in Word as documented, then select the A.T.A. add-in. This changes local Office trust configuration and is not performed automatically.
- [Office on the web sideloading](https://learn.microsoft.com/en-us/office/dev/add-ins/testing/sideload-office-add-ins-for-testing): upload this manifest through Word's add-in developer/upload interface where allowed. Tenant policy and account type may limit sideloading. Only the manifest is uploaded by this step, not private matter data.

For production, replace every manifest localhost URL with the approved HTTPS origin, set `WORD_API_ORIGIN` on the server, and use the organization's managed add-in distribution process. Local setup is not organization-wide deployment or Microsoft Marketplace publication.

## Acceptance in a real Word host

Use a new synthetic document and synthetic account first. Do not use a client document for acceptance.

1. Confirm the pane reports Word connected, and sign in with a verified A.T.A. account.
2. Choose an accessible matter and your saved draft; inspect its revision and wording.
3. Preview an empty cursor, acknowledge the wording/target and insert. Confirm literal text, Unicode and line breaks; inspect Undo and save behavior in the host.
4. Preview a selected sentence and replace it. Confirm only that selection changes. Move the cursor or edit the target after preview: the write must refuse until previewed again.
5. Change/save the Studio draft in another client after loading it; the stale write must refuse. Revoke matter access and verify subsequent reads/writes are rejected.
6. Preview selected Word text, enter a title, acknowledge the destination matter, and save as a new private draft. Verify it in Studio; existing drafts must be unchanged.
7. Sign out/reload/expire the session and exercise offline, read-only/protected documents and unsupported-host errors. Refresh tokens are memory-only. Sign-out clears this pane's token copies; existing backend access tokens are not globally revoked.

Word coauthoring can change the document between host synchronization calls. The pane checks tracked range position/text immediately before writing but does not implement a document-wide lock. After an ambiguous connection error, inspect the document before retrying to avoid duplicate insertion. No writes retry automatically.

## Technical basis

[Microsoft Office.js CDN guidance](https://learn.microsoft.com/en-us/office/dev/add-ins/develop/referencing-the-javascript-api-for-office-library-from-its-cdn), [Word range APIs](https://learn.microsoft.com/en-us/javascript/api/word/word.range?view=word-js-1.3), and [Office add-in security/HTTPS guidance](https://learn.microsoft.com/en-us/office/dev/add-ins/concepts/privacy-and-security) were consulted during implementation. The XML manifest targets stable APIs; preview-only Word APIs are not used.
