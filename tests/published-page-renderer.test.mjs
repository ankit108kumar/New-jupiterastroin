import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { renderPublishedPage } from "../src/published-page-renderer.js";
import { sanitizeRichBody } from "../src/rich-content.js";
import { readGeneratedPage, storeGeneratedPage, deleteGeneratedPage } from "../src/published-pages.js";

const template = await readFile(new URL("../public/collection-entry.html", import.meta.url), "utf8");
const engagementCss = await readFile(new URL("../public/reader-engagement.css", import.meta.url), "utf8");
const env = { ASSETS: { async fetch(request) {
  assert.equal(new URL(request.url).pathname, "/collection-entry.html");
  return new Response(template, { headers: { "Content-Type": "text/html; charset=utf-8" } });
} } };

function memoryBucket({ failPut = false } = {}) {
  const objects = new Map();
  return {
    objects,
    async put(key, body, options) {
      if (failPut) throw new Error("simulated R2 write failure");
      objects.set(key, { body, customMetadata: options.customMetadata, httpMetadata: options.httpMetadata });
    },
    async get(key) { return objects.get(key) || null; },
    async delete(key) { objects.delete(key); }
  };
}

const now = "2026-12-09T10:00:00.000Z";
const richBody = 'JA-RICH-1:<h2>Editorial heading</h2><h3>Editorial subsection</h3><p>Safe <strong>formatted</strong> content.</p><p onclick="alert(1)">Sanitized paragraph</p>';

