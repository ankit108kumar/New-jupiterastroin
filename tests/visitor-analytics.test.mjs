import test from "node:test";
import assert from "node:assert/strict";
import { visitorAnalyticsApi, classifyVisitorRequest } from "../src/visitor-analytics.js";

class FakeDb {
  constructor(){this.statements=[];}
  prepare(sql){
    const record={sql,values:[]};this.statements.push(record);
    return {
      bind:(...values)=>{record.values=values;return this.statementsApi(record);},
      run:async()=>({success:true})
    };
  }
  statementsApi(record){
    return {
      all:async()=>({results:[]}),
      first:async()=>null,
      run:async()=>({success:true})
    };
  }
}
function request(path,query=""){
  return new Request("https://jupiterastro.in"+path+(query?"?"+query:""));
}
const env=db=>({VISITOR_DB:db});

test("geography filter options are distinct, period-aware, and city options depend on country",async()=>{
  const db=new FakeDb();
  const response=await visitorAnalyticsApi(request("/api/admin/visitor-filter-options","from=2026-12-01T00%3A00%3A00.000Z&to=2026-12-16T23%3A59%3A59.999Z&country=India"),env(db),new URL("https://jupiterastro.in/api/admin/visitor-filter-options?from=2026-12-01T00%3A00%3A00.000Z&to=2026-12-16T23%3A59%3A59.999Z&country=India"));
  assert.equal(response.status,200);
  const body=await response.json();assert.deepEqual(body.countries,[]);assert.deepEqual(body.cities,[]);
  const countryQuery=db.statements.find(x=>x.sql.includes("SELECT DISTINCT")&&x.sql.includes("country"));
  const cityQuery=db.statements.find(x=>x.sql.includes("SELECT DISTINCT")&&x.sql.includes("city"));
  assert.ok(countryQuery.sql.includes("created_at >= ?")&&countryQuery.sql.includes("created_at <= ?"));
  assert.ok(!countryQuery.sql.includes("country = ?"));
  assert.ok(cityQuery.sql.includes("COALESCE(NULLIF(e.country,''),'Unknown') = ?"));
  assert.deepEqual(cityQuery.values,["2026-12-01T00:00:00.000Z","2026-12-16T23:59:59.999Z","India"]);
});

test("event records default to 250 and combine geography, date, IP, and classification filters",async()=>{
  const db=new FakeDb(),url=new URL("https://jupiterastro.in/api/admin/visitors?from=2026-12-01&to=2026-12-16&country=India&city=Delhi&ip=203.0.113&traffic=public");
  const response=await visitorAnalyticsApi(request("/api/admin/visitors",url.search.slice(1)),env(db),url);
  assert.equal(response.status,200);
  const body=await response.json();assert.equal(body.limit,250);assert.equal(body.view,"events");
  const query=db.statements.find(x=>x.sql.includes("SELECT e.id,e.visitor_id"));
  assert.ok(query.sql.includes("e.country = ?")||query.sql.includes("COALESCE(NULLIF(e.country,''),'Unknown') = ?"));
  assert.ok(query.sql.includes("COALESCE(NULLIF(e.city,''),'Unknown') = ?"));
  assert.ok(query.sql.includes("e.ip_address LIKE ?"));
  assert.match(query.sql,/ORDER BY e\.created_at DESC,e\.id DESC LIMIT \? OFFSET \?/);
  assert.deepEqual(query.values,["2026-12-01","2026-12-16","India","Delhi","%203.0.113%",251,0]);
});

test("unique visitor mode returns one latest representative row with activity and first/last-seen metadata",async()=>{
  const db=new FakeDb(),url=new URL("https://jupiterastro.in/api/admin/visitors?view=unique&sort=active&limit=250&offset=250");
  const response=await visitorAnalyticsApi(request("/api/admin/visitors",url.search.slice(1)),env(db),url);
  assert.equal(response.status,200);
  const body=await response.json();assert.equal(body.view,"unique");assert.equal(body.sort,"active");
  const query=db.statements.find(x=>x.sql.includes("WITH filtered AS"));
  assert.ok(query.sql.includes("COUNT(*) OVER(PARTITION BY visitor_id) event_count"));
  assert.ok(query.sql.includes("MIN(created_at) OVER(PARTITION BY visitor_id) first_seen"));
  assert.ok(query.sql.includes("MAX(created_at) OVER(PARTITION BY visitor_id) last_seen"));
  assert.ok(query.sql.includes("ROW_NUMBER() OVER(PARTITION BY visitor_id"));
  assert.match(query.sql,/ORDER BY event_count DESC,last_seen DESC,visitor_id ASC LIMIT \? OFFSET \?/);
  assert.deepEqual(query.values,[251,250]);
});

