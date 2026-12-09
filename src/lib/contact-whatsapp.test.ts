import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { contactWhatsappText } from "./contact-whatsapp.ts";
import { quoteWhatsappHref } from "./quote-whatsapp.ts";

describe("contact WhatsApp message", () => {
  it("includes the website lead line and the form details", () => {
    const text = contactWhatsappText({
      name: "Avery Sample",
      email: "avery@example.test",
      company: "Northwind",
      topicLabel: "Existing order support",
      orderReference: "PO-100",
      message: "Please check this order.",
    });
    const href = quoteWhatsappHref(text);
    assert.match(text, /I found you on your website, cebwholesaleinc\.com\./);
    assert.match(text, /Name: Avery Sample/);
    assert.match(text, /Email: avery@example\.test/);
    assert.match(text, /Company: Northwind/);
    assert.match(text, /Topic: Existing order support/);
    assert.match(text, /Order reference: PO-100/);
    assert.match(text, /Please check this order\./);
    assert.match(href, /phone=13028982408/);
  });

  it("keeps a long message inside the WhatsApp link limit", () => {
    const href = quoteWhatsappHref(contactWhatsappText({
      name: "Avery Sample",
      email: "avery@example.test",
      company: "",
      topicLabel: "General question",
      orderReference: "",
      message: "x".repeat(4000),
    }));
    assert.ok(href.length <= 1900);
    assert.match(href, /phone=13028982408/);
  });
});
