# Supabase migration checkpoint

Prepared 2026-12-20. No production cutover has taken place.

## Backup scope

The preflight archive in the session outputs directory contains local data files,
catalog photos and schema migrations. Every archived file is checked against a
SHA-256 manifest. This is not a backup of the live hosting database. The live
database, admin uploads, orders, quotations, contacts, users and inventory edits
must be exported separately from the hosting environment before cutover.

## Required access

Connect the intended Supabase organization and project. Obtain server-side
database access and Storage credentials through protected environment settings.
Access to the current hosting environment is also required for a consistent live
database export and uploaded files. Never commit credentials or customer exports.

## Cutover gates

1. Identify the live database mode and its persistent volume. Capture all tables,
   schema migrations, constraints, counts and host-only files. Pause writes for
   the final consistent export and keep the original host and backups intact.
2. Restore into a dedicated Supabase project, including archived products and all
   business tables. Compare every row by primary key and canonical field values,
   not just table counts. Verify foreign keys, indexes and sequence positions.
3. Enable RLS and revoke public API access on internal tables, especially admins,
   sessions, inventory, supplier data and retailer sources. Continue accessing
   internal data from the authenticated website server. Validate anonymous and
   customer requests cannot retrieve private fields.
4. Upload all catalog photos to a dedicated product-photo bucket. Keep private
   uploads in a separate private bucket. Compare downloaded object bytes against
   the manifest. Retain original files and URL mappings. Update persisted gallery
   and product image references only after all objects have been verified.
5. Apply migration 011 for serial-number records. Preserve existing aggregate
   stock quantities. Do not fabricate serial numbers for uncounted stock. Serial
   receiving and stock reconciliation require a separate authenticated workflow.
6. Test admin sign-in, inventory edits, archived product restoration, quotations,
   contact forms, photos and customer privacy on staging. Verify the runtime role
   has the necessary permissions with RLS enabled.
7. Reconcile the final write-frozen source export, set the website's DATABASE_URL
   and photo configuration, deploy and verify live counts and workflows. Reopen
   writes only after validation. Retain the old database and files for recovery.

Rollback after new writes requires reconciling those writes back to the old
database before switching. Simply changing DATABASE_URL back can lose changes.

## Serial-number schema

Migration 011 adds units linked to existing products, a unique normalized serial
number, status, condition, warehouse/bin, purchase and sale references, cost and
event history. Deleting a linked product or unit with events is restricted. RLS
is enabled with no public policies. The schema does not change stock totals and
does not yet add an admin receiving screen or automatic event recording.
