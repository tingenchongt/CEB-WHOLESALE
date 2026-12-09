import { company } from "../data/site.ts";

export type QuoteWhatsappItem = {
  name: string;
  model?: string;
  quantity: number;
};

export type QuoteWhatsappInput = {
  firstName: string;
  lastName: string;
  company: string;
  email: string;
  phone: string;
  country: string;
  cityPostal: string;
  message: string;
  items: QuoteWhatsappItem[];
  pdfName?: string;
};

/** Stay under common WhatsApp link limits once the text is encoded. */
const MAX_HREF_LENGTH = 1900;

export function quoteWhatsappHref(text: string): string {
  return `https://api.whatsapp.com/send/?phone=${company.whatsappPhone}&text=${encodeURIComponent(text)}&type=phone_number&app_absent=0`;
}

export function quoteWhatsappText(input: QuoteWhatsappInput): string {
  const header = [
    "Hi CEB Wholesale, I'd like a wholesale quote. I found you on your website, cebwholesaleinc.com.",
    "",
    `Name: ${oneLine(input.firstName)} ${oneLine(input.lastName)}`.trim(),
    `Company: ${oneLine(input.company)}`,
    `Email: ${oneLine(input.email)}`,
    input.phone ? `Phone: ${oneLine(input.phone)}` : "",
    `Delivery country: ${oneLine(input.country)}`,
    input.cityPostal ? `City / postal code: ${oneLine(input.cityPostal)}` : "",
    "",
    "Products:",
  ].filter((line) => line !== "");

  const products = input.items.map((item, index) => {
    const name = oneLine(item.name) || "Product";
    const model = oneLine(item.model ?? "");
    const label = model ? `${name} (${model})` : name;
    return `${index + 1}. ${label} — Qty ${item.quantity.toLocaleString("en-US")}`;
  });

  const pdfName = oneLine(input.pdfName ?? "");
  const compose = (kept: string[], omitted: number, note: string) => {
    const lines = [...header, ...kept];
    if (omitted > 0) lines.push(`+ ${omitted.toLocaleString("en-US")} more ${omitted === 1 ? "product" : "products"} in this quote.`);
    if (note) lines.push("", "Additional requirements:", note);
    if (pdfName) lines.push("", `Quote PDF: ${pdfName}`, "Please attach that PDF in this chat.");
    return lines.join("\n");
  };

  let note = oneLine(input.message).slice(0, 500);
  let kept = products.length;
  let text = compose(products, 0, note);
  while (quoteWhatsappHref(text).length > MAX_HREF_LENGTH && (kept > 1 || note.length > 80)) {
    if (kept > 1) kept -= 1;
    else note = note.slice(0, Math.max(80, note.length - 80));
    text = compose(products.slice(0, kept), products.length - kept, note);
  }
  return text;
}

function oneLine(value: string): string {
  return value.replace(/[\u0000-\u001F]+/g, " ").replace(/\s+/g, " ").trim();
}
