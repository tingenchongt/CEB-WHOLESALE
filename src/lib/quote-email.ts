/**
 * Quotation email uses Resend's HTTPS API.
 * Required: RESEND_API_KEY and QUOTE_FROM_EMAIL (a sender verified in Resend).
 * Optional: QUOTE_FROM_NAME (defaults to CEB Wholesale Inc.).
 * Credentials stay in the server environment and are never returned to the browser.
 */

export type EmailAttachment = { filename: string; contentBase64: string };

export type QuotationEmail = {
  to: string;
  subject: string;
  text: string;
  html: string;
  attachment: EmailAttachment;
};

export function emailConfiguration(): { ready: true; from: string } | { ready: false; missing: string[] } {
  const missing: string[] = [];
  if (!process.env.RESEND_API_KEY?.trim()) missing.push("RESEND_API_KEY");
  if (!process.env.QUOTE_FROM_EMAIL?.trim()) missing.push("QUOTE_FROM_EMAIL");
  if (missing.length) return { ready: false, missing };
  const name = process.env.QUOTE_FROM_NAME?.trim() || "CEB Wholesale Inc.";
  const email = process.env.QUOTE_FROM_EMAIL!.trim();
  return { ready: true, from: `${name} <${email}>` };
}

export async function deliverQuotationEmail(
  message: QuotationEmail,
  fetchImpl: typeof fetch = fetch,
): Promise<{ accepted: true; providerId: string } | { accepted: false; uncertain: boolean; error: string }> {
  const config = emailConfiguration();
  if (!config.ready) {
    return { accepted: false, uncertain: false, error: `Email sending is not configured. Set ${config.missing.join(" and ")}.` };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    const response = await fetchImpl("https://api.resend.com/emails", {
      method: "POST",
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY!.trim()}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: config.from,
        to: [message.to],
        subject: message.subject,
        text: message.text,
        html: message.html,
        attachments: [{ filename: message.attachment.filename, content: message.attachment.contentBase64 }],
      }),
    });
    const payload = await response.json().catch(() => ({})) as { id?: string; message?: string; error?: string };
    if (response.ok && payload.id) return { accepted: true, providerId: payload.id };
    if (response.status >= 500 || response.status === 429) {
      return { accepted: false, uncertain: true, error: "The email provider did not confirm whether the quotation was accepted." };
    }
    return { accepted: false, uncertain: false, error: payload.message || payload.error || "The email provider rejected the quotation." };
  } catch {
    return { accepted: false, uncertain: true, error: "The email provider did not respond. The quotation was not marked as sent." };
  } finally {
    clearTimeout(timer);
  }
}
