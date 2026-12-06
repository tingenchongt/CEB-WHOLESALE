export const CART_KEY = "ceb-quote-cart";
export const CART_EVENT = "ceb-quote-cart";
export const MAX_LINES = 80;
export const MAX_QUANTITY = 1_000_000;

export type CartLine = { id: string; quantity: number };

export function parseCart(raw: string | null): CartLine[] {
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const lines: CartLine[] = [];
  for (const entry of parsed) {
    if (!entry || typeof entry !== "object") continue;
    const id = "id" in entry && typeof entry.id === "string" ? entry.id.trim() : "";
    const quantity = "quantity" in entry ? entry.quantity : "";
    const amount = normalizeQuantity(quantity);
    if (!id || id.length > 80 || amount == null) continue;
    const existing = lines.find((line) => line.id === id);
    if (existing) existing.quantity = Math.min(MAX_QUANTITY, existing.quantity + amount);
    else if (lines.length < MAX_LINES) lines.push({ id, quantity: amount });
  }
  return lines;
}

export function normalizeQuantity(value: unknown): number | null {
  const text = typeof value === "number" ? String(value) : typeof value === "string" ? value.trim() : "";
  if (!/^[1-9]\d*$/.test(text)) return null;
  const quantity = Number(text);
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) return null;
  return quantity;
}

export function addLine(lines: CartLine[], id: string, quantity: number): { lines: CartLine[]; quantity: number; merged: boolean } {
  const amount = normalizeQuantity(quantity);
  const productId = id.trim();
  if (!productId || amount == null) return { lines, quantity: 0, merged: false };
  const next = lines.map((line) => ({ ...line }));
  const existing = next.find((line) => line.id === productId);
  if (existing) {
    existing.quantity = Math.min(MAX_QUANTITY, existing.quantity + amount);
    return { lines: next, quantity: existing.quantity, merged: true };
  }
  if (next.length >= MAX_LINES) return { lines, quantity: 0, merged: false };
  next.push({ id: productId, quantity: amount });
  return { lines: next, quantity: amount, merged: false };
}

export function setLineQuantity(lines: CartLine[], id: string, quantity: number): CartLine[] {
  const amount = normalizeQuantity(quantity);
  if (amount == null) return lines;
  return lines.map((line) => line.id === id ? { ...line, quantity: amount } : line);
}

export function removeLine(lines: CartLine[], id: string): CartLine[] {
  return lines.filter((line) => line.id !== id);
}

/** Replace one line and keep its quantity. If the new product is already listed, add the quantities together. */
export function replaceLine(lines: CartLine[], fromId: string, toId: string): { lines: CartLine[]; quantity: number; merged: boolean } {
  const source = lines.find((line) => line.id === fromId);
  const productId = toId.trim();
  if (!source || !productId) return { lines, quantity: source?.quantity ?? 0, merged: false };
  if (productId === fromId) return { lines, quantity: source.quantity, merged: false };
  const without = lines.filter((line) => line.id !== fromId);
  const existing = without.find((line) => line.id === productId);
  if (existing) {
    const quantity = Math.min(MAX_QUANTITY, existing.quantity + source.quantity);
    return {
      lines: without.map((line) => line.id === productId ? { ...line, quantity } : line),
      quantity,
      merged: true,
    };
  }
  const index = lines.findIndex((line) => line.id === fromId);
  const next = lines.map((line) => ({ ...line }));
  next[index] = { id: productId, quantity: source.quantity };
  return { lines: next, quantity: source.quantity, merged: false };
}

export function cartTotals(lines: CartLine[]): { products: number; units: number } {
  return {
    products: lines.length,
    units: lines.reduce((sum, line) => sum + line.quantity, 0),
  };
}

export function readCart(): CartLine[] {
  if (typeof localStorage === "undefined") return [];
  try {
    return parseCart(localStorage.getItem(CART_KEY));
  } catch {
    return [];
  }
}

export function writeCart(lines: CartLine[]): void {
  if (typeof localStorage === "undefined") return;
  const safe = lines.map((line) => ({ id: line.id, quantity: line.quantity }));
  localStorage.setItem(CART_KEY, JSON.stringify(safe));
  window.dispatchEvent(new CustomEvent(CART_EVENT, { detail: safe }));
}

export function clearCart(): void {
  writeCart([]);
}
