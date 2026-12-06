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

const DISCLAIMER = "Pricing, availability, shipping, and final terms are subject to confirmation.";

export function quotePdfCopy(data: QuotePdfData): string[] {
  const lines = [
    "CEB Wholesale Inc.",
    "Wholesale Quote Request",
    `Reference ${data.reference}`,
    `Date ${data.submittedAt}`,
    `${data.firstName} ${data.lastName}`,
    data.company,
    data.email,
    data.phone,
    data.country,
    data.cityPostal,
    "Item",
    "Product",
    "Model",
    "SKU / UPC",
    "Requested quantity",
  ];
  data.items.forEach((item, index) => {
    lines.push(String(index + 1), item.name, item.model ?? "", item.sku ?? "", item.upc ?? "", String(item.quantity));
  });
  const units = data.items.reduce((sum, item) => sum + item.quantity, 0);
  lines.push(
    `${data.items.length} products`,
    `${units} units`,
    data.message,
    DISCLAIMER,
    "Quote Request",
  );
  return lines.filter((line) => line.trim() !== "");
}

export async function renderQuotePdf(data: QuotePdfData): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const pageWidth = 612;
  const pageHeight = 792;
  const margin = 48;
  const blue = rgb(8 / 255, 104 / 255, 217 / 255);
  const ink = rgb(24 / 255, 36 / 255, 38 / 255);
  const muted = rgb(98 / 255, 112 / 255, 113 / 255);
  const line = rgb(217 / 255, 221 / 255, 214 / 255);
  const columns = [36, 196, 110, 120, 54];
  const tableWidth = columns.reduce((sum, width) => sum + width, 0);

  let page = pdf.addPage([pageWidth, pageHeight]);
  let y = pageHeight;

  const drawHeader = () => {
    page.drawRectangle({ x: 0, y: pageHeight - 64, width: pageWidth, height: 64, color: blue });
    page.drawText("CEB WHOLESALE INC.", { x: margin, y: pageHeight - 30, size: 11, font: bold, color: rgb(1, 1, 1) });
    page.drawText("Wholesale Quote Request", { x: margin, y: pageHeight - 48, size: 16, font: bold, color: rgb(1, 1, 1) });
    y = pageHeight - 88;
  };

  const ensure = (height: number) => {
    if (y - height >= margin) return;
    page = pdf.addPage([pageWidth, pageHeight]);
    drawHeader();
  };

  const wrap = (value: string, width: number, size: number, font: typeof regular) => {
    const words = safe(value).split(/\s+/).filter(Boolean);
    const rows: string[] = [];
    let current = "";
    for (const word of words.length ? words : [""]) {
      const next = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(next, size) <= width) current = next;
      else {
        if (current) rows.push(current);
        current = word;
      }
    }
    if (current) rows.push(current);
    return rows.length ? rows : [""];
  };

  drawHeader();
  const meta = [
    `Reference  ${safe(data.reference)}`,
    `Submitted  ${safe(data.submittedAt)}`,
    `${safe(data.firstName)} ${safe(data.lastName)}`,
    safe(data.company),
    safe(data.email),
    data.phone ? safe(data.phone) : "",
    [safe(data.cityPostal), safe(data.country)].filter(Boolean).join(", "),
  ].filter(Boolean);
  for (const row of meta) {
    ensure(16);
    page.drawText(row, { x: margin, y, size: 11, font: row.startsWith("Reference") || row.startsWith("Submitted") ? bold : regular, color: ink });
    y -= 16;
  }
  y -= 10;

  const drawTableHead = () => {
    ensure(28);
    page.drawRectangle({ x: margin, y: y - 6, width: tableWidth, height: 22, color: rgb(245 / 255, 243 / 255, 237 / 255) });
    let x = margin;
    ["Item", "Product", "Model", "SKU / UPC", "Qty"].forEach((label, index) => {
      page.drawText(label, { x: x + 4, y: y, size: 9, font: bold, color: ink });
      x += columns[index];
    });
    y -= 24;
  };

  drawTableHead();
  data.items.forEach((item, index) => {
    const identifiers = [item.sku ? `SKU ${item.sku}` : "", item.upc ? `UPC ${item.upc}` : ""].filter(Boolean).join("\n");
    const cells = [
      String(index + 1),
      safe(item.name),
      safe(item.model ?? "-"),
      identifiers || "-",
      String(item.quantity),
    ];
    const wrapped = cells.map((cell, cellIndex) => wrap(cell.replaceAll("\n", " "), columns[cellIndex] - 8, 9, regular));
    const rowHeight = Math.max(...wrapped.map((rows) => rows.length)) * 12 + 8;
    if (y - rowHeight < margin) {
      page = pdf.addPage([pageWidth, pageHeight]);
      drawHeader();
      drawTableHead();
    }
    let x = margin;
    wrapped.forEach((rows, cellIndex) => {
      rows.forEach((row, rowIndex) => {
        page.drawText(row, { x: x + 4, y: y - rowIndex * 12, size: 9, font: regular, color: ink });
      });
      x += columns[cellIndex];
    });
    y -= rowHeight;
    page.drawLine({ start: { x: margin, y: y + 4 }, end: { x: margin + tableWidth, y: y + 4 }, thickness: 0.4, color: line });
  });

  const units = data.items.reduce((sum, item) => sum + item.quantity, 0);
  y -= 8;
  ensure(32);
  page.drawText(`${data.items.length} distinct products`, { x: margin, y, size: 11, font: bold, color: ink });
  y -= 16;
  page.drawText(`${units.toLocaleString("en-US")} requested units`, { x: margin, y, size: 11, font: bold, color: ink });
  y -= 22;
  if (data.message.trim()) {
    ensure(16);
    page.drawText("Additional requirements", { x: margin, y, size: 10, font: bold, color: muted });
    y -= 14;
    for (const row of wrap(data.message, tableWidth, 10, regular)) {
      ensure(14);
      page.drawText(row, { x: margin, y, size: 10, font: regular, color: ink });
      y -= 13;
    }
    y -= 8;
  }
  for (const row of wrap(DISCLAIMER, tableWidth, 10, regular)) {
    ensure(14);
    page.drawText(row, { x: margin, y, size: 10, font: regular, color: muted });
    y -= 13;
  }

  const pages = pdf.getPages();
  pages.forEach((entry, index) => {
    entry.drawText(`Page ${index + 1} of ${pages.length}`, {
      x: pageWidth - margin - 70,
      y: 28,
      size: 9,
      font: regular,
      color: muted,
    });
    entry.drawText("Quote Request", { x: margin, y: 28, size: 9, font: regular, color: muted });
  });
  return pdf.save();
}

