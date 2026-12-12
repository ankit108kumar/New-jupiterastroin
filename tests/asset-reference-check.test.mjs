import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { findMissingAssetReferences } from "../scripts/check-asset-references.mjs";

test("asset reference scanner resolves HTML, CSS, JS imports and ignores runtime URLs",()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"ja-assets-"));
  try{
    fs.mkdirSync(path.join(root,"public","css"),{recursive:true});
    fs.mkdirSync(path.join(root,"public","js"),{recursive:true});
    fs.writeFileSync(path.join(root,"public","index.html"),'<link rel="stylesheet" href="/css/site.css?v=1"><img src="/img/hero.webp"><script type="module" src="/js/app.js"></script>');
    fs.writeFileSync(path.join(root,"public","css","site.css"),'body{background:url("../img/bg.webp")}');
    fs.writeFileSync(path.join(root,"public","js","app.js"),'import "./module.js"; fetch("/api/blogs"); const image="/img/icon.svg";');
    fs.writeFileSync(path.join(root,"public","js","module.js"),'export const ready=true;');
    fs.mkdirSync(path.join(root,"public","img"),{recursive:true});
    fs.writeFileSync(path.join(root,"public","img","hero.webp"),"x");
    fs.writeFileSync(path.join(root,"public","img","bg.webp"),"x");
    fs.writeFileSync(path.join(root,"public","img","icon.svg"),"x");
    assert.deepEqual(findMissingAssetReferences(root),[]);
  }finally{fs.rmSync(root,{recursive:true,force:true});}
});

test("asset reference scanner reports missing local files with source context",()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"ja-assets-missing-"));
  try{
    fs.mkdirSync(path.join(root,"public"),{recursive:true});
    fs.writeFileSync(path.join(root,"public","page.html"),'<img src="/images/missing.webp">');
    const missing=findMissingAssetReferences(root);
    assert.equal(missing.length,1);
    assert.equal(missing[0].source,"public/page.html");
    assert.equal(missing[0].reference,"/images/missing.webp");
  }finally{fs.rmSync(root,{recursive:true,force:true});}
});
