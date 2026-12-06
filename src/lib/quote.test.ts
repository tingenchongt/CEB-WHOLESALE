import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { starterMessage, validateQuote } from "./quote.ts";
import { validateQuoteSubmission } from "./quote-fields.ts";

const base = {
  firstName: "Ada",
  lastName: "Lovelace",
  company: "Analytical Engines",
  email: "ada@example.co.uk",
  phoneCode: "+44",
  phone: "20 7946 0958",
  inquiryType: "general",
  productId: "",
  quantity: "",
  country: "United Kingdom",
  cityPostal: "London SW1A",
  message: "Looking for a mixed laptop assortment.",
};

describe("quote validation", () => {
  it("accepts a general inquiry from any email provider", () => {
    const result = validateQuote(base, false);
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.value.phone, "+44 20 7946 0958");
      assert.equal(result.value.quantity, null);
    }
  });

  it("requires a quantity and product for a selected item", () => {
    const missing = validateQuote({ ...base, inquiryType: "selected", message: "" }, false);
    assert.equal(missing.ok, false);
    if (!missing.ok) {
      assert.ok(missing.errors.productId);
      assert.ok(missing.errors.quantity);
    }
    const ready = validateQuote({ ...base, inquiryType: "selected", productId: "ceb-001", quantity: "12", message: "" }, true);
    assert.equal(ready.ok, true);
  });

  it("keeps product dumps out of the message starter", () => {
    assert.equal(starterMessage("Product: Acer\nUPC: 123"), "");
    assert.equal(starterMessage("Brand-name laptops for a quote."), "Brand-name laptops for a quote.");
  });

  it("rejects a blank general message and a zero quantity", () => {
    const blank = validateQuote({ ...base, message: "" }, false);
    assert.equal(blank.ok, false);
    const zero = validateQuote({ ...base, inquiryType: "selected", productId: "ceb-001", quantity: "0" }, true);
    assert.equal(zero.ok, false);
    if (!zero.ok) assert.ok(zero.errors.quantity);
  });

  it("requires products for a cart and accepts a general request without them", () => {
    const cart = validateQuoteSubmission({ ...base, inquiryType: "cart", items: [], idempotencyKey: "11111111-1111-4111-8111-111111111111" });
    assert.equal(cart.ok, false);
    const general = validateQuoteSubmission({ ...base, inquiryType: "general", items: [], idempotencyKey: "11111111-1111-4111-8111-111111111111" });
    assert.equal(general.ok, true);
    const merged = validateQuoteSubmission({
      ...base,
      inquiryType: "cart",
      idempotencyKey: "11111111-1111-4111-8111-111111111111",
      items: [{ productId: "ceb-001", quantity: 2 }, { productId: "ceb-001", quantity: 3 }],
    });
    assert.equal(merged.ok, true);
    if (merged.ok) {
      assert.equal(merged.value.items.length, 1);
      assert.equal(merged.value.items[0].quantity, 5);
    }
  });

  it("accepts a custom email domain", () => {
    const result = validateQuote({ ...base, email: "buyer@ceb-wholesale-inc.com" }, false);
    assert.equal(result.ok, true);
  });
});
