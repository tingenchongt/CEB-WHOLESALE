import { sql, withTransaction } from "./db.ts";
import { deliverQuotationEmail, emailConfiguration, type QuotationEmail } from "./quote-email.ts";
import { centsToDollars, dollarsToCents, knownTotalCents, lineTotalCents } from "./money.ts";
import { renderQuotationPdf, type QuotationPdfData } from "./quote-pdf.ts";
import { formatQuoteDate, getAdminQuote, type AdminQuote } from "./quote-requests.ts";

export type DraftLineInput = {
  id?: unknown;
  offeredQuantity?: unknown;
  unitPrice?: unknown;
  customerNote?: unknown;
  excluded?: unknown;
};

export type DraftInput = {
  lines?: unknown;
  recipientEmail?: unknown;
  subject?: unknown;
  greeting?: unknown;
  message?: unknown;
  validUntil?: unknown;
  shipping?: unknown;
  tax?: unknown;
  terms?: unknown;
  internalNote?: unknown;
};

export type QuotationLine = {
  itemId: string;
  name: string;
  model: string | null;
  sku: string | null;
  upc: string | null;
  requestedQuantity: number;
  offeredQuantity: number;
  unitPriceCents: number;
  lineTotalCents: number;
  note: string;
};

export type QuotationSnapshot = {
  reference: string;
  preparedAt: string;
  recipient: string;
  company: string;
  greeting: string;
  message: string;
  validUntil: string | null;
  shippingCents: number | null;
  taxCents: number | null;
  terms: string;
  lines: QuotationLine[];
  subtotalCents: number;
  totalKnownCents: number;
  unconfirmed: string[];
};

type ParsedDraft = {
  lines: { id: string; offeredQuantity: number; unitPriceCents: number | null; customerNote: string; excluded: boolean }[];
  recipientEmail: string;
  subject: string;
  greeting: string;
  message: string;
  validUntil: string | null;
  shippingCents: number | null;
  taxCents: number | null;
  terms: string;
  internalNote: string;
};

export function parseDraft(quote: AdminQuote, input: DraftInput, forSend: boolean): { error: string } | ParsedDraft {
  if (!Array.isArray(input.lines)) return { error: "The quotation lines could not be read." };
  const byId = new Map(quote.items.map((item) => [item.id, item]));
  const lines = [];
  for (const entry of input.lines as DraftLineInput[]) {
    const id = typeof entry.id === "string" ? entry.id : "";
    const item = byId.get(id);
    if (!item) return { error: "A quotation line does not belong to this request." };
    const excluded = entry.excluded === true || entry.excluded === "true" || entry.excluded === 1;
    const offeredText = String(entry.offeredQuantity ?? "").trim();
    const offered = /^[0-9]+$/.test(offeredText) ? Number(offeredText) : NaN;
    if (!Number.isInteger(offered) || offered < 0 || offered > 1_000_000) return { error: `Enter an offered quantity for ${item.name}.` };
    const note = typeof entry.customerNote === "string" ? entry.customerNote.trim() : "";
    if (note.length > 500) return { error: "Use 500 characters or fewer for a line note." };
    let unitPriceCents: number | null = null;
    if (!excluded) {
      const price = dollarsToCents(entry.unitPrice, { allowEmpty: !forSend });
      if ("error" in price) return { error: `${item.name}: ${price.error}` };
      unitPriceCents = price.cents;
      if (forSend && (unitPriceCents == null || offered < 1)) return { error: `Enter an offered quantity and unit price for ${item.name}, or exclude it.` };
      if (forSend && offered < item.quantity && !note) return { error: `Add a customer note explaining the lower quantity for ${item.name}.` };
    }
    lines.push({ id, offeredQuantity: excluded ? 0 : offered, unitPriceCents: excluded ? null : unitPriceCents, customerNote: note, excluded });
  }
  if (lines.length !== quote.items.length) return { error: "Every requested product must stay on the quotation." };
  const recipient = typeof input.recipientEmail === "string" ? input.recipientEmail.trim() : quote.email;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient) || recipient.length > 160) return { error: "Enter the customer's email." };
  const subject = text(input.subject, quote.quoteSubject).slice(0, 180);
  const greeting = text(input.greeting, quote.quoteGreeting).slice(0, 240);
  const message = text(input.message, quote.quoteMessage).slice(0, 4000);
  const terms = text(input.terms, quote.customerTerms).slice(0, 4000);
  const internalNote = text(input.internalNote, quote.internalNote).slice(0, 4000);
  const validUntil = text(input.validUntil, quote.validUntil);
  if (validUntil && !/^\d{4}-\d{2}-\d{2}$/.test(validUntil)) return { error: "Enter the validity date as YYYY-MM-DD, or leave it blank." };
  const shipping = dollarsToCents(input.shipping, { allowEmpty: true });
  if ("error" in shipping) return { error: `Shipping: ${shipping.error}` };
  const tax = dollarsToCents(input.tax, { allowEmpty: true });
  if ("error" in tax) return { error: `Tax: ${tax.error}` };
  const included = lines.filter((line) => !line.excluded);
  if (forSend && !included.length) return { error: "Include at least one priced item before sending." };
  return {
    lines,
    recipientEmail: recipient,
    subject: subject || `Your CEB Wholesale Quote — ${quote.reference}`,
    greeting,
    message,
    validUntil: validUntil || null,
    shippingCents: shipping.cents,
    taxCents: tax.cents,
    terms,
    internalNote,
  };
}

