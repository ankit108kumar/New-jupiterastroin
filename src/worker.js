const RETENTION_DAYS = 90;
const JSON_HEADERS = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };
const json = (data, status=200, headers={}) => new Response(JSON.stringify(data), {status, headers:{...JSON_HEADERS,...headers}});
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
    asn:cf.asn||null, colo:cf.colo||"", path:url.pathname+url.search,
    referrer:request.headers.get("Referer")||"", ua:ua.slice(0,1000),
    browser:/Edg\//.test(ua)?"Edge":/Firefox\//.test(ua)?"Firefox":/Chrome\//.test(ua)?"Chrome":/Safari\//.test(ua)?"Safari":"Other",
    os:/Windows NT/i.test(ua)?"Windows":/Mac OS X/i.test(ua)?"macOS":/Android/i.test(ua)?"Android":/iPhone|iPad|iPod/i.test(ua)?"iOS":/Linux/i.test(ua)?"Linux":"Other",
    device:tablet?"tablet":mobile?"mobile":"desktop", created:new Date().toISOString()
  };
}
async function log(request,env,url,id) {
  const v=record(request,url,id);
  await env.VISITOR_DB.prepare(`INSERT INTO visitor_events
  (visitor_id,ip_address,country,region,city,postal_code,latitude,longitude,timezone,asn,colo,page_path,referrer,user_agent,browser,operating_system,device,created_at)
  VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(v.id,v.ip,v.country,v.region,v.city,v.postal,v.lat,v.lon,v.timezone,v.asn,v.colo,v.path,v.referrer,v.ua,v.browser,v.os,v.device,v.created).run();
}
function isAdmin(request,env) {
  const h=request.headers.get("Authorization")||"";
  if(!h.startsWith("Basic ")||!env.VISITOR_ADMIN_USER||!env.VISITOR_ADMIN_PASSWORD)return false;
  try { const raw=atob(h.slice(6)), i=raw.indexOf(":"); return i>0&&raw.slice(0,i)===env.VISITOR_ADMIN_USER&&raw.slice(i+1)===env.VISITOR_ADMIN_PASSWORD; } catch { return false; }
}
const unauthorized=()=>new Response("Administrator authentication required.",{status:401,headers:{"WWW-Authenticate":'Basic realm="Jupiter Astro Visitor Analytics", charset="UTF-8"',"Cache-Control":"no-store"}});
async function admin(request,env,url) {
  if(!isAdmin(request,env))return unauthorized();
  if(!env.VISITOR_DB)return json({ok:false,error:"Visitor database is not configured."},503);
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
export default {
 async fetch(request,env,ctx){
  const url=new URL(request.url);
  if(url.pathname==="/api/health")return json({ok:true,service:"jupiterastro",environment:env.ENVIRONMENT||"production",visitorLogging:Boolean(env.VISITOR_DB)});
  if(url.pathname.startsWith("/api/admin/"))return admin(request,env,url);
  const track=navigation(request,url),id=track?visitorId(request):null;
  const response=await env.ASSETS.fetch(request);
  if(track&&response.ok&&env.VISITOR_DB)ctx.waitUntil(log(request,env,url,id).catch(e=>console.error("Visitor log failed",e)));
  if(track&&!hasCookie(request)){
    const headers=new Headers(response.headers);
    headers.append("Set-Cookie",`ja_vid=${id}; Path=/; Max-Age=7776000; Secure; HttpOnly; SameSite=Lax`);
    return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
  }
  return response;
 },
 async scheduled(_event,env,ctx){
  if(env.VISITOR_DB)ctx.waitUntil(env.VISITOR_DB.prepare("DELETE FROM visitor_events WHERE created_at < datetime('now', ?)").bind("-"+RETENTION_DAYS+" days").run());
 }
};