import { ensureCollectionSchema, seedCollectionSamples, collectionsApi, collectionPageRoute } from "./collections.js";
import { logVisitorEvent, visitorAnalyticsApi } from "./visitor-analytics.js";
import { sanitizeRichBody as sanitizeJaRichBody, renderMarkdownBody } from "./rich-content.js";
import { readGeneratedPage, storeGeneratedPage, deleteGeneratedPage, enqueuePublicationRetry, removePublicationRetry, duePublicationRetries, markPublicationRetryProcessing, markPublicationRetryFailed } from "./published-pages.js";
import { renderPublishedPage } from "./published-page-renderer.js";
import { parseLegacyBlogHtml } from "./legacy-blog-migration.js";
const JA_RICH_PREFIX="JA-RICH-1:";
const RETENTION_DAYS = 90;
const JSON_HEADERS = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };
const AUTH_CHECK_URL = "https://script.google.com/macros/s/AKfycbx02wG3xKMKegEYNYMI-pQbmXhnPiielVJbYtPIXs0waU7150qys4Y1psaulXX1U4qx/exec";
const authAllowlistCache = new Map();

// Server-side authorization check against the same Google Sheet endpoint used
// by the welcome-page pre-check. Never authorize on network or parsing errors.
function parseAuthorizationResult(raw){
 let value=String(raw||"").replace(/^\uFEFF/,"").trim();
 value=value.replace(/^\/\*\*\//,"").trim();
 try{return JSON.parse(value);}catch{}
 const match=value.match(/^[\w.$]+\s*\(([\s\S]*)\)\s*;?$/);
 if(match){try{return JSON.parse(match[1]);}catch{}}
 throw new Error("Authorization service returned an unreadable response.");
}

async function isResearchEmailAuthorized(email){
  const normalized=String(email||"").trim().toLowerCase();
  if(!normalized||normalized.length>254)return false;
  const cached=authAllowlistCache.get(normalized);
  if(cached&&cached.expiresAt>Date.now())return cached.authorized;

  // Match the exact JSONP contract used by the browser-side verification.
  // Apps Script deployments commonly redirect /exec to a googleusercontent URL.
  const callbackName="jaWorkerAuthorization";
  const endpoint=new URL(AUTH_CHECK_URL);
  endpoint.searchParams.set("action","verifyEmail");
  endpoint.searchParams.set("email",normalized);
  endpoint.searchParams.set("callback",callbackName);
  let response;
  try{
    response=await fetch(endpoint.toString(),{
      method:"GET",
      headers:{Accept:"application/javascript, text/javascript, application/json"},
      cache:"no-store",
      redirect:"follow",
      signal:AbortSignal.timeout(30000)
    });
  }catch(error){
    console.error("JA_AUTH_SHEET_FETCH_FAILED",{
      name:String(error&&error.name||"Error"),
      message:String(error&&error.message||error)
    });
    throw new Error("Google Sheet authorization service is temporarily unavailable.");
  }
  if(!response.ok){
    console.error("JA_AUTH_SHEET_HTTP_ERROR",{status:response.status,finalHost:new URL(response.url||endpoint).host});
    throw new Error("Google Sheet authorization service returned HTTP "+response.status);
  }
  const raw=await response.text();
  let result;
  try{
    result=parseAuthorizationResult(raw);
  }catch(error){
    console.error("JA_AUTH_SHEET_PARSE_ERROR",{
      status:response.status,
      finalHost:new URL(response.url||endpoint).host,
      contentType:response.headers.get("Content-Type")||"",
      bodyStart:raw.slice(0,180).replace(/[\r\n\t]+/g," ")
    });
    throw error;
  }
  if(result&&result.status==="rate_limited"){
    console.error("JA_AUTH_SHEET_RATE_LIMITED",{retryAfter:Number(result.retryAfter)||0});
    throw new Error("Google Sheet authorization service rate-limited the request.");
  }
  if(!result||result.success!==true||typeof result.authorized!=="boolean"){
    console.error("JA_AUTH_SHEET_INVALID_RESULT",{
      success:result&&result.success,
      authorizedType:typeof(result&&result.authorized),
      status:result&&result.status
    });
    throw new Error("Google Sheet authorization service did not confirm access.");
  }
  authAllowlistCache.set(normalized,{authorized:result.authorized,expiresAt:Date.now()+60000});
  return result.authorized;
}
const json = (data, status=200, headers={}) => new Response(JSON.stringify(data), {status, headers:{...JSON_HEADERS,...headers}});
const PUBLIC_REVALIDATION = "public, max-age=60, s-maxage=300, stale-while-revalidate=600";
async function withPublicEtag(request,response){
 if(request.method!=="GET"||response.status!==200||!response.headers.get("Cache-Control")?.startsWith("public"))return response;
 const body=await response.clone().arrayBuffer();
 const digest=await crypto.subtle.digest("SHA-256",body);
 const etag='"'+Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("")+'"';
 const headers=new Headers(response.headers);
 headers.set("Cache-Control",PUBLIC_REVALIDATION);
 headers.set("ETag",etag);
 const supplied=(request.headers.get("If-None-Match")||"").split(",").map(value=>value.trim());
 if(supplied.includes("*")||supplied.some(value=>value===etag||(value.startsWith("W/")?value.slice(2):value)===etag)){
  headers.delete("Content-Length");
  return new Response(null,{status:304,headers});
 }
 return new Response(body,{status:response.status,statusText:response.statusText,headers});
}
const hasCookie = request => /(?:^|;\s*)ja_vid=/.test(request.headers.get("Cookie") || "");
const visitorId = request => {
  const match = (request.headers.get("Cookie") || "").match(/(?:^|;\s*)ja_vid=([A-Za-z0-9-]{16,64})/);
  return match ? match[1] : crypto.randomUUID();
};
function navigation(request,url) {
  return request.method === "GET" && (request.headers.get("Accept") || "").includes("text/html")
    && !url.pathname.startsWith("/api/") && url.pathname !== "/admin-visitors.html";
}
function record(request,url,id) {
  const cf=request.cf||{}, ua=request.headers.get("User-Agent")||"";
  const mobile=/Android|iPhone|iPod|Mobile/i.test(ua), tablet=/iPad|Tablet/i.test(ua);
  return {
    id, ip:request.headers.get("CF-Connecting-IP")||"", country:cf.country||"",
    region:cf.region||cf.regionCode||"", city:cf.city||"", postal:cf.postalCode||"",
    lat:cf.latitude||"", lon:cf.longitude||"", timezone:cf.timezone||"",
    asn:cf.asn||null, colo:cf.colo||"", path:url.pathname,
    referrer:request.headers.get("Referer")||"", ua:ua.slice(0,1000),
    browser:/Edg\//.test(ua)?"Edge":/Firefox\//.test(ua)?"Firefox":/Chrome\//.test(ua)?"Chrome":/Safari\//.test(ua)?"Safari":"Other",
    os:/Windows NT/i.test(ua)?"Windows":/Mac OS X/i.test(ua)?"macOS":/Android/i.test(ua)?"Android":/iPhone|iPad|iPod/i.test(ua)?"iOS":/Linux/i.test(ua)?"Linux":"Other",
    device:tablet?"tablet":mobile?"mobile":"desktop", created:new Date().toISOString()
  };
}
async function log(request,env,url,id) { return logVisitorEvent(request,env,url,id); }
async function admin(request,env,url) {
  if(!env.VISITOR_DB)return json({ok:false,error:"Visitor database is not configured."},503);
  let identity;
  try{identity=await protectedResearchIdentity(request,env);}
  catch(error){console.error("Visitor analytics session validation failed",error);return json({ok:false,error:"Unable to validate your Jupiter Astro session. Please try again."},503);}
  if(!identity)return json({ok:false,error:"Please sign in to continue."},401);
  if(!BLOG_EDITORS.has(String(identity.email||"").trim().toLowerCase()))return json({ok:false,error:"Visitor Analytics is restricted to authorised editors."},403);
  const analyticsResponse=await visitorAnalyticsApi(request,env,url);
  if(analyticsResponse)return analyticsResponse;

  if(url.pathname==="/api/admin/published-page-inventory"&&request.method==="GET"){
    if(!env.BLOG_MEDIA)return json({ok:false,error:"BLOG_MEDIA R2 binding is unavailable."},503);
    try{
      await ensureBlogSchema(env.VISITOR_DB);await ensureCollectionSchema(env.VISITOR_DB);
      const [blogs,collections]=await Promise.all([
        env.VISITOR_DB.prepare("SELECT slug FROM blog_articles WHERE status='published' ORDER BY slug").all(),
        env.VISITOR_DB.prepare("SELECT slug FROM collection_entries WHERE status='published' ORDER BY slug").all()
      ]);
      async function inventory(prefix,rows){
        const d1Slugs=(rows.results||[]).map(row=>String(row.slug)),d1Set=new Set(d1Slugs),r2Slugs=new Set();
        let cursor=null,truncated=false,scanned=0;
        do{
          const page=await env.BLOG_MEDIA.list({prefix,limit:1000,...(cursor?{cursor}:{})});
          for(const object of page.objects||[]){
            const key=String(object.key||"");
            if(!key.startsWith(prefix)||!key.endsWith(".html"))continue;
            const slug=key.slice(prefix.length,-5);
            if(slug&&/^[a-z0-9-]+$/.test(slug))r2Slugs.add(slug);
          }
          scanned+=page.objects?.length||0;truncated=!!page.truncated;cursor=page.cursor||null;
          if(scanned>=10000&&truncated)break;
        }while(truncated&&cursor);
        const r2ListComplete=!truncated;
        const r2Array=[...r2Slugs].sort();
        return {
          publishedD1Count:d1Set.size,generatedR2Count:r2Slugs.size,matchedCount:[...d1Set].filter(slug=>r2Slugs.has(slug)).length,
          missingGeneratedKeys:[...d1Set].filter(slug=>!r2Slugs.has(slug)).sort(),
          orphanedGeneratedKeys:r2Array.filter(slug=>!d1Set.has(slug)),
          r2ListComplete,objectsScanned:scanned
        };
      }
      const [blogInventory,collectionInventory]=await Promise.all([
        inventory("generated-pages/blogs/",blogs),inventory("generated-pages/collections/",collections)
      ]);
      return json({ok:true,generatedAt:new Date().toISOString(),blogs:blogInventory,collections:collectionInventory});
    }catch(error){
      console.error("Published page inventory failed",error);
      return json({ok:false,error:"Could not complete the D1/R2 inventory.",detail:String(error&&error.message||error).slice(0,300)},503);
    }
  }
  if(url.pathname==="/api/admin/visitor-stats"){
    const [totals,countries]=await Promise.all([
      env.VISITOR_DB.prepare(`SELECT COUNT(*) total_visits,COUNT(DISTINCT visitor_id) unique_visitors,COUNT(DISTINCT country) countries,COUNT(DISTINCT CASE WHEN visitor_id IN (SELECT visitor_id FROM visitor_events GROUP BY visitor_id HAVING COUNT(*)>1) THEN visitor_id END) returning_visitors FROM visitor_events`).first(),
      env.VISITOR_DB.prepare("SELECT COALESCE(NULLIF(country,''),'Unknown') country,COUNT(*) visits FROM visitor_events GROUP BY country ORDER BY visits DESC LIMIT 15").all()
    ]);
    return json({ok:true,totals,countries:countries.results||[]});
  }
  if(url.pathname==="/api/admin/visitors"){
    const limit=Math.min(200,Math.max(1,Number(url.searchParams.get("limit"))||50)),offset=Math.max(0,Number(url.searchParams.get("offset"))||0);
    const country=(url.searchParams.get("country")||"").slice(0,100),ip=(url.searchParams.get("ip")||"").slice(0,64);
    const from=(url.searchParams.get("from")||"").slice(0,30),to=(url.searchParams.get("to")||"").slice(0,30);
    const where=[],values=[];
    if(country){where.push("country = ?");values.push(country);}
    if(ip){where.push("ip_address LIKE ?");values.push("%"+ip+"%");}
    if(from){where.push("created_at >= ?");values.push(from);}
    if(to){where.push("created_at <= ?");values.push(to);}
    const result=await env.VISITOR_DB.prepare(`SELECT id,visitor_id,ip_address,country,region,city,postal_code,latitude,longitude,timezone,asn,colo,page_path,referrer,browser,operating_system,device,created_at FROM visitor_events ${where.length?"WHERE "+where.join(" AND "):""} ORDER BY id DESC LIMIT ? OFFSET ?`).bind(...values,limit+1,offset).all();
    const rows=result.results||[];
    const hasMore=rows.length>limit;
    return json({ok:true,visitors:rows.slice(0,limit),limit,offset,hasMore});
  }
  if(url.pathname==="/api/admin/visitors.csv"){
    const result=await env.VISITOR_DB.prepare("SELECT id,visitor_id,ip_address,country,region,city,page_path,referrer,browser,operating_system,device,created_at FROM visitor_events ORDER BY id DESC LIMIT 10000").all();
    const fields=["id","visitor_id","ip_address","country","region","city","page_path","referrer","browser","operating_system","device","created_at"];
    const q=x=>'"'+String(x??"").replace(/"/g,'""')+'"';
    return new Response([fields.join(","),...(result.results||[]).map(r=>fields.map(f=>q(r[f])).join(","))].join("\r\n"),{headers:{"Content-Type":"text/csv; charset=utf-8",'Content-Disposition':'attachment; filename="jupiter-astro-visitors.csv"',"Cache-Control":"no-store"}});
  }
  return json({ok:false,error:"Not found"},404);
}

const BLOG_EDITORS=new Set(["consult@jupiterastrology108.com","ankit.onlinemeetings@gmail.com","rosstriebbiani@gmail.com"]);
let firebaseCertCache={expires:0,keys:null};
const BLOG_SCHEMA=`CREATE TABLE IF NOT EXISTS blog_articles (id INTEGER PRIMARY KEY AUTOINCREMENT,slug TEXT NOT NULL UNIQUE,title TEXT NOT NULL,excerpt TEXT NOT NULL DEFAULT '',category TEXT NOT NULL DEFAULT 'General',author TEXT NOT NULL,body TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','published','rejected')),pinned INTEGER NOT NULL DEFAULT 0,created_by_email TEXT NOT NULL,created_at TEXT NOT NULL,updated_at TEXT NOT NULL,published_at TEXT,featured_image_url TEXT NOT NULL DEFAULT '',thumbnail_image_url TEXT NOT NULL DEFAULT '',image_alt TEXT NOT NULL DEFAULT '',image_prompt TEXT NOT NULL DEFAULT '',seo_title TEXT NOT NULL DEFAULT '',seo_description TEXT NOT NULL DEFAULT '',seo_keywords TEXT NOT NULL DEFAULT '',featured_image_position TEXT NOT NULL DEFAULT '{"x":50,"y":50,"zoom":1}',thumbnail_image_position TEXT NOT NULL DEFAULT '{"x":50,"y":50,"zoom":1}')`;
let blogSchemaReady=null;
async function ensureBlogSchema(db){
 if(!blogSchemaReady)blogSchemaReady=(async()=>{
  await db.prepare(BLOG_SCHEMA).run();
  await db.prepare("CREATE TABLE IF NOT EXISTS blog_slug_tombstones (slug TEXT PRIMARY KEY, retired_at TEXT NOT NULL)").run();
  await db.prepare("CREATE TABLE IF NOT EXISTS blog_migration_state (migration_key TEXT PRIMARY KEY, completed_at TEXT NOT NULL)").run();
  await db.prepare("CREATE TABLE IF NOT EXISTS blog_legacy_migration_items (slug TEXT PRIMARY KEY,status TEXT NOT NULL CHECK(status IN ('imported','already_present','tombstoned','failed')),attempts INTEGER NOT NULL DEFAULT 0,last_error TEXT NOT NULL DEFAULT '',imported_at TEXT,updated_at TEXT NOT NULL)").run();
  await db.prepare("CREATE TABLE IF NOT EXISTS blog_media_deletion_queue (object_key TEXT PRIMARY KEY, scheduled_at TEXT NOT NULL)").run();
  const columns=[["is_draft","INTEGER NOT NULL DEFAULT 0"],["featured_image_url","TEXT NOT NULL DEFAULT ''"],["thumbnail_image_url","TEXT NOT NULL DEFAULT ''"],["image_alt","TEXT NOT NULL DEFAULT ''"],["image_prompt","TEXT NOT NULL DEFAULT ''"],["seo_title","TEXT NOT NULL DEFAULT ''"],["seo_description","TEXT NOT NULL DEFAULT ''"],["seo_keywords","TEXT NOT NULL DEFAULT ''"],["featured_image_position","TEXT NOT NULL DEFAULT '{\"x\":50,\"y\":50,\"zoom\":1}'"],["thumbnail_image_position","TEXT NOT NULL DEFAULT '{\"x\":50,\"y\":50,\"zoom\":1}'"]];
  for(const [name,type] of columns){try{await db.prepare("ALTER TABLE blog_articles ADD COLUMN "+name+" "+type).run();}catch(error){if(!String(error).toLowerCase().includes("duplicate column"))throw error;}}
  await db.prepare("CREATE TABLE IF NOT EXISTS blog_article_revisions (id INTEGER PRIMARY KEY AUTOINCREMENT,article_id INTEGER NOT NULL,title TEXT NOT NULL,excerpt TEXT NOT NULL,category TEXT NOT NULL,author TEXT NOT NULL,body TEXT NOT NULL,seo_title TEXT NOT NULL,seo_description TEXT NOT NULL,seo_keywords TEXT NOT NULL,actor_email TEXT NOT NULL,created_at TEXT NOT NULL)").run();
  await db.prepare("CREATE TABLE IF NOT EXISTS cms_audit_log (id INTEGER PRIMARY KEY AUTOINCREMENT,entity_type TEXT NOT NULL,entity_id INTEGER NOT NULL,action TEXT NOT NULL,actor_email TEXT NOT NULL,previous_status TEXT,current_status TEXT,created_at TEXT NOT NULL,summary TEXT NOT NULL DEFAULT '')").run();
 })().catch(error=>{blogSchemaReady=null;throw error;});
 await blogSchemaReady;
}
function decode64(s){return atob(s.replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-s.length%4)%4));}
function derPart(b,o){let p=o+1,n=b[p++];if(n&128){let c=n&127;n=0;while(c--)n=(n<<8)|b[p++];}return {start:p,end:p+n};}
function certSpki(b){const root=derPart(b,0),tbs=derPart(b,root.start);let p=tbs.start;if(b[p]===160)p=derPart(b,p).end;for(let i=0;i<5;i++)p=derPart(b,p).end;const sp=derPart(b,p);return b.slice(p,sp.end);}
async function firebaseIdentity(request){
 const h=request.headers.get("Authorization")||"";if(!h.startsWith("Bearer "))return null;
 const parts=h.slice(7).split(".");if(parts.length!==3)return null;
 try{
  const head=JSON.parse(decode64(parts[0])),c=JSON.parse(decode64(parts[1])),now=Math.floor(Date.now()/1000);
  if(head.alg!=="RS256"||!head.kid||c.iss!=="https://securetoken.google.com/jupiter-astro"||c.aud!=="jupiter-astro"||!c.sub||c.exp<=now||c.iat>now+60||c.auth_time>now+60||!c.email)return null;
  if(!firebaseCertCache.keys||firebaseCertCache.expires<Date.now()){
   const r=await fetch("https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com");if(!r.ok)return null;
   firebaseCertCache.keys=await r.json();const m=(r.headers.get("Cache-Control")||"").match(/max-age=(\d+)/);firebaseCertCache.expires=Date.now()+(m?Math.min(3600,+m[1]):1800)*1000;
  }
  const pem=firebaseCertCache.keys[head.kid];if(!pem)return null;
  const der=Uint8Array.from(atob(pem.replace(/-----[^-]+-----|\s/g,"")),x=>x.charCodeAt(0));
  const key=await crypto.subtle.importKey("spki",certSpki(der),{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["verify"]);
  const sig=Uint8Array.from(decode64(parts[2]),x=>x.charCodeAt(0));
  if(!await crypto.subtle.verify("RSASSA-PKCS1-v1_5",key,sig,new TextEncoder().encode(parts[0]+"."+parts[1])))return null;
  return {uid:c.sub,email:String(c.email).trim().toLowerCase(),emailVerified:c.email_verified===true,name:String(c.name||c.email).slice(0,120),expiresAt:Number(c.exp)};
 }catch(e){console.error("Firebase token verification failed",e);return null;}
}

const SESSION_TTL_SECONDS=604800;
const AUTH_RECHECK_SECONDS=259200;
let sessionSchemaReady=null;
async function ensureSessionSchema(db){
 if(!sessionSchemaReady)sessionSchemaReady=db.prepare(`CREATE TABLE IF NOT EXISTS auth_sessions (
  session_hash TEXT PRIMARY KEY,
  firebase_uid TEXT NOT NULL,
  email TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  last_authorized_at INTEGER NOT NULL,
  revoked_at INTEGER
 )`).run().catch(error=>{sessionSchemaReady=null;throw error;});
 await sessionSchemaReady;
}
function readSessionToken(request){
 const match=(request.headers.get("Cookie")||"").match(/(?:^|;\s*)ja_session=([^;]+)/);
 if(!match)return "";
 try{return decodeURIComponent(match[1]);}catch{return "";}
}
async function hashSessionToken(token){
 const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token));
 return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
}
function newSessionToken(){
 const bytes=crypto.getRandomValues(new Uint8Array(32));
 return Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
}
function sessionCookie(token,maxAge=SESSION_TTL_SECONDS){
 return "ja_session="+encodeURIComponent(token)+"; Path=/; Max-Age="+maxAge+"; Secure; HttpOnly; SameSite=Lax";
}
function clearSessionCookie(){return "ja_session=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax";}
async function revokeSession(db,hash){
 if(hash)await db.prepare("UPDATE auth_sessions SET revoked_at=? WHERE session_hash=? AND revoked_at IS NULL").bind(Math.floor(Date.now()/1000),hash).run();
}
async function protectedResearchIdentity(request,env){
 const db=env.VISITOR_DB;if(!db)throw new Error("Session database is unavailable.");
 await ensureSessionSchema(db);
 const token=readSessionToken(request);if(!token)return null;
 const hash=await hashSessionToken(token),now=Math.floor(Date.now()/1000);
 const session=await db.prepare("SELECT session_hash,firebase_uid,email,expires_at,last_authorized_at,revoked_at FROM auth_sessions WHERE session_hash=?").bind(hash).first();
 if(!session||session.revoked_at||session.expires_at<=now)return null;
 if(now-session.last_authorized_at>=AUTH_RECHECK_SECONDS){
  const authorized=await isResearchEmailAuthorized(session.email);
  if(!authorized){await revokeSession(db,hash);return null;}
  await db.prepare("UPDATE auth_sessions SET last_authorized_at=? WHERE session_hash=? AND revoked_at IS NULL").bind(now,hash).run();
 }
 return {uid:session.firebase_uid,email:session.email,emailVerified:true,expiresAt:session.expires_at,sessionHash:hash};
}
async function sessionEndpoint(request,env){
 const db=env.VISITOR_DB;if(!db)return json({ok:false,error:"Session database is unavailable."},503);
 await ensureSessionSchema(db);
 if(request.method==="DELETE"){
  const token=readSessionToken(request);if(token)await revokeSession(db,await hashSessionToken(token));
  return json({ok:true},200,{"Set-Cookie":clearSessionCookie()});
 }
 if(request.method==="POST"){
  const identity=await firebaseIdentity(request);
  if(!identity||!identity.emailVerified)return json({ok:false,error:"A verified Firebase login is required."},401);
  const oldToken=readSessionToken(request);
  if(oldToken){
   try{
    const existing=await protectedResearchIdentity(request,env);
    if(existing&&existing.uid===identity.uid){
     return json({ok:true,email:existing.email,expiresAt:existing.expiresAt},200,{"Set-Cookie":sessionCookie(oldToken,Math.max(0,existing.expiresAt-Math.floor(Date.now()/1000)))});
    }
   }catch(error){
    console.error("Existing session authorization check failed",error);
    return json({ok:false,error:"Could not reconfirm account authorization. Please try again."},503);
   }
  }
  let authorized;
  try{authorized=await isResearchEmailAuthorized(identity.email);}
  catch(error){console.error("Research allowlist check failed",error);return json({ok:false,error:"Could not verify account authorization. Please try again."},503);}
  if(!authorized)return json({ok:false,error:"This email address is not authorized."},403);
  const token=newSessionToken(),hash=await hashSessionToken(token),now=Math.floor(Date.now()/1000),expires=now+SESSION_TTL_SECONDS;
  await db.prepare("INSERT INTO auth_sessions(session_hash,firebase_uid,email,created_at,expires_at,last_authorized_at,revoked_at) VALUES(?,?,?,?,?,?,NULL)").bind(hash,identity.uid,identity.email,new Date(now*1000).toISOString(),expires,now).run();
  return json({ok:true,email:identity.email,expiresAt:expires},200,{"Set-Cookie":sessionCookie(token)});
 }
 if(request.method==="GET"){
  try{const identity=await protectedResearchIdentity(request,env);return identity?json({ok:true,email:identity.email,expiresAt:identity.expiresAt}):json({ok:false,error:"Please log in to continue."},401);}
  catch(error){console.error("Protected session validation failed",error);return json({ok:false,error:"Unable to validate authorization. Please try again."},503);}
 }
 return json({ok:false,error:"Method not allowed."},405);
}

