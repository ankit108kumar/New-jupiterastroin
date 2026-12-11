import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import worker, { processPublicationRetries } from "../src/worker.js";

const template=await readFile(new URL("../public/collection-entry.html",import.meta.url),"utf8");

function makeDb(type,{versionDrift=false}={}){
  const table=type==="blog"?"blog_articles":"collection_entries";
  const record=type==="blog"
    ?{id:41,slug:"retry-blog",title:"Retry Blog",excerpt:"Excerpt",category:"Research",author:"Editor",body:"<p>Current blog body</p>",status:"pending",is_draft:0,created_at:"2026-12-11T10:00:00.000Z",updated_at:"2026-12-11T11:00:00.000Z",published_at:null}
    :{id:42,slug:"retry-collection",title:"Retry Collection",summary:"Summary",collection_type:"mantra",author:"Editor",body:"<p>Current collection body</p>",structured_data:"{}",status:"pending",is_draft:0,created_at:"2026-12-11T10:00:00.000Z",updated_at:"2026-12-11T11:00:00.000Z",published_at:null};
  const job={id:7,entity_type:type,entity_id:record.id,slug:record.slug,expected_updated_at:record.updated_at,status:"pending",attempts:0};
  const calls=[];
  return {record,job,calls,prepare(sql){
    const call={sql,values:[]};calls.push(call);
    const statement={
      bind(...values){call.values=values;return statement;},
      async run(){return {success:true,meta:{changes:1,last_row_id:1}};},
      async first(){
        if(sql.includes("SELECT * FROM "+table+" WHERE id=?"))return {...record};
        if(sql.includes("SELECT status,is_draft,updated_at,slug FROM "+table))return {...record,...(versionDrift?{updated_at:"2026-12-11T11:30:00.000Z"}:{})};
        if(sql.includes("SELECT updated_at FROM "+table))return {updated_at:record.updated_at};
        return null;
      },
      async all(){
        if(sql.includes("SELECT * FROM cms_publication_jobs"))return {results:[job]};
        return {results:[]};
      }
    };
    return statement;
  }};
}

function makeBucket({failPut=false}={}){
  const objects=new Map();
  return {objects,async put(key,body,options){if(failPut)throw new Error("simulated R2 outage");objects.set(key,{body,customMetadata:options.customMetadata,httpMetadata:options.httpMetadata});},async get(key){return objects.get(key)||null;},async delete(key){objects.delete(key);}};
}

for(const type of ["blog","collection"]){
  test("successful "+type+" retry invalidates its public listing cache",async()=>{
    const db=makeDb(type),bucket=makeBucket(),deleted=[];
    const previous=globalThis.caches;
    Object.defineProperty(globalThis,"caches",{configurable:true,value:{default:{async delete(request){deleted.push(new URL(request.url).pathname);return true;}}}});
    try{
      await processPublicationRetries({
        VISITOR_DB:db,
        BLOG_MEDIA:bucket,
        ASSETS:{async fetch(){return new Response(template,{headers:{"Content-Type":"text/html; charset=utf-8"}})}}
      });
      const listing=type==="blog"?"/api/blogs":"/api/collections";
      assert.ok(deleted.includes(listing),"successful retry must invalidate the matching public listing");
      const key="generated-pages/"+(type==="blog"?"blogs":"collections")+"/"+db.record.slug+".html";
      assert.ok(bucket.objects.has(key),"successful retry must persist generated HTML in R2");
      assert.equal(bucket.objects.get(key).customMetadata.updatedAt,db.record.updated_at);
      assert.ok(db.calls.some(call=>call.sql.includes("SET status='published'")),"successful retry must finalize the D1 record");
      assert.ok(db.calls.some(call=>call.sql.includes("INSERT INTO cms_audit_log")&&call.values[2]==="publish_retry_succeeded"),"successful retry must bind the expected audit action");
    }finally{
      if(previous===undefined)delete globalThis.caches;
      else Object.defineProperty(globalThis,"caches",{configurable:true,value:previous});
    }
  });
}

for(const type of ["blog","collection"]){
  test("failed "+type+" retry does not invalidate a public listing or publish the D1 row",async()=>{
    const db=makeDb(type),bucket=makeBucket({failPut:true}),deleted=[];
    const previous=globalThis.caches;
    Object.defineProperty(globalThis,"caches",{configurable:true,value:{default:{async delete(request){deleted.push(new URL(request.url).pathname);return true;}}}});
    try{
      await processPublicationRetries({
        VISITOR_DB:db,
        BLOG_MEDIA:bucket,
        ASSETS:{async fetch(){return new Response(template,{headers:{"Content-Type":"text/html; charset=utf-8"}})}}
      });
      assert.equal(deleted.includes(type==="blog"?"/api/blogs":"/api/collections"),false);
      assert.equal(db.calls.some(call=>call.sql.includes("SET status='published'")),false);
      assert.equal(bucket.objects.size,0);
      assert.ok(db.calls.some(call=>call.sql.includes("SET status=?,attempts=?")),"failed retry must retain bounded retry/backoff handling");
    }finally{
      if(previous===undefined)delete globalThis.caches;
      else Object.defineProperty(globalThis,"caches",{configurable:true,value:previous});
    }
  });
}

