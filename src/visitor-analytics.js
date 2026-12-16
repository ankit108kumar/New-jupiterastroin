const JSON_HEADERS={"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:JSON_HEADERS});
let schemaReady=null;
async function ensureSchema(db){
 if(!schemaReady)schemaReady=db.prepare(`CREATE TABLE IF NOT EXISTS visitor_event_classification(
  event_id INTEGER PRIMARY KEY,
  traffic_type TEXT NOT NULL CHECK(traffic_type IN ('public','internal','automated','excluded')),
  reason TEXT NOT NULL DEFAULT ''
 )`).run().catch(e=>{schemaReady=null;throw e;});
 await schemaReady;
}
const assetPath=p=>/\.(?:js|mjs|css|map|svg|png|jpe?g|webp|gif|ico|woff2?|ttf|otf|json|xml|txt|pdf)$/i.test(p);
const toolPath=p=>/^\/(?:24641(?:\.html)?|blog-studio(?:\.html)?|admin-visitors(?:\.html)?)\/?$/i.test(p);
function classify(request,url){
 const path=url.pathname,ua=request.headers.get("User-Agent")||"";
 if(toolPath(path))return {type:"internal",reason:"workspace_or_analytics"};
 if(/(?:^|;\s*)ja_session=/.test(request.headers.get("Cookie")||""))return {type:"internal",reason:"authenticated_session"};
 if(assetPath(path)||path.startsWith("/api/"))return {type:"excluded",reason:"asset_or_api"};
 if(/bot|crawler|spider|slurp|headless|preview|monitor|uptime|curl|wget|python-requests|httpclient|scrapy|facebookexternalhit|WhatsApp/i.test(ua))return {type:"automated",reason:"automated_user_agent"};
 if(/\/wp-(?:login|admin|content)|\.env(?:\.|$)|phpmyadmin|xmlrpc\.php|cgi-bin|\.git\//i.test(path))return {type:"automated",reason:"scanner_probe"};
 return {type:"public",reason:"browser_navigation"};
}
export async function logVisitorEvent(request,env,url,id){
 const db=env.VISITOR_DB;if(!db)return;
 await ensureSchema(db);
 const cf=request.cf||{},ua=request.headers.get("User-Agent")||"";
 const mobile=/Android|iPhone|iPod|Mobile/i.test(ua),tablet=/iPad|Tablet/i.test(ua);
 const c=classify(request,url);
 const values=[id,request.headers.get("CF-Connecting-IP")||"",cf.country||"",cf.region||cf.regionCode||"",cf.city||"",cf.postalCode||"",cf.latitude||"",cf.longitude||"",cf.timezone||"",cf.asn||null,cf.colo||"",url.pathname,request.headers.get("Referer")||"",ua.slice(0,1000),/Edg\//.test(ua)?"Edge":/Firefox\//.test(ua)?"Firefox":/Chrome\//.test(ua)?"Chrome":/Safari\//.test(ua)?"Safari":"Other",/Windows NT/i.test(ua)?"Windows":/Mac OS X/i.test(ua)?"macOS":/Android/i.test(ua)?"Android":/iPhone|iPad|iPod/i.test(ua)?"iOS":/Linux/i.test(ua)?"Linux":"Other",tablet?"tablet":mobile?"mobile":"desktop",new Date().toISOString()];
 const inserted=await db.prepare(`INSERT INTO visitor_events
 (visitor_id,ip_address,country,region,city,postal_code,latitude,longitude,timezone,asn,colo,page_path,referrer,user_agent,browser,operating_system,device,created_at)
 VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(...values).run();
 const eventId=Number(inserted?.meta?.last_row_id);
 if(eventId)await db.prepare("INSERT OR REPLACE INTO visitor_event_classification(event_id,traffic_type,reason) VALUES(?,?,?)").bind(eventId,c.type,c.reason).run();
}
const LEGACY_TYPE="CASE WHEN e.page_path LIKE '/24641%' OR e.page_path LIKE '/blog-studio%' OR e.page_path LIKE '/admin-visitors%' THEN 'internal' WHEN lower(e.user_agent) LIKE '%bot%' OR lower(e.user_agent) LIKE '%crawler%' OR lower(e.user_agent) LIKE '%spider%' OR lower(e.user_agent) LIKE '%headless%' OR lower(e.user_agent) LIKE '%curl%' OR lower(e.user_agent) LIKE '%wget%' OR lower(e.user_agent) LIKE '%python-requests%' THEN 'automated' WHEN e.page_path LIKE '/api/%' OR e.page_path GLOB '*.js' OR e.page_path GLOB '*.css' OR e.page_path GLOB '*.svg' OR e.page_path GLOB '*.png' OR e.page_path GLOB '*.jpg' OR e.page_path GLOB '*.jpeg' OR e.page_path GLOB '*.webp' OR e.page_path GLOB '*.gif' OR e.page_path GLOB '*.ico' OR e.page_path GLOB '*.woff' OR e.page_path GLOB '*.woff2' OR e.page_path GLOB '*.ttf' OR e.page_path GLOB '*.map' OR e.page_path GLOB '*.json' THEN 'excluded' ELSE 'public' END";
const PUBLIC_FILTER=`COALESCE(c.traffic_type,${LEGACY_TYPE})='public'`;
const CLASSIFIED="FROM visitor_events e LEFT JOIN visitor_event_classification c ON c.event_id=e.id";
function dateFilters(url,alias="e",includeGeo=true){
 const parts=[],values=[],from=url.searchParams.get("from"),to=url.searchParams.get("to");
 if(from){parts.push(alias+".created_at >= ?");values.push(from.slice(0,30));}
 if(to){parts.push(alias+".created_at <= ?");values.push(to.slice(0,30));}
 if(includeGeo){
  const country=url.searchParams.get("country"),city=url.searchParams.get("city");
  if(country){parts.push("COALESCE(NULLIF("+alias+".country,''),'Unknown') = ?");values.push(country.slice(0,100));}
  if(city){parts.push("COALESCE(NULLIF("+alias+".city,''),'Unknown') = ?");values.push(city.slice(0,100));}
 }
 return {sql:parts.length?" AND "+parts.join(" AND "):"",values};
}
async function publicTotals(db,filter){
 const row=await db.prepare(`SELECT COUNT(*) page_views,COUNT(DISTINCT e.visitor_id) visitors,COUNT(DISTINCT NULLIF(e.country,'')) countries FROM visitor_events e LEFT JOIN visitor_event_classification c ON c.event_id=e.id WHERE ${PUBLIC_FILTER}${filter.sql}`).bind(...filter.values).first();
 const classified=await db.prepare(`SELECT COALESCE(c.traffic_type,${LEGACY_TYPE}) traffic_type,COUNT(*) events FROM visitor_events e LEFT JOIN visitor_event_classification c ON c.event_id=e.id WHERE 1=1${filter.sql} GROUP BY traffic_type`).bind(...filter.values).all();
 const sessions=await db.prepare(`WITH public_events AS (SELECT e.visitor_id,e.created_at,e.id FROM visitor_events e LEFT JOIN visitor_event_classification c ON c.event_id=e.id WHERE ${PUBLIC_FILTER}${filter.sql}), gaps AS (SELECT *,LAG(created_at) OVER(PARTITION BY visitor_id ORDER BY created_at,id) previous_at FROM public_events), starts AS (SELECT *,CASE WHEN previous_at IS NULL OR (julianday(created_at)-julianday(previous_at))*1440>30 THEN 1 ELSE 0 END new_session FROM gaps), numbered AS (SELECT *,SUM(new_session) OVER(PARTITION BY visitor_id ORDER BY created_at,id ROWS UNBOUNDED PRECEDING) session_no FROM starts) SELECT COUNT(*) sessions,ROUND(AVG(page_count),2) avg_pages_per_session,ROUND(AVG(duration_minutes),2) avg_session_minutes FROM (SELECT visitor_id,session_no,COUNT(*) page_count,(julianday(MAX(created_at))-julianday(MIN(created_at)))*1440 duration_minutes FROM numbered GROUP BY visitor_id,session_no)`).bind(...filter.values).first();
 return {row:row||{},sessions:sessions||{},classified:classified.results||[]};
}
export async function visitorAnalyticsApi(request,env,url){
 const db=env.VISITOR_DB;if(!db)return json({ok:false,error:"Visitor database is not configured."},503);
 await ensureSchema(db);
 const filter=dateFilters(url);
 if(url.pathname==="/api/admin/visitor-filter-options"){
  const period=dateFilters(url,"e",false);
  const country=(url.searchParams.get("country")||"").slice(0,100);
  const countryRows=await db.prepare("SELECT DISTINCT COALESCE(NULLIF(e.country,''),'Unknown') country FROM visitor_events e WHERE 1=1"+period.sql+" ORDER BY country COLLATE NOCASE LIMIT 300").bind(...period.values).all();
  const cityParts=[...period.values],citySql=period.sql+(country?" AND COALESCE(NULLIF(e.country,''),'Unknown') = ?":"");
  if(country)cityParts.push(country);
  const cityRows=await db.prepare("SELECT DISTINCT COALESCE(NULLIF(e.city,''),'Unknown') city FROM visitor_events e WHERE 1=1"+citySql+" ORDER BY city COLLATE NOCASE LIMIT 500").bind(...cityParts).all();
  return json({ok:true,countries:(countryRows.results||[]).map(x=>x.country),cities:(cityRows.results||[]).map(x=>x.city)});
 }
 if(url.pathname==="/api/admin/visitor-stats"){
  const {row,sessions,classified}=await publicTotals(db,filter);
  const [countries,pages,trend]=await Promise.all([
   db.prepare(`SELECT COALESCE(NULLIF(e.country,''),'Unknown') country,COUNT(*) page_views FROM visitor_events e LEFT JOIN visitor_event_classification c ON c.event_id=e.id WHERE ${PUBLIC_FILTER}${filter.sql} GROUP BY country ORDER BY page_views DESC LIMIT 12`).bind(...filter.values).all(),
   db.prepare(`SELECT e.page_path,COUNT(*) page_views,COUNT(DISTINCT e.visitor_id) visitors FROM visitor_events e LEFT JOIN visitor_event_classification c ON c.event_id=e.id WHERE ${PUBLIC_FILTER}${filter.sql} GROUP BY e.page_path ORDER BY page_views DESC LIMIT 12`).bind(...filter.values).all(),
   db.prepare(`SELECT substr(e.created_at,1,10) day,COUNT(*) page_views,COUNT(DISTINCT e.visitor_id) visitors FROM visitor_events e LEFT JOIN visitor_event_classification c ON c.event_id=e.id WHERE ${PUBLIC_FILTER}${filter.sql} GROUP BY day ORDER BY day`).bind(...filter.values).all()
  ]);
  return json({ok:true,totals:{...row,...sessions},traffic:classified,countries:countries.results||[],pages:pages.results||[],trend:trend.results||[],session_definition:"A session is a sequence of public page views by one browser ID with no gap greater than 30 minutes."});
 }
 if(url.pathname==="/api/admin/visitor-pages"){
  const result=await db.prepare(`WITH public_events AS (SELECT e.visitor_id,e.page_path,e.created_at,e.id FROM visitor_events e LEFT JOIN visitor_event_classification c ON c.event_id=e.id WHERE ${PUBLIC_FILTER}${filter.sql}), gaps AS (SELECT *,LAG(created_at) OVER(PARTITION BY visitor_id ORDER BY created_at,id) previous_at FROM public_events), starts AS (SELECT *,CASE WHEN previous_at IS NULL OR (julianday(created_at)-julianday(previous_at))*1440>30 THEN 1 ELSE 0 END new_session FROM gaps), numbered AS (SELECT *,SUM(new_session) OVER(PARTITION BY visitor_id ORDER BY created_at,id ROWS UNBOUNDED PRECEDING) session_no FROM starts), p AS (SELECT *,ROW_NUMBER() OVER(PARTITION BY visitor_id,session_no ORDER BY created_at,id) first_page,ROW_NUMBER() OVER(PARTITION BY visitor_id,session_no ORDER BY created_at DESC,id DESC) last_page FROM numbered) SELECT 'landing' type,page_path,COUNT(*) visits FROM p WHERE first_page=1 GROUP BY page_path UNION ALL SELECT 'exit' type,page_path,COUNT(*) visits FROM p WHERE last_page=1 GROUP BY page_path ORDER BY visits DESC LIMIT 30`).bind(...filter.values).all();
  return json({ok:true,rows:result.results||[]});
 }
 if(url.pathname==="/api/admin/visitors"){
  const limit=Math.min(100,Math.max(1,Number(url.searchParams.get("limit"))||100)),offset=Math.max(0,Number(url.searchParams.get("offset"))||0);
  const ip=(url.searchParams.get("ip")||"").slice(0,64),category=url.searchParams.get("traffic")||"public";
  const view=url.searchParams.get("view")==="unique"?"unique":"events";
  const sort=["oldest","active"].includes(url.searchParams.get("sort"))?url.searchParams.get("sort"):"newest";
  const conditions=[PUBLIC_FILTER+filter.sql],values=[...filter.values];
  if(category==="all")conditions.splice(0,1,"1=1"+filter.sql);else if(["internal","automated","excluded"].includes(category)){conditions.splice(0,1,"COALESCE(c.traffic_type,"+LEGACY_TYPE+") = ?"+filter.sql);values.unshift(category);}
  if(ip){conditions.push("e.ip_address LIKE ?");values.push("%"+ip+"%");}
  const where=conditions.join(" AND ");
  const selected="e.id,e.visitor_id,e.ip_address,e.country,e.region,e.city,e.postal_code,e.latitude,e.longitude,e.timezone,e.asn,e.colo,e.page_path,e.referrer,e.user_agent,e.browser,e.operating_system,e.device,e.created_at,COALESCE(c.traffic_type,"+LEGACY_TYPE+") traffic_type,COALESCE(c.reason,'legacy_record_classified_from_path_and_user_agent') classification_reason";
  let sql;
  if(view==="unique"){
   const order=sort==="oldest"?"last_seen ASC,visitor_id ASC":sort==="active"?"event_count DESC,last_seen DESC,visitor_id ASC":"last_seen DESC,visitor_id ASC";
   sql=`WITH filtered AS (SELECT ${selected} ${CLASSIFIED} WHERE ${where}), ranked AS (SELECT filtered.*,COUNT(*) OVER(PARTITION BY visitor_id) event_count,MIN(created_at) OVER(PARTITION BY visitor_id) first_seen,MAX(created_at) OVER(PARTITION BY visitor_id) last_seen,ROW_NUMBER() OVER(PARTITION BY visitor_id ORDER BY created_at DESC,id DESC) visitor_row FROM filtered) SELECT * FROM ranked WHERE visitor_row=1 ORDER BY ${order} LIMIT ? OFFSET ?`;
  }else{
   const order=sort==="oldest"?"e.created_at ASC,e.id ASC":"e.created_at DESC,e.id DESC";
   sql=`SELECT ${selected} ${CLASSIFIED} WHERE ${where} ORDER BY ${order} LIMIT ? OFFSET ?`;
  }
  const result=await db.prepare(sql).bind(...values,limit+1,offset).all();
  const rows=result.results||[];
  return json({ok:true,visitors:rows.slice(0,limit),limit,offset,hasMore:rows.length>limit,view,sort});
 }
 if(url.pathname==="/api/admin/visitors.csv"){
  const result=await db.prepare(`SELECT e.id,e.visitor_id,e.country,e.region,e.city,e.page_path,e.referrer,e.browser,e.operating_system,e.device,e.created_at,COALESCE(c.traffic_type,${LEGACY_TYPE}) traffic_type ${CLASSIFIED} WHERE ${PUBLIC_FILTER} ORDER BY e.id DESC LIMIT 10000`).bind(...filter.values).all();
  const fields=["id","visitor_id","ip_address","country","region","city","postal_code","latitude","longitude","timezone","asn","colo","page_path","referrer","user_agent","browser","operating_system","device","created_at","traffic_type","classification_reason"],q=x=>'"'+String(x??"").replace(/"/g,'""')+'"';
  return new Response([fields.join(","),...(result.results||[]).map(r=>fields.map(f=>q(r[f])).join(","))].join("\r\n"),{headers:{"Content-Type":"text/csv; charset=utf-8",'Content-Disposition':'attachment; filename="jupiter-astro-public-visitors.csv"',"Cache-Control":"no-store"}});
 }
 return null;
}
