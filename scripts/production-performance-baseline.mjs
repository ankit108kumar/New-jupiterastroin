import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const base=(process.env.JUPITER_ASTRO_BASE_URL||"https://jupiterastro.in").replace(/\/$/,"");
const targets=["/","/blogs.html","/collections.html"];
const repetitions=Math.max(2,Math.min(5,Number(process.env.PERF_REPETITIONS)||3));
const browser=await chromium.launch({headless:true});
const samples=[];
try{
  const context=await browser.newContext({viewport:{width:1365,height:900}});
  const page=await context.newPage();
  await page.addInitScript(()=>{
    window.__jaLcp=0;
    try{
      new PerformanceObserver(list=>{
        for(const entry of list.getEntries())window.__jaLcp=Math.max(window.__jaLcp,entry.renderTime||entry.loadTime||0);
      }).observe({type:"largest-contentful-paint",buffered:true});
    }catch{}
  });
  for(const route of targets){
    for(let index=0;index<repetitions;index++){
      const started=performance.now();
      const response=await page.goto(base+route,{waitUntil:"load",timeout:60000});
      const elapsed=performance.now()-started;
      const timing=await page.evaluate(()=>{
        const nav=performance.getEntriesByType("navigation")[0];
        return {ttfb:nav?nav.responseStart-nav.requestStart:null,lcp:window.__jaLcp||null,domContentLoaded:nav?nav.domContentLoadedEventEnd-nav.startTime:null};
      });
      const headers=response?response.headers():{};
      samples.push({
        url:base+route,status:response?.status()??0,elapsedMs:Math.round(elapsed),
        ttfbMs:timing.ttfb==null?null:Math.round(timing.ttfb),
        lcpMs:timing.lcp==null?null:Math.round(timing.lcp),
        domContentLoadedMs:timing.domContentLoaded==null?null:Math.round(timing.domContentLoaded),
        cacheStatus:headers["cf-cache-status"]||headers["x-ja-page-cache"]||headers["x-ja-listing-cache"]||null,
        cacheControl:headers["cache-control"]||null,
        age:headers.age||null,
        attempt:index+1
      });
      if(!response||response.status()>=500)throw new Error("Production returned HTTP "+(response?.status()??"no response")+" for "+route);
    }
  }
  const percentile=(values,p)=>{
    const sorted=values.filter(Number.isFinite).sort((a,b)=>a-b);
    return sorted.length?sorted[Math.min(sorted.length-1,Math.ceil(p*sorted.length)-1)]:null;
  };
  const summary=targets.map(route=>{
    const group=samples.filter(x=>new URL(x.url).pathname===route);
    return {route,samples:group.length,ttfbMedianMs:percentile(group.map(x=>x.ttfbMs),.5),ttfbP75Ms:percentile(group.map(x=>x.ttfbMs),.75),lcpMedianMs:percentile(group.map(x=>x.lcpMs),.5),lcpP75Ms:percentile(group.map(x=>x.lcpMs),.75),statuses:[...new Set(group.map(x=>x.status))],cacheSignals:[...new Set(group.map(x=>x.cacheStatus).filter(Boolean))]};
  });
  const report={generatedAt:new Date().toISOString(),baseUrl:base,repetitions,summary,samples};
  await fs.mkdir("artifacts",{recursive:true});
  await fs.writeFile(path.join("artifacts","production-performance.json"),JSON.stringify(report,null,2));
  console.log(JSON.stringify(report,null,2));
}finally{await browser.close();}
