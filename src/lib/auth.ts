import { randomBytes, scrypt, timingSafeEqual, createHash } from "node:crypto";
import { promisify } from "node:util";
import type { AstroCookies } from "astro";
import { sql } from "./db.ts";
import type { LoginClient } from "./login-context.ts";

const scryptAsync = promisify(scrypt);
const SESSION_COOKIE = "ceb_session";
const CSRF_COOKIE = "ceb_csrf";
const SESSION_HOURS = 12;
const MAX_FAILURES = 8;
const WINDOW_MS = 15 * 60 * 1000;

export type AdminSession = {
  id: string;
  email: string;
  name: string;
  role: string;
  csrf: string;
  sessionId: string;
};

export function adminDisplayName(email: string, stored: string | null | undefined): string {
  const name = stored?.trim();
  if (name) return name;
  return email.split("@")[0] || email;
}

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

const PENDING_PASSWORD = "pending";

function passwordIsReady(admin: { password_hash: string; password_ready?: number | string | null }): boolean {
  if (Number(admin.password_ready ?? 1) === 0) return false;
  return admin.password_hash.startsWith("scrypt$");
}

export async function invitedPasswordPending(email: string, ip: string): Promise<"register" | "signin" | "blocked"> {
  const normalized = email.trim().toLowerCase();
  if (await loginBlocked(normalized, ip)) return "blocked";
  const rows = await sql<{ password_hash: string; password_ready: number | string | null; role: string }>(
    "SELECT password_hash, password_ready, role FROM admins WHERE email = $1",
    [normalized],
  );
  const admin = rows[0];
  if (admin && admin.role === "admin" && !passwordIsReady(admin)) return "register";
  return "signin";
}

export async function authenticate(
  email: string,
  password: string,
  ip: string,
  client?: LoginClient,
): Promise<{ status: "ok"; admin: AdminSession } | { status: "invalid" } | { status: "blocked" } | { status: "register" }> {
  const normalized = email.trim().toLowerCase();
  if (await loginBlocked(normalized, ip)) {
    await verifyPassword(password, await dummyPasswordHash());
    return { status: "blocked" };
  }
  const rows = await sql<{ id: string; email: string; display_name: string | null; password_hash: string; password_ready: number | string | null; role: string }>(
    "SELECT id, email, display_name, password_hash, password_ready, role FROM admins WHERE email = $1",
    [normalized],
  );
  const admin = rows[0];
  if (admin && admin.role === "admin" && !passwordIsReady(admin)) {
    await verifyPassword(password, await dummyPasswordHash());
    return { status: "register" };
  }
  const valid = await verifyPassword(password, admin?.password_hash ?? (await dummyPasswordHash()));
  if (!admin || !valid || admin.role !== "admin") {
    await recordAttempt(normalized, ip, false);
    return { status: "invalid" };
  }
  await recordAttempt(normalized, ip, true);
  const session = await createSession(admin);
  await recordLoginEvent(admin.id, client ?? { ip, userAgent: "", device: "Unknown device", location: "Unknown" });
  return { status: "ok", admin: session };
}

async function createSession(admin: { id: string; email: string; display_name?: string | null; role: string }): Promise<AdminSession> {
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
  return { id: admin.id, email: admin.email, name: adminDisplayName(admin.email, admin.display_name), role: admin.role, csrf, sessionId: token };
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
    display_name: string | null;
    role: string;
    csrf_token: string;
    expires_at: string;
    session_id: string;
  }>(
    `SELECT sessions.id AS session_id, admins.id, admins.email, admins.display_name, admins.role, sessions.csrf_token, sessions.expires_at
     FROM sessions JOIN admins ON admins.id = sessions.admin_id
     WHERE sessions.token_hash = $1`,
    [sha256(token)],
  );
  const row = rows[0];
  if (!row || row.expires_at <= new Date().toISOString() || row.role !== "admin") {
    if (row) await sql("DELETE FROM sessions WHERE id = $1", [row.session_id]);
    return null;
  }
  return { id: row.id, email: row.email, name: adminDisplayName(row.email, row.display_name), role: row.role, csrf: row.csrf_token, sessionId: token };
}

export async function updateAdminProfile(
  adminId: string,
  input: { name?: unknown; email?: unknown; currentPassword?: unknown; role?: unknown },
): Promise<{ error: string; status: number } | { name: string; email: string; role: string }> {
  if ("role" in input && input.role != null) return { error: "You cannot change your role.", status: 403 };
  const rows = await sql<{ email: string; display_name: string | null; password_hash: string; role: string }>(
    "SELECT email, display_name, password_hash, role FROM admins WHERE id = $1",
    [adminId],
  );
  const current = rows[0];
  if (!current || current.role !== "admin") return { error: "Unauthorized", status: 401 };
  const name = typeof input.name === "string" ? input.name.trim() : adminDisplayName(current.email, current.display_name);
  if (!name || name.length > 80) return { error: "Enter a name up to 80 characters.", status: 400 };
  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : current.email;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Enter a valid email.", status: 400 };
  if (email !== current.email) {
    const password = typeof input.currentPassword === "string" ? input.currentPassword : "";
    if (!await verifyPassword(password, current.password_hash)) {
      return { error: "Enter your current password to change your email.", status: 403 };
    }
    const taken = await sql<{ id: string }>("SELECT id FROM admins WHERE email = $1 AND id <> $2", [email, adminId]);
    if (taken.length) return { error: "That email is already in use.", status: 400 };
  }
  await sql("UPDATE admins SET display_name = $2, email = $3 WHERE id = $1", [adminId, name, email]);
  return { name, email, role: current.role };
}

