import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const actions=fs.readFileSync("public/rich-content-actions.js","utf8");
const blog=fs.readFileSync("public/blog-studio.js","utf8");
const collection=fs.readFileSync("public/collections-studio.js","utf8");
const cmsEditorTools=fs.readFileSync("public/cms-studio-editor-tools.js","utf8");

test("selected and custom font sizing share one reversible live-range implementation",()=>{
  assert.match(actions,/function setRichEditorSelectionFontSize\(editor,range,getNextSize,onChange\)/);
  assert.match(actions,/getComputedStyle\(node\.parentElement\)\.fontSize/);
  assert.match(actions,/existing\.style\.fontSize=nextSize\.toFixed\(3\)\+"px"/);
  assert.match(actions,/function applyRichEditorFontSize\(editor,size,onChange\)/);
  assert.match(actions,/return setRichEditorSelectionFontSize\(editor,range,\(\)=>Math\.max\(8,Math\.min\(72,target\)\),onChange\)/);
  assert.match(actions,/normalizeRichEditorLineHeight\(editor,range\)/);
  assert.match(actions,/saveRichEditorSelection\(editor\)/);
  assert.match(actions,/restoreRichEditorSelection\(bookmark\)/);
  assert.doesNotMatch(actions,/const fragment=range\.cloneContents\(\),walker=document\.createTreeWalker\(fragment,NodeFilter\.SHOW_TEXT\)/);
});
test("fixed pixel leading is converted proportionally without clamping and whole-editor headings scale",()=>{
  const typography=fs.readFileSync("public/rich-content-typography.css","utf8");
  assert.match(actions,/function normalizeRichEditorLineHeight\(editor,range,wholeEditor=false\)/);
  assert.match(actions,/line\/font\)\.toFixed\(4\)/);
  assert.doesNotMatch(actions,/Math\.max\(\.8,Math\.min\(3,line\/font\)\)/);
  assert.match(actions,/normalizeRichEditorLineHeight\(editor,range,true\)/);
  assert.match(actions,/function scaleAbsoluteInlineFontSizes\(editor,factor\)/);
  assert.match(actions,/scaleAbsoluteInlineFontSizes\(editor,next\/current\)/);
  assert.match(typography,/\.rich-editor h1\{font-size:1\.8125em\}/);
  assert.match(typography,/\.rich-editor h2\{font-size:1\.5em\}/);
  assert.match(typography,/\.rich-editor h3\{font-size:1\.25em\}/);
});

test("line spacing applies to selected paragraph blocks and overrides conflicting inline declarations",()=>{
  assert.match(actions,/block\.style\.setProperty\("line-height",value,"important"\)/);
  assert.match(actions,/let leadingBookmark=null/);
  assert.match(actions,/restoreRichEditorSelection\(bookmark\)/);
});

test("Blog and Collection load the corrected shared editor actions without changing toolbar feature wiring",()=>{
  assert.match(blog,/rich-content-actions\.js\?v=26/);
  assert.match(collection,/rich-content-actions\.js\?v=26/);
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
  assert.match(blog,/rich-content-actions\.js\?v=26/);
  assert.match(collection,/rich-content-actions\.js\?v=26/);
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
  assert.match(blog,/rich-content-actions\.js\?v=26/);
  assert.match(collection,/rich-content-actions\.js\?v=26/);
});



test("readable rich-text metrics count rendered text, words and Unicode code points",async()=>{
  const {readableRichTextMetrics}=await import("../public/rich-content-core.js");
  const metrics=readableRichTextMetrics({innerText:"A bold word\nA second line 😀"});
  assert.equal(metrics.text,"A bold word\nA second line 😀");
  assert.equal(metrics.words,7);
  assert.equal(metrics.characters,27);
});
test("Blog and Collection counters use shared visible-text metrics and matching limits",()=>{
  assert.match(blog,/readableRichTextMetrics\(\$\("bodyEditor"\)\)/);
  assert.match(collection,/readableRichTextMetrics\(\$\("collectionBodyEditor"\)\)/);
  assert.doesNotMatch(blog,/function updateCounts\(\)\{const value=\$\("body"\)\.value/);
  assert.doesNotMatch(collection,/function updateCollectionEditorCounts\(\)\{const value=\$\("collectionBody"\)\.value/);
  assert.match(blog,/articleMetrics\.characters>JA_RICH_BODY_MAX_CHARS/);
  assert.match(collection,/bodyMetrics\.characters>JA_RICH_BODY_MAX_CHARS/);
});


test("permanent clear action resets editor history and keeps the destructive action explicit",()=>{
  assert.match(actions,/Clear editor permanently/);
  assert.match(actions,/window\.confirm\("Permanently clear all content and formatting in this editor\? This action cannot be undone\."\)/);
  assert.match(actions,/editor\.replaceChildren\(\)/);
  assert.match(actions,/resetRichEditorHistory\(editor\)/);
  assert.match(actions,/editor\.dispatchEvent\(new Event\("input",\{bubbles:true\}\)\)/);
  assert.match(actions,/byTitle\("Clear editor permanently"\)/);
  const toolbarCss=fs.readFileSync("public/cms-studio-toolbar.css","utf8");
  assert.match(toolbarCss,/\.ja-clear-editor-btn/);
  assert.ok(toolbarCss.includes("color:#e11d48"),"clear action must use vivid red");
});


test("shared font and colour commands preserve the chosen value across selection restoration",()=>{
  assert.match(cmsEditorTools,/const selectedFamily=family\.value,[\s\S]*?restoreRichEditorSelection\(bookmark\)/);
  assert.match(cmsEditorTools,/const selectedColor=control\.value,[\s\S]*?restoreRichEditorSelection\(bookmark\)/);
  assert.match(cmsEditorTools,/applyRichEditorInlineStyle\(editor,property,selectedColor,/);
  for(const source of [blog,collection]){
    assert.match(source,/installCmsRichEditorTools\(/);
  }
});


test("H2 and H3 toolbar commands use the shared block toggle in Blog and Collection editors",()=>{
  assert.match(actions,/export function toggleRichEditorBlockFormat\(editor,tag\)/);
  assert.match(actions,/blocks\.every\(node=>node\.tagName===target\)\?"P":target/);
  for(const source of [blog,collection]){
    assert.match(source,/toggleRichEditorBlockFormat\(editor,button\.dataset\.value\|\|"P"\)/);
    assert.match(source,/rich-content-actions\.js\?v=26/);
  }
});
