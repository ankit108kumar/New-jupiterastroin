const PUBLIC_REVALIDATION = "public, max-age=0, must-revalidate";
const PAGE_TYPES = new Set(["blogs", "collections"]);
// Increment whenever the generated Blog or Collection HTML contract changes.
export const GENERATED_PAGE_TEMPLATE_VERSION = "17";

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
  if (!bucket || typeof bucket.put !== "function") throw new Error("BLOG_MEDIA R2 binding is unavailable; generated page was not stored.");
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
      updatedAt: String(metadata.updatedAt || ""),
      templateVersion: GENERATED_PAGE_TEMPLATE_VERSION,
      publicationState: "published"
    }
  });
  // Purge the local-colo HTML cache whenever a new generated version is stored.
  try {
    const cache = typeof caches !== "undefined" && caches.default;
    if (cache) await cache.delete(new Request("https://jupiterastro.in/" + type + "/" + slug + ".html", { method: "GET" }));
  } catch (error) {
    console.warn("Generated page edge-cache invalidation failed", type, slug, error);
  }
  return { key, etag: '"' + sha256 + '"', generatedAt };
}

export async function readGeneratedPage(request, env, type, slug, expectedUpdatedAt = null) {
  if (!request || request.method !== "GET") return null;
  const bucket = env && env.BLOG_MEDIA;
  if (!bucket || typeof bucket.get !== "function") return null;
  const startedAt = Date.now();
  const object = await bucket.get(generatedPageKey(type, slug));
  if (!object) return null;
  // Old R2 HTML must be rebuilt from D1/current templates after a renderer deployment.
  // Missing versions are treated as stale so pre-versioned objects refresh automatically.
  const metadata = object.customMetadata || {};
  if (metadata.templateVersion !== GENERATED_PAGE_TEMPLATE_VERSION) return null;
  if (metadata.publicationState !== "published") return null;
  if (expectedUpdatedAt != null && String(metadata.updatedAt || "") !== String(expectedUpdatedAt || "")) return null;
  const sha256 = object.customMetadata && object.customMetadata.sha256;
  const etag = sha256 ? '"' + sha256 + '"' : (object.httpEtag || "");
  const headers = new Headers({
    "Content-Type": object.httpMetadata && object.httpMetadata.contentType || "text/html; charset=utf-8",
    "Cache-Control": object.httpMetadata && object.httpMetadata.cacheControl || PUBLIC_REVALIDATION,
    "X-JA-Page-Source": "r2-generated",
    "Server-Timing": "r2;dur=" + Math.max(0, Date.now() - startedAt)
  });
  if (metadata.generatedAt) headers.set("X-JA-Generated-At", metadata.generatedAt);
  headers.set("X-JA-Template-Version", GENERATED_PAGE_TEMPLATE_VERSION);
  if (etag) headers.set("ETag", etag);
  if (object.uploaded instanceof Date && !Number.isNaN(object.uploaded.getTime())) {
    headers.set("Last-Modified", object.uploaded.toUTCString());
  }
  if (matchesPageEtag(request, etag)) return new Response(null, { status: 304, headers });
  return new Response(object.body, { status: 200, headers });
}

// Mark a just-written generated artifact as superseded only if it is still
// the exact R2 object version observed. R2 conditional writes prevent a stale
// retry from overwriting a newer concurrent publication. If the object has no
// ETag or has already changed, leave it untouched; D1 metadata checks still
// prevent it from being served as the current version.
export async function markGeneratedPageSupersededIfVersion(env,type,slug,expectedUpdatedAt) {
  const bucket=env&&env.BLOG_MEDIA;
  if(!bucket||typeof bucket.get!=="function"||typeof bucket.put!=="function")return false;
  const key=generatedPageKey(type,slug);
  const object=await bucket.get(key);
  if(!object||!object.etag)return false;
  const metadata=object.customMetadata||{};
  if(String(metadata.updatedAt||"")!==String(expectedUpdatedAt||"")||metadata.publicationState!=="published")return false;
  const nextMetadata={...metadata,publicationState:"superseded",supersededAt:new Date().toISOString()};
  const result=await bucket.put(key,object.body,{
    httpMetadata:object.httpMetadata,
    customMetadata:nextMetadata,
    onlyIf:{etagMatches:object.etag}
  });
  if(!result)return false;
  try{
    const cache=typeof caches!=="undefined"&&caches.default;
    if(cache)await cache.delete(new Request("https://jupiterastro.in/"+type+"/"+slug+".html",{method:"GET"}));
  }catch(error){console.warn("Superseded page edge-cache invalidation failed",type,slug,error);}
  return true;
}

