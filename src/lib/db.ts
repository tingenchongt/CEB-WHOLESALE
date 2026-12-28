import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";

export type Query = <T = Record<string, unknown>>(text: string, params?: unknown[]) => Promise<T[]>;

let pool: pg.Pool | undefined;
let local: Promise<PGlite> | undefined;
let ready: Promise<void> | undefined;

function databaseUrl(): string {
  return process.env.DATABASE_URL?.trim() ?? "";
}

function poolConfig(connectionString: string): pg.PoolConfig {
  const config: pg.PoolConfig = { connectionString, max: 5 };
  try {
    const host = new URL(connectionString).hostname;
    if (host.endsWith(".supabase.co") || host.endsWith(".pooler.supabase.com")) {
      // The pooler certificate chain is not always in the default trust store.
      // Keep the connection encrypted without failing the live admin login.
      config.ssl = { rejectUnauthorized: false };
    }
  } catch {
    // Keep the connection string unchanged when it is not a URL.
  }
  return config;
}

function getPool(): pg.Pool {
  pool ??= new pg.Pool(poolConfig(databaseUrl()));
  return pool;
}

async function localDatabase(): Promise<PGlite> {
  local ??= startLocal().catch((error: unknown) => {
    local = undefined;
    throw error;
  });
  return local;
}

async function startLocal(): Promise<PGlite> {
  const dir = process.env.PGLITE_DIR?.trim() || path.join(process.cwd(), "data", "pglite");
  return new PGlite(dir);
}

const query: Query = async (text, params = []) => {
  if (databaseUrl() !== "") {
    const result = await getPool().query(text, params);
    return result.rows;
  }
  const result = await (await localDatabase()).query(text, params);
  return result.rows;
};

let chain: Promise<unknown> = Promise.resolve();

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const run = chain.then(task, task);
  chain = run.then(() => undefined, () => undefined);
  return run;
}

export async function sql<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  await ensureReady();
  // Postgres handles queries side by side. The local database has one connection, so its queries take turns.
  if (databaseUrl() !== "") return query<T>(text, params);
  return enqueue(() => query<T>(text, params));
}

/** Run several statements on one connection. Transactions run one at a time. */
export async function withTransaction<T>(task: (run: Query) => Promise<T>): Promise<T> {
  await ensureReady();
  return enqueue(() => transaction(task));
}

async function transaction<T>(task: (run: Query) => Promise<T>): Promise<T> {
  if (databaseUrl() !== "") {
    const client = await getPool().connect();
    const run: Query = async (text, params = []) => (await client.query(text, params)).rows;
    try {
      await client.query("BEGIN");
      const result = await task(run);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }
  const db = await localDatabase();
  const run: Query = async (text, params = []) => (await db.query(text, params)).rows;
  try {
    await db.query("BEGIN");
    const result = await task(run);
    await db.query("COMMIT");
    return result;
  } catch (error) {
    await db.query("ROLLBACK").catch(() => undefined);
    throw error;
  }
}

async function ensureReady(): Promise<void> {
  ready ??= prepare().catch((error: unknown) => {
    ready = undefined;
    throw error;
  });
  await ready;
}

function unquote(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length >= 2 && ((trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith("'") && trimmed.endsWith("'")))) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

/** Fill database and admin settings from .env when the process was started without them. */
async function loadLocalEnv(): Promise<void> {
  let text = "";
  try {
    text = await readFile(path.join(process.cwd(), ".env"), "utf8");
  } catch {
    return;
  }
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    if (process.env[key]) continue;
    process.env[key] = unquote(trimmed.slice(eq + 1));
  }
}

async function prepare(): Promise<void> {
  await loadLocalEnv();
  await query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    id TEXT PRIMARY KEY,
    applied_at TEXT NOT NULL
  )`);
  const appliedRows = await query<{ id: string }>("SELECT id FROM schema_migrations");
  const applied = new Set(appliedRows.map((row) => row.id));
  const directory = path.join(process.cwd(), "migrations");
  const files = (await readdir(directory).catch(() => [])).filter((file) => file.endsWith(".sql")).sort();
  for (const file of files) {
    if (applied.has(file)) continue;
    const script = await readFile(path.join(directory, file), "utf8");
    // A function body between dollar quotes holds semicolons of its own.
    const statements = (script.match(/(?:\$(\w*)\$[\s\S]*?\$\1\$|;(?!\s*(?:\n|$))|[^;])+/g) ?? [])
      .map((statement) => statement.trim())
      .filter((statement) => statement && !statement.startsWith("--"));
    for (const statement of statements) await query(statement);
    await query("INSERT INTO schema_migrations (id, applied_at) VALUES ($1, $2)", [file, new Date().toISOString()]);
  }
  const { seedInventory, seedAdmin, applyInventorySnapshot } = await import("./inventory.ts");
  await seedAdmin(query);
  const { seedPublishedContent } = await import("./product-content.ts");
  await transaction(async (run) => {
    await seedInventory(run);
    await applyInventorySnapshot(run);
    await seedPublishedContent(run);
  });
}