function publicPageDb(type,record){
  const table=type==="blog"?"blog_articles":"collection_entries";
  return {prepare(sql){const statement={bind(){return statement;},async first(){
    if(sql.includes("SELECT * FROM "+table+" WHERE slug=?"))return record;
    return null;
  },async run(){return {meta:{changes:1}};},async all(){return {results:[]};}};return statement;}};
}

for(const type of ["blog","collection"]){
  test("Worker public "+type+" cold-cache route renders current D1 content and backfills R2",async()=>{
    const record=type==="blog"
      ?{id:51,slug:"cold-blog",title:"Cold Blog Current",excerpt:"Excerpt",category:"Research",author:"Editor",body:"<p>Current blog content</p>",status:"published",is_draft:0,created_at:"2026-12-11T10:00:00.000Z",updated_at:"2026-12-11T12:00:00.000Z",published_at:"2026-12-11T12:00:00.000Z"}
      :{id:52,slug:"cold-collection",title:"Cold Collection Current",summary:"Summary",collection_type:"mantra",author:"Editor",body:"<p>Current collection content</p>",structured_data:"{}",status:"published",is_draft:0,created_at:"2026-12-11T10:00:00.000Z",updated_at:"2026-12-11T12:00:00.000Z",published_at:"2026-12-11T12:00:00.000Z"};
    const objects=new Map(),bucket={async get(key){return objects.get(key)||null;},async put(key,body,options){objects.set(key,{body,customMetadata:options.customMetadata,httpMetadata:options.httpMetadata});},async delete(key){objects.delete(key);}};
    const previous=globalThis.caches;
    Object.defineProperty(globalThis,"caches",{configurable:true,value:{default:{async match(){return null;},async put(){},async delete(){return true;}}}});
    try{
      const path=(type==="blog"?"/blogs/":"/collections/")+record.slug+".html";
      const response=await worker.fetch(new Request("https://jupiterastro.in"+path),{
        VISITOR_DB:publicPageDb(type,record),BLOG_MEDIA:bucket,
        ASSETS:{async fetch(request){assert.equal(new URL(request.url).pathname,"/collection-entry.html");return new Response(template,{headers:{"Content-Type":"text/html; charset=utf-8"}});}}
      },{waitUntil(){}});
      assert.equal(response.status,200);
      const html=await response.text();
      assert.match(html,new RegExp(record.title));
      assert.match(html,/data-ssr-rendered="true"/);
      const key="generated-pages/"+(type==="blog"?"blogs":"collections")+"/"+record.slug+".html";
      assert.ok(objects.has(key),"cold-cache route must backfill the generated R2 page");
      assert.equal(objects.get(key).customMetadata.updatedAt,record.updated_at);
    }finally{
      if(previous===undefined)delete globalThis.caches;
      else Object.defineProperty(globalThis,"caches",{configurable:true,value:previous});
    }
  });
}

test("Blog cold-cache response remains successful when R2 backfill fails",async()=>{
  const record={id:61,slug:"backfill-failure",title:"D1 remains available",excerpt:"Excerpt",category:"Research",author:"Editor",body:"<p>Current D1 article</p>",status:"published",is_draft:0,created_at:"2026-12-11T10:00:00.000Z",updated_at:"2026-12-11T13:00:00.000Z",published_at:"2026-12-11T13:00:00.000Z"};
  const previous=globalThis.caches;
  Object.defineProperty(globalThis,"caches",{configurable:true,value:{default:{async match(){return null;},async put(){},async delete(){return true;}}}});
  try{
    const response=await worker.fetch(new Request("https://jupiterastro.in/blogs/backfill-failure.html"),{
      VISITOR_DB:publicPageDb("blog",record),
      BLOG_MEDIA:{async get(){return null;},async put(){throw new Error("simulated R2 outage");}},
      ASSETS:{async fetch(){return new Response(template,{headers:{"Content-Type":"text/html; charset=utf-8"}});}}
    },{waitUntil(){}});
    assert.equal(response.status,200);
    assert.match(await response.text(),/D1 remains available/);
  }finally{
    if(previous===undefined)delete globalThis.caches;
    else Object.defineProperty(globalThis,"caches",{configurable:true,value:previous});
  }
});

