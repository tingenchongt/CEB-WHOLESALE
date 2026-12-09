import { quoteWhatsappHref } from "./quote-whatsapp.ts";

export type ContactWhatsappInput = {
  name: string;
  email: string;
  company: string;
  topicLabel: string;
  orderReference: string;
  message: string;
};

const MAX_HREF_LENGTH = 1900;

export function contactWhatsappText(input: ContactWhatsappInput): string {
  let message = keepLines(input.message);
  const build = (body: string) => {
    const lines = [
      "Hi CEB Wholesale, I found you on your website, cebwholesaleinc.com.",
      "",
    ];
    if (input.name.trim()) lines.push(`Name: ${oneLine(input.name)}`);
    if (input.email.trim()) lines.push(`Email: ${oneLine(input.email)}`);
    if (input.company.trim()) lines.push(`Company: ${oneLine(input.company)}`);
    if (input.topicLabel.trim()) lines.push(`Topic: ${oneLine(input.topicLabel)}`);
    if (input.orderReference.trim()) lines.push(`Order reference: ${oneLine(input.orderReference)}`);
    lines.push("", body);
    return lines.join("\n");
  };
  let text = build(message);
  while (quoteWhatsappHref(text).length > MAX_HREF_LENGTH && message.length > 80) {
    message = message.slice(0, Math.max(80, message.length - 80)).trimEnd();
    text = build(message);
  }
  return text;
}

function oneLine(value: string): string {
  return value.replace(/[\u0000-\u001F]+/g, " ").replace(/\s+/g, " ").trim();
}

function keepLines(value: string): string {
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]+/g, " ").trim();
}
