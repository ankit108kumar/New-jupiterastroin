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
    assert.equal(await page.locator("#listingPagination").evaluate(el=>Boolean(el.compareDocumentPosition(document.querySelector("#explore")) & 4)),true);
    assert.equal(await page.locator("#listingPaginationBottom").evaluate(el=>Boolean(el.compareDocumentPosition(document.querySelector("#explore")) & 2)),true);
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
    assert.equal(await page.locator("#listingPagination").evaluate(el=>Boolean(el.compareDocumentPosition(document.querySelector("#explore")) & 4)),true);
    assert.equal(await page.locator("#listingPaginationBottom").evaluate(el=>Boolean(el.compareDocumentPosition(document.querySelector("#explore")) & 2)),true);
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

test("shared rich editor quote toggle and NBSP shortcut work in Blog and Collection form fields",async()=>{
  const page=await browser.newPage();
  try{
    await page.route("**/blog-studio.js*",route=>route.fulfill({status:200,contentType:"text/javascript",body:""}));
    await page.goto(origin+"/blog-studio.html",{waitUntil:"domcontentloaded"});
    const result=await page.evaluate(async()=>{
      const {toggleRichEditorQuote,installNonBreakingSpaceShortcut,installRichContentEnhancements}=await import("/rich-content-actions.js");
      const field=document.createElement("div");
      field.className="field";
      field.innerHTML='<div class="editor-toolbar-row"><div class="toolbar ribbon-toolbar"><span class="ribbon-group" aria-label="Text size"></span><button type="button" class="tool" data-command="formatBlock" data-value="BLOCKQUOTE" title="Quote" aria-label="Quote">❝</button></div></div>';
      const editor=document.createElement("div");
      editor.className="rich-editor";
      editor.contentEditable="true";
      editor.innerHTML="<p>First paragraph</p><p>Second paragraph</p>";
      field.append(editor);document.body.append(field);
      installRichContentEnhancements(editor,()=>{});
      const placeCaret=()=>{
        const text=editor.querySelector("p").firstChild;
        const range=document.createRange();range.setStart(text,5);range.collapse(true);
        const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);
      };
      placeCaret();
      field.querySelector('button[aria-label="Quote"]').click();
      const applied=editor.querySelector("blockquote")!==null;
      const afterApply=editor.innerHTML;
      placeCaret();
      field.querySelector('button[aria-label="Quote"]').click();
      const removed=editor.querySelector("blockquote")===null;
      const afterRemove=editor.innerHTML;
      const emptyEditor=document.createElement("div");emptyEditor.contentEditable="true";field.append(emptyEditor);
      const emptyRange=document.createRange();emptyRange.setStart(emptyEditor,0);emptyRange.collapse(true);
      const emptySelection=window.getSelection();emptySelection.removeAllRanges();emptySelection.addRange(emptyRange);
      const emptyQuoteApplied=toggleRichEditorQuote(emptyEditor);
      const emptyCaretInside=emptyEditor.querySelector("blockquote")?.contains(window.getSelection()?.getRangeAt(0).startContainer)===true;
      const form=document.createElement("form");
      form.innerHTML='<input id="author" type="text" value="Ankit"><textarea id="summary">Intro</textarea><div id="body" contenteditable="true">Body</div>';
      document.body.append(form);
      installNonBreakingSpaceShortcut(form);
      const sendShortcut=element=>{
        element.focus();
        if("setSelectionRange" in element)element.setSelectionRange(element.value.length,element.value.length);
        else{
          const text=element.firstChild,range=document.createRange();
          range.setStart(text,text.length);range.collapse(true);
          const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);
        }
        const event=new KeyboardEvent("keydown",{key:" ",code:"Space",ctrlKey:true,shiftKey:true,bubbles:true,cancelable:true});
        element.dispatchEvent(event);
        return event.defaultPrevented;
      };
      const authorPrevented=sendShortcut(form.querySelector("#author"));
      const summaryPrevented=sendShortcut(form.querySelector("#summary"));
      const bodyPrevented=sendShortcut(form.querySelector("#body"));
      const toolbarNbsp=field.querySelector('button[aria-label="Insert non-breaking space (Ctrl+Shift+Space)"]');
      const editorText=editor.querySelector("p").firstChild,editorRange=document.createRange();editorRange.setStart(editorText,editorText.length);editorRange.collapse(true);const editorSelection=window.getSelection();editorSelection.removeAllRanges();editorSelection.addRange(editorRange);toolbarNbsp.click();
      return {applied,removed,afterApply,afterRemove,emptyQuoteApplied,emptyCaretInside,author:form.querySelector("#author").value,summary:form.querySelector("#summary").value,body:form.querySelector("#body").textContent,editorText:editor.textContent,authorPrevented,summaryPrevented,bodyPrevented};
    });
    assert.equal(result.applied,true);
    assert.match(result.afterApply,/<blockquote><p>First paragraph<\/p><\/blockquote>/);
    assert.equal(result.removed,true);
    assert.match(result.afterRemove,/<p>First paragraph<\/p>/);
    assert.doesNotMatch(result.afterRemove,/<blockquote>/);
    assert.equal(result.emptyQuoteApplied,true);
    assert.equal(result.emptyCaretInside,true);
    assert.equal(result.author,"Ankit\u00a0");
    assert.equal(result.summary,"Intro\u00a0");
    assert.equal(result.body,"Body\u00a0");
    assert.equal(result.authorPrevented,true);
    assert.equal(result.summaryPrevented,true);
    assert.equal(result.bodyPrevented,true);
    assert.ok(result.editorText.includes("\u00a0"));
  }finally{await page.close();}
});


