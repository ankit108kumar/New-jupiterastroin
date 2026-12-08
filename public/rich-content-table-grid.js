// Logical table-grid mapping for rich-content table editing.
// Pass the target table's own HTMLTableElement.rows collection.
export function buildLogicalTableGrid(rows) {
  const list = Array.from(rows || []);
  const grid = [];
  const placements = new Map();
  let width = 0;
  for (let r = 0; r < list.length; r++) {
    if (!grid[r]) grid[r] = [];
    const cells = Array.from(list[r]?.cells || list[r]?.children || []);
    let column = 0;
    for (const cell of cells) {
      while (grid[r][column]) column++;
      const span = name => {
        const raw = Number(cell.getAttribute?.(name) || 1);
        return Number.isFinite(raw) ? Math.max(1, Math.min(100, Math.floor(raw))) : 1;
      };
      const colSpan = span("colspan"), rowSpan = span("rowspan");
      placements.set(cell, { row: r, column, colSpan, rowSpan });
      for (let y = r; y < Math.min(list.length, r + rowSpan); y++) {
        if (!grid[y]) grid[y] = [];
        for (let x = column; x < column + colSpan; x++) grid[y][x] = cell;
      }
      column += colSpan;
      width = Math.max(width, column);
    }
    width = Math.max(width, grid[r].length);
  }
  return { grid, placements, width, rows: list };
}
