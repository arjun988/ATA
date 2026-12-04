# Organization access and local email

Each account belongs to one organization. A super admin is the head of that organization, with no platform-wide privileges. Citizen, student, and professional remain tool profiles, separate from organization authorization.

| Role | Permissions |
| --- | --- |
| Super admin | Rename their organization, invite all roles, change roles, suspend/restore access |
| Admin | Invite members and suspend/restore members; cannot manage admins or super admins |
| Member | Use the tool and access their own or explicitly shared matters |

Administrative roles do not automatically expose private matters or conversations. Matter sharing is limited to active, verified accounts in the same organization. The last active verified super admin cannot be demoted, suspended, or delete their account until another verified super admin is assigned.

## Local setup

Run from the repository root:

```powershell
docker compose -p ata -f docker-compose.yml up -d --build
```

Open the app at http://localhost:3000 and Mailpit at http://localhost:8025. Mailpit captures local emails; it does not deliver them to external inboxes. Its SMTP listener is available to the API as `mailpit:1025` inside the Docker network, or `localhost:1025` for a host-run backend. Both published Mailpit ports are bound only to localhost.

Registration creates a new organization and its pending super admin. The account cannot sign in until the email link is confirmed. Invited team members should use their invitation rather than create a separate organization. On the Organization page, enter their email, choose a role, and send the invitation. The recipient opens the email link, enters their name and password, accepts the privacy notice, and signs in.

Email links expire in 24 hours and are single-use. Resending replaces prior links for the same purpose and organization. The verification page uses an explicit confirmation button so email scanners cannot consume credentials by fetching links. Tokens are URL fragments, absent from server access logs, and only their SHA-256 digests are stored in PostgreSQL. SMTP failures return an error and roll back account/invitation creation. Email requests are limited to five per address per hour using Redis. Pending invitations can be revoked or replaced by sending a new invitation.

An email address can belong to only one account/organization. Invitations cannot transfer existing accounts or their data into another organization. There is no domain-based automatic enrollment.

## Existing data and initial administrator

Migration `007` is additive. Existing accounts are grandfathered as verified and grouped into **Existing workspace**, retaining passwords, personal data, and prior explicit matter shares. Legacy `role=admin` does **not** grant organization administration. No account is automatically promoted.

Assign the first administrator explicitly, using the email of an existing verified account:

```powershell
docker compose -p ata -f docker-compose.yml exec api python -m app.scripts.organization_admin --email head@example.com --name "Your organization"
```

This operator command is only for the first super admin in an organization; subsequent assignments use the authenticated Organization page. It cannot move accounts across organizations. Deployment operators must decide which existing accounts belong together before migrating a preexisting database that already serves unrelated institutions. This migration assumes the preexisting installation is one workspace.

## SMTP outside local development

Configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_STARTTLS=true`, `MAIL_FROM`, and `APP_URL` for your authenticated mail provider and HTTPS frontend origin. Docker's local overrides intentionally use Mailpit. Keep production database backups and provide production secrets separately. The demo account seeder runs only in development.

## Validation

The web production build, 37 backend regression tests, live API health checks, and browser checks of member/admin screens and captured verification email approval passed during implementation. Existing local data counts were preserved. Mobile registration was adapted to the new response contract and syntax-checked; native mobile runtime validation requires its Expo dependencies, which were not installed in this workspace.

Integration tests require a dedicated PostgreSQL database named with the `ata_org_test_` prefix. They refuse other database names and truncate only that isolated database's organization data.

```powershell
docker exec ata-postgres createdb -U ata ata_org_test_local
docker compose -p ata -f docker-compose.yml run --rm --no-deps -e DATABASE_URL_SYNC=postgresql+psycopg://ata:ata@postgres:5432/ata_org_test_local api alembic upgrade head
docker compose -p ata -f docker-compose.yml run --rm --no-deps -e ORG_TEST_DATABASE_URL=postgresql+asyncpg://ata:ata@postgres:5432/ata_org_test_local api python -m pytest tests/test_organization_auth.py -q
```
