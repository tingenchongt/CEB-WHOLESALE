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

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}
