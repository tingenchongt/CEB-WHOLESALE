import { company } from "../data/site.ts";

export type QuotePdfItem = {
  name: string;
  model: string | null;
  sku: string | null;
  upc: string | null;
  quantity: number;
};

export type QuotePdfData = {
  reference: string;
  submittedAt: string;
  firstName: string;
  lastName: string;
  company: string;
  email: string;
  phone: string;
  country: string;
  cityPostal: string;
  message: string;
  items: QuotePdfItem[];
};

export type QuotationPdfLine = {
  name: string;
  model: string | null;
  sku?: string | null;
  upc?: string | null;
  offeredQuantity: number;
  unitPrice: string;
  lineTotal: string;
  note: string;
};

export type QuotationPdfData = {
  reference: string;
  revision: string;
  preparedAt: string;
  validUntil: string;
  firstName: string;
  lastName: string;
  company: string;
  email: string;
  phone: string;
  country: string;
  cityPostal: string;
  greeting: string;
  message: string;
  terms: string;
  lines: QuotationPdfLine[];
  subtotal: string;
  shipping: string | null;
  tax: string | null;
  total: string;
  unconfirmed: string[];
};

const REQUEST_FOOTER = "This document records your quotation request. Pricing, availability, shipping, and final terms are subject to confirmation. This is not an invoice or order confirmation.";
const QUOTE_FOOTER = "This quotation is not an invoice or a purchase order, and it does not complete a sale.";

type Row = { description: string[]; quantity: string; unitPrice: string; amount: string };
type Fact = { label: string; value: string };

type TradeDocument = {
  title: string;
  customerLines: string[];
  facts: Fact[];
  columns: [string, string, string, string];
  rows: Row[];
  notes: string[];
  totals: Fact[] | null;
};

export function quotePdfCopy(data: QuotePdfData): string[] {
  const document = requestDocument(data);
  return [
    "CEB Wholesale Inc.",
    document.title,
    "Pending pricing",
    data.reference,
    data.submittedAt,
    ...document.customerLines,
    ...document.columns,
    ...document.rows.flatMap((row) => [...row.description, row.quantity, row.unitPrice, row.amount]),
    ...document.notes,
  ].filter((line) => line.trim() !== "");
}

export async function renderQuotePdf(data: QuotePdfData, logoBytes?: Uint8Array | null): Promise<Uint8Array> {
  return renderTradeDocument(requestDocument(data), logoBytes === undefined ? await loadLogo() : logoBytes);
}

export async function renderQuotationPdf(data: QuotationPdfData): Promise<Uint8Array> {
  return renderTradeDocument(quotationDocument(data), await loadLogo());
}

async function loadLogo(): Promise<Uint8Array | null> {
  if (typeof process === "undefined" || !process.versions?.node) return null;
  const { readFile } = await import("node:fs/promises");
  const { default: path } = await import("node:path");
  return readFile(path.join(process.cwd(), "public/images/ceb-mark.png")).catch(() => null);
}

function requestDocument(data: QuotePdfData): TradeDocument {
  const units = data.items.reduce((sum, item) => sum + item.quantity, 0);
  return {
    title: "Quotation Request",
    customerLines: customerLines(data),
    facts: [
      { label: "Reference", value: data.reference },
      { label: "Date", value: data.submittedAt },
      { label: "Status", value: "Pending pricing" },
    ],
    columns: ["Description", "Requested Quantity", "Unit Price (USD)", "Amount (USD)"],
    rows: data.items.map((item) => ({
      description: descriptionLines(item.name, item.model, item.sku, item.upc),
      quantity: item.quantity.toLocaleString("en-US"),
      unitPrice: "\u2014",
      amount: "\u2014",
    })),
    notes: [
      data.message.trim() ? `Notes: ${data.message.trim()}` : "",
      `${data.items.length} distinct ${data.items.length === 1 ? "product" : "products"}`,
      `${units.toLocaleString("en-US")} requested ${units === 1 ? "unit" : "units"}`,
      "Pricing to be provided by CEB Wholesale Inc.",
      REQUEST_FOOTER,
    ].filter(Boolean),
    totals: null,
  };
}

function quotationDocument(data: QuotationPdfData): TradeDocument {
  const facts: Fact[] = [
    { label: "Reference", value: data.reference },
    { label: "Revision", value: data.revision },
    { label: "Issue date", value: data.preparedAt },
  ];
  if (data.validUntil) facts.push({ label: "Valid through", value: data.validUntil });
  const totals: Fact[] = [{ label: "Subtotal", value: data.subtotal }];
  totals.push({ label: "Shipping", value: data.shipping ?? "To be confirmed" });
  totals.push({ label: "Tax", value: data.tax ?? "To be confirmed" });
  totals.push({ label: "Total", value: data.total });
  return {
    title: "Quotation",
    customerLines: customerLines(data),
    facts,
    columns: ["Description", "Offered Quantity", "Unit Price (USD)", "Amount (USD)"],
    rows: data.lines.map((item) => ({
      description: descriptionLines(item.name, item.model, item.sku, item.upc, item.note),
      quantity: item.offeredQuantity.toLocaleString("en-US"),
      unitPrice: item.unitPrice,
      amount: item.lineTotal,
    })),
    notes: [data.greeting, data.message, data.terms, ...data.unconfirmed, QUOTE_FOOTER].filter((line) => line.trim()),
    totals,
  };
}