export type QuotationPdfLine = {
  name: string;
  model: string | null;
  offeredQuantity: number;
  unitPrice: string;
  lineTotal: string;
  note: string;
};

export type QuotationPdfData = {
  reference: string;
  preparedAt: string;
  recipient: string;
  company: string;
  greeting: string;
  message: string;
  validUntil: string;
  lines: QuotationPdfLine[];
  subtotal: string;
  shipping: string | null;
  tax: string | null;
  total: string;
  terms: string;
  unconfirmed: string[];
};

export async function renderQuotationPdf(data: QuotationPdfData): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const pageWidth = 612;
  const pageHeight = 792;
  const margin = 48;
  const blue = rgb(8 / 255, 104 / 255, 217 / 255);
  const ink = rgb(24 / 255, 36 / 255, 38 / 255);
  const muted = rgb(98 / 255, 112 / 255, 113 / 255);
  let page = pdf.addPage([pageWidth, pageHeight]);
  let y = pageHeight - 36;
  const next = (need: number) => {
    if (y >= margin + need) return;
    page = pdf.addPage([pageWidth, pageHeight]);
    y = pageHeight - margin;
  };
  const line = (text: string, size = 11, font = regular, color = ink) => {
    next(size + 6);
    page.drawText(safe(text).slice(0, 110), { x: margin, y, size, font, color });
    y -= size + 6;
  };
  page.drawRectangle({ x: 0, y: pageHeight - 64, width: pageWidth, height: 64, color: blue });
  page.drawText("CEB WHOLESALE INC.", { x: margin, y: pageHeight - 28, size: 11, font: bold, color: rgb(1, 1, 1) });
  page.drawText("Quotation", { x: margin, y: pageHeight - 48, size: 18, font: bold, color: rgb(1, 1, 1) });
  y = pageHeight - 88;
  line(`Reference ${data.reference}`, 12, bold);
  line(data.preparedAt, 10, regular, muted);
  line(data.company);
  line(data.recipient);
  y -= 8;
  line(data.greeting);
  for (const row of data.message.split(/\n+/)) line(row);
  if (data.validUntil) line(`Valid through ${data.validUntil}`);
  y -= 8;
  data.lines.forEach((item, index) => {
    line(`${index + 1}. ${item.name}`, 11, bold);
    if (item.model) line(`Model ${item.model}`, 10, regular, muted);
    line(`Offered ${item.offeredQuantity.toLocaleString("en-US")}  ·  ${item.unitPrice} each  ·  ${item.lineTotal}`, 10);
    if (item.note) line(item.note, 10, regular, muted);
  });
  y -= 8;
  line(`Subtotal ${data.subtotal}`, 12, bold);
  line(data.shipping == null ? "Shipping: to be confirmed" : `Shipping ${data.shipping}`);
  line(data.tax == null ? "Tax: to be confirmed" : `Tax ${data.tax}`);
  line(`Total of confirmed amounts ${data.total}`, 12, bold);
  for (const note of data.unconfirmed) line(note, 10, regular, muted);
  if (data.terms) {
    y -= 6;
    line("Terms", 11, bold);
    for (const row of data.terms.split(/\n+/)) line(row, 10);
  }
  line("This quotation is not an invoice and does not complete a sale.", 10, regular, muted);
  pdf.getPages().forEach((entry, index, pages) => {
    entry.drawText(`Quotation  ·  Page ${index + 1} of ${pages.length}`, { x: margin, y: 28, size: 9, font: regular, color: muted });
  });
  return pdf.save();
}

function safe(value: string): string {
  return value.replace(/[^\x20-\x7E]/g, " ").replace(/\s+/g, " ").trim();
}