export async function saveQuoteDraft(id: string, input: DraftInput, forSend = false): Promise<{ error: string } | { ok: true; snapshot: QuotationSnapshot }> {
  const quote = await getAdminQuote(id);
  if (!quote) return { error: "Quote request not found." };
  const parsed = parseDraft(quote, input, forSend);
  if ("error" in parsed) return parsed;
  const snapshot = snapshotFrom(quote, parsed);
  await withTransaction(async (run) => {
    await run(
      `UPDATE quote_requests
       SET recipient_email=$2, quote_subject=$3, quote_greeting=$4, quote_message=$5, valid_until=$6,
           shipping_cents=$7, tax_cents=$8, customer_terms=$9, internal_note=$10, updated_at=$11,
           status = CASE WHEN status = 'new' THEN 'reviewing' ELSE status END
       WHERE id=$1`,
      [id, parsed.recipientEmail, parsed.subject, parsed.greeting, parsed.message, parsed.validUntil, parsed.shippingCents, parsed.taxCents, parsed.terms || null, parsed.internalNote || null, new Date().toISOString()],
    );
    for (const line of parsed.lines) {
      await run(
        `UPDATE quote_request_items
         SET offered_quantity=$2, unit_price_cents=$3, customer_note=$4, excluded=$5
         WHERE id=$1 AND request_id=$6`,
        [line.id, line.offeredQuantity, line.unitPriceCents, line.customerNote || null, line.excluded ? 1 : 0, id],
      );
    }
  });
  return { ok: true, snapshot };
}

export async function previewQuotation(id: string, input: DraftInput): Promise<{ error: string } | { ok: true; subject: string; text: string; html: string }> {
  const saved = await saveQuoteDraft(id, input, false);
  if ("error" in saved) return saved;
  const quote = await getAdminQuote(id);
  if (!quote) return { error: "Quote request not found." };
  const snapshot = snapshotFromSaved(quote);
  if (!snapshot.lines.length) return { error: "Enter a price for at least one item before previewing." };
  const email = emailBody(snapshot, quote.quoteSubject);
  return { ok: true, subject: email.subject, text: email.text, html: email.html };
}

export async function quotationPdfForDraft(id: string): Promise<{ error: string } | { pdf: Uint8Array; filename: string }> {
  const quote = await getAdminQuote(id);
  if (!quote) return { error: "Quote request not found." };
  const included = quote.items.filter((item) => !item.excluded && item.unitPriceCents != null && item.offeredQuantity > 0);
  if (!included.length) return { error: "Save at least one priced item before previewing the quotation." };
  const snapshot = snapshotFromSaved(quote);
  const pdf = await renderQuotationPdf(pdfData(snapshot, quote, "Draft"));
  return { pdf, filename: `${quote.reference}-quotation.pdf` };
}

