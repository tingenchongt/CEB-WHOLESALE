import { sql } from "./db.ts";
import { CONTACT_STATUSES, CONTACT_TOPICS, type ContactInput, type ContactStatus, type ContactTopic } from "./contact-fields.ts";

export { CONTACT_STATUSES, CONTACT_TOPICS, validateContactMessage } from "./contact-fields.ts";
export type { ContactInput, ContactStatus, ContactTopic } from "./contact-fields.ts";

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
