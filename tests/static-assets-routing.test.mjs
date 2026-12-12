import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import worker from "../src/worker.js";

const wrangler=JSON.parse(fs.readFileSync(new URL("../wrangler.jsonc",import.meta.url),"utf8"));

test("Cloudflare Worker-first routing bypasses the welcome backdrop and public static assets",()=>{
  const rules=wrangler.assets?.run_worker_first||[];
  assert.ok(rules.includes("/*"));
  for(const rule of ["!/welcome-background.webp","!/images/*.webp","!/*.css","!/*.js","!/*.svg","!/*.woff2","!/research/css/*","!/research/js/*","!/research/data/*"]){
    assert.ok(rules.includes(rule),"missing static asset bypass rule: "+rule);
  }
  assert.equal(rules.some(rule=>rule.startsWith("!/media/blogs/")),false,"R2-backed media must not bypass the Worker");
});

test("R2-backed /media/blogs requests are served through the Worker with immutable cache headers",async()=>{
  const calls=[];
  const object={
    body:"webp-test-content",
    httpEtag:'"r2-object-etag"',
    writeHttpMetadata(headers){headers.set("Content-Type","image/webp");}
  };
  const response=await worker.fetch(new Request("https://jupiterastro.in/media/blogs/hash123/featured.webp"),{
    BLOG_MEDIA:{async get(key){calls.push(key);return object;}}
  },{waitUntil(){}});
  assert.equal(response.status,200);
  assert.deepEqual(calls,["blogs/hash123/featured.webp"]);
  assert.equal(response.headers.get("Content-Type"),"image/webp");
  assert.equal(response.headers.get("ETag"),'"r2-object-etag"');
  assert.equal(response.headers.get("Cache-Control"),"public, max-age=31536000, immutable");
  assert.equal(await response.text(),"webp-test-content");
});

test("missing R2-backed media returns a clean 404 without falling through to static assets",async()=>{
  const response=await worker.fetch(new Request("https://jupiterastro.in/media/blogs/missing/featured.webp"),{
    BLOG_MEDIA:{async get(){return null;}}
  },{waitUntil(){}});
  assert.equal(response.status,404);
});