export async function changeAdminPassword(
  adminId: string,
  currentPassword: string,
  nextPassword: string,
): Promise<{ error: string; status: number } | { ok: true }> {
  const rows = await sql<{ password_hash: string; role: string }>("SELECT password_hash, role FROM admins WHERE id = $1", [adminId]);
  const current = rows[0];
  if (!current || current.role !== "admin") return { error: "Unauthorized", status: 401 };
  if (!await verifyPassword(currentPassword, current.password_hash)) {
    return { error: "The current password is incorrect.", status: 403 };
  }
  if (nextPassword.length < 12) return { error: "Use a new password of at least 12 characters.", status: 400 };
  if (await verifyPassword(nextPassword, current.password_hash)) {
    return { error: "Choose a password that is different from the current one.", status: 400 };
  }
  await sql("UPDATE admins SET password_hash = $2 WHERE id = $1", [adminId, await hashPassword(nextPassword)]);
  return { ok: true };
}

async function recordLoginEvent(adminId: string, client: LoginClient): Promise<void> {
  try {
    await sql(
      `INSERT INTO admin_login_events (id, admin_id, ip, user_agent, device, location, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        crypto.randomUUID(),
        adminId,
        client.ip.slice(0, 80),
        client.userAgent.slice(0, 400),
        client.device.slice(0, 80),
        client.location.slice(0, 160),
        new Date().toISOString(),
      ],
    );
  } catch {
    // A missing login record must not keep a valid admin out.
  }
}

export async function inviteAdmin(emailInput: unknown): Promise<{ error: string; status: number } | { email: string; name: string }> {
  const email = typeof emailInput === "string" ? emailInput.trim().toLowerCase() : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 120) {
    return { error: "Enter a valid email.", status: 400 };
  }
  const existing = await sql<{ id: string }>("SELECT id FROM admins WHERE email = $1", [email]);
  if (existing.length) return { error: "That email already has an account.", status: 400 };
  const name = email.split("@")[0] || email;
  await sql(
    `INSERT INTO admins (id, email, display_name, password_hash, password_ready, role, created_at)
     VALUES ($1, $2, $3, $4, 0, 'admin', $5)`,
    [crypto.randomUUID(), email, name, PENDING_PASSWORD, new Date().toISOString()],
  );
  return { email, name };
}

export async function registerInvitedAdmin(
  emailInput: string,
  password: string,
  ip: string,
  client?: LoginClient,
): Promise<{ status: "ok"; admin: AdminSession } | { status: "invalid"; error: string } | { status: "blocked" }> {
  const email = emailInput.trim().toLowerCase();
  if (await loginBlocked(email, ip)) {
    await hashPassword(password || randomToken());
    return { status: "blocked" };
  }
  if (password.length < 12) {
    return { status: "invalid", error: "Use a password of at least 12 characters." };
  }
  const rows = await sql<{ id: string; email: string; display_name: string | null; password_hash: string; password_ready: number | string | null; role: string }>(
    "SELECT id, email, display_name, password_hash, password_ready, role FROM admins WHERE email = $1",
    [email],
  );
  const admin = rows[0];
  if (!admin || admin.role !== "admin") {
    await recordAttempt(email, ip, false);
    return { status: "invalid", error: "This email cannot register." };
  }
  if (passwordIsReady(admin)) {
    await recordAttempt(email, ip, false);
    return { status: "invalid", error: "This account already has a password. Sign in instead." };
  }
  const passwordHash = await hashPassword(password);
  const updated = await sql<{ id: string }>(
    `UPDATE admins SET password_hash = $2, password_ready = 1
     WHERE id = $1 AND password_ready = 0
     RETURNING id`,
    [admin.id, passwordHash],
  );
  if (!updated.length) {
    await recordAttempt(email, ip, false);
    return { status: "invalid", error: "This account already has a password. Sign in instead." };
  }
  await recordAttempt(email, ip, true);
  const session = await createSession({ ...admin, password_hash: passwordHash });
  await recordLoginEvent(admin.id, client ?? { ip, userAgent: "", device: "Unknown device", location: "Unknown" });
  return { status: "ok", admin: session };
}

export type AdminAccountRow = {
  id: string;
  email: string;
  name: string;
  status: "invited" | "active";
  createdAt: string;
  lastLogin: { at: string; device: string; location: string } | null;
  logins: Array<{ at: string; device: string; location: string }>;
};

export async function listAdminAccounts(): Promise<AdminAccountRow[]> {
  const admins = await sql<{
    id: string;
    email: string;
    display_name: string | null;
    password_ready: number | string | null;
    created_at: string;
  }>("SELECT id, email, display_name, password_ready, created_at FROM admins WHERE role = 'admin' ORDER BY created_at, email");
  const events = await sql<{ admin_id: string; device: string; location: string; created_at: string }>(
    `SELECT admin_id, device, location, created_at
     FROM admin_login_events
     ORDER BY created_at DESC`,
  );
  const byAdmin = new Map<string, Array<{ at: string; device: string; location: string }>>();
  for (const event of events) {
    const list = byAdmin.get(event.admin_id) ?? [];
    if (list.length < 8) list.push({ at: event.created_at, device: event.device, location: event.location });
    byAdmin.set(event.admin_id, list);
  }
  return admins.map((admin) => {
    const logins = byAdmin.get(admin.id) ?? [];
    return {
      id: admin.id,
      email: admin.email,
      name: adminDisplayName(admin.email, admin.display_name),
      status: Number(admin.password_ready ?? 1) === 0 ? "invited" : "active",
      createdAt: admin.created_at,
      lastLogin: logins[0] ?? null,
      logins,
    };
  });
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