export async function sendQuotation(
  id: string,
  input: DraftInput & { idempotencyKey?: unknown; resend?: unknown; confirmUncertain?: unknown },
  admin: { id: string; email: string },
): Promise<{ error: string; status: number; uncertain?: boolean; alreadySent?: boolean } | { ok: true; revision: number; providerId: string; alreadySent?: boolean }> {
  const config = emailConfiguration();
  if (!config.ready) {
    return { error: `Sending is unavailable until ${config.missing.join(" and ")} are set. The draft can still be saved.`, status: 503 };
  }
  const key = typeof input.idempotencyKey === "string" ? input.idempotencyKey.trim() : "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(key)) {
    return { error: "The send could not be identified. Please try again.", status: 400 };
  }
  const existing = await sql<{ id: string; status: string; revision: number; provider_id: string | null; request_id: string }>(
    "SELECT id, status, revision, provider_id, request_id FROM quote_sends WHERE idempotency_key = $1",
    [key],
  );
  const prior = existing[0];
  if (prior && prior.request_id !== id) return { error: "That send key belongs to another request.", status: 409 };
  if (prior?.status === "accepted") return { ok: true, revision: prior.revision, providerId: prior.provider_id ?? "", alreadySent: true };
  if (prior && (prior.status === "pending" || prior.status === "uncertain") && input.confirmUncertain !== true) {
    return { error: "A previous send did not finish. Confirm that the customer did not receive it before trying again.", status: 409, uncertain: true };
  }
  const accepted = await sql<{ id: string }>("SELECT id FROM quote_sends WHERE request_id = $1 AND status = 'accepted' LIMIT 1", [id]);
  if (accepted.length && input.resend !== true) {
    return { error: "This request already has a sent quotation. Use resend to create a new revision.", status: 409, alreadySent: true };
  }
  const saved = await saveQuoteDraft(id, input, true);
  if ("error" in saved) return { error: saved.error, status: 400 };
  const quote = await getAdminQuote(id);
  if (!quote) return { error: "Quote request not found.", status: 404 };
  const snapshot = snapshotFromSaved(quote);
  const revisions = await sql<{ revision: number | null }>("SELECT MAX(revision) AS revision FROM quote_sends WHERE request_id = $1", [id]);
  const revision = prior?.revision ?? Number(revisions[0]?.revision ?? 0) + 1;
  const pdf = await renderQuotationPdf(pdfData(snapshot, quote, String(revision)));
  const pdfBase64 = Buffer.from(pdf).toString("base64");
  const sendId = prior?.id ?? crypto.randomUUID();
  const now = new Date().toISOString();
  const snapshotJson = JSON.stringify(snapshot);
  if (!prior) {
    await sql(
      `INSERT INTO quote_sends (
        id, request_id, revision, idempotency_key, recipient, subject, snapshot_json, pdf_base64, total_cents,
        sender_admin_id, sender_email, status, created_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'pending',$12)`,
      [sendId, id, revision, key, snapshot.recipient, quote.quoteSubject, snapshotJson, pdfBase64, snapshot.totalKnownCents, admin.id, admin.email, now],
    );
  } else {
    await sql(
      "UPDATE quote_sends SET status = 'pending', error = NULL, subject = $2, recipient = $3, snapshot_json = $4, pdf_base64 = $5, total_cents = $6 WHERE id = $1",
      [sendId, quote.quoteSubject, snapshot.recipient, snapshotJson, pdfBase64, snapshot.totalKnownCents],
    );
  }
  const email = emailBody(snapshot, quote.quoteSubject);
  email.attachment = { filename: `${quote.reference}-quotation.pdf`, contentBase64: pdfBase64 };
  const delivered = await deliverQuotationEmail(email);
  if (!delivered.accepted) {
    await sql("UPDATE quote_sends SET status = $2, error = $3 WHERE id = $1", [sendId, delivered.uncertain ? "uncertain" : "failed", delivered.error]);
    return { error: delivered.error, status: delivered.uncertain ? 409 : 502, uncertain: delivered.uncertain };
  }
  await withTransaction(async (run) => {
    await run(
      "UPDATE quote_sends SET status = 'accepted', provider_id = $2, accepted_at = $3, error = NULL WHERE id = $1",
      [sendId, delivered.providerId, new Date().toISOString()],
    );
    await run("UPDATE quote_requests SET status = 'quoted', updated_at = $2 WHERE id = $1", [id, new Date().toISOString()]);
  });
  return { ok: true, revision: prior?.revision ?? revision, providerId: delivered.providerId };
}

export async function listQuoteSends(id: string): Promise<{ revision: number; status: string; recipient: string; createdAt: string; acceptedAt: string | null; error: string }[]> {
  const rows = await sql<{ revision: number; status: string; recipient: string; created_at: string; accepted_at: string | null; error: string | null }>(
    "SELECT revision, status, recipient, created_at, accepted_at, error FROM quote_sends WHERE request_id = $1 ORDER BY revision DESC, created_at DESC",
    [id],
  );
  return rows.map((row) => ({
    revision: row.revision,
    status: row.status,
    recipient: row.recipient,
    createdAt: formatQuoteDate(row.created_at),
    acceptedAt: row.accepted_at ? formatQuoteDate(row.accepted_at) : null,
    error: row.error ?? "",
  }));
}

