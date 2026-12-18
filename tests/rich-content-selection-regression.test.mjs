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
  assert.match(blog,/rich-content-actions\.js\?v=22/);
  assert.match(collection,/rich-content-actions\.js\?v=22/);
  for(const source of [blog,collection]){
    assert.match(source,/fontSmaller|collectionFontSmaller/);
    assert.match(source,/fontLarger|collectionFontLarger/);
    assert.match(source,/saveRichEditorSelection/);
    assert.match(source,/restoreRichEditorSelection/);
  }
});

test("shared contextual editor actions expose safe link editing and unlink without deleting linked text",()=>{
  for(const name of ["editAnchor","unlinkAnchor","validEditorLink","installContextActions"])assert.match(actions,new RegExp("function "+name+"\\("));
  const unlink=actions.slice(actions.indexOf("function unlinkAnchor"),actions.indexOf("function imageFigure"));
  assert.match(unlink,/while\(anchor\.firstChild\)parent\.insertBefore\(anchor\.firstChild,anchor\)/);
  assert.match(unlink,/anchor\.remove\(\)/);
  assert.match(actions,/anchor\.setAttribute\("href",href\)/);
  assert.match(actions,/Enter a valid URL beginning with http/);
});
test("inline image controls support replacement, ALT/caption edits and preserve caption text when removing the image",()=>{
  for(const name of ["editInlineImage","replaceInlineImage","removeInlineImage"])assert.match(actions,new RegExp("function "+name+"\\("));
  const remove=actions.slice(actions.indexOf("function removeInlineImage"),actions.indexOf("function unwrapSelectedStructure"));
  assert.match(remove,/p\.textContent=caption/);
  assert.match(remove,/figure\.replaceWith\(p\)/);
  assert.match(actions,/img\.setAttribute\("alt",alt\.trim\(\)\)/);
});
test("context actions provide reversible operations for callouts, collapsible sections, code blocks, footnotes and dividers",()=>{
  for(const label of ["Edit block","Unwrap","Remove footnote","Remove divider","Delete table"])assert.ok(actions.includes('"'+label+'"'));
  assert.match(actions,/unwrapEditorNode\(node,\{keepSummary:true\}\)/);
  assert.match(actions,/data-ja-footnote/);
  assert.match(actions,/function removeSelectedDivider/);
  assert.match(actions,/function removeSelectedTable/);
});
test("Blog and Collection use the same versioned shared reversible editor module",()=>{
  assert.match(blog,/rich-content-actions\.js\?v=22/);
  assert.match(collection,/rich-content-actions\.js\?v=22/);
});

test("shared editor toolbar uses naturally wrapping controls, modern icon sizing and group separators",()=>{
  const toolbarCss=fs.readFileSync("public/cms-studio-toolbar.css","utf8");
  assert.match(toolbarCss,/flex-flow:row wrap!important/);
  assert.match(toolbarCss,/width:36px!important/);
  assert.match(toolbarCss,/width:20px!important/);
  assert.match(actions,/className="ribbon-divider"/);
  assert.match(actions,/const groups=\[/);
  assert.match(toolbarCss,/prefers-reduced-motion:reduce/);
});


test("toolbar applies restrained pastel accents by semantic group without changing commands",()=>{
  const toolbarCss=fs.readFileSync("public/cms-studio-toolbar.css","utf8");
  assert.match(actions,/groupClassPrefix="ja-toolbar-group-"/);
  assert.match(actions,/controls\.forEach\(node=>node\.classList\.add\(groupClassPrefix\+groupIndex\)\)/);
  for(const colour of ["#eaf0ff","#fcebf1","#e8f5ed","#fff1e2","#e6f4f7","#f0eafd","#edf0f4"])assert.ok(toolbarCss.includes(colour));
  assert.match(toolbarCss,/filter:saturate\(1\.12\)/);
  assert.match(toolbarCss,/ja-toolbar-group-7/);
});


test("shared toolbar reflects live cursor and selection formatting, including mixed states",()=>{
  assert.match(actions,/function syncRichEditorToolbarState\(editor,toolbar\)/);
  assert.match(actions,/document\.addEventListener\("selectionchange",refresh\)/);
  assert.match(actions,/getComputedStyle\(node\)/);
  assert.match(actions,/aria-pressed",state==="mixed"\?"mixed":String\(state\)/);
  assert.match(actions,/data-ja-state-sync/);
  assert.match(actions,/data-ja-mixed-option/);
  assert.match(actions,/function richToolbarTextNodes\(editor,range\)/);
  assert.match(actions,/function richToolbarBlocks\(editor,range,elements\)/);
  assert.match(actions,/installRichToolbarStateSync\(editor,toolbar\)/);
  assert.doesNotMatch(actions,/queryCommandState\(/);
  assert.doesNotMatch(actions,/queryCommandValue\(/);
});
test("Blog and Collection load the same selection-aware shared toolbar module",()=>{
  assert.match(blog,/rich-content-actions\.js\?v=22/);
  assert.match(collection,/rich-content-actions\.js\?v=22/);
});


test("readable rich-text metrics exclude HTML and formatting metadata",async()=>{
  const {readableRichTextMetrics}=await import("../public/rich-content-core.js");
  const metrics=readableRichTextMetrics({innerText:"A bold word\\nA second line 😀"});
  assert.equal(metrics.text,"A bold word\\nA second line 😀");
  assert.equal(metrics.words,6);
  assert.equal(metrics.characters,26);
});
test("Blog and Collection counters use the shared visible-text metrics, not serialized HTML",()=>{
  assert.match(blog,/readableRichTextMetrics\\(\\$\\("bodyEditor"\\)\\)/);
  assert.match(collection,/readableRichTextMetrics\\(\\$\\("collectionBodyEditor"\\)\\)/);
  assert.doesNotMatch(blog,/function updateCounts\\(\\)\\{const value=\\$\\("body"\\)\\.value/);
  assert.doesNotMatch(collection,/function updateCollectionEditorCounts\\(\\)\\{const value=\\$\\("collectionBody"\\)\\.value/);
  assert.match(blog,/articleMetrics\\.characters>JA_RICH_BODY_MAX_CHARS/);
  assert.match(collection,/bodyMetrics\\.characters>JA_RICH_BODY_MAX_CHARS/);
});
