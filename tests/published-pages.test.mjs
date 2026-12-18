import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
globalThis.crypto ??= webcrypto;
import { GENERATED_PAGE_TEMPLATE_VERSION, generatedPageKey, matchesPageEtag, readGeneratedPage, storeGeneratedPage, isGeneratedPageObjectVersionCurrent, deleteGeneratedPage, cachedPublicPage, cachedPublicResponse, invalidatePublicListingCache } from "../src/published-pages.js";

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
    async put(key, value, options) { const etag="r2-etag-"+(objects.size+1); objects.set(key, { value, etag, options, customMetadata: options.customMetadata, httpMetadata: options.httpMetadata }); return {etag}; },
    async get(key) {
      const value = objects.get(key);
      return value ? { body: value.value, etag:value.etag, uploaded: value.uploaded, customMetadata: value.customMetadata, httpMetadata: value.httpMetadata } : null;
    },
    async delete(key) { objects.delete(key); }
  };
  const env = { BLOG_MEDIA: bucket };
  const stored = await storeGeneratedPage(env, "blogs", "sample-article", "<!doctype html><title>Sample</title>");
  assert.ok(stored.etag);
  assert.equal(stored.r2Etag,"r2-etag-1","actual R2 ETag is separate from content SHA-256 HTTP ETag");
  assert.notEqual(stored.r2Etag,stored.etag);
  assert.equal(objects.get(stored.key).customMetadata.templateVersion, GENERATED_PAGE_TEMPLATE_VERSION);
  assert.equal(objects.get(stored.key).customMetadata.publicationState, "published");
  const request = new Request("https://jupiterastro.in/blogs/sample-article.html");
  const response = await readGeneratedPage(request, env, "blogs", "sample-article");
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "<!doctype html><title>Sample</title>");
  assert.equal(response.headers.get("ETag"), stored.etag);
  assert.equal(await readGeneratedPage(request, env, "blogs", "sample-article", "different-version"), null);
  assert.ok(await readGeneratedPage(request, env, "blogs", "sample-article", objects.get(stored.key).customMetadata.updatedAt));
  const conditional = new Request(request, { headers: { "If-None-Match": stored.etag } });
  assert.equal((await readGeneratedPage(conditional, env, "blogs", "sample-article")).status, 304);
  const lastModified = new Date("2026-12-12T10:00:00.000Z");
  objects.get(stored.key).uploaded = lastModified;
  const imsOnly = new Request(request, { headers: { "If-Modified-Since": lastModified.toUTCString() } });
  assert.equal((await readGeneratedPage(imsOnly, env, "blogs", "sample-article")).status, 304,
    "If-Modified-Since at or after the stored modification time should return 304");
  const olderIms = new Request(request, { headers: { "If-Modified-Since": new Date(lastModified.getTime() - 1000).toUTCString() } });
  assert.equal((await readGeneratedPage(olderIms, env, "blogs", "sample-article")).status, 200,
    "an older If-Modified-Since date must return the current representation");
  const etagWins = new Request(request, { headers: {
    "If-None-Match": '"not-the-current-etag"',
    "If-Modified-Since": new Date(lastModified.getTime() + 60000).toUTCString()
  } });
  assert.equal((await readGeneratedPage(etagWins, env, "blogs", "sample-article")).status, 200,
    "If-None-Match takes precedence; a non-matching ETag must not be overridden by If-Modified-Since");
  await deleteGeneratedPage(env, "blogs", "sample-article");
  assert.equal(await readGeneratedPage(request, env, "blogs", "sample-article"), null);
});

test("R2 object identity check recognizes only the exact object returned by this store", async () => {
  const objects=new Map(),key=generatedPageKey("blogs","identity-check");
  const bucket={
    async put(name,body,options){const etag='"r2-version-1"';objects.set(name,{body,etag,customMetadata:options.customMetadata,httpMetadata:options.httpMetadata});return {etag};},
    async get(name){return objects.get(name)||null;}
  };
  const env={BLOG_MEDIA:bucket};
  const stored=await storeGeneratedPage(env,"blogs","identity-check","<html>stale</html>",{updatedAt:"v1"});
  assert.equal(await isGeneratedPageObjectVersionCurrent(env,"blogs","identity-check",stored.r2Etag,"v1"),true);
  objects.set(key,{body:"<html>newer</html>",etag:'"r2-version-2"',customMetadata:{updatedAt:"v2",publicationState:"published"}});
  assert.equal(await isGeneratedPageObjectVersionCurrent(env,"blogs","identity-check",stored.r2Etag,"v1"),false);
  assert.equal(objects.get(key).body,"<html>newer</html>","identity inspection must not mutate or delete a replacement");
  assert.equal(await isGeneratedPageObjectVersionCurrent(env,"blogs","identity-check",null,"v1"),false);
});

