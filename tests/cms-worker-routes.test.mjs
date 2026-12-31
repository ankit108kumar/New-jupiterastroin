import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/worker.js";

const EDITOR = "consult@jupiterastrology108.com";
const CONTRIBUTOR = "writer@example.com";
const TOKEN = "phase-two-worker-test-session";
const now = () => Math.floor(Date.now() / 1000);
const json = async response => ({ status: response.status, headers: response.headers, body: await response.json() });

function makeDb({ email=CONTRIBUTOR, record=null, failSession=false, blogRows=[], collectionRows=[] }={}) {
  const calls = [];
  const db = {
    calls,
    prepare(sql) {
      const call = { sql, values: [] };
      calls.push(call);
      const statement = {
        bind(...values) { call.values = values; return statement; },
        async run() { return { success:true, meta:{changes:1,last_row_id:1} }; },
        async first() {
          if (sql.includes("FROM auth_sessions WHERE session_hash")) {
            if (failSession) throw new Error("D1 session lookup unavailable");
            return email ? {
              session_hash:call.values[0],firebase_uid:"test-user",email,
              expires_at:now()+3600,last_authorized_at:now(),revoked_at:null
            } : null;
          }
          if (/SELECT created_by_email,status,is_draft FROM blog_articles/.test(sql) ||
              /SELECT created_by_email,status,is_draft FROM collection_entries/.test(sql)) return record;
          if (/SELECT \* FROM blog_articles WHERE id=/.test(sql) ||
              /SELECT \* FROM collection_entries WHERE id=/.test(sql)) return record;
          return null;
        },
        async all() {
          if (/SELECT slug FROM blog_articles WHERE status='published'/.test(sql)) return {results:blogRows};
          if (/SELECT slug FROM collection_entries WHERE status='published'/.test(sql)) return {results:collectionRows};
          if (/FROM blog_articles WHERE status='published'/.test(sql)) return {results:blogRows};
          if (/FROM collection_entries WHERE status='published'/.test(sql)) return {results:collectionRows};
          if (/FROM blog_article_revisions WHERE article_id=/.test(sql)) return {results:[{id:11,title:"Earlier title"}]};
          if (/FROM collection_entry_revisions WHERE entry_id=/.test(sql)) return {results:[{id:12,title:"Earlier entry"}]};
          if (/FROM cms_audit_log/.test(sql)) return {results:[]};
          if (/FROM blog_articles(?: WHERE created_by_email=\?| ORDER BY CASE status)/.test(sql)) return {results:blogRows};
          if (/FROM collection_entries(?: WHERE created_by_email=\?| ORDER BY CASE status)/.test(sql)) return {results:collectionRows};
          return {results:[]};
        }
      };
      return statement;
    }
  };
  return db;
}

function envFor(db, { media=true }={}) {
  return {
    VISITOR_DB:db,
    ...(media ? {BLOG_MEDIA:{async list(){return {objects:[],truncated:false};}}} : {})
  };
}

async function request(path, {method="GET", cookie=true, env, headers={}}={}) {
  const requestHeaders = new Headers(headers);
  if (cookie) requestHeaders.set("Cookie", "ja_session="+TOKEN);
  const response = await worker.fetch(
    new Request("https://jupiterastro.in"+path,{method,headers:requestHeaders}),
    env,
    {waitUntil(){}}
  );
  return json(response);
}

test("authenticated visitors receive the public homepage without an automatic workspace redirect", async () => {
  for (const path of ["/", "/index.html"]) {
    const db=makeDb({email:EDITOR});
    const env={...envFor(db),ASSETS:{async fetch(){return new Response("<!doctype html><title>Public homepage</title>",{headers:{"Content-Type":"text/html; charset=utf-8"}});}}};
    const response=await worker.fetch(new Request("https://jupiterastro.in"+path,{headers:{Cookie:"ja_session="+TOKEN}}),env,{waitUntil(){}});
    const html=await response.text();
    assert.equal(response.status,200);
    assert.equal(response.headers.get("Location"),null);
    assert.match(html,/Public homepage/);
    assert.equal(db.calls.some(call=>call.sql.includes("FROM auth_sessions WHERE session_hash")),false);
  }
});