const cleanBlog=(v,n)=>String(v??"").trim().slice(0,n);
function safeBlogThumbnailUrl(featuredUrl,thumbnailUrl){const featured=String(featuredUrl||"").split("/"),thumbnail=String(thumbnailUrl||"").split("/");return featured.length===5&&thumbnail.length===5&&featured[1]==="media"&&thumbnail[1]==="media"&&featured[2]==="blogs"&&thumbnail[2]==="blogs"&&/^[A-Za-z0-9_-]{8,80}$/.test(featured[3])&&featured[3]===thumbnail[3]&&/^featured\.(?:webp|jpg)$/.test(featured[4])&&thumbnail[4]==="thumbnail.webp"?String(thumbnailUrl):"";}
const slugBlog=s=>String(s||"article").normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,90)||"article";
const escBlog=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function inlineBlog(s){return s.replace(/&lt;u&gt;(.*?)&lt;\/u&gt;/g,"<u>$1</u>").replace(/\*\*(.+?)\*\*/g,"<strong>$1</strong>").replace(/\*(.+?)\*/g,"<em>$1</em>").replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g,'<a href="$2" rel="noopener noreferrer">$1</a>');}
function renderBlogMarkdown(md){return renderMarkdownBody(md);}

function parseImagePosition(value){try{const p=typeof value==="string"?JSON.parse(value):value,n=(v,d)=>Number.isFinite(Number(v))?Number(v):d;return {x:Math.max(0,Math.min(100,n(p?.x,50))),y:Math.max(0,Math.min(100,n(p?.y,50))),zoom:Math.max(1,Math.min(3,n(p?.zoom,1)))}}catch{return {x:50,y:50,zoom:1}}}
const readerControlsMarkup = `<style>
.reader-size-controls{position:fixed;z-index:999;top:50%;right:18px;display:flex;flex-direction:column;gap:6px;padding:7px;border:1.5px solid #171717;border-radius:14px;background:rgba(255,255,255,.3);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);box-shadow:0 5px 18px rgba(0,0,0,.12);touch-action:none;cursor:grab;user-select:none;-webkit-user-select:none}
.reader-size-controls{display:flex!important;flex-direction:column!important;flex-flow:column nowrap!important;align-items:stretch!important;justify-content:flex-start!important;width:max-content!important;min-width:0!important;height:auto!important;right:18px}
.reader-size-controls button{display:flex!important;flex:0 0 42px!important;align-items:center!important;justify-content:center!important;width:42px!important;min-width:42px!important;max-width:42px!important;height:42px!important;margin:0!important;writing-mode:horizontal-tb!important}
@media(max-width:560px){.reader-size-controls button{flex-basis:36px!important;width:36px!important;min-width:36px!important;max-width:36px!important;height:36px!important}}
.reader-size-controls:active{cursor:grabbing}
.reader-size-controls button{width:42px;height:42px;border:1.5px solid #171717;border-radius:10px;background:rgba(255,255,255,.88);color:#111;font:750 14px/1 Inter,Arial,sans-serif;cursor:pointer;touch-action:manipulation;transition:background .15s,transform .15s}
.reader-size-controls button:hover{background:#fff;transform:translateY(-1px)}
.reader-size-controls button:focus-visible{outline:2px solid #a96d35;outline-offset:2px}
.reader-size-controls button[data-reader-reset]{font-size:12px;background:rgba(255,255,255,.94);color:#111;border:1.5px solid #171717}
.reader-content{--reader-font-scale:1}
.reader-content p,.reader-content li,.reader-content blockquote{font-size:calc(15px * var(--reader-font-scale,1))}
@media(max-width:560px){.reader-size-controls{right:10px;padding:5px;gap:5px;border-radius:12px}.reader-size-controls button{width:36px;height:36px;border-radius:9px;font-size:12px}}
</style><aside class="reader-size-controls" aria-label="Reading text size"><button type="button" data-reader-increase aria-label="Increase content text size" title="Increase text size">A+</button><button type="button" data-reader-reset aria-label="Reset content text size" title="Reset text size">A</button><button type="button" data-reader-decrease aria-label="Decrease content text size" title="Decrease text size">-A</button></aside><script>(function(){document.addEventListener("contextmenu",function(event){event.preventDefault();},true);const KEY="ja_reader_content_font_scale_v1",MIN=.8,MAX=1.8,STEP=.1;let scale=1;try{const saved=Number(localStorage.getItem(KEY));if(Number.isFinite(saved)&&saved>=MIN&&saved<=MAX)scale=saved;}catch{}const content=document.querySelector(".reader-content");if(!content)return;function apply(){content.style.setProperty("--reader-font-scale",String(scale.toFixed(2)));try{localStorage.setItem(KEY,String(scale.toFixed(2)));}catch{}}document.querySelector("[data-reader-increase]")?.addEventListener("click",()=>{scale=Math.min(MAX,Math.round((scale+STEP)*100)/100);apply();});document.querySelector("[data-reader-decrease]")?.addEventListener("click",()=>{scale=Math.max(MIN,Math.round((scale-STEP)*100)/100);apply();});document.querySelector("[data-reader-reset]")?.addEventListener("click",()=>{scale=1;apply();});apply();function makeReaderControlsDraggable(){
 const panel=document.querySelector(".reader-size-controls");if(!panel)return;
 const POS_KEY="ja_reader_controls_position_v1";let saved=null;
 try{saved=JSON.parse(localStorage.getItem(POS_KEY)||"null");}catch{}
 const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
 function place(x,y,persist=true){
  const rect=panel.getBoundingClientRect(),left=clamp(x,0,Math.max(0,innerWidth-rect.width)),top=clamp(y,0,Math.max(0,innerHeight-rect.height));
  panel.style.left=left+"px";panel.style.top=top+"px";panel.style.right="auto";panel.style.bottom="auto";panel.style.transform="none";
  if(persist){try{localStorage.setItem(POS_KEY,JSON.stringify({x:left,y:top}));}catch{}}
 }
 if(saved&&Number.isFinite(saved.x)&&Number.isFinite(saved.y))place(saved.x,saved.y,false);
 else {panel.style.left="auto";panel.style.right="18px";panel.style.top="50%";panel.style.transform="translateY(-50%)";}
 let pointer=null,moved=false;
 panel.addEventListener("pointerdown",e=>{
  if(e.target.closest("button"))return;
  const r=panel.getBoundingClientRect();pointer={id:e.pointerId,startX:e.clientX,startY:e.clientY,left:r.left,top:r.top};moved=false;
  panel.setPointerCapture?.(e.pointerId);
 });
 panel.addEventListener("pointermove",e=>{
  if(!pointer||pointer.id!==e.pointerId)return;
  const dx=e.clientX-pointer.startX,dy=e.clientY-pointer.startY;
  if(Math.abs(dx)+Math.abs(dy)>3)moved=true;
  if(moved){e.preventDefault();place(pointer.left+dx,pointer.top+dy);}
 });
 const finish=e=>{if(pointer&&pointer.id===e.pointerId){pointer=null;}};
 panel.addEventListener("pointerup",finish);panel.addEventListener("pointercancel",finish);
 addEventListener("resize",()=>{const r=panel.getBoundingClientRect();if(panel.style.left!=="auto")place(r.left,r.top);});
}makeReaderControlsDraggable();})();</script>`;
async function renderBlogPage(a,env,url){
 const rendered=await renderPublishedPage("blogs",a,env,url);
 return rendered.html;
}


let legacyBlogSeedPromise=null;
async function seedLegacyBlogs(db,request,env){
 if(legacyBlogSeedPromise)return legacyBlogSeedPromise;
 legacyBlogSeedPromise=(async()=>{
  const migrationKey="legacy-blog-import-v1";
  const completed=await db.prepare("SELECT migration_key FROM blog_migration_state WHERE migration_key=?").bind(migrationKey).first();
  if(completed)return;
  const slugs=["understanding-planetary-transits","reading-a-birth-chart","shadbala-planetary-strength","systematic-transit-analysis","nakshatras-and-padas","technology-in-astrological-practice","introduction-to-divisional-charts"];
  for(const slug of slugs){
   const previous=await db.prepare("SELECT status,attempts FROM blog_legacy_migration_items WHERE slug=?").bind(slug).first();
   if(previous&&previous.status!=="failed")continue;
   const attempts=Number(previous?.attempts||0)+1,now=new Date().toISOString();
   const record=async(status,error="",importedAt=null)=>{
    await db.prepare("INSERT INTO blog_legacy_migration_items(slug,status,attempts,last_error,imported_at,updated_at) VALUES(?,?,?,?,?,?) ON CONFLICT(slug) DO UPDATE SET status=excluded.status,attempts=excluded.attempts,last_error=excluded.last_error,imported_at=excluded.imported_at,updated_at=excluded.updated_at")
     .bind(slug,status,attempts,String(error||"").slice(0,500),importedAt,now).run();
   };
   try{
    if(await db.prepare("SELECT slug FROM blog_slug_tombstones WHERE slug=?").bind(slug).first()){await record("tombstoned");continue;}
    const existing=await db.prepare("SELECT id FROM blog_articles WHERE slug=?").bind(slug).first();
    if(existing){await record("already_present","",null);continue;}
    const assetUrl=new URL("/blogs/"+slug+".html",request.url);
    const response=await env.ASSETS.fetch(new Request(assetUrl.toString()));
    if(!response.ok)throw new Error("Legacy static asset returned HTTP "+response.status+".");
    const article=parseLegacyBlogHtml(await response.text(),slug,now);
    await db.prepare("INSERT OR IGNORE INTO blog_articles(slug,title,excerpt,category,author,body,status,pinned,created_by_email,created_at,updated_at,published_at,featured_image_url,thumbnail_image_url,image_alt,seo_title,seo_description,seo_keywords) VALUES(?,?,?,?,?,?, 'published',0,'migration@jupiterastro.in',?,?,?,?,?,?,?,?,?)")
     .bind(article.slug,article.title,article.excerpt,article.category,article.author,article.body,article.created_at,article.updated_at,article.published_at,article.featured_image_url,article.thumbnail_image_url,article.image_alt,article.seo_title,article.seo_description,article.seo_keywords).run();
    const imported=await db.prepare("SELECT id FROM blog_articles WHERE slug=?").bind(slug).first();
    if(!imported)throw new Error("D1 did not retain the imported article.");
    await record("imported","",now);
   }catch(error){
    const message=String(error&&error.message||error||"Unknown migration error");
    console.error("Legacy blog import failed; slug remains retryable",slug,message);
    try{await record("failed",message,null);}catch(stateError){console.error("Could not persist legacy blog migration failure",slug,stateError);}
   }
  }
  const failures=await db.prepare("SELECT COUNT(*) AS count FROM blog_legacy_migration_items WHERE status='failed'").first();
  if(!Number(failures?.count||0)){
   await db.prepare("INSERT OR REPLACE INTO blog_migration_state(migration_key,completed_at) VALUES(?,?)").bind(migrationKey,new Date().toISOString()).run();
  }else{
   // Leave failed rows retryable on a later request or scheduled run.
   legacyBlogSeedPromise=null;
  }
 })().catch(error=>{legacyBlogSeedPromise=null;throw error;});
 try{await legacyBlogSeedPromise;}catch(error){legacyBlogSeedPromise=null;throw error;}
}