export async function sentQuotationPdf(sendId: string): Promise<{ pdf: Uint8Array; filename: string } | null> {
  const rows = await sql<{ pdf_base64: string; snapshot_json: string }>("SELECT pdf_base64, snapshot_json FROM quote_sends WHERE id = $1 AND status = 'accepted'", [sendId]);
  const row = rows[0];
  if (!row) return null;
  const snapshot = JSON.parse(row.snapshot_json) as QuotationSnapshot;
  return { pdf: Buffer.from(row.pdf_base64, "base64"), filename: `${snapshot.reference}-quotation.pdf` };
}

function snapshotFrom(quote: AdminQuote, parsed: ParsedDraft): QuotationSnapshot {
  const lines: QuotationLine[] = [];
  for (const line of parsed.lines) {
    if (line.excluded || line.unitPriceCents == null || line.offeredQuantity < 1) continue;
    const item = quote.items.find((entry) => entry.id === line.id);
    if (!item) continue;
    lines.push({
      itemId: line.id,
      name: item.name,
      model: item.model,
      sku: item.sku,
      upc: item.upc,
      requestedQuantity: item.quantity,
      offeredQuantity: line.offeredQuantity,
      unitPriceCents: line.unitPriceCents,
      lineTotalCents: lineTotalCents(line.offeredQuantity, line.unitPriceCents),
      note: line.customerNote,
    });
  }
  return finishSnapshot(quote, parsed, lines);
}

function snapshotFromSaved(quote: AdminQuote): QuotationSnapshot {
  const lines = quote.items.filter((item) => !item.excluded && item.unitPriceCents != null && item.offeredQuantity > 0).map((item) => ({
    itemId: item.id,
    name: item.name,
    model: item.model,
    sku: item.sku,
    upc: item.upc,
    requestedQuantity: item.quantity,
    offeredQuantity: item.offeredQuantity,
    unitPriceCents: item.unitPriceCents!,
    lineTotalCents: lineTotalCents(item.offeredQuantity, item.unitPriceCents!),
    note: item.customerNote,
  }));
  return finishSnapshot(quote, {
    lines: [],
    recipientEmail: quote.recipientEmail,
    subject: quote.quoteSubject,
    greeting: quote.quoteGreeting,
    message: quote.quoteMessage,
    validUntil: quote.validUntil || null,
    shippingCents: quote.shippingCents,
    taxCents: quote.taxCents,
    terms: quote.customerTerms,
    internalNote: quote.internalNote,
  }, lines);
}

function finishSnapshot(quote: AdminQuote, parsed: Omit<ParsedDraft, "lines">, lines: QuotationLine[]): QuotationSnapshot {
  const subtotal = lines.reduce((sum, line) => sum + line.lineTotalCents, 0);
  const unconfirmed: string[] = [];
  if (parsed.shippingCents == null) unconfirmed.push("Shipping is to be confirmed.");
  if (parsed.taxCents == null) unconfirmed.push("Tax is to be confirmed.");
  return {
    reference: quote.reference,
    preparedAt: formatQuoteDate(new Date().toISOString()),
    recipient: parsed.recipientEmail,
    company: quote.company,
    greeting: parsed.greeting,
    message: parsed.message,
    validUntil: parsed.validUntil,
    shippingCents: parsed.shippingCents,
    taxCents: parsed.taxCents,
    terms: parsed.terms,
    lines,
    subtotalCents: subtotal,
    totalKnownCents: knownTotalCents(subtotal, parsed.shippingCents, parsed.taxCents),
    unconfirmed,
  };
}