test("research workspace remains protected after homepage redirect removal", async t => {
  await t.test("missing session redirects to the public homepage and preserves the workspace return target", async () => {
    const response=await worker.fetch(new Request("https://jupiterastro.in/24641"),envFor(makeDb()),{waitUntil(){}});
    assert.equal(response.status,302);
    assert.equal(response.headers.get("Location"),"/");
    assert.match(response.headers.get("Set-Cookie")||"",/ja_return_to=%2F24641/);
    assert.ok((response.headers.get("Cache-Control")||"").includes("no-store"));
  });
  await t.test("valid session passes the server-side workspace gate", async () => {
    const env={...envFor(makeDb({email:EDITOR})),ASSETS:{async fetch(){return new Response("<title>Protected workspace</title>",{headers:{"Content-Type":"text/html; charset=utf-8"}});}}};
    const response=await worker.fetch(new Request("https://jupiterastro.in/24641",{headers:{Cookie:"ja_session="+TOKEN}}),env,{waitUntil(){}});
    assert.equal(response.status,200);
    assert.match(await response.text(),/Protected workspace/);
  });
});


test("Worker rejects missing and invalid sessions without granting CMS access", async () => {
  const missingDb = makeDb();
  const missing = await request("/api/cms/blogs",{cookie:false,env:envFor(missingDb)});
  assert.equal(missing.status,401);
  assert.equal(missing.body.ok,false);
  assert.match(missing.body.error,/session|sign in|log in/i);

  const failingDb = makeDb({failSession:true});
  const failed = await request("/api/cms/blogs",{env:envFor(failingDb)});
  assert.equal(failed.status,503);
  assert.equal(failed.body.ok,false);
  assert.match(failed.body.error,/validate|unavailable/i);
});

test("Blog revision history is limited to an owner's pending/draft records for contributors", async t => {
  const cases = [
    {name:"owner pending",email:CONTRIBUTOR,record:{created_by_email:CONTRIBUTOR,status:"pending",is_draft:0},expected:200},
    {name:"owner draft flag",email:CONTRIBUTOR,record:{created_by_email:CONTRIBUTOR,status:"pending",is_draft:1},expected:200},
    {name:"owner published",email:CONTRIBUTOR,record:{created_by_email:CONTRIBUTOR,status:"published",is_draft:0},expected:403},
    {name:"owner rejected",email:CONTRIBUTOR,record:{created_by_email:CONTRIBUTOR,status:"rejected",is_draft:0},expected:403},
    {name:"another contributor's pending record",email:CONTRIBUTOR,record:{created_by_email:"other@example.com",status:"pending",is_draft:0},expected:403},
    {name:"editor published record",email:EDITOR,record:{created_by_email:"other@example.com",status:"published",is_draft:0},expected:200}
  ];
  for (const item of cases) await t.test(item.name,async()=>{
    const db=makeDb(item);
    const result=await request("/api/cms/blogs/7/revisions",{env:envFor(db)});
    assert.equal(result.status,item.expected);
    if(item.expected===200)assert.equal(result.body.ok,true);
    else assert.equal(result.body.ok,false);
  });
});

test("Collection revision history is limited to an owner's pending/draft records for contributors", async t => {
  const cases = [
    {name:"owner pending",email:CONTRIBUTOR,record:{created_by_email:CONTRIBUTOR,status:"pending",is_draft:0},expected:200},
    {name:"owner draft flag",email:CONTRIBUTOR,record:{created_by_email:CONTRIBUTOR,status:"pending",is_draft:1},expected:200},
    {name:"owner published",email:CONTRIBUTOR,record:{created_by_email:CONTRIBUTOR,status:"published",is_draft:0},expected:403},
    {name:"owner rejected",email:CONTRIBUTOR,record:{created_by_email:CONTRIBUTOR,status:"rejected",is_draft:0},expected:403},
    {name:"another contributor's pending record",email:CONTRIBUTOR,record:{created_by_email:"other@example.com",status:"pending",is_draft:0},expected:403},
    {name:"editor published record",email:EDITOR,record:{created_by_email:"other@example.com",status:"published",is_draft:0},expected:200}
  ];
  for (const item of cases) await t.test(item.name,async()=>{
    const db=makeDb(item);
    const result=await request("/api/cms/collections/9/revisions",{env:envFor(db)});
    assert.equal(result.status,item.expected);
    if(item.expected===200)assert.equal(result.body.ok,true);
    else assert.equal(result.body.ok,false);
  });
});

