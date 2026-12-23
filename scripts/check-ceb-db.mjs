import pg from "pg";

const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";
if (!databaseUrl) {
  console.error("DATABASE_URL is not set.");
  process.exit(1);
}

const host = new URL(databaseUrl).hostname;
const pool = new pg.Pool({
  connectionString: databaseUrl,
  max: 1,
  ssl: host.endsWith(".supabase.co") || host.endsWith(".pooler.supabase.com")
    ? { rejectUnauthorized: true }
    : undefined,
});

try {
  const counts = await pool.query(`
    SELECT
      (SELECT COUNT(*)::int FROM products) AS products,
      (SELECT COUNT(*)::int FROM inventory_units) AS units,
      (SELECT COUNT(*)::int FROM inventory_unit_events) AS unit_events
  `);
  const row = counts.rows[0];
  console.log(JSON.stringify({
    host,
    products: row.products,
    units: row.units,
    unitEvents: row.unit_events,
  }));
} finally {
  await pool.end();
}
