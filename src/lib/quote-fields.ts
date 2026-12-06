import { countries } from "../data/countries.ts";

export type QuoteErrors = Partial<Record<
  "firstName" | "lastName" | "company" | "email" | "phone" | "inquiryType" | "productId" | "quantity" | "country" | "cityPostal" | "message" | "form",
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