test("Blog record detail GET enforces contributor ownership and effective status", async t => {
  const cases = [
    {name:"owner pending",email:CONTRIBUTOR,record:{created_by_email:CONTRIBUTOR,status:"pending",is_draft:0,body:"Pending body"},expected:200},
    {name:"owner draft flag",email:CONTRIBUTOR,record:{created_by_email:CONTRIBUTOR,status:"pending",is_draft:1,body:"Draft body"},expected:200},
    {name:"owner published",email:CONTRIBUTOR,record:{created_by_email:CONTRIBUTOR,status:"published",is_draft:0,body:"Published body"},expected:403},
    {name:"owner rejected",email:CONTRIBUTOR,record:{created_by_email:CONTRIBUTOR,status:"rejected",is_draft:0,body:"Rejected body"},expected:403},
    {name:"another contributor's pending record",email:CONTRIBUTOR,record:{created_by_email:"other@example.com",status:"pending",is_draft:0,body:"Private body"},expected:403},
    {name:"editor published record",email:EDITOR,record:{created_by_email:"other@example.com",status:"published",is_draft:0,body:"Published body"},expected:200}
  ];
  for (const item of cases) await t.test(item.name,async()=>{
    const db=makeDb(item);
    const result=await request("/api/cms/blogs/7",{env:envFor(db)});
    assert.equal(result.status,item.expected);
    if(item.expected===200)assert.equal(result.body.ok,true);
    else assert.equal(result.body.ok,false);
  });
});

test("Collection record detail GET enforces contributor ownership and effective status", async t => {
  const cases = [
    {name:"owner pending",email:CONTRIBUTOR,record:{created_by_email:CONTRIBUTOR,status:"pending",is_draft:0,body:"Pending body",structured_data:"{}"},expected:200},
    {name:"owner draft flag",email:CONTRIBUTOR,record:{created_by_email:CONTRIBUTOR,status:"pending",is_draft:1,body:"Draft body",structured_data:"{}"},expected:200},
    {name:"owner published",email:CONTRIBUTOR,record:{created_by_email:CONTRIBUTOR,status:"published",is_draft:0,body:"Published body",structured_data:"{}"},expected:403},
    {name:"owner rejected",email:CONTRIBUTOR,record:{created_by_email:CONTRIBUTOR,status:"rejected",is_draft:0,body:"Rejected body",structured_data:"{}"},expected:403},
    {name:"another contributor's pending record",email:CONTRIBUTOR,record:{created_by_email:"other@example.com",status:"pending",is_draft:0,body:"Private body",structured_data:"{}"},expected:403},
    {name:"editor published record",email:EDITOR,record:{created_by_email:"other@example.com",status:"published",is_draft:0,body:"Published body",structured_data:"{}"},expected:200}
  ];
  for (const item of cases) await t.test(item.name,async()=>{
    const db=makeDb(item);
    const result=await request("/api/cms/collections/9",{env:envFor(db)});
    assert.equal(result.status,item.expected);
    if(item.expected===200)assert.equal(result.body.ok,true);
    else assert.equal(result.body.ok,false);
  });
});

