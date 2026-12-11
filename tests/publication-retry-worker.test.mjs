import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { processPublicationRetries } from "../src/worker.js";

const template=await readFile(new URL("../public/collection-entry.html",import.meta.url),"utf8");

function makeDb(type){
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
        if(sql.includes("SELECT status,is_draft,updated_at,slug FROM "+table))return {...record};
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
        ASSETS:{async fetch(){return new Response(template,{headers:{"Content-Type":"text/html; charset=utf-8"}})}
      });
      const listing=type==="blog"?"/api/blogs":"/api/collections";
      assert.ok(deleted.includes(listing),"successful retry must invalidate the matching public listing");
      const key="generated-pages/"+(type==="blog"?"blogs":"collections")+"/"+db.record.slug+".html";
      assert.ok(bucket.objects.has(key),"successful retry must persist generated HTML in R2");
      assert.equal(bucket.objects.get(key).customMetadata.updatedAt,db.record.updated_at);
      assert.ok(db.calls.some(call=>call.sql.includes("SET status='published'")),"successful retry must finalize the D1 record");
      assert.ok(db.calls.some(call=>call.sql.includes("publish_retry_succeeded")),"successful retry must retain its audit record");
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