test("Blog and Collection listings use one full-width card per row on phones",async()=>{
  for (const [path,apiPath,payload] of [
    ["/blogs.html","/api/blogs",{ok:true,articles:blogRows}],
    ["/collections.html","/api/collections",{ok:true,entries:collectionRows}]
  ]) {
    const page=await browser.newPage();
    try {
      for (const width of [375,390,430,560]) {
        await page.setViewportSize({width,height:844});
        const errors=await openListing(page,path,apiPath,payload);
        const layout=await page.locator("#blogGrid").evaluate(grid=>{
          const cards=[...grid.querySelectorAll(":scope > .blog-card")];
          const columns=getComputedStyle(grid).gridTemplateColumns.trim().split(/\s+/).length;
          const first=cards[0],rect=first.getBoundingClientRect();
          return {columns,cardWidth:rect.width,gridWidth:grid.getBoundingClientRect().width,documentWidth:document.documentElement.scrollWidth,viewportWidth:innerWidth,featured:first.classList.contains("featured-card"),cardCount:cards.length};
        });
        assert.equal(layout.columns,1,path+" should have one column at "+width+"px");
        assert.ok(layout.cardWidth>=layout.gridWidth-1,path+" card should fill the mobile grid at "+width+"px");
        assert.ok(layout.documentWidth<=layout.viewportWidth,path+" should not overflow horizontally at "+width+"px");
        assert.equal(layout.featured,true);
        assert.equal(layout.cardCount,10);
        assert.deepEqual(errors,[]);
      }
      await page.setViewportSize({width:561,height:844});
      await page.reload({waitUntil:"domcontentloaded"});
      await page.waitForFunction(()=>document.querySelectorAll("#blogGrid .blog-card").length>0);
      assert.equal(await page.locator("#blogGrid").evaluate(el=>getComputedStyle(el).gridTemplateColumns.trim().split(/\s+/).length),3,path+" should retain the existing three-column grid above the phone breakpoint");
    } finally { await page.close(); }
  }
});