test("Public listing GETs remain separate from authenticated metadata-only CMS queue GETs", async () => {
  const blogRows=[{id:1,slug:"public-blog",title:"Public Blog"}];
  const collectionRows=[{id:2,slug:"public-collection",title:"Public Collection"}];
  const publicDb=makeDb({blogRows,collectionRows});
  const blogs=await request("/api/blogs",{cookie:false,env:envFor(publicDb)});
  const collections=await request("/api/collections",{cookie:false,env:envFor(publicDb)});
  assert.equal(blogs.status,200);
  assert.equal(collections.status,200);
  assert.equal(blogs.body.articles[0].slug,"public-blog");
  assert.equal(collections.body.entries[0].slug,"public-collection");
  assert.ok(publicDb.calls.some(x=>x.sql.includes("FROM blog_articles")&&x.sql.includes("COALESCE(is_draft,0)=0")));
  assert.ok(publicDb.calls.some(x=>x.sql.includes("FROM collection_entries")&&x.sql.includes("COALESCE(is_draft,0)=0")));
  assert.equal(publicDb.calls.some(x=>/CREATE TABLE|ALTER TABLE/i.test(x.sql)),false);

  const privateDb=makeDb({blogRows,collectionRows});
  const blogQueue=await request("/api/cms/blogs",{env:envFor(privateDb)});
  const collectionQueue=await request("/api/cms/collections",{env:envFor(privateDb)});
  assert.equal(blogQueue.status,200);
  assert.equal(collectionQueue.status,200);
  assert.equal("body" in blogQueue.body.articles[0],false);
  assert.equal("body" in collectionQueue.body.entries[0],false);
  assert.equal(privateDb.calls.some(x=>/CREATE TABLE|ALTER TABLE/i.test(x.sql)&&/blog_articles|collection_entries/i.test(x.sql)),false);
});

test("Published-page inventory GET does not provision Blog or Collection schemas", async () => {
  const db=makeDb({email:EDITOR});
  const result=await request("/api/admin/published-page-inventory",{env:envFor(db)});
  assert.equal(result.status,200);
  assert.equal(result.body.ok,true);
  assert.equal(db.calls.some(x=>/CREATE TABLE|ALTER TABLE/i.test(x.sql)&&/(blog_articles|collection_entries|blog_article_revisions|collection_entry_revisions|cms_audit_log)/i.test(x.sql)),false);
});

test("Unsupported CMS methods return 405 with Allow and perform no database work", async t => {
  const cases=[
    ["/api/cms/blogs","PATCH","GET, POST"],
    ["/api/cms/blogs/7","POST","GET, PUT, DELETE"],
    ["/api/cms/blogs/7/revisions","DELETE","GET"],
    ["/api/cms/collections","PATCH","GET, POST"],
    ["/api/cms/collections/9","POST","GET, PUT, DELETE"],
    ["/api/cms/collections/9/revisions","PUT","GET"]
  ];
  for(const [path,method,allow] of cases)await t.test(path+" "+method,async()=>{
    const db=makeDb();
    const result=await request(path,{method,cookie:false,env:envFor(db)});
    assert.equal(result.status,405);
    assert.equal(result.headers.get("Allow"),allow);
    assert.equal(result.body.ok,false);
    assert.equal(db.calls.length,0);
  });
});

test("Unknown CMS routes return 404 without schema work", async t => {
  for(const path of ["/api/cms/blogs/not-an-id","/api/cms/blogs/7/revision","/api/cms/collections/not-an-id","/api/cms/collections/9/revision"])await t.test(path,async()=>{
    const db=makeDb();
    const result=await request(path,{method:"POST",cookie:false,env:envFor(db)});
    assert.equal(result.status,404);
    assert.equal(result.body.ok,false);
    assert.equal(db.calls.length,0);
  });
});

test("CMS error responses retain JSON content type and no-store policy", async () => {
  const db=makeDb();
  const result=await request("/api/cms/blogs",{cookie:false,env:envFor(db)});
  assert.equal(result.status,401);
  assert.match(result.headers.get("content-type"),/application\/json/i);
  assert.match(result.headers.get("cache-control"),/no-store/i);
});


