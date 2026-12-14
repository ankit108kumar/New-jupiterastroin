import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const root=path.resolve("public");
const mime={".html":"text/html; charset=utf-8",".css":"text/css; charset=utf-8",".js":"text/javascript; charset=utf-8",".mjs":"text/javascript; charset=utf-8",".svg":"image/svg+xml",".webp":"image/webp",".png":"image/png",".jpg":"image/jpeg",".woff2":"font/woff2",".json":"application/json"};
let server,origin,browser;
const blogRows=Array.from({length:12},(_,i)=>({id:i+1,slug:"smoke-blog-"+(i+1),title:"Smoke Blog "+(i+1),excerpt:"Browser smoke article "+(i+1),category:i===7?"Practice":"Research",author:"Jupiter Astro",status:"published",created_at:"2026-12-12T08:00:00.000Z",published_at:"2026-12-12T08:00:00.000Z",featured_image_url:"/images/jupiter-astro-blog-default.svg"}));
const collectionRows=Array.from({length:12},(_,i)=>({id:i+1,slug:"smoke-collection-"+(i+1),title:"Smoke Collection "+(i+1),summary:"Browser smoke collection "+(i+1),collection_type:i===7?"story":"mantra",structured_data:"{}",created_at:"2026-12-12T08:00:00.000Z",published_at:"2026-12-12T08:00:00.000Z"}));

test.before(async()=>{
  server=http.createServer((req,res)=>{
    let pathname;
    try{pathname=decodeURIComponent(new URL(req.url,"http://localhost").pathname);}catch{res.writeHead(400).end();return;}
    if(pathname==="/")pathname="/index.html";
    const file=path.resolve(root,"."+pathname);
    if(!file.startsWith(root+path.sep)&&file!==root){res.writeHead(403).end();return;}
    fs.readFile(file,(error,data)=>{
      if(error){res.writeHead(404,{"Content-Type":"text/plain"}).end("Not found");return;}
      res.writeHead(200,{"Content-Type":mime[path.extname(file)]||"application/octet-stream","Cache-Control":"no-store"}).end(data);
    });
  });
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  origin="http://127.0.0.1:"+server.address().port;
  browser=await chromium.launch({headless:true});
});
test.after(async()=>{await browser?.close();if(server)await new Promise(resolve=>server.close(resolve));});

async function openListing(page,path,apiPath,payload){
  await page.route("https://fonts.googleapis.com/**",route=>route.abort());
  await page.route("https://fonts.gstatic.com/**",route=>route.abort());
  await page.route("**"+apiPath,route=>route.fulfill({status:200,contentType:"application/json",body:JSON.stringify(payload)}));
  const errors=[];page.on("pageerror",error=>errors.push(error.message));
  await page.goto(origin+path,{waitUntil:"domcontentloaded"});
  await page.waitForFunction(()=>document.querySelectorAll("#blogGrid .blog-card").length>0);
  return errors;
}

