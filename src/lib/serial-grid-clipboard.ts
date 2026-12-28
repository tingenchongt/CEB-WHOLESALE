export type GridRange = {
  r1: number;
  c1: number;
  r2: number;
  c2: number;
};

export function normalizeRange(range: GridRange): GridRange {
  return {
    r1: Math.min(range.r1, range.r2),
    c1: Math.min(range.c1, range.c2),
    r2: Math.max(range.r1, range.r2),
    c2: Math.max(range.c1, range.c2),
  };
}

export function rangeSize(range: GridRange): { rows: number; cols: number; cells: number } {
  const next = normalizeRange(range);
  const rows = next.r2 - next.r1 + 1;
  const cols = next.c2 - next.c1 + 1;
  return { rows, cols, cells: rows * cols };
}

export function copiedNotice(count: number): string {
  return count === 1 ? "1 cell copied" : `${count} cells copied`;
}

export function toTsv(grid: string[][]): string {
  return grid.map((row) => row.map(escapeTsvCell).join("\t")).join("\n");
}

export function parseTsv(text: string): string[][] {
  const normalized = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines = normalized.endsWith("\n") ? normalized.slice(0, -1).split("\n") : normalized.split("\n");
  if (lines.length === 1 && lines[0] === "") return [[""]];
  return lines.map((line) => line.split("\t").map(unescapeTsvCell));
}

export function pasteTargets(
  origin: { row: number; col: number },
  clipboard: string[][],
  selection: GridRange | null,
  maxRow: number,
  maxCol: number,
): Array<{ row: number; col: number; value: string }> {
  const clipRows = clipboard.length;
  const clipCols = Math.max(0, ...clipboard.map((row) => row.length));
  if (!clipRows || !clipCols) return [];
  const selected = selection ? normalizeRange(selection) : null;
  const fillSelection = Boolean(
    selected
    && clipRows === 1
    && clipCols === 1
    && (selected.r1 !== selected.r2 || selected.c1 !== selected.c2),
  );
  const targets: Array<{ row: number; col: number; value: string }> = [];
  if (fillSelection && selected) {
    const value = clipboard[0]?.[0] ?? "";
    for (let row = selected.r1; row <= selected.r2; row += 1) {
      for (let col = selected.c1; col <= selected.c2; col += 1) {
        if (row > maxRow || col > maxCol) continue;
        targets.push({ row, col, value });
      }
    }
    return targets;
  }
  for (let r = 0; r < clipRows; r += 1) {
    for (let c = 0; c < clipCols; c += 1) {
      const row = origin.row + r;
      const col = origin.col + c;
      if (row > maxRow || col > maxCol) continue;
      targets.push({ row, col, value: clipboard[r]?.[c] ?? "" });
    }
  }
  return targets;
}

function escapeTsvCell(value: string): string {
  if (/[\t\n\r"]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

function unescapeTsvCell(value: string): string {
  if (value.startsWith('"') && value.endsWith('"') && value.length >= 2) {
    return value.slice(1, -1).replace(/""/g, '"');
  }
  return value;
}
