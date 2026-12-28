export function serialKey(value: string): string {
  return value.trim().toUpperCase();
}

export function duplicateSerialKeys(values: string[]): Set<string> {
  const counts = new Map<string, number>();
  for (const value of values) {
    const key = serialKey(value);
    if (!key) continue;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return new Set([...counts.entries()].filter(([, count]) => count > 1).map(([key]) => key));
}
