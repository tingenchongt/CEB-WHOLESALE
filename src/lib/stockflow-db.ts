import pg from "pg";
import type { Query } from "./db.ts";

let pool: pg.Pool | undefined;
let testQuery: Query | undefined;

function stockflowDatabaseUrl(): string {
  return process.env.STOCKFLOW_DATABASE_URL?.trim() ?? "";
}

/** A usable StockFlow link is a postgres URL with a host. Placeholders and typos stay unused. */
export function stockflowUrlUsable(value = stockflowDatabaseUrl()): boolean {
  if (!value || /\[YOUR-PASSWORD\]/i.test(value)) return false;
  try {
    const url = new URL(value);
    return (url.protocol === "postgres:" || url.protocol === "postgresql:") && Boolean(url.hostname);
  } catch {
    return false;
  }
}

function poolConfig(connectionString: string): pg.PoolConfig {
  const config: pg.PoolConfig = { connectionString, max: 5 };
  try {
    const host = new URL(connectionString).hostname;
    if (host.endsWith(".supabase.co") || host.endsWith(".pooler.supabase.com")) {
      config.ssl = { rejectUnauthorized: false };
    }
    // A local Postgres socket used for testing often accepts one client at a time.
    if (host === "127.0.0.1" || host === "localhost") config.max = 1;
  } catch {
    // Keep the connection string unchanged when it is not a URL.
  }
  return config;
}

function getPool(): pg.Pool {
  pool ??= new pg.Pool(poolConfig(stockflowDatabaseUrl()));
  return pool;
}

/** Tests point the serial page at a local StockFlow catalog fixture. */
export function setStockflowQueryForTests(query: Query | undefined): void {
  testQuery = query;
}

export function stockflowCatalogEnabled(): boolean {
  return Boolean(testQuery) || stockflowUrlUsable();
}

export const stockflowSql: Query = async (text, params = []) => {
  if (testQuery) return testQuery(text, params);
  if (!stockflowUrlUsable()) {
    throw new Error("STOCKFLOW_DATABASE_URL is not set.");
  }
  const result = await getPool().query(text, params);
  return result.rows;
};
