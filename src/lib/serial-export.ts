import { crc32, deflateRawSync, inflateRawSync, inflateSync } from "node:zlib";

import type { SerialGridQuery, StockRecord } from "./stock-records.ts";

export const SERIAL_EXPORT_COLUMNS = [
  "Serial Number",
  "Status",
  "Model#",
  "UPC",
  "Brand name",
  "Cost",
  "Date/scan",
  "Scanner",
  "Vendor",
  "SKU",
] as const;

const SORT_LABELS: Record<string, string> = {
  entry: "Entry order",
  "date-desc": "Date newest",
  "date-asc": "Date oldest",
  "serial-asc": "Serial A–Z",
  "serial-desc": "Serial Z–A",
  "brand-asc": "Brand A–Z",
  "model-asc": "Model A–Z",
  "cost-desc": "Cost high–low",
  "cost-asc": "Cost low–high",
};

export type SerialExportRow = [
  string, string, string, string, string, string, string, string, string, string,
];

export type SerialExportMeta = {
  title: string;
  subtitle: string;
  filename: string;
  count: number;
};

function text(value: string | null | undefined): string {
  return value == null ? "" : value;
}

function money(cents: number | null): string {
  if (cents == null) return "";
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
}

/** Month, day, and year in New York, matching the serial grid. */
export function serialScanDate(value: string | null): string {
  if (!value) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return match ? `${Number(match[2])}/${Number(match[3])}/${match[1]}` : value;
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    month: "numeric",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

/** Keep spreadsheet apps from treating a cell as a formula. */
export function spreadsheetText(value: string): string {
  if (/^[=+\-@\t\r]/.test(value) || /^\s+[=+\-@]/.test(value)) return `'${value}`;
  return value;
}

export function serialExportRow(record: StockRecord): SerialExportRow {
  return [
    record.serialNumber,
    record.status,
    text(record.model),
    text(record.upc),
    text(record.brand),
    money(record.costCents),
    serialScanDate(record.receivedAt ?? record.createdAt),
    text(record.scanner),
    text(record.supplierReference),
    text(record.sku),
  ];
}

function sortLabel(query: SerialGridQuery): string {
  const sort = (query.sort ?? "entry").trim() || "entry";
  if (sort === "entry") return SORT_LABELS.entry;
  const dir = query.dir === "asc" ? "asc" : "desc";
  return SORT_LABELS[`${sort}-${dir}`] ?? sort;
}

function slug(value: string): string {
  const cleaned = value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return cleaned || "serials";
}

export function serialExportMeta(query: SerialGridQuery, count: number): SerialExportMeta {
  const brand = (query.brand ?? "").trim();
  const scanner = (query.scanner ?? "").trim();
  const search = (query.q ?? "").trim();
  const status = (query.status ?? "").trim();
  const view = brand ? `${brand} (${count})` : scanner ? `${scanner} (${count})` : `Grid view (${count})`;
  const details = [
    `${count} serial${count === 1 ? "" : "s"}`,
    search ? `Search: ${search}` : "",
    status ? `Status: ${status}` : "",
    `Sort: ${sortLabel(query)}`,
  ].filter(Boolean);
  const fileView = brand || scanner || "grid";
  return {
    title: `CEB Wholesale serial numbers — ${view}`,
    subtitle: details.join(" · "),
    filename: `ceb-serials-${slug(fileView)}`,
    count,
  };
}

function xml(value: string): string {
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function colLetter(index: number): string {
  return String.fromCharCode(65 + index);
}

function zipFiles(files: Array<{ name: string; data: Buffer }>): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const file of files) {
    const name = Buffer.from(file.name, "utf8");
    const compressed = deflateRawSync(file.data);
    const crc = crc32(file.data) >>> 0;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(file.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    const localFull = Buffer.concat([local, name, compressed]);
    locals.push(localFull);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(file.data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(Buffer.concat([central, name]));
    offset += localFull.length;
  }
  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

export function unzipEntries(buffer: Buffer): Map<string, Buffer> {
  const entries = new Map<string, Buffer>();
  let offset = 0;
  while (offset + 30 <= buffer.length && buffer.readUInt32LE(offset) === 0x04034b50) {
    const method = buffer.readUInt16LE(offset + 8);
    const compressed = buffer.readUInt32LE(offset + 18);
    const nameLen = buffer.readUInt16LE(offset + 26);
    const extraLen = buffer.readUInt16LE(offset + 28);
    const name = buffer.subarray(offset + 30, offset + 30 + nameLen).toString("utf8");
    const start = offset + 30 + nameLen + extraLen;
    const data = buffer.subarray(start, start + compressed);
    entries.set(name, method === 8 ? inflateRawSync(data) : Buffer.from(data));
    offset = start + compressed;
  }
  return entries;
}

function inlineCell(ref: string, value: string): string {
  return `<c r="${ref}" t="inlineStr" s="1"><is><t xml:space="preserve">${xml(spreadsheetText(value))}</t></is></c>`;
}

export function buildSerialWorkbook(rows: SerialExportRow[], meta: SerialExportMeta): Buffer {
  const header = SERIAL_EXPORT_COLUMNS.map((label, index) => inlineCell(`${colLetter(index)}1`, label)).join("");
  const body = rows.map((row, rowIndex) => {
    const cells = row.map((value, index) => inlineCell(`${colLetter(index)}${rowIndex + 2}`, value)).join("");
    return `<row r="${rowIndex + 2}">${cells}</row>`;
  }).join("");
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetPr><tabColor rgb="FF0171E2"/></sheetPr>
  <dimension ref="A1:J${Math.max(rows.length + 1, 1)}"/>
  <sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
  <sheetFormatPr defaultRowHeight="16"/>
  <cols>
    <col min="1" max="1" width="22" customWidth="1"/>
    <col min="2" max="2" width="12" customWidth="1"/>
    <col min="3" max="4" width="18" customWidth="1"/>
    <col min="5" max="5" width="16" customWidth="1"/>
    <col min="6" max="6" width="12" customWidth="1"/>
    <col min="7" max="7" width="14" customWidth="1"/>
    <col min="8" max="9" width="14" customWidth="1"/>
    <col min="10" max="10" width="16" customWidth="1"/>
  </cols>
  <sheetData>
    <row r="1">${header}</row>
    ${body}
  </sheetData>
</worksheet>`;
  const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets><sheet name="Serials" sheetId="1" r:id="rId1"/></sheets>
</workbook>`;
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="1"><numFmt numFmtId="164" formatCode="@"/></numFmts>
  <fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts>
  <fills count="1"><fill><patternFill patternType="none"/></fill></fills>
  <borders count="1"><border/></borders>
  <cellStyleXfs count="1"><xf/></cellStyleXfs>
  <cellXfs count="2">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
    <xf numFmtId="164" fontId="0" fillId="0" borderId="0" applyNumberFormat="1"/>
  </cellXfs>
</styleSheet>`;
  return zipFiles([
    { name: "[Content_Types].xml", data: Buffer.from(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`) },
    { name: "_rels/.rels", data: Buffer.from(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`) },
    { name: "xl/workbook.xml", data: Buffer.from(workbook) },
    { name: "xl/_rels/workbook.xml.rels", data: Buffer.from(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`) },
    { name: "xl/styles.xml", data: Buffer.from(styles) },
    { name: "xl/worksheets/sheet1.xml", data: Buffer.from(sheet) },
  ]);
}

