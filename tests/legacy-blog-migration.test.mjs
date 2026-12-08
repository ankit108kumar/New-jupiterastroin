import test from "node:test";
import assert from "node:assert/strict";
import { parseLegacyBlogHtml } from "../src/legacy-blog-migration.js";
import { JA_RICH_PREFIX } from "../public/rich-content-spec.js";

test("legacy migration preserves structured rich HTML beyond H2/P sections and source dates", () => {
  const html = `<!doctype html><html><head><title>Research article | Jupiter Astro</title><meta name="description" content="An excerpt"><meta name="keywords" content="Jyotish, research"><meta property="article:published_time" content="2024-02-03T10:15:00+05:30"></head><body><article><h1>Research title</h1><p class="dek">An excerpt</p><p class="eyebrow">Journal · Research</p><div class="byline"><span class="author">Author One</span><span>3 February 2024</span></div><div class="article-content"><section><h2>Heading</h2><p>A <strong>formatted</strong> paragraph.</p><ul><li>First item</li><li>Second item</li></ul><table><tbody><tr><td>Cell</td></tr></tbody></table><p>Superscript <sup>2</sup> and <a href="https://example.com">source</a>.</p></section><div class="article-bottom"><a href="/blogs.html">Back</a></div></div></article></body></html>`;
  const result = parseLegacyBlogHtml(html, "research-title", "2026-12-08T00:00:00.000Z");
  assert.equal(result.published_at, "2024-02-03T04:45:00.000Z");
  assert.equal(result.created_at, result.published_at);
  assert.equal(result.author, "Author One");
  assert.equal(result.seo_title, "Research article");
  assert.equal(result.seo_keywords, "Jyotish, research");
  assert.ok(result.body.startsWith(JA_RICH_PREFIX));
  for (const fragment of ["<strong>formatted</strong>", "<ul>", "<table>", "<sup>2</sup>", "https://example.com"]) assert.ok(result.body.includes(fragment), fragment);
  assert.ok(!result.body.includes("Back"));
});

test("legacy migration rejects missing body instead of importing an empty article", () => {
  assert.throws(() => parseLegacyBlogHtml("<h1>Title</h1>", "empty"), /content container is missing/);
});
