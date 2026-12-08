import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
globalThis.crypto ??= webcrypto;
import { generatedPageKey, matchesPageEtag, readGeneratedPage, storeGeneratedPage, deleteGeneratedPage } from "../src/published-pages.js";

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