function customerLines(data: { firstName: string; lastName: string; company: string; email: string; phone: string; cityPostal: string; country: string }): string[] {
  return [data.company, `${data.firstName} ${data.lastName}`.trim(), data.email, data.phone, [data.cityPostal, data.country].filter(Boolean).join(", ")].filter((line) => line.trim());
}

function descriptionLines(name: string, model: string | null | undefined, sku?: string | null, upc?: string | null, note?: string): string[] {
  const lines = [name];
  if (model) lines.push(`Model: ${model}`);
  const ids = [sku ? `SKU: ${sku}` : "", upc ? `UPC: ${upc}` : ""].filter(Boolean).join("  ");
  if (ids) lines.push(ids);
  if (note?.trim()) lines.push(note.trim());
  return lines;
}

async function renderTradeDocument(document: TradeDocument, logoBytes: Uint8Array | null): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
  const pdf = await PDFDocument.create();
  pdf.setTitle(`${document.title} ${document.facts[0]?.value ?? ""}`.trim());
  pdf.setAuthor(company.name);
  pdf.setCreator("CEB Wholesale Inc");
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const logo = logoBytes ? await pdf.embedPng(logoBytes).catch(() => null) : null;

  const pageWidth = 612;
  const pageHeight = 792;
  const margin = 36;
  const footer = 32;
  const width = pageWidth - margin * 2;
  const blue = rgb(8 / 255, 104 / 255, 217 / 255);
  const pale = rgb(237 / 255, 245 / 255, 255 / 255);
  const ink = rgb(24 / 255, 36 / 255, 38 / 255);
  const muted = rgb(90 / 255, 102 / 255, 112 / 255);
  const rule = rgb(198 / 255, 220 / 255, 246 / 255);
  const columns = [width - 78 - 92 - 88, 78, 92, 88];
  const headerHeight = 22;
  const lineHeight = 11;

  const wrap = (value: string, maxWidth: number, size: number, font: typeof regular): string[] => {
    const words = safe(value).split(" ").filter(Boolean);
    const lines: string[] = [];
    let current = "";
    for (const word of words.length ? words : [""]) {
      const next = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(next, size) <= maxWidth) current = next;
      else {
        if (current) lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
    return lines.length ? lines : [""];
  };

  const prepared = document.rows.map((row) => {
    const description = row.description.flatMap((line) => wrap(line, columns[0] - 10, 9, regular));
    return { ...row, description, height: Math.max(description.length * lineHeight + 10, 24) };
  });

  type Slice = { row: (typeof prepared)[number]; start: number; end: number; height: number };
  const slices: Slice[] = [];
  const maxBody = pageHeight - margin - footer - headerHeight - 8;
  for (const row of prepared) {
    const full = row.height;
    if (full <= maxBody) {
      slices.push({ row, start: 0, end: row.description.length, height: full });
      continue;
    }
    let start = 0;
    while (start < row.description.length) {
      const room = Math.max(1, Math.floor((maxBody - 10) / lineHeight));
      const end = Math.min(row.description.length, start + room);
      slices.push({ row, start, end, height: (end - start) * lineHeight + 10 });
      start = end;
    }
  }

  const noteLines = document.notes.flatMap((note) => wrap(note, document.totals ? width * 0.58 : width, 9, regular));
  const closingHeight = Math.max(noteLines.length * lineHeight + 8, document.totals ? document.totals.length * 16 + 8 : 0) + 18;
  const bandHeight = Math.max(document.customerLines.length, document.facts.length) * 13 + 16;
  const firstContent = pageHeight - 108 - 18 - 16 - bandHeight - 14 - headerHeight;
  const laterContent = pageHeight - margin - headerHeight;
  const firstAvailable = () => firstContent - footer;
  const laterAvailable = () => laterContent - footer;

  const pages: { slices: Slice[]; letterhead: boolean; closing: boolean }[] = [];
  let current: Slice[] = [];
  let letterhead = true;
  const limitFor = () => (pages.length === 0 ? firstAvailable() : laterAvailable());
  for (const slice of slices) {
    const used = current.reduce((sum, item) => sum + item.height, 0);
    if (current.length && used + slice.height > limitFor()) {
      pages.push({ slices: current, letterhead, closing: false });
      current = [];
      letterhead = false;
    }
    current.push(slice);
  }
  const used = current.reduce((sum, item) => sum + item.height, 0);
  if (current.length && used + closingHeight > (pages.length === 0 ? firstAvailable() : laterAvailable())) {
    pages.push({ slices: current, letterhead, closing: false });
    pages.push({ slices: [], letterhead: false, closing: true });
  } else {
    pages.push({ slices: current, letterhead, closing: true });
  }

  const drawContact = (page: ReturnType<typeof pdf.addPage>) => {
    const lines = [company.name.toUpperCase(), ...company.addressLines, `${company.phoneDisplay} (Phone)`, ...company.emails];
    let y = pageHeight - 34;
    for (const line of lines) {
      const text = safe(line);
      const size = line === lines[0] ? 9 : 8;
      const font = line === lines[0] ? bold : regular;
      page.drawText(text, { x: pageWidth - margin - font.widthOfTextAtSize(text, size), y, size, font, color: ink });
      y -= 11;
    }
  };

  pages.forEach((entry, pageIndex) => {
    const page = pdf.addPage([pageWidth, pageHeight]);
    let y = pageHeight - 28;
    if (entry.letterhead) {
      if (logo) page.drawImage(logo, { x: margin, y: pageHeight - 78, width: 92, height: 50 });
      drawContact(page);
      y = pageHeight - 108;
      page.drawText(safe(document.title), { x: margin, y, size: 22, font: bold, color: blue });
      y -= 18;
      page.drawText("CEB WHOLESALE INC", { x: margin, y, size: 11, font: bold, color: ink });
      y -= 16;
      const bandHeight = Math.max(document.customerLines.length, document.facts.length) * 13 + 16;
      page.drawRectangle({ x: margin, y: y - bandHeight, width, height: bandHeight, color: pale });
      let left = y - 16;
      for (const line of document.customerLines) {
        page.drawText(safe(line), { x: margin + 10, y: left, size: 9, font: regular, color: ink });
        left -= 13;
      }
      let right = y - 16;
      for (const fact of document.facts) {
        const label = safe(fact.label);
        const value = safe(fact.value);
        page.drawText(label, { x: margin + width - 210, y: right, size: 8, font: bold, color: muted });
        page.drawText(value, { x: margin + width - 10 - bold.widthOfTextAtSize(value, 9), y: right, size: 9, font: bold, color: ink });
        right -= 13;
      }
      y -= bandHeight + 14;
    } else {
      y = pageHeight - margin;
    }

    const drawHeading = () => {
      page.drawRectangle({ x: margin, y: y - headerHeight, width, height: headerHeight, color: blue });
      let x = margin;
      document.columns.forEach((label, index) => {
        const text = safe(label);
        const size = 8;
        const textWidth = bold.widthOfTextAtSize(text, size);
        const textX = index === 0 ? x + 6 : x + columns[index] - textWidth - 6;
        page.drawText(text, { x: textX, y: y - 14, size, font: bold, color: rgb(1, 1, 1) });
        x += columns[index];
      });
      y -= headerHeight;
    };
    drawHeading();

    for (const slice of entry.slices) {
      const lines = slice.row.description.slice(slice.start, slice.end);
      let x = margin + 6;
      lines.forEach((line, index) => {
        page.drawText(safe(line), { x, y: y - 12 - index * lineHeight, size: 9, font: index === 0 && slice.start === 0 ? bold : regular, color: ink });
      });
      if (slice.start === 0) {
        const values = [slice.row.quantity, slice.row.unitPrice, slice.row.amount];
        x = margin + columns[0];
        values.forEach((value, index) => {
          const text = safe(value);
          page.drawText(text, {
            x: x + columns[index + 1] - regular.widthOfTextAtSize(text, 9) - 6,
            y: y - 12,
            size: 9,
            font: regular,
            color: ink,
          });
          x += columns[index + 1];
        });
      }
      y -= slice.height;
      page.drawLine({ start: { x: margin, y }, end: { x: margin + width, y }, thickness: 0.6, color: rule });
    }

    if (entry.closing) {
      y -= 14;
      let noteY = y;
      for (const line of noteLines) {
        page.drawText(safe(line), { x: margin, y: noteY, size: 8, font: regular, color: muted });
        noteY -= lineHeight;
      }
      if (document.totals) {
        let totalY = y;
        for (const total of document.totals) {
          const label = safe(total.label);
          const value = safe(total.value);
          const strong = total.label === "Total";
          page.drawText(label, { x: margin + width - 180, y: totalY, size: strong ? 11 : 9, font: bold, color: ink });
          page.drawText(value, { x: margin + width - bold.widthOfTextAtSize(value, strong ? 11 : 9), y: totalY, size: strong ? 11 : 9, font: bold, color: ink });
          totalY -= strong ? 16 : 13;
        }
      }
    }

    const number = `${pageIndex + 1} / ${pages.length}`;
    page.drawText(number, { x: (pageWidth - regular.widthOfTextAtSize(number, 9)) / 2, y: 18, size: 9, font: regular, color: ink });
  });

  return pdf.save();
}

function safe(value: string): string {
  return value
    .replace(/[^\x20-\x7E\u2013\u2014]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
