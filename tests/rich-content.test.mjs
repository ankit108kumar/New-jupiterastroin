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

test("counts visible text rather than rich HTML markup", () => {
  const phrase = "हिंदी English ";
  const formatted = Array.from({ length: 6000 }, () => '<span style="color:#123456">' + phrase + "</span>").join("");
  const output = sanitizeRichBody(prefix + "<p>" + formatted + "</p>");
  assert.ok(output.startsWith(prefix));
  assert.ok(output.length > 100000, "formatted HTML should be allowed when visible text is within the limit");
  assert.ok(output.includes("हिंदी English"));
});

test("accepts exactly 300,000 plain-text characters and rejects 300,001", () => {
  const atLimit = "x".repeat(300000);
  assert.equal(sanitizeRichBody(atLimit).length, 300000);
  assert.equal(sanitizeRichBody(atLimit + "x"), "");
});

test("accepts rich content up to the expanded 300,000-character limit", () => {
  const text = "अ".repeat(300000);
  const output = sanitizeRichBody(prefix + "<p>" + text + "</p>");
  assert.ok(output.startsWith(prefix));
  assert.equal(output.slice(prefix.length).replace(/<[^>]*>/g, "").length, 300000);
});

test("rejects rich content whose visible text exceeds the limit", () => {
  const phrase = "हिंदी English ";
  const formatted = Array.from({ length: 24000 }, () => '<span style="color:#123456">' + phrase + "</span>").join("");
  assert.equal(sanitizeRichBody(prefix + "<p>" + formatted + "</p>"), "");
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


test("shared Markdown renderer preserves punctuation and renders horizontal rules and tables", async () => {
  const { renderMarkdownBody } = await import("../src/rich-content.js");
  const output = renderMarkdownBody("A punctuation mark: ,\n\n---\n\n| Term | Meaning |\n| --- | --- |\n| Graha | Planet |");
  assert.match(output, /<p>A punctuation mark: ,<\/p>/);
  assert.match(output, /<hr>/);
  assert.match(output, /<table>/);
  assert.match(output, /<th>Term<\/th>/);
  assert.match(output, /<td>Planet<\/td>/);
});

test("shared Markdown renderer retains numbered lists and escapes HTML", async () => {
  const { renderMarkdownBody } = await import("../src/rich-content.js");
  const output = renderMarkdownBody("1. First\n2. Second\n\n<script>alert(1)</script>");
  assert.match(output, /<ol><li>First<\/li><li>Second<\/li><\/ol>/);
  assert.ok(!output.includes("<script>"));
  assert.ok(output.includes("&lt;script&gt;"));
});

test("preserves saved WYSIWYG base font size through rich-content sanitization", () => {
  const input = prefix + '<div style="font-size:18.4px"><p>Scaled paragraph</p></div>';
  const output = sanitizeRichBody(input);
  assert.match(output, /<div style="font-size:18\.4px">/);
});
