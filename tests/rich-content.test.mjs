import test from "node:test";
import assert from "node:assert/strict";
import { sanitizeRichBody } from "../src/rich-content.js";

const prefix = "JA-RICH-1:";

test("preserves punctuation-only paragraphs and inline punctuation", () => {
  const input = prefix + "<p>,</p><p>Text<span>.</span></p><p>;</p>";
  const output = sanitizeRichBody(input);
  assert.match(output, /<p>,<\/p>/);
  assert.match(output, /<span>\.<\/span>/);
  assert.match(output, /<p>;<\/p>/);
});

test("preserves rich academic formatting and horizontal rules", () => {
  const input = prefix + '<h2>Heading</h2><p><strong>Bold</strong> <sup>2</sup><sub>n</sub></p><hr><table><tbody><tr><th>Term</th><td>Meaning</td></tr></tbody></table>';
  const output = sanitizeRichBody(input);
  for (const tag of ["<h2>", "<strong>", "<sup>", "<sub>", "<hr>", "<table>", "<th>", "<td>"]) {
    assert.ok(output.includes(tag), "expected retained tag " + tag);
  }
});

test("removes executable markup and unsafe attributes while retaining text", () => {
  const input = prefix + '<p onclick="alert(1)">Safe <script>alert(2)</script><img src=x onerror=alert(3)> text</p><a href="javascript:alert(4)">link</a>';
  const output = sanitizeRichBody(input);
  assert.ok(!/script|onclick|onerror|javascript:/i.test(output));
  assert.match(output, /Safe/);
  assert.match(output, /text/);
  assert.match(output, /<a>link<\/a>/);
});

test("leaves legacy non-rich text unchanged", () => {
  const input = "A plain-text paragraph.\n\nSecond paragraph.";
  assert.equal(sanitizeRichBody(input), input);
});