test("actual shared template renders a Blog with content, SEO, header and footer", async () => {
  const record = { slug:"pipeline-blog", title:"Pipeline Blog", excerpt:"Blog excerpt", category:"Research", author:"Editor", body:richBody, created_at:now, updated_at:now, published_at:now, seo_title:"SEO Blog Title", seo_description:"SEO description", seo_keywords:"astrology, research" };
  const result = await renderPublishedPage("blogs", record, env, new URL("https://jupiterastro.in/"));
  assert.match(result.html, /SEO Blog Title \| Jupiter Astro/);
  assert.match(result.html, /id="collectionArticle" data-ssr-rendered="true"/);
  assert.match(result.html, /<h1>Pipeline Blog<\/h1>/);
  assert.match(result.html, /<h2>Editorial heading<\/h2>/);
  assert.match(result.html, /<h3>Editorial subsection<\/h3>/);
  assert.match(result.html, /Safe <strong>formatted<\/strong> content\./);
  assert.match(result.html, /class="ja-site-header"/);
  assert.match(result.html, /class="ja-site-footer"/);
  assert.match(result.html, /data-reader-engagement/);
  assert.doesNotMatch(result.html, /Join the conversation|Like this article or share a considered comment|Reader engagement is not available yet/);
  assert.match(result.html, /data-engagement-like disabled/);
  assert.match(result.html, /Submit comment/);
  assert.doesNotMatch(result.html, /Like this article or share a considered comment\\.|Reader engagement is not available yet\\./);
  assert.match(result.html, /reader-engagement\.js/);
  assert.match(result.html, /reader-engagement\.css\?v=4/);
  assert.match(engagementCss, /\.reader-engagement\{[\s\S]*?backdrop-filter:blur\(20px\) saturate\(145%\)/);
  assert.match(engagementCss, /@media\(max-width:600px\)\{[\s\S]*?\.reader-engagement\{[^}]*padding:16px 14px 18px/);
  assert.match(engagementCss, /\.reader-engagement-button\[data-engagement-like\][\s\S]*?background:linear-gradient\(135deg,#f45b83,#dc3975\)/);\n  assert.match(engagementCss, /\.reader-engagement-button\.primary[\s\S]*?background:linear-gradient\(135deg,#fa7900,#e95c00\)/);
  assert.match(engagementCss, /background:linear-gradient\(135deg,rgba\(255,255,255,.46\),rgba\(255,248,246,.30\) 52%,rgba\(255,239,230,.34\)\)/);
  assert.match(result.html, /canonical/);
  assert.doesNotMatch(result.html, /collection-entry-data|dateText\(/);
  assert.doesNotMatch(result.html, /onclick=/i);
});

test("actual shared template renders Collection structured fields and sanitized body", async () => {
  const record = { slug:"pipeline-collection", title:"Pipeline Collection", summary:"Collection summary", collection_type:"mantra", author:"Editor", structured_data:JSON.stringify({sanskrit:"ॐ नमः शिवाय",source:"Yajurveda",translation:"Salutation to Shiva"}), body:richBody, created_at:now, updated_at:now, published_at:now };
  const result = await renderPublishedPage("collections", record, env, new URL("https://jupiterastro.in/"));
  assert.match(result.html, /Pipeline Collection/);
  assert.match(result.html, /Mantras/);
  assert.match(result.html, /ॐ नमः शिवाय/);
  assert.match(result.html, /Yajurveda/);
  assert.match(result.html, /Salutation to Shiva/);
  assert.doesNotMatch(result.html, /data-reader-engagement|reader-engagement\.js|reader-engagement\.css/);
  assert.match(result.html, /Sanitized paragraph/);
  assert.match(result.html, /class="ja-site-footer"/);
});

test("sanitizer to shared renderer to R2 to public response preserves current content", async () => {
  const bucket = memoryBucket();
  const storageEnv = { BLOG_MEDIA: bucket };
  const record = { slug:"pipeline-roundtrip", title:"Round-trip article", excerpt:"Round-trip excerpt", category:"Research", body:sanitizeRichBody(richBody), created_at:now, updated_at:now, published_at:now };
  const rendered = await renderPublishedPage("blogs", record, env, new URL("https://jupiterastro.in/"));
  const stored = await storeGeneratedPage(storageEnv, "blogs", record.slug, rendered.html, { updatedAt:record.updated_at });
  assert.ok(stored);
  const response = await readGeneratedPage(new Request("https://jupiterastro.in/blogs/pipeline-roundtrip.html"), storageEnv, "blogs", record.slug, record.updated_at);
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /Round-trip article/);
  assert.match(html, /Safe <strong>formatted<\/strong> content\./);
});

test("Collection content survives sanitizer, shared renderer and R2 delivery", async () => {
  const bucket=memoryBucket(),storageEnv={BLOG_MEDIA:bucket};
  const record={slug:"collection-roundtrip",title:"Collection round-trip",summary:"Collection summary",collection_type:"scripture",structured_data:JSON.stringify({scripture:"Bhagavad Gita",verse:"2.47"}),body:sanitizeRichBody(richBody),created_at:now,updated_at:now,published_at:now};
  const rendered=await renderPublishedPage("collections",record,env,new URL("https://jupiterastro.in/"));
  await storeGeneratedPage(storageEnv,"collections",record.slug,rendered.html,{updatedAt:record.updated_at});
  const response=await readGeneratedPage(new Request("https://jupiterastro.in/collections/collection-roundtrip.html"),storageEnv,"collections",record.slug,record.updated_at);
  assert.equal(response.status,200);
  const html=await response.text();
  assert.match(html,/Collection round-trip/);
  assert.match(html,/Bhagavad Gita/);
  assert.match(html,/Safe <strong>formatted<\/strong> content\./);
});

test("stale D1 updated_at or template version prevents serving generated R2 HTML", async () => {
  const bucket = memoryBucket();
  const storageEnv = { BLOG_MEDIA: bucket };
  const stored = await storeGeneratedPage(storageEnv, "blogs", "freshness-check", "<!doctype html><title>Version one</title>", { updatedAt:now });
  assert.ok(stored);
  const request = new Request("https://jupiterastro.in/blogs/freshness-check.html");
  assert.equal(await readGeneratedPage(request, storageEnv, "blogs", "freshness-check", "2026-12-10T10:00:00.000Z"), null);
  const object = bucket.objects.get(stored.key);
  object.customMetadata.templateVersion = "obsolete";
  assert.equal(await readGeneratedPage(request, storageEnv, "blogs", "freshness-check", now), null);
});

test("R2 write failure is surfaced and slug changes invalidate the old public key", async () => {
  const failing = { BLOG_MEDIA: memoryBucket({ failPut:true }) };
  await assert.rejects(() => storeGeneratedPage(failing, "collections", "old-slug", "<html></html>", { updatedAt:now }), /simulated R2 write failure/);
  const bucket = memoryBucket();
  const storageEnv = { BLOG_MEDIA:bucket };
  await storeGeneratedPage(storageEnv, "collections", "old-slug", "<html>old</html>", { updatedAt:now });
  await deleteGeneratedPage(storageEnv, "collections", "old-slug");
  assert.equal(await readGeneratedPage(new Request("https://jupiterastro.in/collections/old-slug.html"), storageEnv, "collections", "old-slug", now), null);
  await storeGeneratedPage(storageEnv, "collections", "new-slug", "<html>new</html>", { updatedAt:now });
  const response = await readGeneratedPage(new Request("https://jupiterastro.in/collections/new-slug.html"), storageEnv, "collections", "new-slug", now);
  assert.match(await response.text(), /new/);
});

test("published pages preload only local fonts actually used by rich content", async () => {
  const record = { slug:"font-delivery", title:"Font delivery", body:'JA-RICH-1:<p><span style="font-family:Bodoni Moda">Bodoni text</span> and <span style="font-family:Great Vibes">signature</span>.</p>', created_at:now, updated_at:now, published_at:now };
  const result = await renderPublishedPage("blogs",record,env,new URL("https://jupiterastro.in/"));
  assert.match(result.html,/Bodoni text/);
  assert.match(result.html,/\/assets\/fonts\/bodoni-moda\//);
  assert.match(result.html,/\/assets\/fonts\/great-vibes\//);
  assert.doesNotMatch(result.html,/fonts\.googleapis\.com|fonts\.gstatic\.com/);
});

test("published pages do not preload decorative fonts when content has no explicit font styling", async () => {
  const record = { slug:"default-font-delivery", title:"Default fonts", body:'JA-RICH-1:<p>Inter default content.</p>', created_at:now, updated_at:now, published_at:now };
  const result = await renderPublishedPage("collections",record,env,new URL("https://jupiterastro.in/"));
  assert.doesNotMatch(result.html,/\/assets\/fonts\/(bodoni-moda|great-vibes|italianno)\//);
  assert.doesNotMatch(result.html,/fonts\.googleapis\.com|fonts\.gstatic\.com/);
});
