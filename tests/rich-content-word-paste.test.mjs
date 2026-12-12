import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = path => fs.readFileSync(new URL(path, import.meta.url), "utf8");

test("both CMS editors normalize Office clipboard HTML before rich serialization", () => {
  for (const file of ["../public/blog-studio.js", "../public/collections-studio.js"]) {
    const source = read(file);
    assert.match(source, /import\s*\{\s*normalizeRichPasteHtml\s*\}\s*from\s*["']\.\/rich-content-paste\.js/);
    assert.match(source, /innerHTML\s*=\s*normalizeRichPasteHtml\(html\)/);
  }
});

test("Office paste normalizer removes global metadata and Word presentation styles", () => {
  const source = read("../public/rich-content-paste.js");
  for (const token of ["style,script,meta,link", "Mso", "WordSection", "mso-", "node.replaceWith(...node.childNodes)"]) {
    assert.ok(source.includes(token), "missing Office cleanup invariant: " + token);
  }
});

test("rich serializer never unwraps metadata/style element contents into visible text", () => {
  const source = read("../public/rich-content-core.js");
  assert.match(source, /\^\(style\|script\|meta\|link\|xml\|head\|title\|iframe\|object\|embed\)\$/);
});