function pdfData(snapshot: QuotationSnapshot, quote: AdminQuote, revision: string): QuotationPdfData {
  const money = (cents: number | null) => cents == null ? null : `$${centsToDollars(cents)}`;
  return {
    reference: snapshot.reference,
    revision,
    preparedAt: snapshot.preparedAt,
    validUntil: snapshot.validUntil ?? "",
    firstName: quote.firstName,
    lastName: quote.lastName,
    company: quote.company,
    email: quote.email,
    phone: quote.phone,
    country: quote.country,
    cityPostal: quote.cityPostal,
    greeting: snapshot.greeting,
    message: snapshot.message,
    terms: snapshot.terms,
    lines: snapshot.lines.map((line) => ({
      name: line.name,
      model: line.model,
      sku: line.sku,
      upc: line.upc,
      offeredQuantity: line.offeredQuantity,
      unitPrice: `$${centsToDollars(line.unitPriceCents)}`,
      lineTotal: `$${centsToDollars(line.lineTotalCents)}`,
      note: line.note,
    })),
    subtotal: `$${centsToDollars(snapshot.subtotalCents)}`,
    shipping: money(snapshot.shippingCents),
    tax: money(snapshot.taxCents),
    total: `$${centsToDollars(snapshot.totalKnownCents)}`,
    unconfirmed: snapshot.unconfirmed,
  };
}

function emailBody(snapshot: QuotationSnapshot, subject: string): QuotationEmail {
  const rows = snapshot.lines.map((line) => {
    const model = line.model ? ` (${line.model})` : "";
    const note = line.note ? ` — ${line.note}` : "";
    return `${line.name}${model}: ${line.offeredQuantity.toLocaleString("en-US")} × $${centsToDollars(line.unitPriceCents)} = $${centsToDollars(line.lineTotalCents)}${note}`;
  });
  const shipping = snapshot.shippingCents == null ? "Shipping: to be confirmed" : `Shipping: $${centsToDollars(snapshot.shippingCents)}`;
  const tax = snapshot.taxCents == null ? "Tax: to be confirmed" : `Tax: $${centsToDollars(snapshot.taxCents)}`;
  const text = [
    snapshot.greeting,
    "",
    snapshot.message,
    "",
    `Reference ${snapshot.reference}`,
    ...rows,
    "",
    `Subtotal: $${centsToDollars(snapshot.subtotalCents)}`,
    shipping,
    tax,
    `Total of confirmed amounts: $${centsToDollars(snapshot.totalKnownCents)}`,
    ...snapshot.unconfirmed,
    snapshot.validUntil ? `Valid through ${snapshot.validUntil}` : "",
    snapshot.terms,
    "",
    "This quotation is not an invoice and does not complete a sale.",
    "CEB Wholesale Inc.",
  ].filter((line) => line !== undefined).join("\n");
  const htmlRows = snapshot.lines.map((line) => `<tr><td>${escapeHtml(line.name)}${line.model ? `<br><small>${escapeHtml(line.model)}</small>` : ""}</td><td>${line.offeredQuantity.toLocaleString("en-US")}</td><td>$${centsToDollars(line.unitPriceCents)}</td><td>$${centsToDollars(line.lineTotalCents)}</td></tr>${line.note ? `<tr><td colspan="4"><small>${escapeHtml(line.note)}</small></td></tr>` : ""}`).join("");
  const html = `<div style="font-family:Arial,sans-serif;color:#182426"><div style="background:#0868d9;color:#fff;padding:16px 20px"><strong>CEB Wholesale Inc.</strong><h1 style="margin:8px 0 0;font-size:22px">Quotation</h1></div><div style="padding:20px"><p>${escapeHtml(snapshot.greeting)}</p><p>${escapeHtml(snapshot.message)}</p><p><strong>Reference ${escapeHtml(snapshot.reference)}</strong></p><table style="width:100%;border-collapse:collapse"><thead><tr><th align="left">Product</th><th align="left">Offered</th><th align="left">Unit price</th><th align="left">Line total</th></tr></thead><tbody>${htmlRows}</tbody></table><p>Subtotal $${centsToDollars(snapshot.subtotalCents)}<br>${escapeHtml(shipping)}<br>${escapeHtml(tax)}<br><strong>Total of confirmed amounts $${centsToDollars(snapshot.totalKnownCents)}</strong></p>${snapshot.unconfirmed.map((line) => `<p>${escapeHtml(line)}</p>`).join("")}${snapshot.terms ? `<p>${escapeHtml(snapshot.terms)}</p>` : ""}<p>This quotation is not an invoice and does not complete a sale.</p></div></div>`;
  return { to: snapshot.recipient, subject, text, html, attachment: { filename: "quotation.pdf", contentBase64: "" } };
}

function text(value: unknown, fallback: string): string {
  return typeof value === "string" ? value.trim() : fallback;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[character] ?? character);
}
