import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { centsToDollars, dollarsToCents, knownTotalCents, lineTotalCents } from "./money.ts";
import { emailConfiguration } from "./quote-email.ts";
import { parseDraft } from "./quote-quotation.ts";
import type { AdminQuote } from "./quote-requests.ts";

const quote = {
  id: "quote-1",
  reference: "QR-251206-TEST01",
  submittedAt: "Dec 6, 2026",
  status: "new",
  firstName: "Ada",
  lastName: "Lovelace",
  company: "Analytical Engines",
  email: "ada@buyers.example",
  phone: "",
  country: "United States",
  cityPostal: "",
  message: "",
  internalNote: "",
  recipientEmail: "ada@buyers.example",
  quoteSubject: "Your CEB Wholesale Quote — QR-251206-TEST01",
  quoteGreeting: "Hello Ada,",
  quoteMessage: "Thank you.",
  validUntil: "",
  shippingCents: null,
  taxCents: null,
  customerTerms: "",
  items: [
    {
      id: "line-1",
      productId: "ceb-001",
      name: "Acer Laptop",
      brand: "Acer",
      model: "ANV16",
      sku: "6675842",
      upc: null,
      image: null,
      quantity: 2,
      offeredQuantity: 2,
      unitPriceCents: null,
      customerNote: "",
      excluded: false,
      suggestedPriceCents: 19999,
      priceFlag: "suggested",
      adminPriceUsd: "199.99",
      adminStock: 4,
      listed: true,
    },
  ],
} as AdminQuote;

describe("quotation money", () => {
  it("keeps decimal prices in cents", () => {
    const price = dollarsToCents("10.10");
    assert.deepEqual(price, { cents: 1010 });
    assert.equal(lineTotalCents(3, 1010), 3030);
    assert.equal(centsToDollars(3030), "30.30");
    assert.equal(knownTotalCents(3030, 0, null), 3030);
    assert.equal(dollarsToCents("", { allowEmpty: true }).cents, null);
    assert.equal(dollarsToCents("0").cents, 0);
  });

  it("requires an explicit price before sending and keeps a blank charge unconfirmed", () => {
    const draft = parseDraft(quote, {
      lines: [{ id: "line-1", offeredQuantity: "2", unitPrice: "10.10", customerNote: "", excluded: false }],
      shipping: "",
      tax: "0",
    }, true);
    assert.equal("error" in draft, false);
    if ("error" in draft) return;
    assert.equal(draft.lines[0].unitPriceCents, 1010);
    assert.equal(draft.shippingCents, null);
    assert.equal(draft.taxCents, 0);
    const missing = parseDraft(quote, {
      lines: [{ id: "line-1", offeredQuantity: "2", unitPrice: "", customerNote: "", excluded: false }],
    }, true);
    assert.equal("error" in missing, true);
  });

  it("reports missing email configuration instead of pretending to send", () => {
    const previousKey = process.env.RESEND_API_KEY;
    const previousFrom = process.env.QUOTE_FROM_EMAIL;
    delete process.env.RESEND_API_KEY;
    delete process.env.QUOTE_FROM_EMAIL;
    const config = emailConfiguration();
    assert.equal(config.ready, false);
    if (!config.ready) assert.deepEqual(config.missing.sort(), ["QUOTE_FROM_EMAIL", "RESEND_API_KEY"]);
    if (previousKey == null) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = previousKey;
    if (previousFrom == null) delete process.env.QUOTE_FROM_EMAIL;
    else process.env.QUOTE_FROM_EMAIL = previousFrom;
  });
});