test("shared rich editor font resizing is reversible in real browser selections and whole-editor mode",async()=>{
  const page=await browser.newPage();
  try{
    await page.goto(origin+"/blog-studio.html",{waitUntil:"domcontentloaded"});
    const result=await page.evaluate(async()=>{
      const {scaleRichEditorFontSize}=await import("/rich-content-actions.js");
      const report=[];
      for(const id of ["bodyEditor","collectionBodyEditor"]){
        const editor=document.createElement("div");
        editor.id=id;editor.className="rich-editor";editor.contentEditable="true";
        editor.style.fontSize="16px";
        editor.innerHTML='<p><strong>Bold phrase</strong> and <em>italic phrase</em></p><p>Second paragraph</p>';
        document.body.append(editor);
        const bold=editor.querySelector("strong").firstChild;
        const range=document.createRange();range.setStart(bold,0);range.setEnd(bold,4);
        const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);
        const before=Number.parseFloat(getComputedStyle(bold.parentElement).fontSize);
        const up=scaleRichEditorFontSize(editor,1);
        const afterUp=Number.parseFloat(getComputedStyle(editor.querySelector("strong span")||editor.querySelector("strong")).fontSize);
        const down=scaleRichEditorFontSize(editor,-1);
        const afterDown=Number.parseFloat(getComputedStyle(editor.querySelector("strong span")||editor.querySelector("strong")).fontSize);
        const textPreserved=editor.textContent==="Bold phrase and italic phraseSecond paragraph";
        const semanticsPreserved=!!editor.querySelector("strong")&&!!editor.querySelector("em");
        const multiStart=editor.querySelector("strong").firstChild;
        const multiEnd=editor.querySelectorAll("p")[1].firstChild;
        const multi=document.createRange();multi.setStart(multiStart,0);multi.setEnd(multiEnd,multiEnd.length);
        selection.removeAllRanges();selection.addRange(multi);
        const multiUp=scaleRichEditorFontSize(editor,1);
        const multiSizes=[...editor.querySelectorAll("strong,em,p")].map(node=>Number.parseFloat(getComputedStyle(node).fontSize));
        const multiDown=scaleRichEditorFontSize(editor,-1);
        const multiTextPreserved=editor.textContent==="Bold phrase and italic phraseSecond paragraph";
        const paragraph=editor.querySelector("p");
        paragraph.style.lineHeight="32px";
        const inline=editor.querySelector("em");
        inline.style.fontSize="24px";
        const caret=document.createRange();caret.setStart(editor,0);caret.collapse(true);selection.removeAllRanges();selection.addRange(caret);
        const wholeUp=scaleRichEditorFontSize(editor,1);
        const rootAfter=Number.parseFloat(getComputedStyle(editor).fontSize);
        const inlineAfter=Number.parseFloat(getComputedStyle(inline).fontSize);
        const lineHeightAfter=Number.parseFloat(getComputedStyle(paragraph).lineHeight);
        const wholeDown=scaleRichEditorFontSize(editor,-1);
        const rootRestored=Number.parseFloat(getComputedStyle(editor).fontSize);
        const inlineRestored=Number.parseFloat(getComputedStyle(inline).fontSize);
        const lineHeightRestored=Number.parseFloat(getComputedStyle(paragraph).lineHeight);
        report.push({id,before,up,afterUp,down,afterDown,textPreserved,semanticsPreserved,multiUp,multiDown,multiSizes,multiTextPreserved,wholeUp,rootAfter,inlineAfter,lineHeightAfter,wholeDown,rootRestored,inlineRestored,lineHeightRestored});
        editor.remove();
      }
      return report;
    });
    for(const r of result){
      assert.equal(r.up,true,r.id+" selected increase");
      assert.ok(Math.abs(r.afterUp-r.before*1.1)<.03,r.id+" selected increase should apply 10%");
      assert.equal(r.down,true,r.id+" selected decrease");
      assert.ok(Math.abs(r.afterDown-r.before)<.03,r.id+" selected increase/decrease should reverse");
      assert.equal(r.textPreserved,true,r.id+" must preserve readable text");
      assert.equal(r.semanticsPreserved,true,r.id+" must preserve bold and italic semantics");
      assert.equal(r.multiUp,true,r.id+" multi-paragraph increase");
      assert.equal(r.multiDown,true,r.id+" multi-paragraph decrease");
      assert.equal(r.multiTextPreserved,true,r.id+" multi-paragraph formatting must preserve text");
      assert.equal(r.wholeUp,true,r.id+" whole-editor increase");
      assert.ok(Math.abs(r.rootAfter-17.6)<.03,r.id+" root font should increase proportionally");
      assert.ok(Math.abs(r.inlineAfter-26.4)<.04,r.id+" existing absolute inline font size should scale proportionally");
      assert.ok(Math.abs(r.lineHeightAfter-35.2)<.08,r.id+" fixed pixel line-height should scale proportionally");
      assert.equal(r.wholeDown,true,r.id+" whole-editor decrease");
      assert.ok(Math.abs(r.rootRestored-16)<.03,r.id+" root font should reverse");
      assert.ok(Math.abs(r.inlineRestored-24)<.04,r.id+" inline font should reverse");
      assert.ok(Math.abs(r.lineHeightRestored-32)<.08,r.id+" line-height should reverse");
    }
  }finally{await page.close();}
});


