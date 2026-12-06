import type { APIRoute } from "astro";
import { submitContactMessage, validateContactMessage } from "../../lib/contact-messages";

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
  const headers = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
  let body: Record<string, unknown>;
  try {
    body = await request.json() as Record<string, unknown>;
  } catch {
    return new Response(JSON.stringify({ error: "We couldn't read that message. Please try again." }), { status: 400, headers });
  }
  const checked = validateContactMessage(body);
  if (!checked.ok) return new Response(JSON.stringify({ errors: checked.errors }), { status: 400, headers });
  try {
    const saved = await submitContactMessage(checked.value);
    return new Response(JSON.stringify({ ok: true, id: saved.id, replay: saved.replay }), { status: saved.replay ? 200 : 201, headers });
  } catch (error) {
    console.error("contact message failed", error);
    return new Response(JSON.stringify({ error: "We couldn't save your message. Your details are still here. Please try again." }), { status: 500, headers });
  }
};
