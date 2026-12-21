import pg from 'pg';

if (process.argv.includes('--help')) {
  console.log('Read-only CEB database check. Run: node --env-file=.env scripts/check-ceb-db.mjs');
  process.exit(0);
}
if (!process.env.DATABASE_URL?.trim()) {
  console.error('DATABASE_URL is missing. Add the private Supabase session-pooler URL to .env or your hosting environment.');
  process.exit(1);
}

const client = new pg.Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 10000 });
try {
  await client.connect();
  await client.query('BEGIN READ ONLY');
  const { rows } = await client.query(`select
    pg_database_size(current_database())::text as database_bytes,
    (select count(*)::text from public.products) as products,
    (select count(*)::text from public.inventory_units) as serialized_units,
    (select count(*)::text from public.contact_messages) as contact_messages,
    (select count(*)::text from public.quote_requests) as quote_requests,
    (select count(*)::text from auth.users) as sign_in_accounts,
    (select count(*)::text from ceb_private.staff_access where active) as authorized_staff,
    (select count(*)::text from pg_policies where schemaname='public' and policyname='ceb_staff_read') as ceb_read_policies`);
  await client.query('ROLLBACK');
  console.log(JSON.stringify(rows[0], null, 2));
  if (rows[0].ceb_read_policies !== '3') process.exitCode = 1;
} catch {
  // Never echo the connection string, credentials or driver error metadata.
  console.error('Database check failed. Verify the project, connection URL, password, TLS certificates and CEB schema.');
  process.exitCode = 1;
} finally { await client.end().catch(() => {}); }
