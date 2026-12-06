import { products } from "../data/site.ts";
import { sql } from "./db.ts";
import { listPublicProducts } from "./inventory.ts";
import type { QuoteValue } from "./quote-fields.ts";

export { starterMessage, validateQuote } from "./quote-fields.ts";
export type { QuoteErrors, QuoteValue } from "./quote-fields.ts";

export type QuoteSelection = {
  id: string;
  name: string;
  model: string | null;
  upc: string | null;
  sku: string | null;
  image: string;
  alt: string;
};

export async function resolveQuoteSelection(productId: string, interest: string): Promise<QuoteSelection | null> {
  if (productId) {
    const match = (await listPublicProducts()).find((item) => item.id === productId);
    if (match) {
      return {
        id: match.id,
        name: match.name,
        model: match.model,
        upc: match.upc,
        sku: match.sku,
        image: match.image,
        alt: match.model ? `${match.name} — ${match.model}` : match.name,
      };
    }
  }
  if (interest && interest !== "catalog-item") {
    const line = products.find((item) => item.slug === interest);
    if (!line) return null;
    return {
      id: line.slug,
      name: line.name,
      model: line.model || null,
      upc: null,
      sku: line.sku ?? null,
      image: line.image,
      alt: line.alt,
    };
  }
  return null;
}

export async function saveQuote(value: QuoteValue, product: QuoteSelection | null): Promise<string> {
  const id = crypto.randomUUID();
  await sql(
    `INSERT INTO quote_requests (
      id, first_name, last_name, company, email, phone, inquiry_type, product_id, product_name,
      product_model, product_upc, quantity, delivery_country, city_postal, message, created_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
    [
      id,
      value.firstName,
      value.lastName,
      value.company,
      value.email,
      value.phone || null,
      value.inquiryType,
      value.inquiryType === "selected" ? product?.id ?? null : null,
      value.inquiryType === "selected" ? product?.name ?? null : null,
      value.inquiryType === "selected" ? product?.model ?? null : null,
      value.inquiryType === "selected" ? product?.upc ?? null : null,
      value.quantity,
      value.country,
      value.cityPostal || null,
      value.message || null,
      new Date().toISOString(),
    ],
  );
  return id;
}