function inspectUploadedImageDimensions(bytes,type){
 const d=new Uint8Array(bytes),u24=i=>d[i]|(d[i+1]<<8)|(d[i+2]<<16);
 if(type==="image/jpeg"){let i=2;while(i+9<d.length){if(d[i]!==255){i++;continue;}while(d[i]===255)i++;const m=d[i++];if(m===217||m===218)break;if(m===1||(m>=208&&m<=215))continue;const n=(d[i]<<8)|d[i+1];if(n<2||i+n>d.length)break;if([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(m))return {width:(d[i+5]<<8)|d[i+6],height:(d[i+3]<<8)|d[i+4]};i+=n;}}
 if(type==="image/webp"&&d.length>=30){const chunk=String.fromCharCode(...d.slice(12,16));if(chunk==="VP8X")return {width:1+u24(24),height:1+u24(27)};if(chunk==="VP8L"&&d[20]===47){const a=d[21],b=d[22],c=d[23],e=d[24];return {width:1+(((b&63)<<8)|a),height:1+(((e&15)<<10)|(c<<2)|((b&192)>>6))};}if(chunk==="VP8 ")return {width:((d[27]<<8)|d[26])&16383,height:((d[29]<<8)|d[28])&16383};}
 return null;
}
async function blogImageApi(request,env,url){
 if(!env.BLOG_MEDIA)return json({ok:false,error:"BLOG_MEDIA R2 binding is unavailable."},503);
 if(url.pathname==="/api/cms/images"&&request.method==="GET"){
  let user;try{user=await protectedResearchIdentity(request,env);}catch{return json({ok:false,error:"Unable to validate session."},503);}
  if(!user)return json({ok:false,error:"Please sign in."},401);
  const email=String(user.email||"").toLowerCase();
  if(!BLOG_EDITORS.has(email))return json({ok:false,error:"Only authorised editors can browse the shared media library."},403);
  await queueOrphanedBlogMedia(env.VISITOR_DB,env);await processPendingBlogMediaDeletions(env.VISITOR_DB,env);
  const objects=[],MAX_MEDIA_OBJECTS=10000;let cursor,more=true;
  while(more&&objects.length<MAX_MEDIA_OBJECTS){const page=await env.BLOG_MEDIA.list({prefix:"blogs/",limit:1000,...(cursor?{cursor}:{})});objects.push(...(page.objects||[]));more=!!page.truncated;cursor=page.cursor;}
  const groups=new Map();
  for(const object of objects){const parts=object.key.split("/");if(parts.length!==3||parts[0]!=="blogs")continue;const match=parts[2].match(/^(featured|thumbnail)\.(webp|jpg)$/);if(!match)continue;const prefix=parts[0]+"/"+parts[1]+"/",kind=match[1];const group=groups.get(prefix)||{};group[kind]=object;groups.set(prefix,group);}
  const items=[...groups.entries()].filter(([,g])=>g.featured).map(([prefix,g])=>({featuredImageUrl:"/media/"+g.featured.key,thumbnailImageUrl:g.thumbnail?"/media/"+g.thumbnail.key:"",uploadedAt:g.featured.uploaded?.toISOString?.()||null,size:g.featured.size||0})).sort((a,b)=>String(b.uploadedAt).localeCompare(String(a.uploadedAt)));
  return json({ok:true,images:items,truncated:more});
 }
 if(url.pathname==="/api/cms/images"&&request.method==="POST"){
  let user;try{user=await protectedResearchIdentity(request,env);}catch{return json({ok:false,error:"Unable to validate session."},503);}
  if(!user)return json({ok:false,error:"Please sign in."},401);
  const form=await request.formData(),featured=form.get("featured"),thumbnail=form.get("thumbnail");
  const valid=file=>file&&typeof file==="object"&&file.size>0&&file.size<=5*1024*1024&&["image/webp","image/jpeg"].includes(file.type);
  const signatureValid=async file=>{const b=new Uint8Array(await file.slice(0,12).arrayBuffer());return file.type==="image/jpeg"?b[0]===0xff&&b[1]===0xd8&&b[2]===0xff:file.type==="image/webp"?b.length>=12&&String.fromCharCode(...b.slice(0,4))==="RIFF"&&String.fromCharCode(...b.slice(8,12))==="WEBP":false;};
  if(!valid(featured))return json({ok:false,error:"Banner image must be a JPEG or WebP file, no larger than 5 MB."},400);
  if(!thumbnail||typeof thumbnail!=="object"||thumbnail.size<=0||thumbnail.size>512*1024||thumbnail.type!=="image/webp")return json({ok:false,error:"A generated WebP thumbnail no larger than 512 KB is required."},400);
  if(!await signatureValid(featured))return json({ok:false,error:"The uploaded image data does not match its declared file type."},400);
  const thumbnailBytes=await thumbnail.arrayBuffer(),thumbnailData=new Uint8Array(thumbnailBytes);
  if(thumbnailData.length<12||String.fromCharCode(...thumbnailData.slice(0,4))!=="RIFF"||String.fromCharCode(...thumbnailData.slice(8,12))!=="WEBP")return json({ok:false,error:"Thumbnail data is not a valid WebP image."},400);
  const thumbnailDimensions=inspectUploadedImageDimensions(thumbnailData,"image/webp");if(!thumbnailDimensions||!thumbnailDimensions.width||!thumbnailDimensions.height||thumbnailDimensions.width>1600||thumbnailDimensions.height>1600||thumbnailDimensions.width*thumbnailDimensions.height>2000000)return json({ok:false,error:"Thumbnail dimensions are invalid or exceed the 2-megapixel safety limit."},400);
  const bytes=await featured.arrayBuffer(),data=new Uint8Array(bytes);
  const signatureOk=featured.type==="image/jpeg"?data[0]===0xff&&data[1]===0xd8&&data[2]===0xff:data.length>=12&&String.fromCharCode(...data.slice(0,4))==="RIFF"&&String.fromCharCode(...data.slice(8,12))==="WEBP";
  if(!signatureOk)return json({ok:false,error:"The uploaded image data does not match its declared file type."},400);
  const dimensions=inspectUploadedImageDimensions(data,featured.type);if(!dimensions||!dimensions.width||!dimensions.height||dimensions.width>12000||dimensions.height>12000||dimensions.width*dimensions.height>40000000)return json({ok:false,error:"Image dimensions are invalid or exceed the 40-megapixel safety limit."},400);
  const digest=await crypto.subtle.digest("SHA-256",bytes),hash=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
  const extension=featured.type==="image/webp"?"webp":"jpg",key="blogs/"+hash+"/featured."+extension,featuredImageUrl="/media/"+key;
  const thumbnailKey="blogs/"+hash+"/thumbnail.webp",thumbnailImageUrl="/media/"+thumbnailKey;
  const existing=await env.BLOG_MEDIA.head(key),existingThumbnail=await env.BLOG_MEDIA.head(thumbnailKey);
  if(!existing)await env.BLOG_MEDIA.put(key,bytes,{httpMetadata:{contentType:featured.type,cacheControl:"public, max-age=31536000, immutable"},customMetadata:{uploadedBy:String(user.email||"").toLowerCase(),sha256:hash}});
  if(!existingThumbnail)await env.BLOG_MEDIA.put(thumbnailKey,thumbnailBytes,{httpMetadata:{contentType:"image/webp",cacheControl:"public, max-age=31536000, immutable"},customMetadata:{uploadedBy:String(user.email||"").toLowerCase(),sha256:hash,role:"thumbnail"}});
  await ensureBlogSchema(env.VISITOR_DB);await ensureCollectionSchema(env.VISITOR_DB);
  await env.VISITOR_DB.prepare("UPDATE blog_articles SET thumbnail_image_url=? WHERE featured_image_url=? AND (thumbnail_image_url='' OR thumbnail_image_url=featured_image_url)").bind(thumbnailImageUrl,featuredImageUrl).run();
  await env.VISITOR_DB.prepare("UPDATE collection_entries SET thumbnail_image_url=? WHERE featured_image_url=? AND (thumbnail_image_url='' OR thumbnail_image_url=featured_image_url)").bind(thumbnailImageUrl,featuredImageUrl).run();
  return json({ok:true,featuredImageUrl,thumbnailImageUrl,reused:!!existing,thumbnailCreated:!existingThumbnail,sha256:hash});
 }
 if(url.pathname==="/api/cms/images/thumbnail"&&request.method==="POST"){
  let user;try{user=await protectedResearchIdentity(request,env);}catch{return json({ok:false,error:"Unable to validate session."},503);}
  if(!user)return json({ok:false,error:"Please sign in."},401);
  if(!BLOG_EDITORS.has(String(user.email||"").toLowerCase()))return json({ok:false,error:"Only authorised editors can generate shared-media thumbnails."},403);
  const form=await request.formData(),featuredImageUrl=String(form.get("featuredImageUrl")||""),thumbnail=form.get("thumbnail"),parts=featuredImageUrl.split("/");
  if(parts.length!==5||parts[1]!=="media"||parts[2]!=="blogs"||!/^[a-f0-9]{64}$/.test(parts[3])||!["featured.webp","featured.jpg"].includes(parts[4]))return json({ok:false,error:"Invalid original image reference."},400);
  if(!thumbnail||typeof thumbnail!=="object"||thumbnail.size<=0||thumbnail.size>512*1024||thumbnail.type!=="image/webp")return json({ok:false,error:"A WebP thumbnail no larger than 512 KB is required."},400);
  const thumbnailBytes=await thumbnail.arrayBuffer(),thumbnailData=new Uint8Array(thumbnailBytes);
  if(thumbnailData.length<12||String.fromCharCode(...thumbnailData.slice(0,4))!=="RIFF"||String.fromCharCode(...thumbnailData.slice(8,12))!=="WEBP")return json({ok:false,error:"Thumbnail data is not a valid WebP image."},400);
  const dimensions=inspectUploadedImageDimensions(thumbnailData,"image/webp");if(!dimensions||!dimensions.width||!dimensions.height||dimensions.width>1600||dimensions.height>1600||dimensions.width*dimensions.height>2000000)return json({ok:false,error:"Thumbnail dimensions are invalid or exceed the 2-megapixel safety limit."},400);
  const original=await env.BLOG_MEDIA.head(parts.slice(2).join("/"));if(!original)return json({ok:false,error:"The original image no longer exists."},404);
  const thumbnailKey="blogs/"+parts[3]+"/thumbnail.webp",thumbnailUrl="/media/"+thumbnailKey;
  await env.BLOG_MEDIA.put(thumbnailKey,thumbnailBytes,{httpMetadata:{contentType:"image/webp",cacheControl:"public, max-age=31536000, immutable"},customMetadata:{uploadedBy:String(user.email||"").toLowerCase(),sha256:parts[3],role:"thumbnail"}});
  await ensureBlogSchema(env.VISITOR_DB);await ensureCollectionSchema(env.VISITOR_DB);
  await env.VISITOR_DB.prepare("UPDATE blog_articles SET thumbnail_image_url=? WHERE featured_image_url=? AND (thumbnail_image_url='' OR thumbnail_image_url=featured_image_url)").bind(thumbnailUrl,featuredImageUrl).run();
  await env.VISITOR_DB.prepare("UPDATE collection_entries SET thumbnail_image_url=? WHERE featured_image_url=? AND (thumbnail_image_url='' OR thumbnail_image_url=featured_image_url)").bind(thumbnailUrl,featuredImageUrl).run();
  return json({ok:true,thumbnailImageUrl:thumbnailUrl});
 }
 if(url.pathname==="/api/cms/images"&&request.method==="DELETE"){
  let user;try{user=await protectedResearchIdentity(request,env);}catch{return json({ok:false,error:"Unable to validate session."},503);}
  if(!user)return json({ok:false,error:"Please sign in."},401);
  if(!BLOG_EDITORS.has(String(user.email||"").toLowerCase()))return json({ok:false,error:"Only authorised editors can delete shared media."},403);
  let payload;try{payload=await request.json();}catch{return json({ok:false,error:"A valid image selection is required."},400);}
  const featuredImageUrl=String(payload?.featuredImageUrl||"");
  const prefix="/media/",key=featuredImageUrl.startsWith(prefix)?featuredImageUrl.slice(prefix.length):"";
  if(!/^blogs\/[A-Za-z0-9_-]{8,80}\/featured\.(?:webp|jpg)$/.test(key))return json({ok:false,error:"Invalid shared image reference."},400);
  const folder=key.slice(0,key.lastIndexOf("/")+1);
  const thumbnailKey=folder+"thumbnail.webp",thumbnailUrl="/media/"+thumbnailKey;
  const image=await env.BLOG_MEDIA.head(key);
  if(!image)return json({ok:false,error:"This image is no longer present in the shared library."},404);
  await ensureCollectionSchema(env.VISITOR_DB);const references=await env.VISITOR_DB.prepare("SELECT (SELECT COUNT(*) FROM blog_articles WHERE featured_image_url IN (?,?) OR thumbnail_image_url IN (?,?) OR instr(body,?)>0 OR instr(body,?)>0) + (SELECT COUNT(*) FROM collection_entries WHERE featured_image_url IN (?,?) OR thumbnail_image_url IN (?,?) OR instr(body,?)>0 OR instr(body,?)>0) AS n").bind(featuredImageUrl,thumbnailUrl,featuredImageUrl,thumbnailUrl,featuredImageUrl,thumbnailUrl,featuredImageUrl,thumbnailUrl,featuredImageUrl,thumbnailUrl,featuredImageUrl,thumbnailUrl).first();
  if(Number(references?.n||0)>0)return json({ok:false,error:"This image is still used by one or more articles. Remove it from those articles before deleting it from the shared library."},409);
  const scheduledAt=new Date().toISOString();await ensureBlogSchema(env.VISITOR_DB);await env.VISITOR_DB.prepare("INSERT OR REPLACE INTO blog_media_deletion_queue(object_key,scheduled_at) VALUES(?,?)").bind(key,scheduledAt).run();await env.VISITOR_DB.prepare("INSERT OR REPLACE INTO blog_media_deletion_queue(object_key,scheduled_at) VALUES(?,?)").bind(thumbnailKey,scheduledAt).run();
  return json({ok:true,scheduled:true,gracePeriodHours:24});
 }
 if(url.pathname.startsWith("/media/blogs/")&&request.method==="GET"){
  const key=url.pathname.slice(7);if(key.includes("..")||key.includes("\\"))return new Response("Not found",{status:404});
  const object=await env.BLOG_MEDIA.get(key);if(!object)return new Response("Not found",{status:404});
  const headers=new Headers();object.writeHttpMetadata(headers);headers.set("ETag",object.httpEtag);headers.set("Cache-Control","public, max-age=31536000, immutable");headers.set("X-Content-Type-Options","nosniff");
  return new Response(object.body,{headers});
 }
 return json({ok:false,error:"Not found."},404);
}

async function deleteUnreferencedBlogMedia(db,env,urls){
 if(!env.BLOG_MEDIA)return;
 await ensureCollectionSchema(db);await ensureBlogSchema(db);
 const keys=[...new Set((urls||[]).map(value=>String(value||"")).filter(value=>value.startsWith("/media/blogs/")).map(value=>value.slice(7)))];
 for(const key of keys){
  const url="/media/"+key,refs=await db.prepare("SELECT (SELECT COUNT(*) FROM blog_articles WHERE featured_image_url=? OR thumbnail_image_url=? OR instr(body,?)>0) + (SELECT COUNT(*) FROM collection_entries WHERE featured_image_url=? OR thumbnail_image_url=? OR instr(body,?)>0) AS n").bind(url,url,url,url,url,url).first();
  if(!Number(refs?.n||0))await db.prepare("INSERT OR IGNORE INTO blog_media_deletion_queue(object_key,scheduled_at) VALUES(?,?)").bind(key,new Date().toISOString()).run();
  else await db.prepare("DELETE FROM blog_media_deletion_queue WHERE object_key=?").bind(key).run();
 }
}
async function processPendingBlogMediaDeletions(db,env){
 if(!env.BLOG_MEDIA||!db)return;await ensureBlogSchema(db);await ensureCollectionSchema(db);
 const cutoff=Date.now()-86400000,due=await db.prepare("SELECT object_key,scheduled_at FROM blog_media_deletion_queue").all();
 for(const item of due.results||[]){if(Date.parse(item.scheduled_at)>cutoff)continue;const url="/media/"+item.object_key,refs=await db.prepare("SELECT (SELECT COUNT(*) FROM blog_articles WHERE featured_image_url=? OR thumbnail_image_url=? OR instr(body,?)>0) + (SELECT COUNT(*) FROM collection_entries WHERE featured_image_url=? OR thumbnail_image_url=? OR instr(body,?)>0) AS n").bind(url,url,url,url,url,url).first();if(!Number(refs?.n||0))await env.BLOG_MEDIA.delete(item.object_key);await db.prepare("DELETE FROM blog_media_deletion_queue WHERE object_key=?").bind(item.object_key).run();}
}
async function queueOrphanedBlogMedia(db,env){
 if(!env.BLOG_MEDIA||!db)return;await ensureBlogSchema(db);await ensureCollectionSchema(db);let cursor,more=true;const cutoff=Date.now()-86400000;
 while(more){const page=await env.BLOG_MEDIA.list({prefix:"blogs/",limit:1000,...(cursor?{cursor}:{})});for(const object of page.objects||[]){const match=object.key.match(/^(blogs\/[A-Za-z0-9_-]{8,80}\/)(featured\.(?:webp|jpg)|thumbnail\.webp)$/);if(!match||!object.uploaded||object.uploaded.getTime()>cutoff)continue;const folder=match[1],featuredUrl="/media/"+folder+"featured.webp",thumbnailUrl="/media/"+folder+"thumbnail.webp";const featuredJpgUrl="/media/"+folder+"featured.jpg";const refs=await db.prepare("SELECT (SELECT COUNT(*) FROM blog_articles WHERE featured_image_url IN (?,?,?) OR thumbnail_image_url IN (?,?,?) OR instr(body,?)>0 OR instr(body,?)>0 OR instr(body,?)>0) + (SELECT COUNT(*) FROM collection_entries WHERE featured_image_url IN (?,?,?) OR thumbnail_image_url IN (?,?,?) OR instr(body,?)>0 OR instr(body,?)>0 OR instr(body,?)>0) AS n").bind(featuredUrl,featuredJpgUrl,thumbnailUrl,featuredUrl,featuredJpgUrl,thumbnailUrl,featuredUrl,featuredJpgUrl,thumbnailUrl,featuredUrl,featuredJpgUrl,thumbnailUrl,featuredUrl,featuredJpgUrl,thumbnailUrl,featuredUrl,featuredJpgUrl,thumbnailUrl).first();if(!Number(refs?.n||0))await db.prepare("INSERT OR IGNORE INTO blog_media_deletion_queue(object_key,scheduled_at) VALUES(?,?)").bind(object.key,new Date().toISOString()).run();}more=!!page.truncated;cursor=page.cursor;}
}

async function blogApi(request,env,url){
 const db=env.VISITOR_DB;if(!db)return json({ok:false,error:"Blog database is unavailable."},503);
 const p=url.pathname,m=request.method;
 // Keep the collections API independent from blog schema setup and legacy-blog
 // migration. Collections initialise their own schema and sample data internally.
 if(p.startsWith("/api/collections")||p.startsWith("/api/cms/collections")){
  return collectionsApi(request,env,url,{protectedResearchIdentity,BLOG_EDITORS},urls=>deleteUnreferencedBlogMedia(db,env,urls));
 }
 await ensureBlogSchema(db);
 await seedLegacyBlogs(db,request,env);
 if(p==="/api/blogs"&&m==="GET"){const r=await db.prepare("SELECT id,slug,title,excerpt,category,author,status,pinned,created_at,updated_at,published_at,featured_image_url,thumbnail_image_url,featured_image_position,thumbnail_image_position,image_alt,seo_title,seo_description,seo_keywords FROM blog_articles WHERE status='published' ORDER BY pinned DESC,COALESCE(published_at,created_at) DESC").all();return withPublicEtag(request,json({ok:true,articles:r.results||[]},200,{"Cache-Control":PUBLIC_REVALIDATION}));}
 if(p.startsWith("/api/blogs/")&&m==="GET"){const slug=decodeURIComponent(p.slice(11));const a=await db.prepare("SELECT id,slug,title,excerpt,category,author,body,created_at,updated_at,published_at,featured_image_url,thumbnail_image_url,featured_image_position,thumbnail_image_position,image_alt,seo_title,seo_description,seo_keywords FROM blog_articles WHERE slug=? AND status='published'").bind(slug).first();return a?withPublicEtag(request,json({ok:true,article:a},200,{"Cache-Control":PUBLIC_REVALIDATION})):json({ok:false,error:"Article not found."},404);}
 if(!p.startsWith("/api/cms/"))return json({ok:false,error:"Not found."},404);
 let user;
 try{user=await protectedResearchIdentity(request,env);}
 catch(error){console.error("CMS session validation failed",error);return json({ok:false,error:"Unable to validate your Jupiter Astro session. Please try again."},503);}
 if(!user)return json({ok:false,error:"Your Jupiter Astro session has expired. Please sign in again."},401);
 const editor=BLOG_EDITORS.has(user.email);const revisionMatch=p.match(/^\/api\/cms\/blogs\/(\d+)\/revisions$/);if(revisionMatch&&m==="GET"){const revisionId=Number(revisionMatch[1]),article=await db.prepare("SELECT created_by_email FROM blog_articles WHERE id=?").bind(revisionId).first();if(!article)return json({ok:false,error:"Article not found."},404);if(!editor&&String(article.created_by_email||"").toLowerCase()!==String(user.email||"").toLowerCase())return json({ok:false,error:"Not authorised."},403);const revisions=await db.prepare("SELECT id,title,excerpt,category,author,body,seo_title,seo_description,seo_keywords,actor_email,created_at FROM blog_article_revisions WHERE article_id=? ORDER BY id DESC LIMIT 50").bind(revisionId).all();const audit=await db.prepare("SELECT action,actor_email,previous_status,current_status,created_at,summary FROM cms_audit_log WHERE entity_type=? AND entity_id=? ORDER BY id DESC LIMIT 50").bind("blog",revisionId).all();return json({ok:true,revisions:revisions.results||[],audit:audit.results||[]});}
 if(p==="/api/cms/blogs"&&m==="GET"){const r=editor?await db.prepare("SELECT * FROM blog_articles ORDER BY CASE status WHEN 'pending' THEN 0 WHEN 'published' THEN 1 ELSE 2 END,updated_at DESC").all():await db.prepare("SELECT * FROM blog_articles WHERE created_by_email=? ORDER BY updated_at DESC").bind(user.email).all();const articles=(r.results||[]).map(article=>({...article,status:Number(article.is_draft)?"draft":article.status,body:sanitizeJaRichBody(article.body)}));return json({ok:true,role:editor?"editor":"contributor",articles});}
 if(p==="/api/cms/blogs"&&m==="POST"){
  const d=await request.json().catch(()=>null);if(!d)return json({ok:false,error:"Invalid request."},400);
  const title=cleanBlog(d.title,180),body=sanitizeJaRichBody(d.body,100000),author=cleanBlog(d.author||user.name,120),excerpt=cleanBlog(d.excerpt,420),category=cleanBlog(d.category||"General",60),featuredImageUrl=cleanBlog(d.featured_image_url,500),thumbnailImageUrl=safeBlogThumbnailUrl(featuredImageUrl,cleanBlog(d.thumbnail_image_url,500)),featuredPosition=cleanBlog(d.featured_image_position,200),thumbnailPosition=cleanBlog(d.thumbnail_image_position,200),imageAlt=cleanBlog(d.image_alt,240),imagePrompt=cleanBlog(d.image_prompt,2000),seoTitle=cleanBlog(d.seo_title,180),seoDescription=cleanBlog(d.seo_description,320),seoKeywords=cleanBlog(d.seo_keywords,500);
  if(!title||!body||!author)return json({ok:false,error:"Title, author and content are required."},400);
  let slug=slugBlog(d.slug||title),base=slug,n=1;while(await db.prepare("SELECT id FROM blog_articles WHERE slug=?").bind(slug).first()||await db.prepare("SELECT slug FROM blog_slug_tombstones WHERE slug=?").bind(slug).first())slug=base+"-"+(++n);
  const now=new Date().toISOString(),isDraft=d.save_draft===true||d.status==="draft",status=!isDraft&&editor&&d.publish===true?"published":"pending";
  if(editor&&d.pinned&&status==="published")await db.prepare("UPDATE blog_articles SET pinned=0").run();
  const inserted=await db.prepare("INSERT INTO blog_articles(slug,title,excerpt,category,author,body,status,is_draft,pinned,created_by_email,created_at,updated_at,published_at,featured_image_url,thumbnail_image_url,featured_image_position,thumbnail_image_position,image_alt,image_prompt,seo_title,seo_description,seo_keywords) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)").bind(slug,title,excerpt,category,author,body,status,isDraft?1:0,editor&&d.pinned&&status==="published"?1:0,user.email,now,now,status==="published"?now:null,featuredImageUrl,thumbnailImageUrl,featuredPosition||'{"x":50,"y":50,"zoom":1}',thumbnailPosition||'{"x":50,"y":50,"zoom":1}',imageAlt,imagePrompt,seoTitle,seoDescription,seoKeywords).run();await db.prepare("INSERT INTO cms_audit_log(entity_type,entity_id,action,actor_email,previous_status,current_status,created_at,summary) VALUES(?,?,?,?,?,?,?,?)").bind("blog",Number(inserted.meta?.last_row_id||0),isDraft?"save_draft":status==="published"?"publish":"submit",user.email,null,isDraft?"draft":status,now,editor?cleanBlog(d.review_note,1000)||title:title).run();
  if(status==="published"){try{const published=await db.prepare("SELECT * FROM blog_articles WHERE id=?").bind(Number(inserted.meta?.last_row_id||0)).first();if(!published)throw new Error("The saved article could not be reloaded for publication.");const html=await renderBlogPage(published,env,url);const stored=await storeGeneratedPage(env,"blogs",slug,html,{updatedAt:published.updated_at});if(!stored)throw new Error("Generated blog HTML was not stored.");await removePublicationRetry(db,"blog",Number(inserted.meta?.last_row_id||0));}catch(error){console.error("Published blog HTML generation failed",slug,error);import { ensureCollectionSchema, seedCollectionSamples, collectionsApi, collectionPageRoute } from "./collections.js";
import { logVisitorEvent, visitorAnalyticsApi } from "./visitor-analytics.js";
import { sanitizeRichBody as sanitizeJaRichBody, renderMarkdownBody } from "./rich-content.js";
import { readGeneratedPage, storeGeneratedPage, deleteGeneratedPage, enqueuePublicationRetry, removePublicationRetry, duePublicationRetries, markPublicationRetryProcessing, markPublicationRetryFailed } from "./published-pages.js";
import { renderPublishedPage } from "./published-page-renderer.js";
import { parseLegacyBlogHtml } from "./legacy-blog-migration.js";
const JA_RICH_PREFIX="JA-RICH-1:";
const RETENTION_DAYS = 90;
const JSON_HEADERS = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };
const AUTH_CHECK_URL = "https://script.google.com/macros/s/AKfycbx02wG3xKMKegEYNYMI-pQbmXhnPiielVJbYtPIXs0waU7150qys4Y1psaulXX1U4qx/exec";
const authAllowlistCache = new Map();

// Server-side authorization check against the same Google Sheet endpoint used
// by the welcome-page pre-check. Never authorize on network or parsing errors.
function parseAuthorizationResult(raw){
 let value=String(raw||"").replace(/^\uFEFF/,"").trim();
 value=value.replace(/^\/\*\*\//,"").trim();
 try{return JSON.parse(value);}catch{}
 const match=value.match(/^[\w.$]+\s*\(([\s\S]*)\)\s*;?$/);
 if(match){try{return JSON.parse(match[1]);}catch{}}
 throw new Error("Authorization service returned an unreadable response.");
}

async function isResearchEmailAuthorized(email){
  const normalized=String(email||"").trim().toLowerCase();
  if(!normalized||normalized.length>254)return false;
  const cached=authAllowlistCache.get(normalized);
  if(cached&&cached.expiresAt>Date.now())return cached.authorized;

  // Match the exact JSONP contract used by the browser-side verification.
  // Apps Script deployments commonly redirect /exec to a googleusercontent URL.
  const callbackName="jaWorkerAuthorization";
  const endpoint=new URL(AUTH_CHECK_URL);
  endpoint.searchParams.set("action","verifyEmail");
  endpoint.searchParams.set("email",normalized);
  endpoint.searchParams.set("callback",callbackName);
  let response;
  try{
    response=await fetch(endpoint.toString(),{
      method:"GET",
      headers:{Accept:"application/javascript, text/javascript, application/json"},
      cache:"no-store",
      redirect:"follow",
      signal:AbortSignal.timeout(30000)
    });
  }catch(error){
    console.error("JA_AUTH_SHEET_FETCH_FAILED",{
      name:String(error&&error.name||"Error"),
      message:String(error&&error.message||error)
    });
    throw new Error("Google Sheet authorization service is temporarily unavailable.");
  }
  if(!response.ok){
    console.error("JA_AUTH_SHEET_HTTP_ERROR",{status:response.status,finalHost:new URL(response.url||endpoint).host});
    throw new Error("Google Sheet authorization service returned HTTP "+response.status);
  }
  const raw=await response.text();
  let result;
  try{
    result=parseAuthorizationResult(raw);
  }catch(error){
    console.error("JA_AUTH_SHEET_PARSE_ERROR",{
      status:response.status,
      finalHost:new URL(response.url||endpoint).host,
      contentType:response.headers.get("Content-Type")||"",
      bodyStart:raw.slice(0,180).replace(/[\r\n\t]+/g," ")
    });
    throw error;
  }
  if(result&&result.status==="rate_limited"){
    console.error("JA_AUTH_SHEET_RATE_LIMITED",{retryAfter:Number(result.retryAfter)||0});
    throw new Error("Google Sheet authorization service rate-limited the request.");
  }
  if(!result||result.success!==true||typeof result.authorized!=="boolean"){
    console.error("JA_AUTH_SHEET_INVALID_RESULT",{
      success:result&&result.success,
      authorizedType:typeof(result&&result.authorized),
      status:result&&result.status
    });
    throw new Error("Google Sheet authorization service did not confirm access.");
  }
  authAllowlistCache.set(normalized,{authorized:result.authorized,expiresAt:Date.now()+60000});
  return result.authorized;
}
const json = (data, status=200, headers={}) => new Response(JSON.stringify(data), {status, headers:{...JSON_HEADERS,...headers}});
const PUBLIC_REVALIDATION = "public, max-age=60, s-maxage=300, stale-while-revalidate=600";
async function withPublicEtag(request,response){
 if(request.method!=="GET"||response.status!==200||!response.headers.get("Cache-Control")?.startsWith("public"))return response;
 const body=await response.clone().arrayBuffer();
 const digest=await crypto.subtle.digest("SHA-256",body);
 const etag='"'+Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("")+'"';
 const headers=new Headers(response.headers);
 headers.set("Cache-Control",PUBLIC_REVALIDATION);
 headers.set("ETag",etag);
 const supplied=(request.headers.get("If-None-Match")||"").split(",").map(value=>value.trim());
 if(supplied.includes("*")||supplied.some(value=>value===etag||(value.startsWith("W/")?value.slice(2):value)===etag)){
  headers.delete("Content-Length");
  return new Response(null,{status:304,headers});
 }
 return new Response(body,{status:response.status,statusText:response.statusText,headers});
}
const hasCookie = request => /(?:^|;\s*)ja_vid=/.test(request.headers.get("Cookie") || "");
const visitorId = request => {
  const match = (request.headers.get("Cookie") || "").match(/(?:^|;\s*)ja_vid=([A-Za-z0-9-]{16,64})/);
  return match ? match[1] : crypto.randomUUID();
};
function navigation(request,url) {
  return request.method === "GET" && (request.headers.get("Accept") || "").includes("text/html")
    && !url.pathname.startsWith("/api/") && url.pathname !== "/admin-visitors.html";
}
function record(request,url,id) {
  const cf=request.cf||{}, ua=request.headers.get("User-Agent")||"";
  const mobile=/Android|iPhone|iPod|Mobile/i.test(ua), tablet=/iPad|Tablet/i.test(ua);
  return {
    id, ip:request.headers.get("CF-Connecting-IP")||"", country:cf.country||"",
    region:cf.region||cf.regionCode||"", city:cf.city||"", postal:cf.postalCode||"",
    lat:cf.latitude||"", lon:cf.longitude||"", timezone:cf.timezone||"",
    asn:cf.asn||null, colo:cf.colo||"", path:url.pathname,
    referrer:request.headers.get("Referer")||"", ua:ua.slice(0,1000),
    browser:/Edg\//.test(ua)?"Edge":/Firefox\//.test(ua)?"Firefox":/Chrome\//.test(ua)?"Chrome":/Safari\//.test(ua)?"Safari":"Other",
    os:/Windows NT/i.test(ua)?"Windows":/Mac OS X/i.test(ua)?"macOS":/Android/i.test(ua)?"Android":/iPhone|iPad|iPod/i.test(ua)?"iOS":/Linux/i.test(ua)?"Linux":"Other",
    device:tablet?"tablet":mobile?"mobile":"desktop", created:new Date().toISOString()
  };
}
async function log(request,env,url,id) { return logVisitorEvent(request,env,url,id); }
async function admin(request,env,url) {
  if(!env.VISITOR_DB)return json({ok:false,error:"Visitor database is not configured."},503);
  let identity;
  try{identity=await protectedResearchIdentity(request,env);}
  catch(error){console.error("Visitor analytics session validation failed",error);return json({ok:false,error:"Unable to validate your Jupiter Astro session. Please try again."},503);}
  if(!identity)return json({ok:false,error:"Please sign in to continue."},401);
  if(!BLOG_EDITORS.has(String(identity.email||"").trim().toLowerCase()))return json({ok:false,error:"Visitor Analytics is restricted to authorised editors."},403);
  const analyticsResponse=await visitorAnalyticsApi(request,env,url);
  if(analyticsResponse)return analyticsResponse;

  if(url.pathname==="/api/admin/published-page-inventory"&&request.method==="GET"){
    if(!env.BLOG_MEDIA)return json({ok:false,error:"BLOG_MEDIA R2 binding is unavailable."},503);
    try{
      await ensureBlogSchema(env.VISITOR_DB);await ensureCollectionSchema(env.VISITOR_DB);
      const [blogs,collections]=await Promise.all([
        env.VISITOR_DB.prepare("SELECT slug FROM blog_articles WHERE status='published' ORDER BY slug").all(),
        env.VISITOR_DB.prepare("SELECT slug FROM collection_entries WHERE status='published' ORDER BY slug").all()
      ]);
      async function inventory(prefix,rows){
        const d1Slugs=(rows.results||[]).map(row=>String(row.slug)),d1Set=new Set(d1Slugs),r2Slugs=new Set();
        let cursor=null,truncated=false,scanned=0;
        do{
          const page=await env.BLOG_MEDIA.list({prefix,limit:1000,...(cursor?{cursor}:{})});
          for(const object of page.objects||[]){
            const key=String(object.key||"");
            if(!key.startsWith(prefix)||!key.endsWith(".html"))continue;
            const slug=key.slice(prefix.length,-5);
            if(slug&&/^[a-z0-9-]+$/.test(slug))r2Slugs.add(slug);
          }
          scanned+=page.objects?.length||0;truncated=!!page.truncated;cursor=page.cursor||null;
          if(scanned>=10000&&truncated)break;
        }while(truncated&&cursor);
        const r2ListComplete=!truncated;
        const r2Array=[...r2Slugs].sort();
        return {
          publishedD1Count:d1Set.size,generatedR2Count:r2Slugs.size,matchedCount:[...d1Set].filter(slug=>r2Slugs.has(slug)).length,
          missingGeneratedKeys:[...d1Set].filter(slug=>!r2Slugs.has(slug)).sort(),
          orphanedGeneratedKeys:r2Array.filter(slug=>!d1Set.has(slug)),
          r2ListComplete,objectsScanned:scanned
        };
      }
      const [blogInventory,collectionInventory]=await Promise.all([
        inventory("generated-pages/blogs/",blogs),inventory("generated-pages/collections/",collections)
      ]);
      return json({ok:true,generatedAt:new Date().toISOString(),blogs:blogInventory,collections:collectionInventory});
    }catch(error){
      console.error("Published page inventory failed",error);
      return json({ok:false,error:"Could not complete the D1/R2 inventory.",detail:String(error&&error.message||error).slice(0,300)},503);
    }
  }
  if(url.pathname==="/api/admin/visitor-stats"){
    const [totals,countries]=await Promise.all([
      env.VISITOR_DB.prepare(`SELECT COUNT(*) total_visits,COUNT(DISTINCT visitor_id) unique_visitors,COUNT(DISTINCT country) countries,COUNT(DISTINCT CASE WHEN visitor_id IN (SELECT visitor_id FROM visitor_events GROUP BY visitor_id HAVING COUNT(*)>1) THEN visitor_id END) returning_visitors FROM visitor_events`).first(),
      env.VISITOR_DB.prepare("SELECT COALESCE(NULLIF(country,''),'Unknown') country,COUNT(*) visits FROM visitor_events GROUP BY country ORDER BY visits DESC LIMIT 15").all()
    ]);
    return json({ok:true,totals,countries:countries.results||[]});
  }
  if(url.pathname==="/api/admin/visitors"){
    const limit=Math.min(200,Math.max(1,Number(url.searchParams.get("limit"))||50)),offset=Math.max(0,Number(url.searchParams.get("offset"))||0);
    const country=(url.searchParams.get("country")||"").slice(0,100),ip=(url.searchParams.get("ip")||"").slice(0,64);
    const from=(url.searchParams.get("from")||"").slice(0,30),to=(url.searchParams.get("to")||"").slice(0,30);
    const where=[],values=[];
    if(country){where.push("country = ?");values.push(country);}
    if(ip){where.push("ip_address LIKE ?");values.push("%"+ip+"%");}
    if(from){where.push("created_at >= ?");values.push(from);}
    if(to){where.push("created_at <= ?");values.push(to);}
    const result=await env.VISITOR_DB.prepare(`SELECT id,visitor_id,ip_address,country,region,city,postal_code,latitude,longitude,timezone,asn,colo,page_path,referrer,browser,operating_system,device,created_at FROM visitor_events ${where.length?"WHERE "+where.join(" AND "):""} ORDER BY id DESC LIMIT ? OFFSET ?`).bind(...values,limit+1,offset).all();
    const rows=result.results||[];
    const hasMore=rows.length>limit;
    return json({ok:true,visitors:rows.slice(0,limit),limit,offset,hasMore});
  }
  if(url.pathname==="/api/admin/visitors.csv"){
    const result=await env.VISITOR_DB.prepare("SELECT id,visitor_id,ip_address,country,region,city,page_path,referrer,browser,operating_system,device,created_at FROM visitor_events ORDER BY id DESC LIMIT 10000").all();
    const fields=["id","visitor_id","ip_address","country","region","city","page_path","referrer","browser","operating_system","device","created_at"];
    const q=x=>'"'+String(x??"").replace(/"/g,'""')+'"';
    return new Response([fields.join(","),...(result.results||[]).map(r=>fields.map(f=>q(r[f])).join(","))].join("\r\n"),{headers:{"Content-Type":"text/csv; charset=utf-8",'Content-Disposition':'attachment; filename="jupiter-astro-visitors.csv"',"Cache-Control":"no-store"}});
  }
  return json({ok:false,error:"Not found"},404);
}

const BLOG_EDITORS=new Set(["consult@jupiterastrology108.com","ankit.onlinemeetings@gmail.com","rosstriebbiani@gmail.com"]);
let firebaseCertCache={expires:0,keys:null};
const BLOG_SCHEMA=`CREATE TABLE IF NOT EXISTS blog_articles (id INTEGER PRIMARY KEY AUTOINCREMENT,slug TEXT NOT NULL UNIQUE,title TEXT NOT NULL,excerpt TEXT NOT NULL DEFAULT '',category TEXT NOT NULL DEFAULT 'General',author TEXT NOT NULL,body TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','published','rejected')),pinned INTEGER NOT NULL DEFAULT 0,created_by_email TEXT NOT NULL,created_at TEXT NOT NULL,updated_at TEXT NOT NULL,published_at TEXT,featured_image_url TEXT NOT NULL DEFAULT '',thumbnail_image_url TEXT NOT NULL DEFAULT '',image_alt TEXT NOT NULL DEFAULT '',image_prompt TEXT NOT NULL DEFAULT '',seo_title TEXT NOT NULL DEFAULT '',seo_description TEXT NOT NULL DEFAULT '',seo_keywords TEXT NOT NULL DEFAULT '',featured_image_position TEXT NOT NULL DEFAULT '{"x":50,"y":50,"zoom":1}',thumbnail_image_position TEXT NOT NULL DEFAULT '{"x":50,"y":50,"zoom":1}')`;
let blogSchemaReady=null;
async function ensureBlogSchema(db){
 if(!blogSchemaReady)blogSchemaReady=(async()=>{
  await db.prepare(BLOG_SCHEMA).run();
  await db.prepare("CREATE TABLE IF NOT EXISTS blog_slug_tombstones (slug TEXT PRIMARY KEY, retired_at TEXT NOT NULL)").run();
  await db.prepare("CREATE TABLE IF NOT EXISTS blog_migration_state (migration_key TEXT PRIMARY KEY, completed_at TEXT NOT NULL)").run();
  await db.prepare("CREATE TABLE IF NOT EXISTS blog_legacy_migration_items (slug TEXT PRIMARY KEY,status TEXT NOT NULL CHECK(status IN ('imported','already_present','tombstoned','failed')),attempts INTEGER NOT NULL DEFAULT 0,last_error TEXT NOT NULL DEFAULT '',imported_at TEXT,updated_at TEXT NOT NULL)").run();
  await db.prepare("CREATE TABLE IF NOT EXISTS blog_media_deletion_queue (object_key TEXT PRIMARY KEY, scheduled_at TEXT NOT NULL)").run();
  const columns=[["is_draft","INTEGER NOT NULL DEFAULT 0"],["featured_image_url","TEXT NOT NULL DEFAULT ''"],["thumbnail_image_url","TEXT NOT NULL DEFAULT ''"],["image_alt","TEXT NOT NULL DEFAULT ''"],["image_prompt","TEXT NOT NULL DEFAULT ''"],["seo_title","TEXT NOT NULL DEFAULT ''"],["seo_description","TEXT NOT NULL DEFAULT ''"],["seo_keywords","TEXT NOT NULL DEFAULT ''"],["featured_image_position","TEXT NOT NULL DEFAULT '{\"x\":50,\"y\":50,\"zoom\":1}'"],["thumbnail_image_position","TEXT NOT NULL DEFAULT '{\"x\":50,\"y\":50,\"zoom\":1}'"]];
  for(const [name,type] of columns){try{await db.prepare("ALTER TABLE blog_articles ADD COLUMN "+name+" "+type).run();}catch(error){if(!String(error).toLowerCase().includes("duplicate column"))throw error;}}
  await db.prepare("CREATE TABLE IF NOT EXISTS blog_article_revisions (id INTEGER PRIMARY KEY AUTOINCREMENT,article_id INTEGER NOT NULL,title TEXT NOT NULL,excerpt TEXT NOT NULL,category TEXT NOT NULL,author TEXT NOT NULL,body TEXT NOT NULL,seo_title TEXT NOT NULL,seo_description TEXT NOT NULL,seo_keywords TEXT NOT NULL,actor_email TEXT NOT NULL,created_at TEXT NOT NULL)").run();
  await db.prepare("CREATE TABLE IF NOT EXISTS cms_audit_log (id INTEGER PRIMARY KEY AUTOINCREMENT,entity_type TEXT NOT NULL,entity_id INTEGER NOT NULL,action TEXT NOT NULL,actor_email TEXT NOT NULL,previous_status TEXT,current_status TEXT,created_at TEXT NOT NULL,summary TEXT NOT NULL DEFAULT '')").run();
 })().catch(error=>{blogSchemaReady=null;throw error;});
 await blogSchemaReady;
}
function decode64(s){return atob(s.replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-s.length%4)%4));}
function derPart(b,o){let p=o+1,n=b[p++];if(n&128){let c=n&127;n=0;while(c--)n=(n<<8)|b[p++];}return {start:p,end:p+n};}
function certSpki(b){const root=derPart(b,0),tbs=derPart(b,root.start);let p=tbs.start;if(b[p]===160)p=derPart(b,p).end;for(let i=0;i<5;i++)p=derPart(b,p).end;const sp=derPart(b,p);return b.slice(p,sp.end);}
async function firebaseIdentity(request){
 const h=request.headers.get("Authorization")||"";if(!h.startsWith("Bearer "))return null;
 const parts=h.slice(7).split(".");if(parts.length!==3)return null;
 try{
  const head=JSON.parse(decode64(parts[0])),c=JSON.parse(decode64(parts[1])),now=Math.floor(Date.now()/1000);
  if(head.alg!=="RS256"||!head.kid||c.iss!=="https://securetoken.google.com/jupiter-astro"||c.aud!=="jupiter-astro"||!c.sub||c.exp<=now||c.iat>now+60||c.auth_time>now+60||!c.email)return null;
  if(!firebaseCertCache.keys||firebaseCertCache.expires<Date.now()){
   const r=await fetch("https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com");if(!r.ok)return null;
   firebaseCertCache.keys=await r.json();const m=(r.headers.get("Cache-Control")||"").match(/max-age=(\d+)/);firebaseCertCache.expires=Date.now()+(m?Math.min(3600,+m[1]):1800)*1000;
  }
  const pem=firebaseCertCache.keys[head.kid];if(!pem)return null;
  const der=Uint8Array.from(atob(pem.replace(/-----[^-]+-----|\s/g,"")),x=>x.charCodeAt(0));
  const key=await crypto.subtle.importKey("spki",certSpki(der),{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["verify"]);
  const sig=Uint8Array.from(decode64(parts[2]),x=>x.charCodeAt(0));
  if(!await crypto.subtle.verify("RSASSA-PKCS1-v1_5",key,sig,new TextEncoder().encode(parts[0]+"."+parts[1])))return null;
  return {uid:c.sub,email:String(c.email).trim().toLowerCase(),emailVerified:c.email_verified===true,name:String(c.name||c.email).slice(0,120),expiresAt:Number(c.exp)};
 }catch(e){console.error("Firebase token verification failed",e);return null;}
}

const SESSION_TTL_SECONDS=604800;
const AUTH_RECHECK_SECONDS=259200;
let sessionSchemaReady=null;
async function ensureSessionSchema(db){
 if(!sessionSchemaReady)sessionSchemaReady=db.prepare(`CREATE TABLE IF NOT EXISTS auth_sessions (
  session_hash TEXT PRIMARY KEY,
  firebase_uid TEXT NOT NULL,
  email TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  last_authorized_at INTEGER NOT NULL,
  revoked_at INTEGER
 )`).run().catch(error=>{sessionSchemaReady=null;throw error;});
 await sessionSchemaReady;
}
function readSessionToken(request){
 const match=(request.headers.get("Cookie")||"").match(/(?:^|;\s*)ja_session=([^;]+)/);
 if(!match)return "";
 try{return decodeURIComponent(match[1]);}catch{return "";}
}
async function hashSessionToken(token){
 const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token));
 return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
}
function newSessionToken(){
 const bytes=crypto.getRandomValues(new Uint8Array(32));
 return Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
}
function sessionCookie(token,maxAge=SESSION_TTL_SECONDS){
 return "ja_session="+encodeURIComponent(token)+"; Path=/; Max-Age="+maxAge+"; Secure; HttpOnly; SameSite=Lax";
}
function clearSessionCookie(){return "ja_session=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax";}
async function revokeSession(db,hash){
 if(hash)await db.prepare("UPDATE auth_sessions SET revoked_at=? WHERE session_hash=? AND revoked_at IS NULL").bind(Math.floor(Date.now()/1000),hash).run();
}
async function protectedResearchIdentity(request,env){
 const db=env.VISITOR_DB;if(!db)throw new Error("Session database is unavailable.");
 await ensureSessionSchema(db);
 const token=readSessionToken(request);if(!token)return null;
 const hash=await hashSessionToken(token),now=Math.floor(Date.now()/1000);
 const session=await db.prepare("SELECT session_hash,firebase_uid,email,expires_at,last_authorized_at,revoked_at FROM auth_sessions WHERE session_hash=?").bind(hash).first();
 if(!session||session.revoked_at||session.expires_at<=now)return null;
 if(now-session.last_authorized_at>=AUTH_RECHECK_SECONDS){
  const authorized=await isResearchEmailAuthorized(session.email);
  if(!authorized){await revokeSession(db,hash);return null;}
  await db.prepare("UPDATE auth_sessions SET last_authorized_at=? WHERE session_hash=? AND revoked_at IS NULL").bind(now,hash).run();
 }
 return {uid:session.firebase_uid,email:session.email,emailVerified:true,expiresAt:session.expires_at,sessionHash:hash};
}
async function sessionEndpoint(request,env){
 const db=env.VISITOR_DB;if(!db)return json({ok:false,error:"Session database is unavailable."},503);
 await ensureSessionSchema(db);
 if(request.method==="DELETE"){
  const token=readSessionToken(request);if(token)await revokeSession(db,await hashSessionToken(token));
  return json({ok:true},200,{"Set-Cookie":clearSessionCookie()});
 }
 if(request.method==="POST"){
  const identity=await firebaseIdentity(request);
  if(!identity||!identity.emailVerified)return json({ok:false,error:"A verified Firebase login is required."},401);
  const oldToken=readSessionToken(request);
  if(oldToken){
   try{
    const existing=await protectedResearchIdentity(request,env);
    if(existing&&existing.uid===identity.uid){
     return json({ok:true,email:existing.email,expiresAt:existing.expiresAt},200,{"Set-Cookie":sessionCookie(oldToken,Math.max(0,existing.expiresAt-Math.floor(Date.now()/1000)))});
    }
   }catch(error){
    console.error("Existing session authorization check failed",error);
    return json({ok:false,error:"Could not reconfirm account authorization. Please try again."},503);
   }
  }
  let authorized;
  try{authorized=await isResearchEmailAuthorized(identity.email);}
  catch(error){console.error("Research allowlist check failed",error);return json({ok:false,error:"Could not verify account authorization. Please try again."},503);}
  if(!authorized)return json({ok:false,error:"This email address is not authorized."},403);
  const token=newSessionToken(),hash=await hashSessionToken(token),now=Math.floor(Date.now()/1000),expires=now+SESSION_TTL_SECONDS;
  await db.prepare("INSERT INTO auth_sessions(session_hash,firebase_uid,email,created_at,expires_at,last_authorized_at,revoked_at) VALUES(?,?,?,?,?,?,NULL)").bind(hash,identity.uid,identity.email,new Date(now*1000).toISOString(),expires,now).run();
  return json({ok:true,email:identity.email,expiresAt:expires},200,{"Set-Cookie":sessionCookie(token)});
 }
 if(request.method==="GET"){
  try{const identity=await protectedResearchIdentity(request,env);return identity?json({ok:true,email:identity.email,expiresAt:identity.expiresAt}):json({ok:false,error:"Please log in to continue."},401);}
  catch(error){console.error("Protected session validation failed",error);return json({ok:false,error:"Unable to validate authorization. Please try again."},503);}
 }
 return json({ok:false,error:"Method not allowed."},405);
}

const cleanBlog=(v,n)=>String(v??"").trim().slice(0,n);
function safeBlogThumbnailUrl(featuredUrl,thumbnailUrl){const featured=String(featuredUrl||"").split("/"),thumbnail=String(thumbnailUrl||"").split("/");return featured.length===5&&thumbnail.length===5&&featured[1]==="media"&&thumbnail[1]==="media"&&featured[2]==="blogs"&&thumbnail[2]==="blogs"&&/^[A-Za-z0-9_-]{8,80}$/.test(featured[3])&&featured[3]===thumbnail[3]&&/^featured\.(?:webp|jpg)$/.test(featured[4])&&thumbnail[4]==="thumbnail.webp"?String(thumbnailUrl):"";}
const slugBlog=s=>String(s||"article").normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,90)||"article";
const escBlog=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function inlineBlog(s){return s.replace(/&lt;u&gt;(.*?)&lt;\/u&gt;/g,"<u>$1</u>").replace(/\*\*(.+?)\*\*/g,"<strong>$1</strong>").replace(/\*(.+?)\*/g,"<em>$1</em>").replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g,'<a href="$2" rel="noopener noreferrer">$1</a>');}
function renderBlogMarkdown(md){return renderMarkdownBody(md);}

function parseImagePosition(value){try{const p=typeof value==="string"?JSON.parse(value):value,n=(v,d)=>Number.isFinite(Number(v))?Number(v):d;return {x:Math.max(0,Math.min(100,n(p?.x,50))),y:Math.max(0,Math.min(100,n(p?.y,50))),zoom:Math.max(1,Math.min(3,n(p?.zoom,1)))}}catch{return {x:50,y:50,zoom:1}}}
const readerControlsMarkup = `<style>
.reader-size-controls{position:fixed;z-index:999;top:50%;right:18px;display:flex;flex-direction:column;gap:6px;padding:7px;border:1.5px solid #171717;border-radius:14px;background:rgba(255,255,255,.3);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);box-shadow:0 5px 18px rgba(0,0,0,.12);touch-action:none;cursor:grab;user-select:none;-webkit-user-select:none}
.reader-size-controls{display:flex!important;flex-direction:column!important;flex-flow:column nowrap!important;align-items:stretch!important;justify-content:flex-start!important;width:max-content!important;min-width:0!important;height:auto!important;right:18px}
.reader-size-controls button{display:flex!important;flex:0 0 42px!important;align-items:center!important;justify-content:center!important;width:42px!important;min-width:42px!important;max-width:42px!important;height:42px!important;margin:0!important;writing-mode:horizontal-tb!important}
@media(max-width:560px){.reader-size-controls button{flex-basis:36px!important;width:36px!important;min-width:36px!important;max-width:36px!important;height:36px!important}}
.reader-size-controls:active{cursor:grabbing}
.reader-size-controls button{width:42px;height:42px;border:1.5px solid #171717;border-radius:10px;background:rgba(255,255,255,.88);color:#111;font:750 14px/1 Inter,Arial,sans-serif;cursor:pointer;touch-action:manipulation;transition:background .15s,transform .15s}
.reader-size-controls button:hover{background:#fff;transform:translateY(-1px)}
.reader-size-controls button:focus-visible{outline:2px solid #a96d35;outline-offset:2px}
.reader-size-controls button[data-reader-reset]{font-size:12px;background:rgba(255,255,255,.94);color:#111;border:1.5px solid #171717}
.reader-content{--reader-font-scale:1}
.reader-content p,.reader-content li,.reader-content blockquote{font-size:calc(15px * var(--reader-font-scale,1))}
@media(max-width:560px){.reader-size-controls{right:10px;padding:5px;gap:5px;border-radius:12px}.reader-size-controls button{width:36px;height:36px;border-radius:9px;font-size:12px}}
</style><aside class="reader-size-controls" aria-label="Reading text size"><button type="button" data-reader-increase aria-label="Increase content text size" title="Increase text size">A+</button><button type="button" data-reader-reset aria-label="Reset content text size" title="Reset text size">A</button><button type="button" data-reader-decrease aria-label="Decrease content text size" title="Decrease text size">-A</button></aside><script>(function(){document.addEventListener("contextmenu",function(event){event.preventDefault();},true);const KEY="ja_reader_content_font_scale_v1",MIN=.8,MAX=1.8,STEP=.1;let scale=1;try{const saved=Number(localStorage.getItem(KEY));if(Number.isFinite(saved)&&saved>=MIN&&saved<=MAX)scale=saved;}catch{}const content=document.querySelector(".reader-content");if(!content)return;function apply(){content.style.setProperty("--reader-font-scale",String(scale.toFixed(2)));try{localStorage.setItem(KEY,String(scale.toFixed(2)));}catch{}}document.querySelector("[data-reader-increase]")?.addEventListener("click",()=>{scale=Math.min(MAX,Math.round((scale+STEP)*100)/100);apply();});document.querySelector("[data-reader-decrease]")?.addEventListener("click",()=>{scale=Math.max(MIN,Math.round((scale-STEP)*100)/100);apply();});document.querySelector("[data-reader-reset]")?.addEventListener("click",()=>{scale=1;apply();});apply();function makeReaderControlsDraggable(){
 const panel=document.querySelector(".reader-size-controls");if(!panel)return;
 const POS_KEY="ja_reader_controls_position_v1";let saved=null;
 try{saved=JSON.parse(localStorage.getItem(POS_KEY)||"null");}catch{}
 const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
 function place(x,y,persist=true){
  const rect=panel.getBoundingClientRect(),left=clamp(x,0,Math.max(0,innerWidth-rect.width)),top=clamp(y,0,Math.max(0,innerHeight-rect.height));
  panel.style.left=left+"px";panel.style.top=top+"px";panel.style.right="auto";panel.style.bottom="auto";panel.style.transform="none";
  if(persist){try{localStorage.setItem(POS_KEY,JSON.stringify({x:left,y:top}));}catch{}}
 }
 if(saved&&Number.isFinite(saved.x)&&Number.isFinite(saved.y))place(saved.x,saved.y,false);
 else {panel.style.left="auto";panel.style.right="18px";panel.style.top="50%";panel.style.transform="translateY(-50%)";}
 let pointer=null,moved=false;
 panel.addEventListener("pointerdown",e=>{
  if(e.target.closest("button"))return;
  const r=panel.getBoundingClientRect();pointer={id:e.pointerId,startX:e.clientX,startY:e.clientY,left:r.left,top:r.top};moved=false;
  panel.setPointerCapture?.(e.pointerId);
 });
 panel.addEventListener("pointermove",e=>{
  if(!pointer||pointer.id!==e.pointerId)return;
  const dx=e.clientX-pointer.startX,dy=e.clientY-pointer.startY;
  if(Math.abs(dx)+Math.abs(dy)>3)moved=true;
  if(moved){e.preventDefault();place(pointer.left+dx,pointer.top+dy);}
 });
 const finish=e=>{if(pointer&&pointer.id===e.pointerId){pointer=null;}};
 panel.addEventListener("pointerup",finish);panel.addEventListener("pointercancel",finish);
 addEventListener("resize",()=>{const r=panel.getBoundingClientRect();if(panel.style.left!=="auto")place(r.left,r.top);});
}makeReaderControlsDraggable();})();</script>`;
async function renderBlogPage(a,env,url){
 const rendered=await renderPublishedPage("blogs",a,env,url);
 return rendered.html;
}


let legacyBlogSeedPromise=null;
async function seedLegacyBlogs(db,request,env){
 if(legacyBlogSeedPromise)return legacyBlogSeedPromise;
 legacyBlogSeedPromise=(async()=>{
  const migrationKey="legacy-blog-import-v1";
  const completed=await db.prepare("SELECT migration_key FROM blog_migration_state WHERE migration_key=?").bind(migrationKey).first();
  if(completed)return;
  const slugs=["understanding-planetary-transits","reading-a-birth-chart","shadbala-planetary-strength","systematic-transit-analysis","nakshatras-and-padas","technology-in-astrological-practice","introduction-to-divisional-charts"];
  for(const slug of slugs){
   const previous=await db.prepare("SELECT status,attempts FROM blog_legacy_migration_items WHERE slug=?").bind(slug).first();
   if(previous&&previous.status!=="failed")continue;
   const attempts=Number(previous?.attempts||0)+1,now=new Date().toISOString();
   const record=async(status,error="",importedAt=null)=>{
    await db.prepare("INSERT INTO blog_legacy_migration_items(slug,status,attempts,last_error,imported_at,updated_at) VALUES(?,?,?,?,?,?) ON CONFLICT(slug) DO UPDATE SET status=excluded.status,attempts=excluded.attempts,last_error=excluded.last_error,imported_at=excluded.imported_at,updated_at=excluded.updated_at")
     .bind(slug,status,attempts,String(error||"").slice(0,500),importedAt,now).run();
   };
   try{
    if(await db.prepare("SELECT slug FROM blog_slug_tombstones WHERE slug=?").bind(slug).first()){await record("tombstoned");continue;}
    const existing=await db.prepare("SELECT id FROM blog_articles WHERE slug=?").bind(slug).first();
    if(existing){await record("already_present","",null);continue;}
    const assetUrl=new URL("/blogs/"+slug+".html",request.url);
    const response=await env.ASSETS.fetch(new Request(assetUrl.toString()));
    if(!response.ok)throw new Error("Legacy static asset returned HTTP "+response.status+".");
    const article=parseLegacyBlogHtml(await response.text(),slug,now);
    await db.prepare("INSERT OR IGNORE INTO blog_articles(slug,title,excerpt,category,author,body,status,pinned,created_by_email,created_at,updated_at,published_at,featured_image_url,thumbnail_image_url,image_alt,seo_title,seo_description,seo_keywords) VALUES(?,?,?,?,?,?, 'published',0,'migration@jupiterastro.in',?,?,?,?,?,?,?,?,?)")
     .bind(article.slug,article.title,article.excerpt,article.category,article.author,article.body,article.created_at,article.updated_at,article.published_at,article.featured_image_url,article.thumbnail_image_url,article.image_alt,article.seo_title,article.seo_description,article.seo_keywords).run();
    const imported=await db.prepare("SELECT id FROM blog_articles WHERE slug=?").bind(slug).first();
    if(!imported)throw new Error("D1 did not retain the imported article.");
    await record("imported","",now);
   }catch(error){
    const message=String(error&&error.message||error||"Unknown migration error");
    console.error("Legacy blog import failed; slug remains retryable",slug,message);
    try{await record("failed",message,null);}catch(stateError){console.error("Could not persist legacy blog migration failure",slug,stateError);}
   }
  }
  const failures=await db.prepare("SELECT COUNT(*) AS count FROM blog_legacy_migration_items WHERE status='failed'").first();
  if(!Number(failures?.count||0)){
   await db.prepare("INSERT OR REPLACE INTO blog_migration_state(migration_key,completed_at) VALUES(?,?)").bind(migrationKey,new Date().toISOString()).run();
  }else{
   // Leave failed rows retryable on a later request or scheduled run.
   legacyBlogSeedPromise=null;
  }
 })().catch(error=>{legacyBlogSeedPromise=null;throw error;});
 try{await legacyBlogSeedPromise;}catch(error){legacyBlogSeedPromise=null;throw error;}
}


function inspectUploadedImageDimensions(bytes,type){
 const d=new Uint8Array(bytes),u24=i=>d[i]|(d[i+1]<<8)|(d[i+2]<<16);
 if(type==="image/jpeg"){let i=2;while(i+9<d.length){if(d[i]!==255){i++;continue;}while(d[i]===255)i++;const m=d[i++];if(m===217||m===218)break;if(m===1||(m>=208&&m<=215))continue;const n=(d[i]<<8)|d[i+1];if(n<2||i+n>d.length)break;if([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(m))return {width:(d[i+5]<<8)|d[i+6],height:(d[i+3]<<8)|d[i+4]};i+=n;}}
 if(type==="image/webp"&&d.length>=30){const chunk=String.fromCharCode(...d.slice(12,16));if(chunk==="VP8X")return {width:1+u24(24),height:1+u24(27)};if(chunk==="VP8L"&&d[20]===47){const a=d[21],b=d[22],c=d[23],e=d[24];return {width:1+(((b&63)<<8)|a),height:1+(((e&15)<<10)|(c<<2)|((b&192)>>6))};}if(chunk==="VP8 ")return {width:((d[27]<<8)|d[26])&16383,height:((d[29]<<8)|d[28])&16383};}
 return null;
}
async function blogImageApi(request,env,url){
 if(!env.BLOG_MEDIA)return json({ok:false,error:"BLOG_MEDIA R2 binding is unavailable."},503);
 if(url.pathname==="/api/cms/images"&&request.method==="GET"){
  let user;try{user=await protectedResearchIdentity(request,env);}catch{return json({ok:false,error:"Unable to validate session."},503);}
  if(!user)return json({ok:false,error:"Please sign in."},401);
  const email=String(user.email||"").toLowerCase();
  if(!BLOG_EDITORS.has(email))return json({ok:false,error:"Only authorised editors can browse the shared media library."},403);
  await queueOrphanedBlogMedia(env.VISITOR_DB,env);await processPendingBlogMediaDeletions(env.VISITOR_DB,env);
  const objects=[],MAX_MEDIA_OBJECTS=10000;let cursor,more=true;
  while(more&&objects.length<MAX_MEDIA_OBJECTS){const page=await env.BLOG_MEDIA.list({prefix:"blogs/",limit:1000,...(cursor?{cursor}:{})});objects.push(...(page.objects||[]));more=!!page.truncated;cursor=page.cursor;}
  const groups=new Map();
  for(const object of objects){const parts=object.key.split("/");if(parts.length!==3||parts[0]!=="blogs")continue;const match=parts[2].match(/^(featured|thumbnail)\.(webp|jpg)$/);if(!match)continue;const prefix=parts[0]+"/"+parts[1]+"/",kind=match[1];const group=groups.get(prefix)||{};group[kind]=object;groups.set(prefix,group);}
  const items=[...groups.entries()].filter(([,g])=>g.featured).map(([prefix,g])=>({featuredImageUrl:"/media/"+g.featured.key,thumbnailImageUrl:g.thumbnail?"/media/"+g.thumbnail.key:"",uploadedAt:g.featured.uploaded?.toISOString?.()||null,size:g.featured.size||0})).sort((a,b)=>String(b.uploadedAt).localeCompare(String(a.uploadedAt)));
  return json({ok:true,images:items,truncated:more});
 }
 if(url.pathname==="/api/cms/images"&&request.method==="POST"){
  let user;try{user=await protectedResearchIdentity(request,env);}catch{return json({ok:false,error:"Unable to validate session."},503);}
  if(!user)return json({ok:false,error:"Please sign in."},401);
  const form=await request.formData(),featured=form.get("featured"),thumbnail=form.get("thumbnail");
  const valid=file=>file&&typeof file==="object"&&file.size>0&&file.size<=5*1024*1024&&["image/webp","image/jpeg"].includes(file.type);
  const signatureValid=async file=>{const b=new Uint8Array(await file.slice(0,12).arrayBuffer());return file.type==="image/jpeg"?b[0]===0xff&&b[1]===0xd8&&b[2]===0xff:file.type==="image/webp"?b.length>=12&&String.fromCharCode(...b.slice(0,4))==="RIFF"&&String.fromCharCode(...b.slice(8,12))==="WEBP":false;};
  if(!valid(featured))return json({ok:false,error:"Banner image must be a JPEG or WebP file, no larger than 5 MB."},400);
  if(!thumbnail||typeof thumbnail!=="object"||thumbnail.size<=0||thumbnail.size>512*1024||thumbnail.type!=="image/webp")return json({ok:false,error:"A generated WebP thumbnail no larger than 512 KB is required."},400);
  if(!await signatureValid(featured))return json({ok:false,error:"The uploaded image data does not match its declared file type."},400);
  const thumbnailBytes=await thumbnail.arrayBuffer(),thumbnailData=new Uint8Array(thumbnailBytes);
  if(thumbnailData.length<12||String.fromCharCode(...thumbnailData.slice(0,4))!=="RIFF"||String.fromCharCode(...thumbnailData.slice(8,12))!=="WEBP")return json({ok:false,error:"Thumbnail data is not a valid WebP image."},400);
  const thumbnailDimensions=inspectUploadedImageDimensions(thumbnailData,"image/webp");if(!thumbnailDimensions||!thumbnailDimensions.width||!thumbnailDimensions.height||thumbnailDimensions.width>1600||thumbnailDimensions.height>1600||thumbnailDimensions.width*thumbnailDimensions.height>2000000)return json({ok:false,error:"Thumbnail dimensions are invalid or exceed the 2-megapixel safety limit."},400);
  const bytes=await featured.arrayBuffer(),data=new Uint8Array(bytes);
  const signatureOk=featured.type==="image/jpeg"?data[0]===0xff&&data[1]===0xd8&&data[2]===0xff:data.length>=12&&String.fromCharCode(...data.slice(0,4))==="RIFF"&&String.fromCharCode(...data.slice(8,12))==="WEBP";
  if(!signatureOk)return json({ok:false,error:"The uploaded image data does not match its declared file type."},400);
  const dimensions=inspectUploadedImageDimensions(data,featured.type);if(!dimensions||!dimensions.width||!dimensions.height||dimensions.width>12000||dimensions.height>12000||dimensions.width*dimensions.height>40000000)return json({ok:false,error:"Image dimensions are invalid or exceed the 40-megapixel safety limit."},400);
  const digest=await crypto.subtle.digest("SHA-256",bytes),hash=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
  const extension=featured.type==="image/webp"?"webp":"jpg",key="blogs/"+hash+"/featured."+extension,featuredImageUrl="/media/"+key;
  const thumbnailKey="blogs/"+hash+"/thumbnail.webp",thumbnailImageUrl="/media/"+thumbnailKey;
  const existing=await env.BLOG_MEDIA.head(key),existingThumbnail=await env.BLOG_MEDIA.head(thumbnailKey);
  if(!existing)await env.BLOG_MEDIA.put(key,bytes,{httpMetadata:{contentType:featured.type,cacheControl:"public, max-age=31536000, immutable"},customMetadata:{uploadedBy:String(user.email||"").toLowerCase(),sha256:hash}});
  if(!existingThumbnail)await env.BLOG_MEDIA.put(thumbnailKey,thumbnailBytes,{httpMetadata:{contentType:"image/webp",cacheControl:"public, max-age=31536000, immutable"},customMetadata:{uploadedBy:String(user.email||"").toLowerCase(),sha256:hash,role:"thumbnail"}});
  await ensureBlogSchema(env.VISITOR_DB);await ensureCollectionSchema(env.VISITOR_DB);
  await env.VISITOR_DB.prepare("UPDATE blog_articles SET thumbnail_image_url=? WHERE featured_image_url=? AND (thumbnail_image_url='' OR thumbnail_image_url=featured_image_url)").bind(thumbnailImageUrl,featuredImageUrl).run();
  await env.VISITOR_DB.prepare("UPDATE collection_entries SET thumbnail_image_url=? WHERE featured_image_url=? AND (thumbnail_image_url='' OR thumbnail_image_url=featured_image_url)").bind(thumbnailImageUrl,featuredImageUrl).run();
  return json({ok:true,featuredImageUrl,thumbnailImageUrl,reused:!!existing,thumbnailCreated:!existingThumbnail,sha256:hash});
 }
 if(url.pathname==="/api/cms/images/thumbnail"&&request.method==="POST"){
  let user;try{user=await protectedResearchIdentity(request,env);}catch{return json({ok:false,error:"Unable to validate session."},503);}
  if(!user)return json({ok:false,error:"Please sign in."},401);
  if(!BLOG_EDITORS.has(String(user.email||"").toLowerCase()))return json({ok:false,error:"Only authorised editors can generate shared-media thumbnails."},403);
  const form=await request.formData(),featuredImageUrl=String(form.get("featuredImageUrl")||""),thumbnail=form.get("thumbnail"),parts=featuredImageUrl.split("/");
  if(parts.length!==5||parts[1]!=="media"||parts[2]!=="blogs"||!/^[a-f0-9]{64}$/.test(parts[3])||!["featured.webp","featured.jpg"].includes(parts[4]))return json({ok:false,error:"Invalid original image reference."},400);
  if(!thumbnail||typeof thumbnail!=="object"||thumbnail.size<=0||thumbnail.size>512*1024||thumbnail.type!=="image/webp")return json({ok:false,error:"A WebP thumbnail no larger than 512 KB is required."},400);
  const thumbnailBytes=await thumbnail.arrayBuffer(),thumbnailData=new Uint8Array(thumbnailBytes);
  if(thumbnailData.length<12||String.fromCharCode(...thumbnailData.slice(0,4))!=="RIFF"||String.fromCharCode(...thumbnailData.slice(8,12))!=="WEBP")return json({ok:false,error:"Thumbnail data is not a valid WebP image."},400);
  const dimensions=inspectUploadedImageDimensions(thumbnailData,"image/webp");if(!dimensions||!dimensions.width||!dimensions.height||dimensions.width>1600||dimensions.height>1600||dimensions.width*dimensions.height>2000000)return json({ok:false,error:"Thumbnail dimensions are invalid or exceed the 2-megapixel safety limit."},400);
  const original=await env.BLOG_MEDIA.head(parts.slice(2).join("/"));if(!original)return json({ok:false,error:"The original image no longer exists."},404);
  const thumbnailKey="blogs/"+parts[3]+"/thumbnail.webp",thumbnailUrl="/media/"+thumbnailKey;
  await env.BLOG_MEDIA.put(thumbnailKey,thumbnailBytes,{httpMetadata:{contentType:"image/webp",cacheControl:"public, max-age=31536000, immutable"},customMetadata:{uploadedBy:String(user.email||"").toLowerCase(),sha256:parts[3],role:"thumbnail"}});
  await ensureBlogSchema(env.VISITOR_DB);await ensureCollectionSchema(env.VISITOR_DB);
  await env.VISITOR_DB.prepare("UPDATE blog_articles SET thumbnail_image_url=? WHERE featured_image_url=? AND (thumbnail_image_url='' OR thumbnail_image_url=featured_image_url)").bind(thumbnailUrl,featuredImageUrl).run();
  await env.VISITOR_DB.prepare("UPDATE collection_entries SET thumbnail_image_url=? WHERE featured_image_url=? AND (thumbnail_image_url='' OR thumbnail_image_url=featured_image_url)").bind(thumbnailUrl,featuredImageUrl).run();
  return json({ok:true,thumbnailImageUrl:thumbnailUrl});
 }
 if(url.pathname==="/api/cms/images"&&request.method==="DELETE"){
  let user;try{user=await protectedResearchIdentity(request,env);}catch{return json({ok:false,error:"Unable to validate session."},503);}
  if(!user)return json({ok:false,error:"Please sign in."},401);
  if(!BLOG_EDITORS.has(String(user.email||"").toLowerCase()))return json({ok:false,error:"Only authorised editors can delete shared media."},403);
  let payload;try{payload=await request.json();}catch{return json({ok:false,error:"A valid image selection is required."},400);}
  const featuredImageUrl=String(payload?.featuredImageUrl||"");
  const prefix="/media/",key=featuredImageUrl.startsWith(prefix)?featuredImageUrl.slice(prefix.length):"";
  if(!/^blogs\/[A-Za-z0-9_-]{8,80}\/featured\.(?:webp|jpg)$/.test(key))return json({ok:false,error:"Invalid shared image reference."},400);
  const folder=key.slice(0,key.lastIndexOf("/")+1);
  const thumbnailKey=folder+"thumbnail.webp",thumbnailUrl="/media/"+thumbnailKey;
  const image=await env.BLOG_MEDIA.head(key);
  if(!image)return json({ok:false,error:"This image is no longer present in the shared library."},404);
  await ensureCollectionSchema(env.VISITOR_DB);const references=await env.VISITOR_DB.prepare("SELECT (SELECT COUNT(*) FROM blog_articles WHERE featured_image_url IN (?,?) OR thumbnail_image_url IN (?,?) OR instr(body,?)>0 OR instr(body,?)>0) + (SELECT COUNT(*) FROM collection_entries WHERE featured_image_url IN (?,?) OR thumbnail_image_url IN (?,?) OR instr(body,?)>0 OR instr(body,?)>0) AS n").bind(featuredImageUrl,thumbnailUrl,featuredImageUrl,thumbnailUrl,featuredImageUrl,thumbnailUrl,featuredImageUrl,thumbnailUrl,featuredImageUrl,thumbnailUrl,featuredImageUrl,thumbnailUrl).first();
  if(Number(references?.n||0)>0)return json({ok:false,error:"This image is still used by one or more articles. Remove it from those articles before deleting it from the shared library."},409);
  const scheduledAt=new Date().toISOString();await ensureBlogSchema(env.VISITOR_DB);await env.VISITOR_DB.prepare("INSERT OR REPLACE INTO blog_media_deletion_queue(object_key,scheduled_at) VALUES(?,?)").bind(key,scheduledAt).run();await env.VISITOR_DB.prepare("INSERT OR REPLACE INTO blog_media_deletion_queue(object_key,scheduled_at) VALUES(?,?)").bind(thumbnailKey,scheduledAt).run();
  return json({ok:true,scheduled:true,gracePeriodHours:24});
 }
 if(url.pathname.startsWith("/media/blogs/")&&request.method==="GET"){
  const key=url.pathname.slice(7);if(key.includes("..")||key.includes("\\"))return new Response("Not found",{status:404});
  const object=await env.BLOG_MEDIA.get(key);if(!object)return new Response("Not found",{status:404});
  const headers=new Headers();object.writeHttpMetadata(headers);headers.set("ETag",object.httpEtag);headers.set("Cache-Control","public, max-age=31536000, immutable");headers.set("X-Content-Type-Options","nosniff");
  return new Response(object.body,{headers});
 }
 return json({ok:false,error:"Not found."},404);
}

async function deleteUnreferencedBlogMedia(db,env,urls){
 if(!env.BLOG_MEDIA)return;
 await ensureCollectionSchema(db);await ensureBlogSchema(db);
 const keys=[...new Set((urls||[]).map(value=>String(value||"")).filter(value=>value.startsWith("/media/blogs/")).map(value=>value.slice(7)))];
 for(const key of keys){
  const url="/media/"+key,refs=await db.prepare("SELECT (SELECT COUNT(*) FROM blog_articles WHERE featured_image_url=? OR thumbnail_image_url=? OR instr(body,?)>0) + (SELECT COUNT(*) FROM collection_entries WHERE featured_image_url=? OR thumbnail_image_url=? OR instr(body,?)>0) AS n").bind(url,url,url,url,url,url).first();
  if(!Number(refs?.n||0))await db.prepare("INSERT OR IGNORE INTO blog_media_deletion_queue(object_key,scheduled_at) VALUES(?,?)").bind(key,new Date().toISOString()).run();
  else await db.prepare("DELETE FROM blog_media_deletion_queue WHERE object_key=?").bind(key).run();
 }
}
async function processPendingBlogMediaDeletions(db,env){
 if(!env.BLOG_MEDIA||!db)return;await ensureBlogSchema(db);await ensureCollectionSchema(db);
 const cutoff=Date.now()-86400000,due=await db.prepare("SELECT object_key,scheduled_at FROM blog_media_deletion_queue").all();
 for(const item of due.results||[]){if(Date.parse(item.scheduled_at)>cutoff)continue;const url="/media/"+item.object_key,refs=await db.prepare("SELECT (SELECT COUNT(*) FROM blog_articles WHERE featured_image_url=? OR thumbnail_image_url=? OR instr(body,?)>0) + (SELECT COUNT(*) FROM collection_entries WHERE featured_image_url=? OR thumbnail_image_url=? OR instr(body,?)>0) AS n").bind(url,url,url,url,url,url).first();if(!Number(refs?.n||0))await env.BLOG_MEDIA.delete(item.object_key);await db.prepare("DELETE FROM blog_media_deletion_queue WHERE object_key=?").bind(item.object_key).run();}
}
async function queueOrphanedBlogMedia(db,env){
 if(!env.BLOG_MEDIA||!db)return;await ensureBlogSchema(db);await ensureCollectionSchema(db);let cursor,more=true;const cutoff=Date.now()-86400000;
 while(more){const page=await env.BLOG_MEDIA.list({prefix:"blogs/",limit:1000,...(cursor?{cursor}:{})});for(const object of page.objects||[]){const match=object.key.match(/^(blogs\/[A-Za-z0-9_-]{8,80}\/)(featured\.(?:webp|jpg)|thumbnail\.webp)$/);if(!match||!object.uploaded||object.uploaded.getTime()>cutoff)continue;const folder=match[1],featuredUrl="/media/"+folder+"featured.webp",thumbnailUrl="/media/"+folder+"thumbnail.webp";const featuredJpgUrl="/media/"+folder+"featured.jpg";const refs=await db.prepare("SELECT (SELECT COUNT(*) FROM blog_articles WHERE featured_image_url IN (?,?,?) OR thumbnail_image_url IN (?,?,?) OR instr(body,?)>0 OR instr(body,?)>0 OR instr(body,?)>0) + (SELECT COUNT(*) FROM collection_entries WHERE featured_image_url IN (?,?,?) OR thumbnail_image_url IN (?,?,?) OR instr(body,?)>0 OR instr(body,?)>0 OR instr(body,?)>0) AS n").bind(featuredUrl,featuredJpgUrl,thumbnailUrl,featuredUrl,featuredJpgUrl,thumbnailUrl,featuredUrl,featuredJpgUrl,thumbnailUrl,featuredUrl,featuredJpgUrl,thumbnailUrl,featuredUrl,featuredJpgUrl,thumbnailUrl,featuredUrl,featuredJpgUrl,thumbnailUrl).first();if(!Number(refs?.n||0))await db.prepare("INSERT OR IGNORE INTO blog_media_deletion_queue(object_key,scheduled_at) VALUES(?,?)").bind(object.key,new Date().toISOString()).run();}more=!!page.truncated;cursor=page.cursor;}
}

async function blogApi(request,env,url){
 const db=env.VISITOR_DB;if(!db)return json({ok:false,error:"Blog database is unavailable."},503);
 const p=url.pathname,m=request.method;
 // Keep the collections API independent from blog schema setup and legacy-blog
 // migration. Collections initialise their own schema and sample data internally.
 if(p.startsWith("/api/collections")||p.startsWith("/api/cms/collections")){
  return collectionsApi(request,env,url,{protectedResearchIdentity,BLOG_EDITORS},urls=>deleteUnreferencedBlogMedia(db,env,urls));
 }
 await ensureBlogSchema(db);
 await seedLegacyBlogs(db,request,env);
 if(p==="/api/blogs"&&m==="GET"){const r=await db.prepare("SELECT id,slug,title,excerpt,category,author,status,pinned,created_at,updated_at,published_at,featured_image_url,thumbnail_image_url,featured_image_position,thumbnail_image_position,image_alt,seo_title,seo_description,seo_keywords FROM blog_articles WHERE status='published' ORDER BY pinned DESC,COALESCE(published_at,created_at) DESC").all();return withPublicEtag(request,json({ok:true,articles:r.results||[]},200,{"Cache-Control":PUBLIC_REVALIDATION}));}
 if(p.startsWith("/api/blogs/")&&m==="GET"){const slug=decodeURIComponent(p.slice(11));const a=await db.prepare("SELECT id,slug,title,excerpt,category,author,body,created_at,updated_at,published_at,featured_image_url,thumbnail_image_url,featured_image_position,thumbnail_image_position,image_alt,seo_title,seo_description,seo_keywords FROM blog_articles WHERE slug=? AND status='published'").bind(slug).first();return a?withPublicEtag(request,json({ok:true,article:a},200,{"Cache-Control":PUBLIC_REVALIDATION})):json({ok:false,error:"Article not found."},404);}
 if(!p.startsWith("/api/cms/"))return json({ok:false,error:"Not found."},404);
 let user;
 try{user=await protectedResearchIdentity(request,env);}
 catch(error){console.error("CMS session validation failed",error);return json({ok:false,error:"Unable to validate your Jupiter Astro session. Please try again."},503);}
 if(!user)return json({ok:false,error:"Your Jupiter Astro session has expired. Please sign in again."},401);
 const editor=BLOG_EDITORS.has(user.email);const revisionMatch=p.match(/^\/api\/cms\/blogs\/(\d+)\/revisions$/);if(revisionMatch&&m==="GET"){const revisionId=Number(revisionMatch[1]),article=await db.prepare("SELECT created_by_email FROM blog_articles WHERE id=?").bind(revisionId).first();if(!article)return json({ok:false,error:"Article not found."},404);if(!editor&&String(article.created_by_email||"").toLowerCase()!==String(user.email||"").toLowerCase())return json({ok:false,error:"Not authorised."},403);const revisions=await db.prepare("SELECT id,title,excerpt,category,author,body,seo_title,seo_description,seo_keywords,actor_email,created_at FROM blog_article_revisions WHERE article_id=? ORDER BY id DESC LIMIT 50").bind(revisionId).all();const audit=await db.prepare("SELECT action,actor_email,previous_status,current_status,created_at,summary FROM cms_audit_log WHERE entity_type=? AND entity_id=? ORDER BY id DESC LIMIT 50").bind("blog",revisionId).all();return json({ok:true,revisions:revisions.results||[],audit:audit.results||[]});}
 if(p==="/api/cms/blogs"&&m==="GET"){const r=editor?await db.prepare("SELECT * FROM blog_articles ORDER BY CASE status WHEN 'pending' THEN 0 WHEN 'published' THEN 1 ELSE 2 END,updated_at DESC").all():await db.prepare("SELECT * FROM blog_articles WHERE created_by_email=? ORDER BY updated_at DESC").bind(user.email).all();const articles=(r.results||[]).map(article=>({...article,status:Number(article.is_draft)?"draft":article.status,body:sanitizeJaRichBody(article.body)}));return json({ok:true,role:editor?"editor":"contributor",articles});}
 if(p==="/api/cms/blogs"&&m==="POST"){
  const d=await request.json().catch(()=>null);if(!d)return json({ok:false,error:"Invalid request."},400);
  const title=cleanBlog(d.title,180),body=sanitizeJaRichBody(d.body,100000),author=cleanBlog(d.author||user.name,120),excerpt=cleanBlog(d.excerpt,420),category=cleanBlog(d.category||"General",60),featuredImageUrl=cleanBlog(d.featured_image_url,500),thumbnailImageUrl=safeBlogThumbnailUrl(featuredImageUrl,cleanBlog(d.thumbnail_image_url,500)),featuredPosition=cleanBlog(d.featured_image_position,200),thumbnailPosition=cleanBlog(d.thumbnail_image_position,200),imageAlt=cleanBlog(d.image_alt,240),imagePrompt=cleanBlog(d.image_prompt,2000),seoTitle=cleanBlog(d.seo_title,180),seoDescription=cleanBlog(d.seo_description,320),seoKeywords=cleanBlog(d.seo_keywords,500);
  if(!title||!body||!author)return json({ok:false,error:"Title, author and content are required."},400);
  let slug=slugBlog(d.slug||title),base=slug,n=1;while(await db.prepare("SELECT id FROM blog_articles WHERE slug=?").bind(slug).first()||await db.prepare("SELECT slug FROM blog_slug_tombstones WHERE slug=?").bind(slug).first())slug=base+"-"+(++n);
  const now=new Date().toISOString(),isDraft=d.save_draft===true||d.status==="draft",status=!isDraft&&editor&&d.publish===true?"published":"pending";
  if(editor&&d.pinned&&status==="published")await db.prepare("UPDATE blog_articles SET pinned=0").run();
  const inserted=await db.prepare("INSERT INTO blog_articles(slug,title,excerpt,category,author,body,status,is_draft,pinned,created_by_email,created_at,updated_at,published_at,featured_image_url,thumbnail_image_url,featured_image_position,thumbnail_image_position,image_alt,image_prompt,seo_title,seo_description,seo_keywords) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)").bind(slug,title,excerpt,category,author,body,status,isDraft?1:0,editor&&d.pinned&&status==="published"?1:0,user.email,now,now,status==="published"?now:null,featuredImageUrl,thumbnailImageUrl,featuredPosition||'{"x":50,"y":50,"zoom":1}',thumbnailPosition||'{"x":50,"y":50,"zoom":1}',imageAlt,imagePrompt,seoTitle,seoDescription,seoKeywords).run();await db.prepare("INSERT INTO cms_audit_log(entity_type,entity_id,action,actor_email,previous_status,current_status,created_at,summary) VALUES(?,?,?,?,?,?,?,?)").bind("blog",Number(inserted.meta?.last_row_id||0),isDraft?"save_draft":status==="published"?"publish":"submit",user.email,null,isDraft?"draft":status,now,editor?cleanBlog(d.review_note,1000)||title:title).run();
  if(status==="published"){try{const published=await db.prepare("SELECT * FROM blog_articles WHERE id=?").bind(Number(inserted.meta?.last_row_id||0)).first();if(!published)throw new Error("The saved article could not be reloaded for publication.");const html=await renderBlogPage(published,env,url);const stored=await storeGeneratedPage(env,"blogs",slug,html,{updatedAt:published.updated_at});if(!stored)throw new Error("Generated blog HTML was not stored.");}catch(error){console.error("Published blog HTML generation failed",slug,error);await db.prepare("UPDATE blog_articles SET status='pending',published_at=NULL,pinned=0 WHERE id=?").bind(Number(inserted.meta?.last_row_id||0)).run();await enqueuePublicationRetry(db,"blog",Number(inserted.meta?.last_row_id||0),slug,error);await db.prepare("UPDATE cms_audit_log SET action='publish_failed',current_status='pending',summary=? WHERE entity_type='blog' AND entity_id=? AND action='publish'").bind(String(error&&error.message||error).slice(0,500),Number(inserted.meta?.last_row_id||0)).run();return json({ok:false,slug,status:"pending",saved:true,error:"The article was saved, but its public page could not be generated. It remains pending; retry publication after the publishing service is available."},503);}}
  return json({ok:true,slug,status:isDraft?"draft":status,message:isDraft?"Draft saved.":status==="published"?"Article published.":"Article submitted for approval."},201);
 }
 const mt=p.match(/^\/api\/cms\/blogs\/(\d+)$/);
 if(mt&&m==="PUT"){
  const id=+mt[1],d=await request.json().catch(()=>null),a=await db.prepare("SELECT * FROM blog_articles WHERE id=?").bind(id).first();if(!d||!a)return json({ok:false,error:"Article not found."},404);const owner=String(a.created_by_email||"").toLowerCase()===String(user.email||"").toLowerCase();if(!editor&&(!owner||!["pending","draft"].includes(Number(a.is_draft)?"draft":a.status)))return json({ok:false,error:"Contributors may edit only their own pending submissions or drafts."},403);if(!d.expected_updated_at||d.expected_updated_at!==a.updated_at)return json({ok:false,error:"This article changed after you opened it. Reload before saving."},409);
  const title=cleanBlog(d.title,180),body=sanitizeJaRichBody(d.body,100000),author=cleanBlog(d.author,120),excerpt=cleanBlog(d.excerpt,420),category=cleanBlog(d.category,60),featuredImageUrl=cleanBlog(d.featured_image_url,500),thumbnailImageUrl=safeBlogThumbnailUrl(featuredImageUrl,cleanBlog(d.thumbnail_image_url,500)),featuredPosition=JSON.stringify(parseImagePosition(d.featured_image_position??a.featured_image_position)),thumbnailPosition=JSON.stringify(parseImagePosition(d.thumbnail_image_position??a.thumbnail_image_position)),imageAlt=cleanBlog(d.image_alt,240),imagePrompt=cleanBlog(d.image_prompt,2000),seoTitle=cleanBlog(d.seo_title,180),seoDescription=cleanBlog(d.seo_description,320),seoKeywords=cleanBlog(d.seo_keywords,500),isDraft=d.save_draft===true||d.status==="draft",status=isDraft?(a.status==="published"?"pending":a.status):(editor&&["pending","published","rejected"].includes(d.status)?d.status:a.status),slug=slugBlog(d.slug||a.slug),now=new Date().toISOString();
  if(!title||!body||!author)return json({ok:false,error:"Title, author and content are required."},400);
  if(await db.prepare("SELECT id FROM blog_articles WHERE slug=? AND id<>?").bind(slug,id).first()||await db.prepare("SELECT slug FROM blog_slug_tombstones WHERE slug=?").bind(slug).first())return json({ok:false,error:"Article URL is already used or retired. Choose a new slug."},409);
  if(a.status==="published"||slug!==a.slug){try{await deleteGeneratedPage(env,"blogs",a.slug);if(slug!==a.slug)await deleteGeneratedPage(env,"blogs",slug);}catch(error){console.error("Unable to invalidate published blog HTML",a.slug,error);return json({ok:false,error:"The existing published page could not be safely refreshed. Please retry."},503);}}
  if(d.pinned&&status==="published")await db.prepare("UPDATE blog_articles SET pinned=0 WHERE id<>?").bind(id).run();
  await db.prepare("INSERT INTO blog_article_revisions(article_id,title,excerpt,category,author,body,seo_title,seo_description,seo_keywords,actor_email,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)").bind(id,a.title,a.excerpt,a.category,a.author,a.body,a.seo_title,a.seo_description,a.seo_keywords,user.email,now).run();await db.prepare("UPDATE blog_articles SET slug=?,title=?,excerpt=?,category=?,author=?,body=?,status=?,is_draft=?,pinned=?,updated_at=?,published_at=?,featured_image_url=?,thumbnail_image_url=?,featured_image_position=?,thumbnail_image_position=?,image_alt=?,image_prompt=?,seo_title=?,seo_description=?,seo_keywords=? WHERE id=?").bind(slug,title,excerpt,category,author,body,status,isDraft?1:0,d.pinned&&status==="published"?1:0,now,status==="published"?(a.published_at||now):null,featuredImageUrl,thumbnailImageUrl,featuredPosition,thumbnailPosition,imageAlt,imagePrompt,seoTitle,seoDescription,seoKeywords,id).run();if(slug!==a.slug)await db.prepare("INSERT OR REPLACE INTO blog_slug_tombstones(slug,retired_at) VALUES(?,?)").bind(a.slug,now).run();await db.prepare("INSERT INTO cms_audit_log(entity_type,entity_id,action,actor_email,previous_status,current_status,created_at,summary) VALUES(?,?,?,?,?,?,?,?)").bind("blog",id,isDraft?"save_draft":status==="published"?"publish":status==="rejected"?"reject":"update",user.email,Number(a.is_draft)?"draft":a.status,isDraft?"draft":status,now,editor?cleanBlog(d.review_note,1000)||title:title).run();
  if(status==="published"){try{const published=await db.prepare("SELECT * FROM blog_articles WHERE id=?").bind(id).first();if(!published)throw new Error("The saved article could not be reloaded for publication.");const html=await renderBlogPage(published,env,url);const stored=await storeGeneratedPage(env,"blogs",slug,html,{updatedAt:published.updated_at});if(!stored)throw new Error("Generated blog HTML was not stored.");await removePublicationRetry(db,"blog",id);}catch(error){console.error("Published blog HTML regeneration failed",slug,error);await db.prepare("UPDATE blog_articles SET status='pending',published_at=NULL,pinned=0 WHERE id=?").bind(id).run();await enqueuePublicationRetry(db,"blog",id,slug,error);await db.prepare("UPDATE cms_audit_log SET action='publish_failed',current_status='pending',summary=? WHERE entity_type='blog' AND entity_id=? AND action='publish'").bind(String(error&&error.message||error).slice(0,500),id).run();return json({ok:false,status:"pending",saved:true,error:"The article changes were saved, but its public page could not be regenerated. It remains pending and is queued for automatic retry."},503);}}
  await deleteUnreferencedBlogMedia(db,env,[a.featured_image_url,a.thumbnail_image_url]);
  return json({ok:true,status:isDraft?"draft":status,updated_at:now,message:"Article updated."});
 }
 if(mt&&m==="DELETE"){
  if(!editor)return json({ok:false,error:"Only authorised editors can delete articles."},403);
  const id=+mt[1],article=await db.prepare("SELECT slug,featured_image_url,thumbnail_image_url,status FROM blog_articles WHERE id=?").bind(id).first();if(article){try{await deleteGeneratedPage(env,"blogs",article.slug);}catch(error){console.error("Unable to remove generated blog HTML",article.slug,error);return json({ok:false,error:"The published page could not be safely removed. Please retry."},503);}}if(article){const now=new Date().toISOString();await db.prepare("INSERT OR REPLACE INTO blog_slug_tombstones(slug,retired_at) VALUES(?,?)").bind(article.slug,now).run();await db.prepare("INSERT INTO cms_audit_log(entity_type,entity_id,action,actor_email,previous_status,current_status,created_at,summary) VALUES(?,?,?,?,?,?,?,?)").bind("blog",id,"delete",user.email,article.status,null,now,article.slug).run();}
  await db.prepare("DELETE FROM blog_articles WHERE id=?").bind(id).run();
  if(article)await deleteUnreferencedBlogMedia(db,env,[article.featured_image_url,article.thumbnail_image_url]);
  return json({ok:true});
 }
 return json({ok:false,error:"Not found."},404);
}

async function dashaOverviewApi(request,env){
 if(request.method!=="POST")return json({ok:false,error:"Method not allowed."},405);
 let identity;
 try{identity=await protectedResearchIdentity(request,env);}
 catch(error){return json({ok:false,error:"Unable to validate workspace session."},503);}
 if(!identity)return json({ok:false,error:"Please log in to continue."},401);
 let body;
 try{body=await request.json();}catch{return json({ok:false,error:"Invalid JSON body."},400);}
 const mdList=Array.isArray(body.mdList)?body.mdList:[];
 const details=body.details&&typeof body.details==="object"?body.details:{};
 const yearDays=Number(body.yearDays)||365.25;
 const planets=["Ketu","Venus","Sun","Moon","Mars","Rahu","Jupiter","Saturn","Mercury"];
 if(!mdList.length||mdList.length>30||!Number.isFinite(yearDays)||yearDays<300||yearDays>400)return json({ok:false,error:"Invalid Dasha timeline input."},400);
 const rows=[];
 const ordinalCounts={};
 const toMs=value=>{
  if(typeof value==="number"&&Number.isFinite(value))return value<1e12?value*1000:value;
  const parsed=Date.parse(String(value||""));
  return Number.isFinite(parsed)?parsed:NaN;
 };
 const sequenceFrom=lord=>{
  const index=planets.indexOf(String(lord||""));
  return index<0?null:Array.from({length:9},(_,i)=>planets[(index+i)%9]);
 };
 for(const md of mdList){
  const mdLord=String(md&&md.lord||"");
  const mdYears=Number(md&&md.years);
  let cursor=toMs(md&&md.start);
  const adSequence=sequenceFrom(mdLord);
  if(!adSequence||!Number.isFinite(mdYears)||mdYears<=0||mdYears>20||!Number.isFinite(cursor))continue;
  const mdStart=cursor,mdEnd=mdStart+mdYears*yearDays*86400000;
  for(let ai=0;ai<9;ai++){
   const adLord=adSequence[ai],adYears=mdYears*([7,20,6,10,7,18,16,19,17][planets.indexOf(adLord)])/120;
   const adStart=cursor,adEnd=adStart+adYears*yearDays*86400000;
   const pdSequence=sequenceFrom(adLord);
   let pdCursor=adStart;
   for(let pi=0;pi<9;pi++){
    const pdLord=pdSequence[pi],pdYears=adYears*([7,20,6,10,7,18,16,19,17][planets.indexOf(pdLord)])/120;
    const pdStart=pdCursor,pdEnd=pi===8?adEnd:pdStart+pdYears*yearDays*86400000;
    const key=mdLord+"-"+adLord+"-"+pdLord;
    ordinalCounts[key]=(ordinalCounts[key]||0)+1;
    const pick=(group,planet)=>group&&typeof group==="object"?(group[planet]??""):"";
    rows.push({
     md:mdLord,ad:adLord,pd:pdLord,mdNo:ai+1,adNo:ai+1,pdNo:pi+1,
     start:pdStart,end:pdEnd,
     d1Placement:pick(details.d1Placement,pdLord),
     d1Lordship:pick(details.d1Lordship,pdLord),
     d9Placement:pick(details.d9Placement,pdLord)
    });
    pdCursor=pdEnd;
   }
   cursor=adEnd;
  }
  // Keep the next Mahadasha boundary exact despite floating-point duration accumulation.
  if(rows.length)rows[rows.length-1].end=mdEnd;
 }
 rows.sort((a,b)=>a.start-b.start);
 if(!rows.length)return json({ok:false,error:"No valid Mahadasha periods were supplied."},422);
 return json({authorized:true,rows});
}

async function blogSeoEndpoint(request,env,url){
 const base="https://jupiterastro.in";
 if(url.pathname==="/robots.txt"){
  return new Response("User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /blog-studio\nSitemap: "+base+"/sitemap.xml\n",{headers:{"Content-Type":"text/plain; charset=utf-8","Cache-Control":"public, max-age=3600"}});
 }
 if(url.pathname==="/sitemap.xml"){
  if(!env.VISITOR_DB)return new Response("Sitemap unavailable",{status:503});
  await ensureBlogSchema(env.VISITOR_DB);
  await seedLegacyBlogs(env.VISITOR_DB,request,env);
  await ensureCollectionSchema(env.VISITOR_DB);await seedCollectionSamples(env.VISITOR_DB);
  const rows=await env.VISITOR_DB.prepare("SELECT slug,updated_at,published_at FROM blog_articles WHERE status='published' ORDER BY published_at DESC").all();
  const collectionRows=await env.VISITOR_DB.prepare("SELECT slug,updated_at,published_at FROM collection_entries WHERE status='published' ORDER BY published_at DESC").all();
  const sitemapEntries=[
   {loc:base+"/",lastmod:null},
   {loc:base+"/blogs.html",lastmod:null},
   {loc:base+"/collections.html",lastmod:null},
   ...(rows.results||[]).map(a=>({loc:base+"/blogs/"+encodeURIComponent(a.slug)+".html",lastmod:a.updated_at||a.published_at})),
   ...(collectionRows.results||[]).map(a=>({loc:base+"/collections/"+encodeURIComponent(a.slug)+".html",lastmod:a.updated_at||a.published_at}))
  ];
  const xml='<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+sitemapEntries.map(entry=>'<url><loc>'+entry.loc.replace(/&/g,"&amp;")+'</loc>'+(entry.lastmod&&!Number.isNaN(Date.parse(entry.lastmod))?'<lastmod>'+new Date(entry.lastmod).toISOString()+'</lastmod>':'')+'</url>').join("")+'</urlset>';
  return new Response(xml,{headers:{"Content-Type":"application/xml; charset=utf-8","Cache-Control":"public, max-age=300"}});
 }
 return null;
}

async function cmsPublishedPage(request,env,url){
 const slug=decodeURIComponent(url.pathname.slice(7).replace(/\.html$/,""));const renderStartedAt=Date.now();const db=env.VISITOR_DB;if(!db)return null;await ensureBlogSchema(db);await seedLegacyBlogs(db,request,env);
 const a=await db.prepare("SELECT * FROM blog_articles WHERE slug=?").bind(slug).first();
 if(a&&a.status!=="published")return new Response("Article not found.",{status:404,headers:{"Content-Type":"text/plain; charset=utf-8","Cache-Control":"no-store"}});
 let generated=null;if(a){try{generated=await readGeneratedPage(request,env,"blogs",slug,a.updated_at);}catch(error){console.error("Generated blog HTML read failed; using D1 renderer",slug,error);}}if(generated)return generated;
 if(a){const html=await renderBlogPage(a,env,url);try{await storeGeneratedPage(env,"blogs",slug,html,{updatedAt:a.updated_at});}catch(error){console.error("Legacy blog HTML backfill failed",slug,error);}return withPublicEtag(request,new Response(html,{headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":PUBLIC_REVALIDATION,"X-JA-Page-Source":"worker-render","Server-Timing":"d1-render;dur="+Math.max(0,Date.now()-renderStartedAt)}}));}
 const retired=await db.prepare("SELECT slug FROM blog_slug_tombstones WHERE slug=?").bind(slug).first();if(retired)return new Response("Article not found.",{status:404,headers:{"Content-Type":"text/plain; charset=utf-8","Cache-Control":"no-store"}});
 const legacy=await env.ASSETS.fetch(new Request(url.toString(),{method:"GET",headers:request.headers}));
 return legacy.ok?legacy:new Response("Article not found.",{status:404,headers:{"Content-Type":"text/plain; charset=utf-8","Cache-Control":"no-store"}});
}

async function disableSiteContextMenu(response){
 if(!response||response.status===304||!response.headers.get("content-type")?.toLowerCase().includes("text/html"))return response;
 const html=await response.text();
 const script='<script>(function(){document.addEventListener("contextmenu",function(event){event.preventDefault();},true);})();</script>';
 if(html.includes(script))return new Response(html,{status:response.status,statusText:response.statusText,headers:response.headers});
 const updated=html.includes("</body>")?html.replace(/<\/body>/i,script+"</body>"):html+script;
 const headers=new Headers(response.headers);headers.delete("Content-Length");headers.delete("Content-Encoding");headers.delete("ETag");
 return new Response(updated,{status:response.status,statusText:response.statusText,headers});
}
async function processPublicationRetries(env) {
 const db=env.VISITOR_DB;if(!db)return;
 await ensureBlogSchema(db);await ensureCollectionSchema(db);
 const jobs=await duePublicationRetries(db,10);
 for(const job of jobs){
  await markPublicationRetryProcessing(db,job.id);
  try{
   const isBlog=job.entity_type==="blog",table=isBlog?"blog_articles":"collection_entries";
   const record=await db.prepare("SELECT * FROM "+table+" WHERE id=?").bind(Number(job.entity_id)).first();
   if(!record||!["pending","published"].includes(record.status)){await db.prepare("DELETE FROM cms_publication_jobs WHERE id=?").bind(Number(job.id)).run();continue;}
   const rendered=await renderPublishedPage(isBlog?"blogs":"collections",record,env,new URL("https://jupiterastro.in/"));
   const stored=await storeGeneratedPage(env,isBlog?"blogs":"collections",record.slug,rendered.html,{updatedAt:record.updated_at});
   if(!stored)throw new Error("Generated page was not stored in R2.");
   const now=new Date().toISOString();
   const finalized=await db.prepare("UPDATE "+table+" SET status='published',published_at=COALESCE(published_at,?) WHERE id=? AND updated_at=?").bind(now,Number(record.id),record.updated_at).run();
   if(Number(finalized.meta?.changes||0)===0){await enqueuePublicationRetry(db,job.entity_type,record.id,record.slug,new Error("The record changed during publication; retrying the latest version."));continue;}
   await db.prepare("DELETE FROM cms_publication_jobs WHERE id=?").bind(Number(job.id)).run();
   await db.prepare("INSERT INTO cms_audit_log(entity_type,entity_id,action,actor_email,previous_status,current_status,created_at,summary) VALUES(?,?,?,?,?,?,?,?)").bind(job.entity_type,Number(record.id),"publish_retry_succeeded","system",record.status,"published",now,"Generated page restored by scheduled publication retry.").run();
  }catch(error){console.error("Scheduled publication retry failed",job.entity_type,job.entity_id,error);await markPublicationRetryFailed(db,job,error);}
 }
}

export default {
 async fetch(request,env,ctx){
  const url=new URL(request.url);
  // HTTPS enforcement is handled at the Cloudflare edge to avoid proxy redirect loops.
  let normalizedPath=url.pathname;
  try{normalizedPath=decodeURIComponent(url.pathname);}catch{}
  // Normalize workspace aliases before checking access; the same guard then
  // covers encoded paths, case variants and trailing-slash variants.
  const canonicalPath=normalizedPath.toLowerCase().replace(/\/+$/,"")||"/";
  const isProtectedWorkspace=canonicalPath==="/24641.html"||canonicalPath==="/24641";
  if(url.pathname==="/api/session")return sessionEndpoint(request,env);
  if(url.pathname==="/robots.txt"||url.pathname==="/sitemap.xml"){const seoResponse=await blogSeoEndpoint(request,env,url);if(seoResponse)return seoResponse;}
  const isVisitorDashboard=canonicalPath==="/admin-visitors"||canonicalPath==="/admin-visitors.html";
  if(isVisitorDashboard&&request.method==="GET"){
   let identity;
   try{identity=await protectedResearchIdentity(request,env);}
   catch(error){console.error("Visitor dashboard access validation failed",error);return new Response("Account authorization is temporarily unavailable. Please try again.",{status:503,headers:{"Content-Type":"text/plain; charset=utf-8","Cache-Control":"no-store"}});}
   if(!identity)return new Response(null,{status:302,headers:{"Location":"/?returnTo=/admin-visitors.html","Cache-Control":"no-store"}});
   if(!BLOG_EDITORS.has(String(identity.email||"").trim().toLowerCase()))return new Response("Visitor Analytics is restricted to authorised editors.",{status:403,headers:{"Content-Type":"text/plain; charset=utf-8","Cache-Control":"no-store"}});
  }
  // The welcome route is only the authentication gateway. A valid server
  // session always lands on the protected workspace, in this same tab.
  if(request.method==="GET"&&(url.pathname==="/"||url.pathname==="/index.html")){
   try{
    const identity=await protectedResearchIdentity(request,env);
    if(identity){
     const requested=url.searchParams.get("returnTo")||"";
     const returnTarget=["/24641","/blog-studio.html","/blog-studio","/admin-visitors.html","/admin-visitors"].includes(requested)
      ?(requested==="/blog-studio"?"/blog-studio.html":requested==="/admin-visitors"?"/admin-visitors.html":requested)
      :"/24641";
     return new Response(null,{status:302,headers:{
      Location:"https://jupiterastro.in"+returnTarget,
      "Cache-Control":"no-store, private, max-age=0",
      "Pragma":"no-cache"
     }});
    }
   }catch(error){
    // Keep the public login gateway available if authorization services
    // are temporarily unavailable; never grant workspace access on error.
    console.error("Welcome-route session check failed",error);
   }
  }
  if(isProtectedWorkspace){
   try{
    const identity=await protectedResearchIdentity(request,env);
    if(!identity){
     const headers=new Headers({"Location":"/","Cache-Control":"no-store","Pragma":"no-cache"});
     headers.append("Set-Cookie",clearSessionCookie());
     headers.append("Set-Cookie","ja_return_to=%2F24641; Path=/; Max-Age=600; Secure; SameSite=Lax");
     return new Response(null,{status:302,headers});
    }
   }catch(error){
    console.error("24641 access validation failed",error);
    return new Response("Account authorization is temporarily unavailable. Please try again.",{status:503,headers:{"Content-Type":"text/plain; charset=utf-8","Cache-Control":"no-store"}});
   }
  }
  if(url.pathname==="/api/health")return json({ok:true,service:"jupiterastro",environment:env.ENVIRONMENT||"production",visitorLogging:Boolean(env.VISITOR_DB)});
  if(url.pathname==="/api/dasha-overview")return dashaOverviewApi(request,env);
  if(url.pathname.startsWith("/api/cms/images")||url.pathname.startsWith("/media/blogs/"))return blogImageApi(request,env,url);
  if(url.pathname.startsWith("/api/blogs")||url.pathname.startsWith("/api/collections")||url.pathname.startsWith("/api/cms/"))return blogApi(request,env,url);
  if(url.pathname.startsWith("/api/admin/"))return admin(request,env,url);
  const track=navigation(request,url),id=track?visitorId(request):null;
  if(request.method==="GET"&&/^\/collections\/[a-z0-9-]+\.html$/.test(url.pathname)){const dynamic=await collectionPageRoute(request,env,url).catch(e=>{console.error("Collection page route failed",e);return new Response("Collection entry unavailable.",{status:503});});if(dynamic){const guardedDynamic=await disableSiteContextMenu(dynamic);if(track&&(dynamic.ok||dynamic.status===304)&&env.VISITOR_DB)ctx.waitUntil(log(request,env,url,id).catch(e=>console.error("Visitor log failed",e)));if(track&&!hasCookie(request)){const headers=new Headers(dynamic.headers);headers.append("Set-Cookie",`ja_vid=${id}; Path=/; Max-Age=7776000; Secure; HttpOnly; SameSite=Lax`);return new Response(guardedDynamic.body,{status:guardedDynamic.status,statusText:guardedDynamic.statusText,headers});}return guardedDynamic;}}
  if(request.method==="GET"&&/^\/blogs\/[a-z0-9-]+\.html$/.test(url.pathname)){
   const dynamic=await cmsPublishedPage(request,env,url).catch(e=>{console.error("CMS page render failed",e);return new Response("Article page is temporarily unavailable while its published version is being rebuilt.",{status:503,headers:{"Content-Type":"text/plain; charset=utf-8","Cache-Control":"no-store"}});});
   if(dynamic){const isRenderedBlog=dynamic.headers.get("content-type")?.toLowerCase().includes("text/html")&&dynamic.headers.get("cache-control")?.includes("must-revalidate");const guardedDynamic=isRenderedBlog?dynamic:await disableSiteContextMenu(dynamic);
    if(track&&(dynamic.ok||dynamic.status===304)&&env.VISITOR_DB)ctx.waitUntil(log(request,env,url,id).catch(e=>console.error("Visitor log failed",e)));
    if(track&&!hasCookie(request)){const headers=new Headers(guardedDynamic.headers);headers.append("Set-Cookie",`ja_vid=${id}; Path=/; Max-Age=7776000; Secure; HttpOnly; SameSite=Lax`);return new Response(guardedDynamic.body,{status:guardedDynamic.status,statusText:guardedDynamic.statusText,headers});}
    return guardedDynamic;
   }
  }
  // Let the Assets binding resolve clean URLs (for example /24641 -> /24641.html).
  // Rewriting /24641 to /24641.html here makes the static asset layer redirect
  // back to /24641, producing an endless 307 self-redirect.
  let response=await env.ASSETS.fetch(request);
  response=await disableSiteContextMenu(response);
  if(isProtectedWorkspace){
   const headers=new Headers(response.headers);
   headers.set("Cache-Control","no-store, private, max-age=0");
   headers.set("Pragma","no-cache");
   response=new Response(response.body,{status:response.status,statusText:response.statusText,headers});
  }
  if(track&&response.ok&&env.VISITOR_DB)ctx.waitUntil(log(request,env,url,id).catch(e=>console.error("Visitor log failed",e)));
  if(track&&!hasCookie(request)){const headers=new Headers(response.headers);headers.append("Set-Cookie",`ja_vid=${id}; Path=/; Max-Age=7776000; Secure; HttpOnly; SameSite=Lax`);return new Response(response.body,{status:response.status,statusText:response.statusText,headers});}
  return response;
 },
 async scheduled(event,env,ctx){
  if(event?.cron==="*/15 * * * *"){
   if(env.VISITOR_DB)ctx.waitUntil(processPublicationRetries(env).catch(error=>console.error("Scheduled publication retry batch failed",error)));
   return;
  }
  if(env.VISITOR_DB){
   ctx.waitUntil((async()=>{
    const db=env.VISITOR_DB;
    try{
     await ensureBlogSchema(db);
     await seedLegacyBlogs(db,new Request("https://jupiterastro.in/"),env);
     await processPendingBlogMediaDeletions(db,env);
     await processPublicationRetries(env);
    }catch(error){console.error("Scheduled blog maintenance failed",error);}
   })());
   ctx.waitUntil(
    env.VISITOR_DB.prepare("DELETE FROM visitor_events WHERE created_at < datetime('now', ?)").bind("-"+RETENTION_DAYS+" days").run()
     .catch(e=>console.error("Scheduled retention cleanup failed",e))
   );
  }
 }
};