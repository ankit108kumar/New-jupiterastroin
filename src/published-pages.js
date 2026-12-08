const PUBLIC_REVALIDATION = "public, max-age=0, must-revalidate";
const PAGE_TYPES = new Set(["blogs", "collections"]);

export function generatedPageKey(type, slug) {
  const kind = String(type || "");
  const value = String(slug || "");
  if (!PAGE_TYPES.has(kind) || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)) {
    throw new TypeError("Invalid generated page identity.");
  }
  return "generated-pages/" + kind + "/" + value + ".html";
}

export function matchesPageEtag(request, etag) {
  if (!etag) return false;
  const supplied = (request.headers.get("If-None-Match") || "").split(",").map(value => value.trim());
  return supplied.includes("*") || supplied.some(value =>
    value === etag || (value.startsWith("W/") ? value.slice(2) : value) === etag
  );
}

export async function storeGeneratedPage(env, type, slug, html, metadata = {}) {
  const bucket = env && env.BLOG_MEDIA;
  if (!bucket || typeof bucket.put !== "function") return null;
  const key = generatedPageKey(type, slug);
  const body = String(html ?? "");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(body));
  const sha256 = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  const generatedAt = new Date().toISOString();
  await bucket.put(key, body, {
    httpMetadata: {
      contentType: "text/html; charset=utf-8",
      cacheControl: PUBLIC_REVALIDATION
    },
    customMetadata: {
      kind: String(type),
      slug: String(slug),
      sha256,
      generatedAt,
      updatedAt: String(metadata.updatedAt || "")
    }
  });
  return { key, etag: '"' + sha256 + '"', generatedAt };
}

export async function readGeneratedPage(request, env, type, slug) {
  if (!request || request.method !== "GET") return null;
  const bucket = env && env.BLOG_MEDIA;
  if (!bucket || typeof bucket.get !== "function") return null;
  const startedAt = Date.now();
  const object = await bucket.get(generatedPageKey(type, slug));
  if (!object) return null;
  const sha256 = object.customMetadata && object.customMetadata.sha256;
  const etag = sha256 ? '"' + sha256 + '"' : (object.httpEtag || "");
  const headers = new Headers({
    "Content-Type": object.httpMetadata && object.httpMetadata.contentType || "text/html; charset=utf-8",
    "Cache-Control": object.httpMetadata && object.httpMetadata.cacheControl || PUBLIC_REVALIDATION,
    "X-JA-Page-Source": "r2-generated",
    "Server-Timing": "r2;dur=" + Math.max(0, Date.now() - startedAt)
  });
  if (object.customMetadata && object.customMetadata.generatedAt) headers.set("X-JA-Generated-At", object.customMetadata.generatedAt);
  if (etag) headers.set("ETag", etag);
  if (object.uploaded instanceof Date && !Number.isNaN(object.uploaded.getTime())) {
    headers.set("Last-Modified", object.uploaded.toUTCString());
  }
  if (matchesPageEtag(request, etag)) return new Response(null, { status: 304, headers });
  return new Response(object.body, { status: 200, headers });
}

export async function deleteGeneratedPage(env, type, slug) {
  const bucket = env && env.BLOG_MEDIA;
  if (!bucket || typeof bucket.delete !== "function") return false;
  await bucket.delete(generatedPageKey(type, slug));
  return true;
}
