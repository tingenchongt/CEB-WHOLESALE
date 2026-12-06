import { randomBytes, scrypt, timingSafeEqual, createHash } from "node:crypto";
import { promisify } from "node:util";
import type { AstroCookies } from "astro";
import { sql } from "./db.ts";

const scryptAsync = promisify(scrypt);
const SESSION_COOKIE = "ceb_session";
const CSRF_COOKIE = "ceb_csrf";
const SESSION_HOURS = 12;
const MAX_FAILURES = 8;
const WINDOW_MS = 15 * 60 * 1000;

export type AdminSession = {
  id: string;
  email: string;
  role: string;
  csrf: string;
  sessionId: string;
};

let dummyHash: Promise<string> | undefined;

function cookieSecure(): boolean {
  return process.env.COOKIE_SECURE === "true";
}

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function randomToken(): string {
  return randomBytes(32).toString("base64url");
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = (await scryptAsync(password, salt, 32)) as Buffer;
  return `scrypt$${salt.toString("base64url")}$${key.toString("base64url")}`;
}

async function dummyPasswordHash(): Promise<string> {
  dummyHash ??= hashPassword(randomToken());
  return dummyHash;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, salt, key] = stored.split("$");
  if (scheme !== "scrypt" || !salt || !key) return false;
  const actual = (await scryptAsync(password, Buffer.from(salt, "base64url"), 32)) as Buffer;
  const expected = Buffer.from(key, "base64url");
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}

function cookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    secure: cookieSecure(),
    sameSite: "lax" as const,
    path: "/",
    maxAge,
  };
}

export function setCsrfCookie(cookies: AstroCookies, token: string): void {
  cookies.set(CSRF_COOKIE, token, cookieOptions(60 * 30));
}

export function readCsrfCookie(cookies: AstroCookies): string {
  return cookies.get(CSRF_COOKIE)?.value ?? "";
}

export function tokensMatch(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  if (a.length === 0 || a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export async function loginBlocked(email: string, ip: string): Promise<boolean> {
  const since = new Date(Date.now() - WINDOW_MS).toISOString();
  const rows = await sql<{ count: number | string }>(
    `SELECT COUNT(*) AS count FROM login_attempts
     WHERE success = 0 AND created_at >= $1 AND (ip = $2 OR email = $3)`,
    [since, ip, email],
  );
  return Number(rows[0]?.count ?? 0) >= MAX_FAILURES;
}

async function recordAttempt(email: string, ip: string, success: boolean): Promise<void> {
  await sql(
    "INSERT INTO login_attempts (id, email, ip, success, created_at) VALUES ($1, $2, $3, $4, $5)",
    [crypto.randomUUID(), email, ip, success ? 1 : 0, new Date().toISOString()],
  );
}

export async function authenticate(
  email: string,
  password: string,
  ip: string,
): Promise<{ status: "ok"; admin: AdminSession } | { status: "invalid" } | { status: "blocked" }> {
  const normalized = email.trim().toLowerCase();
  if (await loginBlocked(normalized, ip)) {
    await verifyPassword(password, await dummyPasswordHash());
    return { status: "blocked" };
  }
  const rows = await sql<{ id: string; email: string; password_hash: string; role: string }>(
    "SELECT id, email, password_hash, role FROM admins WHERE email = $1",
    [normalized],
  );
  const admin = rows[0];
  const valid = await verifyPassword(password, admin?.password_hash ?? (await dummyPasswordHash()));
  if (!admin || !valid || admin.role !== "admin") {
    await recordAttempt(normalized, ip, false);
    return { status: "invalid" };
  }
  await recordAttempt(normalized, ip, true);
  return { status: "ok", admin: await createSession(admin) };
}

async function createSession(admin: { id: string; email: string; role: string }): Promise<AdminSession> {
  const sessionId = crypto.randomUUID();
  const token = randomToken();
  const csrf = randomToken();
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_HOURS * 60 * 60 * 1000).toISOString();
  await sql(
    `INSERT INTO sessions (id, admin_id, token_hash, csrf_token, expires_at, created_at)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [sessionId, admin.id, sha256(token), csrf, expires, now.toISOString()],
  );
  return { id: admin.id, email: admin.email, role: admin.role, csrf, sessionId: token };
}

export function writeSessionCookie(cookies: AstroCookies, token: string): void {
  cookies.set(SESSION_COOKIE, token, cookieOptions(SESSION_HOURS * 60 * 60));
  cookies.delete(CSRF_COOKIE, { path: "/" });
}

export async function readSession(cookies: AstroCookies): Promise<AdminSession | null> {
  const token = cookies.get(SESSION_COOKIE)?.value ?? "";
  if (!token) return null;
  const rows = await sql<{
    id: string;
    email: string;
    role: string;
    csrf_token: string;
    expires_at: string;
    session_id: string;
  }>(
    `SELECT sessions.id AS session_id, admins.id, admins.email, admins.role, sessions.csrf_token, sessions.expires_at
     FROM sessions JOIN admins ON admins.id = sessions.admin_id
     WHERE sessions.token_hash = $1`,
    [sha256(token)],
  );
  const row = rows[0];
  if (!row || row.expires_at <= new Date().toISOString() || row.role !== "admin") {
    if (row) await sql("DELETE FROM sessions WHERE id = $1", [row.session_id]);
    return null;
  }
  return { id: row.id, email: row.email, role: row.role, csrf: row.csrf_token, sessionId: token };
}

export async function destroySession(cookies: AstroCookies): Promise<void> {
  const token = cookies.get(SESSION_COOKIE)?.value ?? "";
  if (token) await sql("DELETE FROM sessions WHERE token_hash = $1", [sha256(token)]);
  cookies.delete(SESSION_COOKIE, { path: "/" });
}

export function clientIp(request: Request, address?: string): string {
  if (address) return address.slice(0, 80);
  return "unknown";
}

export function privateNoStore(): Headers {
  const headers = new Headers();
  headers.set("Cache-Control", "no-store");
  headers.set("X-Robots-Tag", "noindex, nofollow");
  headers.set("Content-Type", "application/json; charset=utf-8");
  headers.set("X-Content-Type-Options", "nosniff");
  return headers;
}
