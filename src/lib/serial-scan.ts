/** Drops invisible control characters that USB scanners add, such as GS, and keeps every visible character. */
export function normalizeScan(value: string): string {
  return value.replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200D\uFEFF]/g, "").trim();
}

/**
 * Apple and other boxed goods print a Code 128 part barcode as 1P + the part number.
 * The 1P is a data identifier, not part of the part number. Strip it only when the
 * remainder still looks like a part number, so a model that happens to start with 1P stays intact.
 */
export function stripPartIdentifier(value: string): string {
  const scanned = normalizeScan(value);
  if (/^1P.+\//i.test(scanned)) return scanned.slice(2);
  return scanned;
}
