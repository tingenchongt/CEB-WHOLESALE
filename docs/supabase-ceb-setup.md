# CEB website and StockFlow: shared free Supabase project

Project: `ceb-wholesale` (`onwhazbkijcrojdldhqf`), US East / N. Virginia.
Dashboard: https://supabase.com/dashboard/project/onwhazbkijcrojdldhqf
Plan verified free on December 21, 2026. No paid project, branch, add-on or plan upgrade was created.

## Completed database setup

The existing project has 667 product records, product content, website messages,
quote requests and quote lines, serialized units and unit events. It used about
14 MB before this integration. No real serials have been imported.

The CEB-specific integration adds a private staff allowlist, staff-only reads of
products and serialized inventory, and an atomic `ceb_receive_unit` RPC. Receipt
UUIDs are durable and safe to retry. Duplicate serials are rejected after trimming
and case normalization, while the original serial text and leading zeros are retained.
An authenticated user's confirmed email must match an active staff entry. Signup
and editable user metadata cannot grant access. Customer inquiries, website admin
credentials and sessions remain inaccessible to the app's client role.

The authorized first administrator's email was configured privately in the
database. Creating the actual Supabase Auth account and choosing its password
remain user steps. The existing website admin login is a separate authentication
system; its password does not automatically sign into the iOS app.

## Connect the website on Render

1. Open the existing CEB project in Supabase, select **Connect**, and copy the
   **Session pooler** PostgreSQL connection string. Use its exact hostname and
   port; the session pooler supports IPv4. Supply the database password privately
   and URL-encode special characters in the password. Do not reset an existing
   database password without checking its other consumers.
2. In the existing CEB Render web service, set the server environment variable
   `DATABASE_URL` to that connection string. Require verified TLS, for example
   the connection parameter `sslmode=verify-full`, using the project's CA certificate
   if required. Do not disable certificate validation.
3. Set `COOKIE_SECURE=true`, `SITE_URL=https://cebwholesaleinc.com`, and first-admin
   `ADMIN_EMAIL` / `ADMIN_PASSWORD` privately. First-admin seeding runs only when
   the website's `admins` table is empty. The password must be at least 12 characters.
4. Before switching from an existing local/other database, back it up and reconcile
   its inquiries, quotes, accounts and inventory. The Supabase copies currently
   have no website administrator, inquiry or quote records. An empty copy does not
   prove there is no data on the current host. Do not discard that host's database.
5. Redeploy the server and verify one contact message, one quote request and an
   admin sign-in. Check the new record in the same Supabase project's Table Editor.
   The Astro site requires its Node server for `/api/` and admin routes; static-only
   hosting will not run those routes.

This setup does not confirm that the live Render deployment already uses Supabase.
Render environment access and an end-to-end form submission are still required.

For local verification, supply `DATABASE_URL` in a private `.env` and run:

```sh
node --env-file=.env scripts/check-ceb-db.mjs
```

This check only reads aggregate counts. Do not put the connection string or any
secret/service-role key in browser code, Git, screenshots or chat messages.

## Connect StockFlow

Use the `setup/ceb-supabase-free` branch in the StockFlow repository. Its dedicated
**Open CEB inventory** button uses this CEB project and its publishable client key.
The existing generic cloud workspace and staging configuration stay separate.
Do not apply StockFlow's `backend/001_inventory.sql` or `002_workspace_access.sql`
to CEB: both expect a different `public.products` shape.

1. Build the review branch in Xcode. Open **Home → Open CEB inventory**.
2. Choose **Create sign-in account** with the authorized administrator email and
   a new private password of at least 12 characters. Confirm the verification email,
   then sign in. Email/password signup and email confirmation must be enabled in
   this project's Auth settings. Those settings have not been changed by this setup.
3. Search the CEB catalog, open a product and receive one known test unit after
   reviewing its serial. Check the same product ID, serial and actor event in Supabase.
4. Repeat on a second device. Pull to refresh to see committed records. This first
   CEB integration does not subscribe to Realtime or continuously poll the database.

The app loads pages of 50 products/units and supports exact serial lookup. It does
not download the full serial inventory. Unknown network outcomes retain the receipt
UUID in Keychain; retrying cannot double receive. Definitive server rejections allow
the input to be corrected. No CSV import, shipment/status editing or automatic quantity
reconciliation is included in this first setup.

Receiving records serials and audit events without changing `products.stock_qty`.
Reconcile opening inventory and choose the authoritative stock workflow before
driving website quantities from serial counts. Existing catalog snapshots still
control website visibility; new serials do not automatically publish a product.

## Access administration

Only a trusted Supabase administrator should run these examples in SQL Editor.
Replace the example email; never authorize customers as staff.

```sql
insert into ceb_private.staff_access(email,role)
values ('warehouse@example.invalid','operator');

-- Read-only staff:
update ceb_private.staff_access set role='viewer'
where email='warehouse@example.invalid';

-- Revoke access on subsequent database requests:
update ceb_private.staff_access set active=false
where email='warehouse@example.invalid';
```

The schema is intentionally specific to CEB, not a general multi-company workspace.
Do not add unrelated organizations to this project or share CEB staff authorization.

## Free-plan operation and backups

Current published free allowances include a 500 MB database, 1 GB file storage and
5 GB monthly egress. Free projects may pause after a week of inactivity and do not
include automatic database backups. Monitor database size, traffic and Auth usage
in the dashboard. A 100,000-record capacity/latency test has not been performed.
Keep product images on their current hosting during this first setup.

Create regular private application backups with a trusted PostgreSQL backup client.
Include both `public` and `ceb_private`; the latter contains staff authorization and
receipt idempotency records. A dump of application schemas alone does not include
Supabase Auth identities or uploaded Storage objects. Preserve/export those separately
and rehearse restore before relying on the backup. Never commit database exports to
this public website repository. No automatic backup schedule was installed.

Official references:
- https://supabase.com/pricing
- https://supabase.com/docs/guides/database/connecting-to-postgres
- https://supabase.com/docs/guides/platform/backups
- https://supabase.com/docs/guides/database/postgres/row-level-security

## Schema and verification

`backend/ceb_serial_schema.sql` documents the serial baseline already present in CEB.
`backend/ceb_stockflow_access.sql` is the reviewed one-time access setup. It was
applied through Supabase migration history, separately from the website's simple
`migrations/` runner. Do not rerun it against the existing project.

`backend/ceb_access_checks.sql` passed on the CEB database with fictional fixtures
rolled back: authorized reads, unauthorized/anonymous denial, metadata escalation
denial, viewer write denial, immediate revocation, receiving, leading-zero preservation,
duplicate rejection, retry deduplication, changed-payload rejection, product foreign
keys, direct write denial and actor audit attribution.

The Supabase security advisor reported informational deny-by-default tables with
RLS and no policies; those website-only/private tables intentionally have no client
access. Authenticated end-to-end device testing and the live website connection are
pending. Xcode is unavailable in the Linux editing environment; GitHub macOS CI is
used for the app build and simulator checks.