test("generated HTML without an explicit published marker is rejected for regeneration", async () => {
  const key = generatedPageKey("blogs", "sample-article");
  const env = { BLOG_MEDIA: { async get() { return { body: "<html>stale</html>", customMetadata: { templateVersion: GENERATED_PAGE_TEMPLATE_VERSION }, httpMetadata: {} }; } } };
  const request = new Request("https://jupiterastro.in/blogs/sample-article.html");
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

test("generated HTML with the previous renderer template version is rejected after UI-only template changes", async () => {
  const objects = new Map();
  const key = generatedPageKey("blogs", "sample-article");
  objects.set(key, {
    body: "<!doctype html><title>Old blog template</title>",
    customMetadata: { templateVersion: "17", sha256: "old", publicationState: "published" },
    httpMetadata: { contentType: "text/html; charset=utf-8" }
  });
  const env = { BLOG_MEDIA: { async get(name) { return objects.get(name) || null; } } };
  const request = new Request("https://jupiterastro.in/blogs/sample-article.html");
  assert.equal(await readGeneratedPage(request, env, "blogs", "sample-article"), null);
});


test("public HTML edge cache serves repeat requests without rebuilding and honors ETags", async () => {
  const previous = globalThis.caches;
  const objects = new Map();
  globalThis.caches = { default: {
    async match(key) { return objects.get(key.url)?.clone() || null; },
    async put(key, response) { objects.set(key.url, response.clone()); },
    async delete(key) { return objects.delete(key.url); }
  }};
  try {
    const request = new Request("https://www.jupiterastro.in/blogs/sample.html?utm_source=test");
    let builds = 0;
    const build = async () => {
      builds++;
      return new Response("<!doctype html><title>Cached</title>", {
        headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=0, must-revalidate", ETag: '"cached-v1"' }
      });
    };
    const first = await cachedPublicPage(request, build, 45);
    assert.equal(first.headers.get("X-JA-Page-Cache"), "MISS");
    assert.equal(first.headers.get("Cache-Control"), "public, max-age=0, must-revalidate");
    const second = await cachedPublicPage(new Request("https://jupiterastro.in/blogs/sample.html"), build, 45);
    assert.equal(second.headers.get("X-JA-Page-Cache"), "HIT");
    assert.equal(await second.text(), "<!doctype html><title>Cached</title>");
    assert.equal(builds, 1);
    const conditionalBuild = async () => {
      builds++;
      return new Response(null, { status: 304, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=0, must-revalidate", ETag: '"cached-v1"' } });
    };
    const conditional = await cachedPublicPage(new Request("https://jupiterastro.in/blogs/sample.html", { headers: { "If-None-Match": '"cached-v1"' } }), conditionalBuild, 45);
    assert.equal(conditional.status, 304);
    assert.equal(builds, 2, "conditional validation must rebuild from the current publication, not trust a local cache hit");
  } finally {
    if (previous === undefined) delete globalThis.caches;
    else globalThis.caches = previous;
  }
});


test("public listing cache keys normalize host aliases and ignore non-semantic query parameters", async () => {
  const previous = globalThis.caches;
  const objects = new Map();
  globalThis.caches = { default: {
    async match(key) { return objects.get(key.url)?.clone() || null; },
    async put(key, response) { objects.set(key.url, response.clone()); },
    async delete(key) { return objects.delete(key.url); }
  }};
  try {
    let builds = 0;
    const build = async () => { builds++; return new Response(JSON.stringify({ ok: true, builds }), { headers: { "Content-Type": "application/json" } }); };
    const first = await cachedPublicResponse(new Request("https://www.jupiterastro.in/api/blogs?utm_source=mail"), {}, build, 30);
    assert.equal(first.headers.get("X-JA-Listing-Cache"), "MISS");
    const second = await cachedPublicResponse(new Request("https://jupiterastro.in/api/blogs?utm_campaign=summer"), {}, build, 30);
    assert.equal(second.headers.get("X-JA-Listing-Cache"), "HIT");
    assert.equal(builds, 1);
    assert.deepEqual([...objects.keys()], ["https://jupiterastro.in/api/blogs"]);
    assert.equal(await invalidatePublicListingCache({}, "blogs"), true);
    assert.equal(objects.size, 0, "mutation invalidation must delete the normalized listing key");
  } finally {
    if (previous === undefined) delete globalThis.caches;
    else globalThis.caches = previous;
  }
});
