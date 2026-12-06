/** Parse a dollar amount into integer cents. Empty means unconfirmed, not zero. */
export function dollarsToCents(value: unknown, options: { allowEmpty?: boolean } = {}): { cents: number | null } | { error: string } {
  if (value == null) return options.allowEmpty ? { cents: null } : { error: "Enter an amount." };
  const text = String(value).trim().replaceAll(",", "").replace(/^\$/, "");
  if (!text) return options.allowEmpty ? { cents: null } : { error: "Enter an amount." };
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return { error: "Enter a dollar amount with up to two decimal places." };
  const [whole, fraction = ""] = text.split(".");
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(cents) || cents > 100_000_000_00) return { error: "That amount is too large." };
  return { cents };
}

export function centsToDollars(cents: number | null | undefined): string | null {
  if (cents == null || !Number.isInteger(cents)) return null;
  const abs = Math.abs(cents);
  return `${cents < 0 ? "-" : ""}${Math.floor(abs / 100).toLocaleString("en-US")}.${String(abs % 100).padStart(2, "0")}`;
}

export function lineTotalCents(quantity: number, unitPriceCents: number): number {
  return quantity * unitPriceCents;
}

export function knownTotalCents(subtotalCents: number, shippingCents: number | null, taxCents: number | null): number {
  return subtotalCents + (shippingCents ?? 0) + (taxCents ?? 0);
}