test("classification separates known automation from unverified browser-like requests",()=>{
  const classify=(ua,path="/",cookie="")=>classifyVisitorRequest(new Request("https://jupiterastro.in"+path,{headers:{"User-Agent":ua,...(cookie?{Cookie:cookie}:{})}}),new URL("https://jupiterastro.in"+path));
  assert.deepEqual(classify("FaviconHash-API/1.0"),{type:"automated",reason:"known_automated_service"});
  assert.deepEqual(classify("WhatsApp/2.0"),{type:"automated",reason:"known_automated_service"});
  assert.deepEqual(classify("Googlebot/2.1 (+http://www.google.com/bot.html)"),{type:"automated",reason:"search_crawler_user_agent_unverified"});
  assert.deepEqual(classify("Mozilla/5.0 Chrome/159.0 Safari/537.36"),{type:"public",reason:"browser_navigation_unverified"});
  assert.deepEqual(classify("Mozilla/5.0 Chrome/159.0 Safari/537.36","/wp-login.php"),{type:"automated",reason:"scanner_probe"});
  assert.deepEqual(classify("Googlebot/2.1","/site.css"),{type:"excluded",reason:"asset_or_api"});
  assert.deepEqual(classify("Chrome/159.0","/24641.html"),{type:"internal",reason:"workspace_or_analytics"});
  assert.deepEqual(classify("Chrome/159.0","/","ja_session=active"),{type:"internal",reason:"authenticated_session"});
});

test("Cloudflare AI Search and explicitly named page-check services are classified as automated",()=>{
  const classify=(ua,path="/")=>classifyVisitorRequest(new Request("https://jupiterastro.in"+path,{headers:{"User-Agent":ua}}),new URL("https://jupiterastro.in"+path));
  for(const ua of ["Cloudflare-AI-Search-External (https://developers.cloudflare.com/ai-search; ai-search@cloudflare.com)","Cloudflare-AI-Search","Cloudflare-AutoRAG"]) {
    assert.deepEqual(classify(ua),{type:"automated",reason:"known_automated_service"});
  }
  for(const ua of ["Mozilla/5.0 (compatible; business-page-check/1.0)","JobPostReader/1.0"]) {
    assert.deepEqual(classify(ua),{type:"automated",reason:"known_automated_service"});
  }
  assert.deepEqual(classify("Mozilla/5.0 Chrome/159.0 Safari/537.36"),{type:"public",reason:"browser_navigation_unverified"});
});

test("historical reporting overrides stored public classification for known crawler User-Agents",async()=>{
  const db=new FakeDb(),url=new URL("https://jupiterastro.in/api/admin/visitors?traffic=automated");
  const response=await visitorAnalyticsApi(request("/api/admin/visitors","traffic=automated"),env(db),url);
  assert.equal(response.status,200);
  const query=db.statements.find(x=>x.sql.includes("SELECT e.id,e.visitor_id"));
  for(const token of ["%cloudflare-ai-search%","%cloudflare-autorag%","%business-page-check%","%jobpostreader%","cloudflare_ai_search_crawler"]) assert.ok(query.sql.includes(token));
});

test("oldest event ordering is explicit and pagination remains bounded",async()=>{
  const db=new FakeDb(),url=new URL("https://jupiterastro.in/api/admin/visitors?sort=oldest&limit=999&offset=0");
  const response=await visitorAnalyticsApi(request("/api/admin/visitors",url.search.slice(1)),env(db),url);
  assert.equal(response.status,200);
  const query=db.statements.find(x=>x.sql.includes("SELECT e.id,e.visitor_id"));
  assert.match(query.sql,/ORDER BY e\.created_at ASC,e\.id ASC LIMIT \? OFFSET \?/);
  assert.deepEqual(query.values,[251,0]);
});
