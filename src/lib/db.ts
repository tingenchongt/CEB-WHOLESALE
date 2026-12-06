import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";

export type Query = <T = Record<string, unknown>>(text: string, params?: unknown[]) => Promise<T[]>;

const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";
let pool: pg.Pool | undefined;
let local: Promise<PGlite> | undefined;
let ready: Promise<void> | undefined;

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
  if (databaseUrl !== "") {
    pool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 });
    const result = await pool.query(text, params);
    return result.rows;
  }
  const result = await (await localDatabase()).query(text, params);
  return result.rows;
};

export async function sql<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  await ensureReady();
  return query<T>(text, params);
}

async function ensureReady(): Promise<void> {
  ready ??= prepare().catch((error: unknown) => {
    ready = undefined;
    throw error;
  });
  await ready;
}

async function prepare(): Promise<void> {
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
    const statements = script
      .split(/;\s*(?:\n|$)/)
      .map((statement) => statement.trim())
      .filter((statement) => statement && !statement.startsWith("--"));
    for (const statement of statements) await query(statement);
    await query("INSERT INTO schema_migrations (id, applied_at) VALUES ($1, $2)", [file, new Date().toISOString()]);
  }
  const { seedInventory, seedAdmin } = await import("./inventory.ts");
  await seedInventory(query);
  await seedAdmin(query);
}
