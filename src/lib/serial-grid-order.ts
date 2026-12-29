export type OrderSlot<S, D> = { kind: "saved"; row: S } | { kind: "draft"; draft: D };

/**
 * Refreshes the grid without moving rows that are already on screen.
 * Rows added elsewhere go next to the row they follow in the server's order.
 */
export function keepRowOrder<S extends { id: string }, D>(
  current: Array<OrderSlot<S, D>>,
  saved: S[],
): Array<OrderSlot<S, D>> {
  const fresh = new Map(saved.map((row) => [row.id, row]));
  const shown = new Set<string>();
  const next: Array<OrderSlot<S, D>> = [];
  for (const slot of current) {
    if (slot.kind === "draft") {
      next.push(slot);
      continue;
    }
    const row = fresh.get(slot.row.id);
    if (!row || shown.has(row.id)) continue;
    shown.add(row.id);
    next.push({ kind: "saved", row });
  }
  saved.forEach((row, index) => {
    if (shown.has(row.id)) return;
    const previous = saved[index - 1];
    const at = previous ? next.findIndex((slot) => slot.kind === "saved" && slot.row.id === previous.id) : -1;
    next.splice(at + 1, 0, { kind: "saved", row });
    shown.add(row.id);
  });
  return next;
}

/** Lays out a newly chosen sort, filter, or page in the server's order, with any unsaved rows below. */
export function resetRowOrder<S, D>(current: Array<OrderSlot<S, D>>, saved: S[], keep: (draft: D) => boolean): Array<OrderSlot<S, D>> {
  return [
    ...saved.map((row): OrderSlot<S, D> => ({ kind: "saved", row })),
    ...current.filter((slot) => slot.kind === "draft" && keep(slot.draft)),
  ];
}
