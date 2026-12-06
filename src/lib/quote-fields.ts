import { countries } from "../data/countries.ts";

export type QuoteErrors = Partial<Record<
  "firstName" | "lastName" | "company" | "email" | "phone" | "inquiryType" | "productId" | "quantity" | "country" | "cityPostal" | "message" | "items" | "idempotencyKey" | "form",
  string
>>;

export type QuoteValue = {
  firstName: string;
  lastName: string;
  company: string;
  email: string;
  phone: string;
  inquiryType: "selected" | "general";
  productId: string;
  quantity: number | null;
  country: string;
  cityPostal: string;
  message: string;
};

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const countrySet = new Set<string>(countries);
const quantityPattern = /^[1-9]\d*$/;

/** Short topic lines can seed the message. Product dumps stay out of the textarea. */
export function starterMessage(inquiry: string): string {
  const text = inquiry.trim();
  if (!text || /product:|upc:|sku:|desired quantity:/i.test(text)) return "";
  return text.slice(0, 1000);
}

export function validateQuote(input: Record<string, unknown>, hasProduct: boolean): { ok: true; value: QuoteValue } | { ok: false; errors: QuoteErrors } {
  const errors: QuoteErrors = {};
  const firstName = text(input.firstName);
  const lastName = text(input.lastName);
  const company = text(input.company);
  const email = text(input.email);
  const phoneCode = text(input.phoneCode);
  const phoneNumber = text(input.phone);
  const inquiryType = text(input.inquiryType);
  const productId = text(input.productId);
  const country = text(input.country);
  const cityPostal = text(input.cityPostal);
  const message = text(input.message);
  const quantityText = text(input.quantity);
  const selected = inquiryType === "selected";

  if (firstName.length > 80) errors.firstName = "Use 80 characters or fewer.";
  else if (!firstName) errors.firstName = "Enter your first name.";
  if (lastName.length > 80) errors.lastName = "Use 80 characters or fewer.";
  else if (!lastName) errors.lastName = "Enter your last name.";
  if (company.length > 160) errors.company = "Use 160 characters or fewer.";
  else if (!company) errors.company = "Enter your company name.";
  if (!email) errors.email = "Enter your business email.";
  else if (email.length > 160 || !emailPattern.test(email)) errors.email = "Enter a valid email address.";
  if (phoneNumber && !/^[0-9\s().-]{6,20}$/.test(phoneNumber)) errors.phone = "Enter a phone number, or leave it blank.";
  else if (phoneNumber && phoneCode && !/^\+\d{1,4}$/.test(phoneCode)) errors.phone = "Choose a country code, or leave the phone blank.";
  if (inquiryType !== "selected" && inquiryType !== "general") errors.inquiryType = "Choose an inquiry type.";
  if (selected && (!hasProduct || !productId)) errors.productId = "Choose a product from the catalog, or switch to general sourcing.";
  if (quantityText && !quantityPattern.test(quantityText)) errors.quantity = selected ? "Enter a quantity of at least 1." : "Enter a whole number of at least 1, or leave it blank.";
  else if (selected && !quantityPattern.test(quantityText)) errors.quantity = "Enter a quantity of at least 1.";
  if (!country) errors.country = "Choose a delivery country.";
  else if (!countrySet.has(country)) errors.country = "Choose a delivery country from the list.";
  if (cityPostal.length > 80) errors.cityPostal = "Use 80 characters or fewer.";
  if (inquiryType === "general" && !message) errors.message = "Tell us what you need to source.";
  else if (message.length > 2000) errors.message = "Use 2,000 characters or fewer.";
  if (Object.keys(errors).length) return { ok: false, errors };

  return {
    ok: true,
    value: {
      firstName,
      lastName,
      company,
      email,
      phone: phoneNumber ? `${phoneCode || "+1"} ${phoneNumber}`.trim() : "",
      inquiryType,
      productId: selected ? productId : "",
      quantity: quantityText ? Number(quantityText) : null,
      country,
      cityPostal,
      message,
    },
  };
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export const MAX_QUOTE_LINES = 80;
export const MAX_QUOTE_QUANTITY = 1_000_000;

export type QuoteItemValue = { productId: string; quantity: number };

export type QuoteSubmission = {
  firstName: string;
  lastName: string;
  company: string;
  email: string;
  phone: string;
  inquiryType: "cart" | "general";
  country: string;
  cityPostal: string;
  message: string;
  items: QuoteItemValue[];
  idempotencyKey: string;
};

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function validateQuoteSubmission(input: Record<string, unknown>): { ok: true; value: QuoteSubmission } | { ok: false; errors: QuoteErrors } {
  const errors: QuoteErrors = {};
  const contact = validateQuote({ ...input, inquiryType: "general", message: "Contact check", productId: "", quantity: "" }, false);
  const contactErrors = contact.ok ? {} : contact.errors;
  for (const key of ["firstName", "lastName", "company", "email", "phone", "country", "cityPostal"] as const) {
    if (contactErrors[key]) errors[key] = contactErrors[key];
  }
  const rawType = text(input.inquiryType);
  const inquiryType = rawType === "selected" || rawType === "cart" ? "cart" : rawType === "general" ? "general" : "";
  if (!inquiryType) errors.inquiryType = "Choose an inquiry type.";
  const message = text(input.message);
  if (message.length > 2000) errors.message = "Use 2,000 characters or fewer.";
  else if (inquiryType === "general" && !message) errors.message = "Tell us what you need to source.";
  const idempotencyKey = text(input.idempotencyKey);
  if (!uuidPattern.test(idempotencyKey)) errors.idempotencyKey = "The request could not be identified. Please try again.";

  const items = normalizeItems(input.items);
  if (items === "invalid") errors.items = "Check the products and quantities in your quote list.";
  else if (items === "too-many") errors.items = `A quote request can include up to ${MAX_QUOTE_LINES} products.`;
  else if (inquiryType === "cart" && items.length === 0) errors.items = "Add at least one product before submitting.";
  if (!contact.ok || items === "invalid" || items === "too-many" || !inquiryType || Object.keys(errors).length) return { ok: false, errors };

  return {
    ok: true,
    value: {
      firstName: contact.value.firstName,
      lastName: contact.value.lastName,
      company: contact.value.company,
      email: contact.value.email,
      phone: contact.value.phone,
      inquiryType,
      country: contact.value.country,
      cityPostal: contact.value.cityPostal,
      message,
      items,
      idempotencyKey,
    },
  };
}

function normalizeItems(value: unknown): QuoteItemValue[] | "invalid" | "too-many" {
  if (value == null) return [];
  if (!Array.isArray(value)) return "invalid";
  if (value.length > MAX_QUOTE_LINES) return "too-many";
  const merged = new Map<string, number>();
  for (const entry of value) {
    if (!entry || typeof entry !== "object") return "invalid";
    const productId = "productId" in entry && typeof entry.productId === "string" ? entry.productId.trim() : "";
    const quantityText = "quantity" in entry ? String(entry.quantity ?? "").trim() : "";
    if (!productId || productId.length > 80 || !/^[1-9]\d*$/.test(quantityText)) return "invalid";
    const quantity = Number(quantityText);
    if (quantity > MAX_QUOTE_QUANTITY) return "invalid";
    merged.set(productId, Math.min(MAX_QUOTE_QUANTITY, (merged.get(productId) ?? 0) + quantity));
  }
  if (merged.size > MAX_QUOTE_LINES) return "too-many";
  return [...merged].map(([productId, quantity]) => ({ productId, quantity }));
}