test("robots.txt permits only the exact public Blog and Collection listing APIs", async () => {
  const response = await worker.fetch(
    new Request("https://jupiterastro.in/robots.txt"),
    envFor(makeDb()),
    {waitUntil(){}}
  );
  assert.equal(response.status,200);
  assert.match(response.headers.get("Content-Type")||"",/text\/plain/i);
  const robots = await response.text();
  assert.match(robots,/^Disallow: \/api\/$/m);
  assert.match(robots,/^Allow: \/api\/blogs\$$/m);
  assert.match(robots,/^Allow: \/api\/collections\$$/m);
  assert.match(robots,/^Disallow: \/blog-studio$/m);
  assert.match(robots,/^Sitemap: https:\/\/jupiterastro\.in\/sitemap\.xml$/m);
  assert.doesNotMatch(robots,/^Allow: \/api\/(?:blogs|collections)$/m);
});


test("sitemap excludes draft-flagged Blog and Collection records", async () => {
  const db=makeDb();
  const response=await worker.fetch(new Request("https://jupiterastro.in/sitemap.xml"),envFor(db),{waitUntil(){}});
  assert.equal(response.status,200);
  assert.ok((response.headers.get("Content-Type")||"").includes("application/xml"));
  assert.ok(db.calls.some(x=>x.sql.includes("FROM blog_articles")&&x.sql.includes("COALESCE(is_draft,0)=0")));
  assert.ok(db.calls.some(x=>x.sql.includes("FROM collection_entries")&&x.sql.includes("COALESCE(is_draft,0)=0")));
});

 
test("public Blog and Collection detail APIs exclude draft-flagged records", async () => {
  const db=makeDb();
  const blog=await request("/api/blogs/draft-example",{cookie:false,env:envFor(db)});
  const collection=await request("/api/collections/draft-example",{cookie:false,env:envFor(db)});
  assert.equal(blog.status,404);
  assert.equal(collection.status,404);
  assert.ok(db.calls.some(x=>x.sql.includes("FROM blog_articles WHERE slug=?")&&x.sql.includes("COALESCE(is_draft,0)=0")));
  assert.ok(db.calls.some(x=>x.sql.includes("FROM collection_entries WHERE slug=?")&&x.sql.includes("COALESCE(is_draft,0)=0")));
});

test("server-rendered Blog listing includes only the latest ten published non-draft article links", async () => {
  const rows=Array.from({length:12},(_,index)=>({
    id:index+1,slug:"server-blog-"+(index+1),title:"Server Blog "+(index+1),
    excerpt:"Server-rendered excerpt",category:"Research",author:"Jupiter Astro",
    status:"published",pinned:0,created_at:"2026-12-01T00:00:00.000Z",
    published_at:"2026-12-"+String(12-index).padStart(2,"0")+"T00:00:00.000Z",
    featured_image_url:"/images/jupiter-astro-blog-default.svg",thumbnail_image_url:""
  }));
  const db=makeDb({blogRows:rows});
  const template='<!doctype html><html><body><div class="blog-grid" id="blogGrid" aria-busy="true"></div><div class="listing-status" id="listingStatus" role="status" aria-live="polite" style="padding:28px 12px;text-align:center">Loading articles…</div></body></html>';
  const env={...envFor(db),ASSETS:{async fetch(){return new Response(template,{headers:{"Content-Type":"text/html; charset=utf-8"}});}}};
  const response=await worker.fetch(new Request("https://jupiterastro.in/blogs.html"),env,{waitUntil(){}});
  const html=await response.text();
  assert.equal(response.status,200);
  assert.equal((html.match(/class="blog-card/g)||[]).length,10);
  assert.match(html,/href="\/blogs\/server-blog-1\.html"/);
  assert.match(html,/href="\/blogs\/server-blog-10\.html"/);
  assert.doesNotMatch(html,/server-blog-11|server-blog-12/);
  assert.doesNotMatch(html,/Loading articles…/);
  assert.ok(db.calls.some(call=>call.sql.includes("LIMIT 10")&&call.sql.includes("COALESCE(is_draft,0)=0")));
});
