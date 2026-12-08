import test from "node:test";
import assert from "node:assert/strict";
import { buildLogicalTableGrid } from "../public/rich-content-table-grid.js";

function cell(id, colspan = 1, rowspan = 1) {
  return { id, getAttribute(name) {
    return name === "colspan" ? String(colspan) : name === "rowspan" ? String(rowspan) : null;
  }};
}

test("maps colspan cells to logical columns rather than physical child indexes", () => {
  const a = cell("a", 2), b = cell("b"), c = cell("c"), d = cell("d"), e = cell("e");
  const result = buildLogicalTableGrid([{ cells: [a, b] }, { cells: [c, d, e] }]);
  assert.equal(result.width, 3);
  assert.deepEqual(result.grid[0], [a, a, b]);
  assert.deepEqual(result.grid[1], [c, d, e]);
  assert.deepEqual(result.placements.get(b), { row: 0, column: 2, colSpan: 1, rowSpan: 1 });
});

test("accounts for rowspan occupancy when mapping later rows", () => {
  const a = cell("a", 1, 2), b = cell("b"), c = cell("c"), d = cell("d");
  const result = buildLogicalTableGrid([{ cells: [a, b] }, { cells: [c, d] }]);
  assert.deepEqual(result.grid[0], [a, b]);
  assert.deepEqual(result.grid[1], [a, c, d]);
  assert.deepEqual(result.placements.get(d), { row: 1, column: 2, colSpan: 1, rowSpan: 1 });
});

test("maps combined row and column spans without losing logical width", () => {
  const a = cell("a", 2, 2), b = cell("b"), c = cell("c");
  const result = buildLogicalTableGrid([{ cells: [a, b] }, { cells: [c] }]);
  assert.equal(result.width, 3);
  assert.deepEqual(result.grid[0], [a, a, b]);
  assert.deepEqual(result.grid[1], [a, a, c]);
});
