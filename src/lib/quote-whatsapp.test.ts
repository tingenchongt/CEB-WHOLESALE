import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { quoteWhatsappHref, quoteWhatsappText } from "./quote-whatsapp.ts";

const input = {
  firstName: "Ada",
  lastName: "Lovelace",
  company: "Analytical Engines",
  email: "ada@example.co.uk",
  phone: "+44 20 7946 0958",
  country: "United Kingdom",
  cityPostal: "London SW1A",
  message: "Need these before June.",
  items: [
    { name: "Acer Aspire 5", model: "A315", quantity: 12 },
    { name: "Logitech Mouse", model: "", quantity: 40 },
  ],
};

describe("quote WhatsApp message", () => {
  it("addresses the CEB WhatsApp number and includes the website lead line", () => {
    const text = quoteWhatsappText(input);
    const href = quoteWhatsappHref(text);
    assert.match(text, /I found you on your website, cebwholesaleinc\.com\./);
    assert.match(text, /Name: Ada Lovelace/);
    assert.match(text, /Company: Analytical Engines/);
    assert.match(text, /Email: ada@example\.co\.uk/);
    assert.match(text, /Phone: \+44 20 7946 0958/);
    assert.match(text, /Delivery country: United Kingdom/);
    assert.match(text, /1\. Acer Aspire 5 \(A315\) — Qty 12/);
    assert.match(text, /2\. Logitech Mouse — Qty 40/);
    assert.match(text, /Additional requirements:\nNeed these before June\./);
    assert.match(href, /phone=13028982408/);
    assert.ok(href.length < 1900);
    const withPdf = quoteWhatsappText({ ...input, pdfName: "QR-261209-TEST01.pdf" });
    assert.match(withPdf, /Quote PDF: QR-261209-TEST01\.pdf/);
    assert.match(withPdf, /Please attach that PDF in this chat\./);
  });

  it("keeps a long product list inside the WhatsApp link limit", () => {
    const items = Array.from({ length: 80 }, (_, index) => ({
      name: `Product ${index + 1} with a long wholesale catalog name`,
      model: `MODEL-${index + 1}-EXTRA`,
      quantity: 1000 + index,
    }));
    const text = quoteWhatsappText({ ...input, message: "x".repeat(2000), items });
    const href = quoteWhatsappHref(text);
    assert.ok(href.length <= 1900);
    assert.match(text, /1\. Product 1/);
    assert.match(text, /more products in this quote/);
    assert.match(href, /phone=13028982408/);
  });
});
