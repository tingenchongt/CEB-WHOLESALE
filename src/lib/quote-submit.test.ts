import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { PDFDocument } from "pdf-lib";
import { quotePdfCopy, renderQuotePdf } from "./quote-pdf.ts";

const dir = await mkdtemp(path.join(tmpdir(), "ceb-quote-"));
process.env.DATABASE_URL = "";
process.env.PGLITE_DIR = dir;

const { submitQuoteRequest, listQuotes, getAdminQuote, countNewQuotes } = await import("./quote-requests.ts");

after(async () => {
  await rm(dir, { recursive: true, force: true });
});

const contact = {
  firstName: "Ada",
  lastName: "Lovelace",
  company: "Analytical Engines",
  email: "ada@buyers.example",
  phone: "+1 5550100142",
  country: "United States",
  cityPostal: "New York 10001",
  message: "Need both configurations.",
  inquiryType: "cart" as const,
  idempotencyKey: "22222222-2222-4222-8222-222222222222",
  items: [
    { productId: "ceb-004", quantity: 2 },
    { productId: "ceb-006", quantity: 5 },
  ],
};

describe("quote requests", () => {
  it("saves one multi-product request and treats a repeat as the same record", async () => {
    const first = await submitQuoteRequest(contact);
    assert.equal("error" in first, false);
    if ("error" in first) return;
    const again = await submitQuoteRequest(contact);
    assert.equal("error" in again, false);
    if ("error" in again) return;
    assert.equal(again.id, first.id);
    assert.equal(again.replay, true);
    assert.equal(again.reference, first.reference);
    const list = await listQuotes();
    assert.equal(list.filter((quote) => quote.id === first.id).length, 1);
    assert.equal(list.find((quote) => quote.id === first.id)?.productCount, 2);
    assert.equal(list.find((quote) => quote.id === first.id)?.unitCount, 7);
    const detail = await getAdminQuote(first.id);
    assert.ok(detail);
    assert.equal(detail?.items.length, 2);
    assert.equal(detail?.items[0].quantity, 2);
    assert.equal(detail?.items.reduce((sum, item) => sum + item.quantity, 0), 7);
    assert.notEqual(detail?.items[0].name, "");
    const pdf = await renderQuotePdf({
      reference: detail!.reference,
      submittedAt: detail!.submittedAt,
      firstName: detail!.firstName,
      lastName: detail!.lastName,
      company: detail!.company,
      email: detail!.email,
      phone: detail!.phone,
      country: detail!.country,
      cityPostal: detail!.cityPostal,
      message: detail!.message,
      items: detail!.items.map((item) => ({ name: item.name, model: item.model, sku: item.sku, upc: item.upc, quantity: item.quantity })),
    });
    const text = quotePdfCopy({
      reference: detail!.reference,
      submittedAt: detail!.submittedAt,
      firstName: detail!.firstName,
      lastName: detail!.lastName,
      company: detail!.company,
      email: detail!.email,
      phone: detail!.phone,
      country: detail!.country,
      cityPostal: detail!.cityPostal,
      message: detail!.message,
      items: detail!.items.map((item) => ({ name: item.name, model: item.model, sku: item.sku, upc: item.upc, quantity: item.quantity })),
    }).join("\n");
    assert.match(text, /Quotation Request/);
    assert.match(text, /Pending pricing/);
    assert.match(text, /Pricing to be provided by CEB Wholesale Inc/);
    assert.match(text, /\u2014/);
    assert.match(text, /not an invoice/i);
    assert.doesNotMatch(text, /\$\d|stock quantity|Purchase Order/i);
    assert.match(text, new RegExp(detail!.items[0].name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    assert.equal(Buffer.from(pdf.subarray(0, 5)).toString(), "%PDF-");
    assert.ok((await countNewQuotes()) >= 1);
  });

  it("does not save a request that includes an unknown product", async () => {
    const before = (await listQuotes()).length;
    const rejected = await submitQuoteRequest({
      ...contact,
      idempotencyKey: "33333333-3333-4333-8333-333333333333",
      items: [{ productId: "missing-product", quantity: 1 }],
    });
    assert.deepEqual(rejected, { error: "unavailable", unavailable: ["missing-product"] });
    assert.equal((await listQuotes()).length, before);
  });

  it("does not save a request for a product hidden from the public catalog", async () => {
    const before = (await listQuotes()).length;
    const rejected = await submitQuoteRequest({
      ...contact,
      idempotencyKey: "66666666-6666-4666-8666-666666666666",
      items: [{ productId: "ceb-005", quantity: 1 }],
    });
    assert.deepEqual(rejected, { error: "unavailable", unavailable: ["ceb-005"] });
    assert.equal((await listQuotes()).length, before);
  });

  it("keeps a long product table on more than one page", async () => {
    const items = Array.from({ length: 36 }, (_, index) => ({
      name: `Catalog product ${index + 1} with a long wholesale description that has to wrap inside the product column`,
      model: `MODEL-${index + 1}`,
      sku: `SKU${index + 1}`,
      upc: "195133178556",
      quantity: index + 1,
    }));
    const pdf = await renderQuotePdf({
      reference: "QR-251205-TEST01",
      submittedAt: "Dec 5, 2026",
      firstName: "Ada",
      lastName: "Lovelace",
      company: "Analytical Engines",
      email: "ada@buyers.example",
      phone: "",
      country: "United States",
      cityPostal: "New York 10001",
      message: "Long list",
      items,
    });
    const document = await PDFDocument.load(pdf);
    assert.ok(document.getPageCount() > 1);
  });

  it("saves a priced draft and refuses to pretend an email was sent", async () => {
    const saved = await submitQuoteRequest({ ...contact, idempotencyKey: "44444444-4444-4444-8444-444444444444" });
    assert.equal("error" in saved, false);
    if ("error" in saved) return;
    const detail = await getAdminQuote(saved.id);
    assert.ok(detail);
    const { saveQuoteDraft, sendQuotation } = await import("./quote-quotation.ts");
    const draft = await saveQuoteDraft(saved.id, {
      lines: detail!.items.map((item) => ({ id: item.id, offeredQuantity: String(item.quantity), unitPrice: item.id === detail!.items[0].id ? "12.50" : "", customerNote: "", excluded: item.id !== detail!.items[0].id })),
      shipping: "",
      tax: "1.25",
      message: "Priced offer",
    }, true);
    assert.equal("error" in draft, false);
    if ("error" in draft) return;
    assert.equal(draft.snapshot.lines.length, 1);
    assert.equal(draft.snapshot.lines[0].lineTotalCents, 12_50 * detail!.items[0].quantity);
    assert.equal(draft.snapshot.shippingCents, null);
    assert.equal(draft.snapshot.taxCents, 125);
    assert.equal(draft.snapshot.unconfirmed.includes("Shipping is to be confirmed."), true);
    const previousKey = process.env.RESEND_API_KEY;
    const previousFrom = process.env.QUOTE_FROM_EMAIL;
    delete process.env.RESEND_API_KEY;
    delete process.env.QUOTE_FROM_EMAIL;
    const blocked = await sendQuotation(saved.id, { idempotencyKey: "55555555-5555-4555-8555-555555555555" }, { id: "admin", email: "admin@cebwholesale.test" });
    assert.equal("error" in blocked, true);
    if (!("error" in blocked)) return;
    assert.equal(blocked.status, 503);
    const still = await getAdminQuote(saved.id);
    assert.notEqual(still?.status, "quoted");
    if (previousKey == null) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = previousKey;
    if (previousFrom == null) delete process.env.QUOTE_FROM_EMAIL;
    else process.env.QUOTE_FROM_EMAIL = previousFrom;
  });
});