function pdfSafe(value: string): string {
  return value
    .replace(/[^\x20-\x7E\u2013\u2014]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export async function renderSerialPdf(rows: SerialExportRow[], meta: SerialExportMeta): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
  const pdf = await PDFDocument.create();
  pdf.setTitle(meta.title);
  pdf.setAuthor("CEB Wholesale Inc");
  pdf.setCreator("CEB Wholesale Inc");
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const pageWidth = 792;
  const pageHeight = 612;
  const margin = 28;
  const footer = 28;
  const width = pageWidth - margin * 2;
  const ink = rgb(24 / 255, 36 / 255, 38 / 255);
  const muted = rgb(90 / 255, 102 / 255, 112 / 255);
  const blue = rgb(1 / 255, 113 / 255, 226 / 255);
  const pale = rgb(232 / 255, 242 / 255, 252 / 255);
  const rule = rgb(213 / 255, 217 / 255, 211 / 255);
  const columns = [108, 62, 78, 78, 70, 52, 58, 58, 70, 102];
  const headerHeight = 18;
  const lineHeight = 9;
  const fontSize = 7;

  const wrap = (value: string, maxWidth: number, font: typeof regular): string[] => {
    const source = pdfSafe(value);
    if (!source) return [""];
    const words = source.split(" ");
    const lines: string[] = [];
    let current = "";
    const pushChunk = (chunk: string) => {
      if (font.widthOfTextAtSize(chunk, fontSize) <= maxWidth) {
        current = current ? `${current} ${chunk}` : chunk;
        return;
      }
      if (current) {
        lines.push(current);
        current = "";
      }
      let rest = chunk;
      while (rest && font.widthOfTextAtSize(rest, fontSize) > maxWidth) {
        let cut = rest.length - 1;
        while (cut > 1 && font.widthOfTextAtSize(rest.slice(0, cut), fontSize) > maxWidth) cut -= 1;
        lines.push(rest.slice(0, cut));
        rest = rest.slice(cut);
      }
      current = rest;
    };
    for (const word of words) {
      const next = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(next, fontSize) <= maxWidth) current = next;
      else pushChunk(word);
    }
    if (current) lines.push(current);
    return lines.length ? lines : [""];
  };

  const prepared = rows.map((row) => {
    const cells = row.map((value, index) => wrap(value, columns[index]! - 6, regular));
    const height = Math.max(...cells.map((lines) => lines.length)) * lineHeight + 6;
    return { cells, height };
  });

  const pages: Array<typeof prepared> = [];
  let current: typeof prepared = [];
  let used = 0;
  const firstTop = 78;
  const laterTop = 58;
  const bodyLimit = (first: boolean) => pageHeight - (first ? firstTop : laterTop) - footer - headerHeight;
  for (const row of prepared) {
    const limit = bodyLimit(pages.length === 0);
    if (current.length && used + row.height > limit) {
      pages.push(current);
      current = [];
      used = 0;
    }
    current.push(row);
    used += row.height;
  }
  if (current.length || pages.length === 0) pages.push(current);

  pages.forEach((pageRows, pageIndex) => {
    const page = pdf.addPage([pageWidth, pageHeight]);
    const first = pageIndex === 0;
    page.drawText(pdfSafe(meta.title), { x: margin, y: pageHeight - 32, size: first ? 14 : 11, font: bold, color: ink });
    page.drawText(pdfSafe(meta.subtitle), { x: margin, y: pageHeight - (first ? 48 : 44), size: 8, font: regular, color: muted });
    let y = pageHeight - (first ? firstTop : laterTop);
    page.drawRectangle({ x: margin, y: y - headerHeight, width, height: headerHeight, color: pale });
    let x = margin;
    SERIAL_EXPORT_COLUMNS.forEach((label, index) => {
      page.drawText(label, { x: x + 3, y: y - 13, size: 7, font: bold, color: blue });
      x += columns[index]!;
    });
    y -= headerHeight;
    for (const row of pageRows) {
      y -= row.height;
      page.drawLine({ start: { x: margin, y }, end: { x: margin + width, y }, thickness: 0.4, color: rule });
      let cellX = margin;
      row.cells.forEach((lines, index) => {
        lines.forEach((line, lineIndex) => {
          page.drawText(line, { x: cellX + 3, y: y + row.height - 11 - lineIndex * lineHeight, size: fontSize, font: regular, color: ink });
        });
        cellX += columns[index]!;
      });
    }
    const label = `Page ${pageIndex + 1} of ${pages.length}`;
    page.drawText("Admin export. Serial numbers stay off the public website.", {
      x: margin, y: 14, size: 7, font: regular, color: muted,
    });
    page.drawText(label, {
      x: pageWidth - margin - regular.widthOfTextAtSize(label, 8),
      y: 14, size: 8, font: regular, color: muted,
    });
  });

  return pdf.save();
}

function decodePdfHex(stream: string): string {
  return stream.replace(/<([0-9A-Fa-f]+)>/g, (_, hex: string) => {
    if (hex.length % 2) return "";
    return Buffer.from(hex, "hex").toString("latin1");
  });
}

export function serialPdfBytesContain(pdf: Uint8Array, needle: string): boolean {
  const raw = Buffer.from(pdf).toString("latin1");
  if (raw.includes(needle) || decodePdfHex(raw).includes(needle)) return true;
  const streams = [...raw.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)];
  for (const match of streams) {
    try {
      const inflated = inflateSync(Buffer.from(match[1] ?? "", "latin1")).toString("latin1");
      if (inflated.includes(needle) || decodePdfHex(inflated).includes(needle)) return true;
    } catch {
      // Keep looking through the remaining streams.
    }
  }
  return false;
}