test("permanent rich-editor clear confirms, resets all editor formatting and cannot be undone in Blog and Collection editors",async()=>{
  const page=await browser.newPage();
  try{
    await page.goto(origin+"/blog-studio.html",{waitUntil:"domcontentloaded"});
    const results=await page.evaluate(async()=>{
      const {installRichContentEnhancements,installRichEditorHistory,recordRichEditorChange}=await import("/rich-content-actions.js");
      const report=[];
      for(const id of ["bodyEditor","collectionBodyEditor"]){
        const field=document.createElement("div");field.className="field";
        const toolbarRow=document.createElement("div");toolbarRow.className="editor-toolbar-row";
        const toolbar=document.createElement("div");toolbar.className="toolbar ribbon-toolbar";
        const sizeGroup=document.createElement("span");sizeGroup.className="ribbon-group";sizeGroup.setAttribute("aria-label","Text size");
        toolbar.append(sizeGroup);toolbarRow.append(toolbar);
        const editor=document.createElement("div");editor.id=id;editor.className="rich-editor ja-show-whitespace";editor.contentEditable="true";
        editor.setAttribute("style","font-size:22px;line-height:1.8;font-family:Georgia");
        editor.setAttribute("lang","hi");
        editor.innerHTML='<h2><strong>Important</strong> article</h2><p><a href="https://example.com">formatted link</a></p><table><tbody><tr><td>table content</td></tr></tbody></table>';
        const body=document.createElement("textarea");const family=document.createElement("select");family.id=id==="bodyEditor"?"blogFontFamily":"collectionFontFamily";family.innerHTML='<option value="Inter">Inter</option><option value="Georgia">Georgia</option>';family.value="Georgia";
        const whitespace=document.createElement("button");whitespace.id=id==="bodyEditor"?"toggleBlogWhitespace":"toggleCollectionWhitespace";whitespace.setAttribute("aria-pressed","true");whitespace.textContent="¶ Hide marks";
        field.append(toolbarRow,editor,body,family,whitespace);document.body.append(field);
        const sync=()=>{body.value=editor.innerHTML;};
        installRichContentEnhancements(editor,sync);
        installRichEditorHistory(editor,sync);
        editor.innerHTML+='<p>new edit</p>';recordRichEditorChange(editor);
        const before=editor.innerHTML;
        const clear=toolbar.querySelector('[aria-label="Clear editor permanently"]');
        const cancelAvailable=!!clear;
        const emptyBefore=editor.innerHTML.length===0;
        report.push({id,before,cancelAvailable,emptyBefore,buttonClass:clear?.className});
        window.__clearTest={editor,toolbar,body,family,whitespace};
      }
      return report;
    });
    assert.equal(results.length,2);
    for(const r of results){assert.equal(r.cancelAvailable,true,r.id+" clear button exists");assert.ok(r.before.length>0,r.id+" starts with content");}
    const first=await page.evaluate(()=>window.__clearTest.editor.id);
    assert.equal(first,"collectionBodyEditor");
    page.on("dialog",dialog=>dialog.dismiss());
    await page.locator('[aria-label="Clear editor permanently"]').last().click();
    const cancelled=await page.evaluate(()=>({html:window.__clearTest.editor.innerHTML,style:window.__clearTest.editor.getAttribute("style")}));
    assert.ok(cancelled.html.length>0,"cancel must preserve content");
    assert.ok(cancelled.style,"cancel must preserve formatting");
    page.removeAllListeners("dialog");
    page.on("dialog",dialog=>dialog.accept());
    await page.locator('[aria-label="Clear editor permanently"]').last().click();
    const cleared=await page.evaluate(()=>{
      const {editor,toolbar,body,family,whitespace}=window.__clearTest;
      return {html:editor.innerHTML,style:editor.getAttribute("style"),lang:editor.getAttribute("lang"),whitespaceClass:editor.classList.contains("ja-show-whitespace"),body:body.value,family:family.value,whitespacePressed:whitespace.getAttribute("aria-pressed"),whitespaceLabel:whitespace.getAttribute("aria-label")};
    });
    assert.equal(cleared.html,"","confirmation must remove all content and formatting");
    assert.equal(cleared.style,null,"root typography styles must be cleared");
    assert.equal(cleared.lang,null,"root language formatting must be cleared");
    assert.equal(cleared.whitespaceClass,false,"whitespace display mode must reset");
    assert.equal(cleared.body,"","hidden serialized body must synchronize");
    assert.equal(cleared.family,"Inter","font family control must reset");
    assert.equal(cleared.whitespacePressed,"false","whitespace toggle must reset");
    await page.locator('[aria-label="Undo (Ctrl+Z)"]').click();
    await page.keyboard.press("Control+z");
    assert.equal(await page.locator("#collectionBodyEditor").innerHTML(),"","cleared content must not return through undo");
  }finally{await page.close();}
});
