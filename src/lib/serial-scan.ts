/** USB scanners often wrap a barcode with control characters or an AIM prefix such as ]C1. */
export function normalizeScan(value: string): string {
  const stripped = value.replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200D\uFEFF]/g, "").trim();
  return stripped.replace(/^\][A-Za-z][0-9A-Za-z]/, "").trim();
}

export function isSerialCharset(value: string): boolean {
  return /^[A-Za-z0-9-]+$/.test(value);
}

/**
 * Apple and other boxed goods print a Code 128 part barcode as 1P + the part number.
 * The 1P is a data identifier, not part of the part number. Strip it only when the
 * remainder still looks like a part number, so a serial that happens to start with 1P stays intact.
 */
export function stripPartIdentifier(value: string): string {
  const scanned = normalizeScan(value);
  if (/^1P.+\//i.test(scanned)) return scanned.slice(2);
  return scanned;
}

export function looksLikePartNumber(value: string): boolean {
  return /^[A-Za-z0-9]+\/[A-Za-z0-9]+$/.test(stripPartIdentifier(value));
}