export async function deleteGeneratedPage(env, type, slug) {
  const bucket = env && env.BLOG_MEDIA;
  if (!bucket || typeof bucket.delete !== "function") return false;
  await bucket.delete(generatedPageKey(type, slug));
  try {
    const cache = typeof caches !== "undefined" && caches.default;
    if (cache) await cache.delete(new Request("https://jupiterastro.in/" + type + "/" + slug + ".html", { method: "GET" }));
  } catch (error) {
    console.warn("Deleted page edge-cache invalidation failed", type, slug, error);
  }
  return true;
}

// Clear the anonymous listing cache immediately after a CMS record mutation.
export async function invalidatePublicListingCache(env, type) {
  const kind = String(type || "");
  if (kind !== "blogs" && kind !== "collections") return false;
  try {
    const cache = typeof caches !== "undefined" && caches.default;
    if (!cache) return false;
    await cache.delete(new Request("https://jupiterastro.in/api/" + kind, { method: "GET" }));
    return true;
  } catch (error) {
    console.warn("Public listing cache invalidation failed", kind, error);
    return false;
  }
}


export async function ensurePublicationQueue(db) {
  if (!db) throw new Error("D1 database is required for the publication retry queue.");
  await db.prepare(`CREATE TABLE IF NOT EXISTS cms_publication_jobs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    entity_type TEXT NOT NULL CHECK(entity_type IN ('blog','collection')),
    entity_id INTEGER NOT NULL,
    slug TEXT NOT NULL,
    expected_updated_at TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','processing','failed','dead')),
    attempts INTEGER NOT NULL DEFAULT 0,
    next_attempt_at TEXT NOT NULL,
    last_error TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE(entity_type,entity_id)
  )`).run();
  // Upgrade installations created before version-bound publication retries.
  try { await db.prepare("ALTER TABLE cms_publication_jobs ADD COLUMN expected_updated_at TEXT NOT NULL DEFAULT ''").run(); }
  catch (error) { if (!String(error).toLowerCase().includes("duplicate column")) throw error; }
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_cms_publication_jobs_due ON cms_publication_jobs(status,next_attempt_at)").run();
}
export async function enqueuePublicationRetry(db,type,id,slug,error,expectedUpdatedAt="") {
  await ensurePublicationQueue(db);
  const now=new Date().toISOString();
  await db.prepare(`INSERT INTO cms_publication_jobs(entity_type,entity_id,slug,expected_updated_at,status,attempts,next_attempt_at,last_error,created_at,updated_at)
    VALUES(?,?,?,?, 'pending',0,?,?,?,?)
    ON CONFLICT(entity_type,entity_id) DO UPDATE SET slug=excluded.slug,expected_updated_at=excluded.expected_updated_at,status='pending',attempts=0,next_attempt_at=excluded.next_attempt_at,last_error=excluded.last_error,updated_at=excluded.updated_at`)
    .bind(type,Number(id),String(slug),String(expectedUpdatedAt||""),now,String(error&&error.message||error||"Publication failed").slice(0,1000),now,now).run();
}
export async function removePublicationRetry(db,type,id,expectedUpdatedAt=null) {
  await ensurePublicationQueue(db);
  if (expectedUpdatedAt == null) {
    await db.prepare("DELETE FROM cms_publication_jobs WHERE entity_type=? AND entity_id=?").bind(type,Number(id)).run();
    return;
  }
  await db.prepare("DELETE FROM cms_publication_jobs WHERE entity_type=? AND entity_id=? AND expected_updated_at=?").bind(type,Number(id),String(expectedUpdatedAt)).run();
}
export async function duePublicationRetries(db,limit=10) {
  await ensurePublicationQueue(db);
  const now=new Date().toISOString();
  const result=await db.prepare(`SELECT * FROM cms_publication_jobs
    WHERE (status IN ('pending','failed') AND next_attempt_at<=?)
       OR (status='processing' AND julianday(updated_at)<=julianday('now','-15 minutes'))
    ORDER BY next_attempt_at,id LIMIT ?`).bind(now,Math.max(1,Math.min(50,Number(limit)||10))).all();
  return result.results||[];
}
export async function markPublicationRetryProcessing(db,job) {
  const id=typeof job==="object"?job.id:job;
  const expected=typeof job==="object"?String(job.expected_updated_at||""):"";
  const now=new Date().toISOString();
  const result=await db.prepare("UPDATE cms_publication_jobs SET status='processing',updated_at=? WHERE id=? AND (status IN ('pending','failed') OR (status='processing' AND julianday(updated_at)<=julianday('now','-15 minutes'))) AND expected_updated_at=?").bind(now,Number(id),expected).run();
  return Number(result.meta?.changes||0)>0;
}
export async function markPublicationRetryFailed(db,job,error) {
  const attempts=Number(job.attempts||0)+1,terminal=attempts>=8;
  const delay=Math.min(86400000,60000*Math.pow(2,Math.min(attempts-1,10)));
  const result=await db.prepare("UPDATE cms_publication_jobs SET status=?,attempts=?,next_attempt_at=?,last_error=?,updated_at=? WHERE id=? AND expected_updated_at=? AND status='processing'")
    .bind(terminal?"dead":"failed",attempts,new Date(Date.now()+delay).toISOString(),String(error&&error.message||error||"Publication retry failed").slice(0,1000),new Date().toISOString(),Number(job.id),String(job.expected_updated_at||"")).run();
  return Number(result.meta?.changes||0)>0;
}