test("Blog public route rejects stale R2 metadata and renders the current D1 version",async()=>{
  const record={id:62,slug:"stale-artifact",title:"Current D1 title",excerpt:"Excerpt",category:"Research",author:"Editor",body:"<p>Current D1 version</p>",status:"published",is_draft:0,created_at:"2026-12-11T10:00:00.000Z",updated_at:"2026-12-11T14:00:00.000Z",published_at:"2026-12-11T14:00:00.000Z"};
  const objects=new Map([["generated-pages/blogs/stale-artifact.html",{body:"<html>STALE VERSION</html>",customMetadata:{templateVersion:"17",publicationState:"published",updatedAt:"2026-12-10T10:00:00.000Z"},httpMetadata:{"content-type":"text/html"}}]]);
  const previous=globalThis.caches;
  Object.defineProperty(globalThis,"caches",{configurable:true,value:{default:{async match(){return null;},async put(){},async delete(){return true;}}}});
  try{
    const response=await worker.fetch(new Request("https://jupiterastro.in/blogs/stale-artifact.html"),{
      VISITOR_DB:publicPageDb("blog",record),
      BLOG_MEDIA:{async get(key){return objects.get(key)||null;},async put(key,body,options){objects.set(key,{body,customMetadata:options.customMetadata,httpMetadata:options.httpMetadata});}},
      ASSETS:{async fetch(){return new Response(template,{headers:{"Content-Type":"text/html; charset=utf-8"}});}}
    },{waitUntil(){}});
    assert.equal(response.status,200);
    const html=await response.text();
    assert.match(html,/Current D1 title/);
    assert.doesNotMatch(html,/STALE VERSION/);
    assert.equal(objects.get("generated-pages/blogs/stale-artifact.html").customMetadata.updatedAt,record.updated_at);
  }finally{
    if(previous===undefined)delete globalThis.caches;
    else Object.defineProperty(globalThis,"caches",{configurable:true,value:previous});
  }
});

for(const type of ["blog","collection"]){
  test("superseded "+type+" retry cannot finalize or invalidate the listing",async()=>{
    const db=makeDb(type,{versionDrift:true}),bucket=makeBucket(),deleted=[];
    const previous=globalThis.caches;
    Object.defineProperty(globalThis,"caches",{configurable:true,value:{default:{async delete(request){deleted.push(new URL(request.url).pathname);return true;}}}});
    try{
      await processPublicationRetries({
        VISITOR_DB:db,
        BLOG_MEDIA:bucket,
        ASSETS:{async fetch(){return new Response(template,{headers:{"Content-Type":"text/html; charset=utf-8"}})}}
      });
      assert.equal(db.calls.some(call=>call.sql.includes("SET status='published'")),false);
      assert.equal(deleted.includes(type==="blog"?"/api/blogs":"/api/collections"),false);
      assert.equal(bucket.objects.size,0,"superseded content must not be stored as the current public page");
    }finally{
      if(previous===undefined)delete globalThis.caches;
      else Object.defineProperty(globalThis,"caches",{configurable:true,value:previous});
    }
  });
}

test("public Blog HTML supports version-matched ETag revalidation",async()=>{
  const record={id:63,slug:"etag-page",title:"ETag Article",excerpt:"Excerpt",category:"Research",author:"Editor",body:"<p>ETag body</p>",status:"published",is_draft:0,created_at:"2026-12-11T10:00:00.000Z",updated_at:"2026-12-11T15:00:00.000Z",published_at:"2026-12-11T15:00:00.000Z"};
  const objects=new Map(),bucket={async get(key){return objects.get(key)||null;},async put(key,body,options){objects.set(key,{body,customMetadata:options.customMetadata,httpMetadata:options.httpMetadata});},async delete(key){objects.delete(key);}};
  const previous=globalThis.caches;
  Object.defineProperty(globalThis,"caches",{configurable:true,value:{default:{async match(){return null;},async put(){},async delete(){return true;}}}});
  try{
    const env={VISITOR_DB:publicPageDb("blog",record),BLOG_MEDIA:bucket,ASSETS:{async fetch(){return new Response(template,{headers:{"Content-Type":"text/html; charset=utf-8"}});}}};
    const first=await worker.fetch(new Request("https://jupiterastro.in/blogs/etag-page.html"),env,{waitUntil(){}});
    assert.equal(first.status,200);
    const etag=first.headers.get("ETag");
    assert.ok(etag);
    const second=await worker.fetch(new Request("https://jupiterastro.in/blogs/etag-page.html",{headers:{"If-None-Match":etag}}),env,{waitUntil(){}});
    assert.equal(second.status,304);
  }finally{
    if(previous===undefined)delete globalThis.caches;
    else Object.defineProperty(globalThis,"caches",{configurable:true,value:previous});
  }
});
