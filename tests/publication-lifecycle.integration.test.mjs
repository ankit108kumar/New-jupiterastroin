import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import worker,{processPublicationRetries} from "../src/worker.js";
import { enqueuePublicationRetry,deleteGeneratedPage } from "../src/published-pages.js";

const template=await readFile(new URL("../public/collection-entry.html",import.meta.url),"utf8");

function d1Adapter(database){
  return {
    prepare(sql){
      let values=[];
      const statement={
        bind(...args){values=args;return statement;},
        async run(){
          const result=database.prepare(sql).run(...values);
          return {success:true,meta:{changes:Number(result.changes||0),last_row_id:Number(result.lastInsertRowid||0)}};
        },
        async first(){return database.prepare(sql).get(...values)||null;},
        async all(){return {results:database.prepare(sql).all(...values)};}
      };
      return statement;
    }
  };
}
function makeBucket(){
  const objects=new Map();
  return {objects,
    async put(key,body,options){
      const etag='"r2-'+(objects.size+1)+'-'+Date.now()+'"';
      objects.set(key,{body:String(body),etag,customMetadata:options.customMetadata,httpMetadata:options.httpMetadata});
      return {etag};
    },
    async get(key){return objects.get(key)||null;},
    async delete(key){objects.delete(key);}
  };
}
function installCache(){
  const previous=globalThis.caches;
  Object.defineProperty(globalThis,"caches",{configurable:true,value:{default:{
    async match(){return null;},async put(){},async delete(){return true;}
  }}});
  return ()=>{if(previous===undefined)delete globalThis.caches;else Object.defineProperty(globalThis,"caches",{configurable:true,value:previous});};
}
function insertRecords(db){
  const stamp="2026-12-12T08:00:00.000Z";
  db.prepare("INSERT INTO blog_articles(slug,title,excerpt,category,author,body,status,pinned,created_by_email,created_at,updated_at,published_at) VALUES(?,?,?,?,?,?, 'pending',0,?,?,?,NULL)")
    .run("lifecycle-blog","Lifecycle Blog v1","Summary","Research","Editor","<p>Blog version one</p>","editor@example.com",stamp,stamp);
  db.prepare("INSERT INTO collection_entries(slug,title,collection_type,summary,body,structured_data,author,status,created_by_email,created_at,updated_at,published_at) VALUES(?,?,?,?,?,?,?,'pending',?,?,?,NULL)")
    .run("lifecycle-collection","Lifecycle Collection v1","mantra","Summary","<p>Collection version one</p>","{}","Editor","editor@example.com",stamp,stamp);
  return {blog:db.prepare("SELECT * FROM blog_articles WHERE slug=?").get("lifecycle-blog"),
    collection:db.prepare("SELECT * FROM collection_entries WHERE slug=?").get("lifecycle-collection")};
}

