import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const actions=fs.readFileSync("public/rich-content-actions.js","utf8");
const blog=fs.readFileSync("public/blog-studio.js","utf8");
const collection=fs.readFileSync("public/collections-studio.js","utf8");

test("selected font size uses absolute computed px values so increase/decrease are reversible",()=>{
  const start=actions.indexOf("export function scaleRichEditorFontSize");
  const end=actions.indexOf("\n}",start)+2;
  const implementation=actions.slice(start,end);
  assert.match(implementation,/getComputedStyle\(node\.parentElement\)\.fontSize/);
  assert.match(implementation,/span\.style\.fontSize=.*"px"/);
  assert.doesNotMatch(implementation,/factor\*100/);
  assert.match(implementation,/Math\.max\(8,Math\.min\(72,base\*factor\)\)/);
  assert.match(implementation,/saveRichEditorSelection\(editor\)/);
  assert.match(implementation,/restoreRichEditorSelection\(bookmark\)/);
});

test("line spacing applies to selected paragraph blocks and overrides conflicting inline declarations",()=>{
  assert.match(actions,/block\.style\.setProperty\("line-height",value,"important"\)/);
  assert.match(actions,/let leadingBookmark=null/);
  assert.match(actions,/restoreRichEditorSelection\(bookmark\)/);
});

test("Blog and Collection load the corrected shared editor actions without changing toolbar feature wiring",()=>{
  assert.match(blog,/rich-content-actions\.js\?v=17/);
  assert.match(collection,/rich-content-actions\.js\?v=17/);
  for(const source of [blog,collection]){
    assert.match(source,/fontSmaller|collectionFontSmaller/);
    assert.match(source,/fontLarger|collectionFontLarger/);
    assert.match(source,/saveRichEditorSelection/);
    assert.match(source,/restoreRichEditorSelection/);
  }
});
