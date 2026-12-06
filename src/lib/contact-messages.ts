import { sql } from "./db.ts";

export const CONTACT_TOPICS = [
  { id: "general", label: "General question" },
  { id: "partnership", label: "Business partnership" },
  { id: "supplier", label: "Supplier inquiry" },
  { id: "order", label: "Existing order support" },
  { id: "other", label: "Other" },
] as const;

export const CONTACT_STATUSES = ["new", "read", "replied"] as const;
export type ContactTopic = (typeof CONTACT_TOPICS)[number]["id"];
export type ContactStatus = (typeof CONTACT_STATUSES)[number];

export type ContactInput = {
  name: string;
  email: string;
  company: string;
  topic: string;
  orderReference: string;
  message: string;
  idempotencyKey: string;
};

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function validateContactMessage(input: Record<string, unknown>): { ok: true; value: ContactInput } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const name = text(input.name);
  const email = text(input.email);
  const company = text(input.company);
  const topic = text(input.topic);
  const orderReference = text(input.orderReference);
  const message = text(input.message);
  const idempotencyKey = text(input.idempotencyKey);
  if (!name) errors.name = "Enter your name.";
  else if (name.length > 120) errors.name = "Use 120 characters or fewer.";
  if (!email) errors.email = "Enter your email.";
  else if (email.length > 160 || !emailPattern.test(email)) errors.email = "Enter a valid email address.";
  if (company.length > 160) errors.company = "Use 160 characters or fewer.";
  if (!CONTACT_TOPICS.some((item) => item.id === topic)) errors.topic = "Choose a topic.";
  if (orderReference.length > 80) errors.orderReference = "Use 80 characters or fewer.";
  if (!message) errors.message = "Enter a message.";
  else if (message.length > 4000) errors.message = "Use 4,000 characters or fewer.";
  if (!uuidPattern.test(idempotencyKey)) errors.form = "The message could not be identified. Please try again.";
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { name, email, company, topic, orderReference: topic === "order" ? orderReference : "", message, idempotencyKey } };
}

export async function submitContactMessage(value: ContactInput): Promise<{ id: string; replay: boolean }> {
  const existing = await sql<{ id: string }>("SELECT id FROM contact_messages WHERE idempotency_key = $1", [value.idempotencyKey]);
  if (existing[0]) return { id: existing[0].id, replay: true };
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  try {
    await sql(
      `INSERT INTO contact_messages (
        id, name, email, company, topic, order_reference, message, status, idempotency_key, created_at, updated_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,'new',$8,$9,$9)`,
      [id, value.name, value.email, value.company || null, value.topic, value.orderReference || null, value.message, value.idempotencyKey, now],
    );
  } catch (error) {
    const replay = await sql<{ id: string }>("SELECT id FROM contact_messages WHERE idempotency_key = $1", [value.idempotencyKey]);
    if (replay[0]) return { id: replay[0].id, replay: true };
    throw error;
  }
  return { id, replay: false };
}

export type ContactMessage = {
  id: string;
  name: string;
  email: string;
  company: string;
  topic: ContactTopic;
  orderReference: string;
  message: string;
  status: ContactStatus;
  createdAt: string;
};

export async function listContactMessages(status = ""): Promise<ContactMessage[]> {
  const params: unknown[] = [];
  let where = "";
  if (CONTACT_STATUSES.includes(status as ContactStatus)) {
    params.push(status);
    where = "WHERE status = $1";
  }
  const rows = await sql<{
    id: string; name: string; email: string; company: string | null; topic: string; order_reference: string | null; message: string; status: string; created_at: string;
  }>(`SELECT id, name, email, company, topic, order_reference, message, status, created_at FROM contact_messages ${where} ORDER BY created_at DESC`, params);
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    email: row.email,
    company: row.company ?? "",
    topic: CONTACT_TOPICS.some((item) => item.id === row.topic) ? row.topic as ContactTopic : "other",
    orderReference: row.order_reference ?? "",
    message: row.message,
    status: CONTACT_STATUSES.includes(row.status as ContactStatus) ? row.status as ContactStatus : "new",
    createdAt: row.created_at,
  }));
}

export async function updateContactMessageStatus(id: string, status: string): Promise<{ error: string } | { ok: true }> {
  if (!CONTACT_STATUSES.includes(status as ContactStatus)) return { error: "Choose a valid status." };
  const current = await sql<{ id: string }>("SELECT id FROM contact_messages WHERE id = $1", [id]);
  if (!current[0]) return { error: "Message not found." };
  await sql("UPDATE contact_messages SET status = $2, updated_at = $3 WHERE id = $1", [id, status, new Date().toISOString()]);
  return { ok: true };
}

export async function countNewMessages(): Promise<number> {
  const rows = await sql<{ count: number | string }>("SELECT COUNT(*) AS count FROM contact_messages WHERE status = 'new'");
  return Number(rows[0]?.count ?? 0);
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}