test("Blog and Collection publication lifecycle stays consistent across D1, R2 and public reads",async()=>{
  const database=new DatabaseSync(":memory:");
  const db=d1Adapter(database),bucket=makeBucket(),restoreCache=installCache();
  const env={VISITOR_DB:db,BLOG_MEDIA:bucket,ASSETS:{async fetch(request){
    const pathname=new URL(request.url).pathname;
    if(pathname==="/collection-entry.html")return new Response(template,{headers:{"Content-Type":"text/html; charset=utf-8"}});
    return new Response("Not found",{status:404});
  }}};
  const ctx={waitUntil(promise){Promise.resolve(promise).catch(()=>{});}};
  try{
    // The production retry worker provisions the same D1 schemas and indexes used by the CMS.
    await processPublicationRetries(env);
    const records=insertRecords(database);
    for(const [type,record] of Object.entries(records))await enqueuePublicationRetry(db,type,record.id,record.slug,new Error("initial publish"),record.updated_at);
    await processPublicationRetries(env);

    for(const [type,record] of Object.entries(records)){
      const table=type==="blog"?"blog_articles":"collection_entries";
      const folder=type==="blog"?"blogs":"collections";
      const published=database.prepare("SELECT status,is_draft,updated_at FROM "+table+" WHERE id=?").get(record.id);
      assert.equal(published.status,"published",type+" should be published in D1");
      assert.equal(published.is_draft,0);
      const key="generated-pages/"+folder+"/"+record.slug+".html";
      assert.ok(bucket.objects.has(key),type+" generated page should exist in R2");
      assert.equal(bucket.objects.get(key).customMetadata.updatedAt,record.updated_at);
      assert.match(bucket.objects.get(key).body,new RegExp(type==="blog"?"Blog version one":"Collection version one"));
    }

    // Simulate an editor update: D1's new updated_at version is queued and the retry replaces R2.
    for(const [type,record] of Object.entries(records)){
      const table=type==="blog"?"blog_articles":"collection_entries";
      const bodyColumn=type==="blog"?"body":"body";
      const title=type==="blog"?"Lifecycle Blog v2":"Lifecycle Collection v2";
      const body=type==="blog"?"<p>Blog version two</p>":"<p>Collection version two</p>";
      const updatedAt="2026-12-12T08:15:00.000Z";
      database.prepare("UPDATE "+table+" SET title=?, "+bodyColumn+"=?, updated_at=? WHERE id=?").run(title,body,updatedAt,record.id);
      await enqueuePublicationRetry(db,type,record.id,record.slug,new Error("editor update"),updatedAt);
    }
    await processPublicationRetries(env);
    for(const [type,record] of Object.entries(records)){
      const folder=type==="blog"?"blogs":"collections";
      const key="generated-pages/"+folder+"/"+record.slug+".html";
      const object=bucket.objects.get(key);
      assert.equal(object.customMetadata.updatedAt,"2026-12-12T08:15:00.000Z");
      assert.match(object.body,new RegExp(type==="blog"?"Blog version two":"Collection version two"));
      assert.doesNotMatch(object.body,new RegExp(type==="blog"?"Blog version one":"Collection version one"));
    }

    // Public detail routes must serve the latest generated artifact, not a stale version.
    for(const [type,record] of Object.entries(records)){
      const folder=type==="blog"?"blogs":"collections";
      const response=await worker.fetch(new Request("https://jupiterastro.in/"+folder+"/"+record.slug+".html",{headers:{Accept:"application/json"}}),env,ctx);
      assert.equal(response.status,200);
      assert.match(await response.text(),new RegExp(type==="blog"?"Lifecycle Blog v2":"Lifecycle Collection v2"));
    }

    // Unpublish and delete the generated page. Public listing and detail must no longer expose it.
    for(const [type,record] of Object.entries(records)){
      const table=type==="blog"?"blog_articles":"collection_entries";
      const folder=type==="blog"?"blogs":"collections";
      const key="generated-pages/"+folder+"/"+record.slug+".html";
      database.prepare("UPDATE "+table+" SET status='rejected',updated_at=? WHERE id=?").run("2026-12-12T08:30:00.000Z",record.id);
      await deleteGeneratedPage(env,folder,record.slug);
      assert.equal(bucket.objects.has(key),false);
      const response=await worker.fetch(new Request("https://jupiterastro.in/"+folder+"/"+record.slug+".html",{headers:{Accept:"application/json"}}),env,ctx);
      assert.equal(response.status,404,type+" unpublishing must remove public page access");
    }

    const blogListing=await worker.fetch(new Request("https://jupiterastro.in/api/blogs"),env,ctx);
    const collectionListing=await worker.fetch(new Request("https://jupiterastro.in/api/collections"),env,ctx);
    assert.equal(blogListing.status,200);assert.equal(collectionListing.status,200);
    assert.doesNotMatch(await blogListing.text(),/lifecycle-blog/);
    assert.doesNotMatch(await collectionListing.text(),/lifecycle-collection/);
  }finally{
    restoreCache();
    database.close();
  }
});