// Short-lived edge cache for anonymous public listing JSON. This avoids repeat
// D1 reads without caching authenticated CMS responses or hashing every body.
export async function cachedPublicResponse(request, env, buildResponse, ttlSeconds = 120) {
  if (!request || request.method !== "GET") return buildResponse();
  const cache = typeof caches !== "undefined" && caches.default;
  const url = new URL(request.url);
  const key = new Request(url.toString(), { method: "GET" });
  if (cache) {
    try {
      const hit = await cache.match(key);
      if (hit) {
        const headers = new Headers(hit.headers);
        headers.set("Cache-Control", "public, max-age=0, must-revalidate");
        headers.set("X-JA-Listing-Cache", "HIT");
        return new Response(hit.body, { status: hit.status, statusText: hit.statusText, headers });
      }
    } catch (error) {
      console.warn("Public listing cache read failed; querying D1", error);
    }
  }
  const response = await buildResponse();
  if (response.status !== 200 || !cache) return response;
  const headers = new Headers(response.headers);
  const cacheHeaders = new Headers(headers);
  cacheHeaders.set("Cache-Control", "public, max-age=" + Math.max(1, Number(ttlSeconds) || 120));
  cacheHeaders.set("X-JA-Listing-Cache", "STORED");
  const cached = new Response(response.clone().body, { status: response.status, statusText: response.statusText, headers: cacheHeaders });
  try { await cache.put(key, cached); }
  catch (error) { console.warn("Public listing cache write failed", error); }
  headers.set("Cache-Control", "public, max-age=0, must-revalidate");
  headers.set("X-JA-Listing-Cache", "MISS");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}


// Short-lived Cloudflare edge cache for anonymous published HTML. Browser
// clients revalidate while repeat visits in the same colo avoid D1/R2 work.
export async function cachedPublicPage(request, buildResponse, ttlSeconds = 180) {
  if (!request || request.method !== "GET") return buildResponse();
  const cache = typeof caches !== "undefined" && caches.default;
  if (!cache) return buildResponse();
  const url = new URL(request.url);
  url.search = "";
  const key = new Request(url.toString(), { method: "GET" });
  try {
    const hit = await cache.match(key);
    if (hit) {
      const headers = new Headers(hit.headers);
      headers.set("Cache-Control", "public, max-age=0, must-revalidate");
      headers.set("X-JA-Page-Cache", "HIT");
      const etag = headers.get("ETag");
      if (matchesPageEtag(request, etag)) {
        headers.delete("Content-Length");
        return new Response(null, { status: 304, headers });
      }
      return new Response(hit.body, { status: hit.status, statusText: hit.statusText, headers });
    }
  } catch (error) {
    console.warn("Public page cache read failed; rebuilding page", error);
  }
  const response = await buildResponse();
  if (!response || response.status !== 200 || !response.headers.get("Content-Type")?.toLowerCase().includes("text/html") || response.headers.has("Set-Cookie")) return response;
  const storedHeaders = new Headers(response.headers);
  storedHeaders.set("Cache-Control", "public, max-age=" + Math.max(1, Number(ttlSeconds) || 180));
  storedHeaders.set("X-JA-Page-Cache", "STORED");
  try {
    await cache.put(key, new Response(response.clone().body, { status: response.status, statusText: response.statusText, headers: storedHeaders }));
  } catch (error) {
    console.warn("Public page cache write failed", error);
  }
  const headers = new Headers(response.headers);
  headers.set("Cache-Control", "public, max-age=0, must-revalidate");
  headers.set("X-JA-Page-Cache", "MISS");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
