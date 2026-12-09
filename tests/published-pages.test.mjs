import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
globalThis.crypto ??= webcrypto;
import { GENERATED_PAGE_TEMPLATE_VERSION, generatedPageKey, matchesPageEtag, readGeneratedPage, storeGeneratedPage, deleteGeneratedPage } from "../src/published-pages.js";

test("storing a generated page fails explicitly when the R2 binding is missing", async () => {
  await assert.rejects(() => storeGeneratedPage({}, "blogs", "sample-article", "<!doctype html>"), /BLOG_MEDIA R2 binding is unavailable/);
});

test("generated page keys are isolated by content type and slug", () => {
  assert.equal(generatedPageKey("blogs", "sample-article"), "generated-pages/blogs/sample-article.html");
  assert.equal(generatedPageKey("collections", "gayatri-mantra"), "generated-pages/collections/gayatri-mantra.html");
  assert.throws(() => generatedPageKey("blogs", "../other"), TypeError);
  assert.throws(() => generatedPageKey("media", "sample"), TypeError);
});

test("ETag matching supports lists, weak validators and wildcard", () => {
  const request = value => new Request("https://jupiterastro.in/blogs/sample.html", { headers: { "If-None-Match": value } });
  assert.equal(matchesPageEtag(request('"other", "abc"'), '"abc"'), true);
  assert.equal(matchesPageEtag(request('W/"abc"'), '"abc"'), true);
  assert.equal(matchesPageEtag(request("*"), '"abc"'), true);
  assert.equal(matchesPageEtag(request('"other"'), '"abc"'), false);
});

test("generated pages round-trip through R2 and support conditional responses", async () => {
  const objects = new Map();
  const bucket = {
    async put(key, value, options) { objects.set(key, { value, options, customMetadata: options.customMetadata, httpMetadata: options.httpMetadata }); },
    async get(key) {
      const value = objects.get(key);
      return value ? { body: value.value, customMetadata: value.customMetadata, httpMetadata: value.httpMetadata } : null;
    },
    async delete(key) { objects.delete(key); }
  };
  const env = { BLOG_MEDIA: bucket };
  const stored = await storeGeneratedPage(env, "blogs", "sample-article", "<!doctype html><title>Sample</title>");
  assert.ok(stored.etag);
  assert.equal(objects.get(stored.key).customMetadata.templateVersion, GENERATED_PAGE_TEMPLATE_VERSION);
  const request = new Request("https://jupiterastro.in/blogs/sample-article.html");
  const response = await readGeneratedPage(request, env, "blogs", "sample-article");
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "<!doctype html><title>Sample</title>");
  assert.equal(response.headers.get("ETag"), stored.etag);
  const conditional = new Request(request, { headers: { "If-None-Match": stored.etag } });
  assert.equal((await readGeneratedPage(conditional, env, "blogs", "sample-article")).status, 304);
  await deleteGeneratedPage(env, "blogs", "sample-article");
  assert.equal(await readGeneratedPage(request, env, "blogs", "sample-article"), null);
});

test("legacy generated HTML without a template version is rejected for regeneration", async () => {
  const objects = new Map();
  const key = generatedPageKey("collections", "gayatri-mantra");
  objects.set(key, {
    body: "<!doctype html><title>Old collection template</title>",
    customMetadata: { kind: "collections", slug: "gayatri-mantra", updatedAt: "2026-12-01T00:00:00.000Z" },
    httpMetadata: { contentType: "text/html; charset=utf-8" }
  });
  const env = { BLOG_MEDIA: { async get(name) { return objects.get(name) || null; } } };
  const request = new Request("https://jupiterastro.in/collections/gayatri-mantra.html");
  assert.equal(await readGeneratedPage(request, env, "collections", "gayatri-mantra"), null);
});

test("generated HTML with an obsolete template version is rejected", async () => {
  const objects = new Map();
  const key = generatedPageKey("blogs", "sample-article");
  objects.set(key, {
    body: "<!doctype html><title>Old blog template</title>",
    customMetadata: { templateVersion: "1", sha256: "old" },
    httpMetadata: { contentType: "text/html; charset=utf-8" }
  });
  const env = { BLOG_MEDIA: { async get(name) { return objects.get(name) || null; } } };
  const request = new Request("https://jupiterastro.in/blogs/sample-article.html");
  assert.equal(await readGeneratedPage(request, env, "blogs", "sample-article"), null);
});