test("Blogs listing renders, filters, paginates and promotes the first visible card",async()=>{
  const page=await browser.newPage();
  try{
    const errors=await openListing(page,"/blogs.html","/api/blogs",{ok:true,articles:blogRows});
    const cards=page.locator("#blogGrid .blog-card");
    assert.equal(await page.locator("#listingPagination").count(),1);
    assert.equal(await page.locator("#listingPaginationBottom").count(),1);
    assert.equal(await page.locator("#listingPagination").evaluate(el=>el.compareDocumentPosition(document.querySelector("#explore")) & Node.DOCUMENT_POSITION_FOLLOWING),Node.DOCUMENT_POSITION_FOLLOWING);
    assert.equal(await page.locator("#listingPaginationBottom").evaluate(el=>el.compareDocumentPosition(document.querySelector("#explore")) & Node.DOCUMENT_POSITION_PRECEDING),Node.DOCUMENT_POSITION_PRECEDING);
    assert.equal(await cards.count(),10);
    assert.equal(await cards.first().getAttribute("class").then(v=>v.includes("featured-card")),true);
    assert.equal(await page.locator("#listingPaginationBottom .pagination-summary").textContent(),"Showing 1–10 of 12 articles");
    await page.locator("#listingPaginationBottom button[aria-label='Next page']").click();
    await page.waitForFunction(()=>document.querySelector("#blogGrid .blog-card h3")?.textContent==="Smoke Blog 11");
    assert.equal(await cards.count(),2);
    assert.equal(await page.locator("#listingPagination button.active").textContent(),"2");
    assert.equal(await page.locator("#listingPaginationBottom button.active").textContent(),"2");
    await page.locator("#listingPagination button[aria-label='Previous page']").click();
    await page.waitForFunction(()=>document.querySelector("#blogGrid .blog-card h3")?.textContent==="Smoke Blog 1");
    assert.equal(await cards.count(),10);
    await page.goBack();
    await page.waitForFunction(()=>document.querySelector("#blogGrid .blog-card h3")?.textContent==="Smoke Blog 11");
    assert.equal(await page.locator("#listingPagination button.active").textContent(),"2");
    assert.equal(await page.locator("#listingPaginationBottom button.active").textContent(),"2");
    await page.goForward();
    await page.waitForFunction(()=>document.querySelector("#blogGrid .blog-card h3")?.textContent==="Smoke Blog 1");
    await page.locator('[data-filter="practice"]').click();
    assert.equal(await cards.count(),1);
    assert.equal(await page.locator("#listingPagination").isHidden(),true);
    assert.equal(await page.locator("#listingPaginationBottom").isHidden(),true);
    await page.locator('[data-filter="all"]').click();
    await page.locator("#blogSearch").fill("Smoke Blog 8");
    assert.equal(await cards.count(),1);
    assert.deepEqual(errors,[]);
  }finally{await page.close();}
});

test("Collections listing renders, filters, paginates and promotes the first visible card",async()=>{
  const page=await browser.newPage();
  try{
    const errors=await openListing(page,"/collections.html","/api/collections",{ok:true,entries:collectionRows});
    const cards=page.locator("#blogGrid .blog-card");
    assert.equal(await page.locator("#listingPagination").count(),1);
    assert.equal(await page.locator("#listingPaginationBottom").count(),1);
    assert.equal(await page.locator("#listingPagination").evaluate(el=>el.compareDocumentPosition(document.querySelector("#explore")) & Node.DOCUMENT_POSITION_FOLLOWING),Node.DOCUMENT_POSITION_FOLLOWING);
    assert.equal(await page.locator("#listingPaginationBottom").evaluate(el=>el.compareDocumentPosition(document.querySelector("#explore")) & Node.DOCUMENT_POSITION_PRECEDING),Node.DOCUMENT_POSITION_PRECEDING);
    assert.equal(await cards.count(),10);
    assert.equal(await cards.first().getAttribute("class").then(v=>v.includes("featured-card")),true);
    assert.equal(await page.locator("#listingPaginationBottom .pagination-summary").textContent(),"Showing 1–10 of 12 collections");
    await page.locator("#listingPaginationBottom button[aria-label='Next page']").click();
    await page.waitForFunction(()=>document.querySelector("#blogGrid .blog-card h3")?.textContent==="Smoke Collection 11");
    assert.equal(await cards.count(),2);
    assert.equal(await page.locator("#listingPagination button.active").textContent(),"2");
    assert.equal(await page.locator("#listingPaginationBottom button.active").textContent(),"2");
    await page.locator("#listingPagination button[aria-label='Previous page']").click();
    await page.waitForFunction(()=>document.querySelector("#blogGrid .blog-card h3")?.textContent==="Smoke Collection 1");
    assert.equal(await cards.count(),10);
    await page.goBack();
    await page.waitForFunction(()=>document.querySelector("#blogGrid .blog-card h3")?.textContent==="Smoke Collection 11");
    assert.equal(await page.locator("#listingPagination button.active").textContent(),"2");
    assert.equal(await page.locator("#listingPaginationBottom button.active").textContent(),"2");
    await page.goForward();
    await page.waitForFunction(()=>document.querySelector("#blogGrid .blog-card h3")?.textContent==="Smoke Collection 1");
    await page.locator('[data-filter="story"]').click();
    assert.equal(await cards.count(),1);
    assert.equal(await page.locator("#listingPagination").isHidden(),true);
    assert.equal(await page.locator("#listingPaginationBottom").isHidden(),true);
    await page.locator('[data-filter="all"]').click();
    await page.locator("#blogSearch").fill("Smoke Collection 8");
    assert.equal(await cards.count(),1);
    assert.deepEqual(errors,[]);
  }finally{await page.close();}
});
