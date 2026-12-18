import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root=process.cwd();
const read=(p)=>fs.readFileSync(path.join(root,p),"utf8");
const shared=read("public/rich-content-typography.css");
const editor=read("public/blog-studio.html");
const published=read("public/collection-entry.html");
const editorCss=read("public/cms-studio-rich-content.css");
const readerCss=read("public/blogs/article.css");
const spec=read("public/rich-content-spec.js");
const core=read("public/rich-content-core.js");
const actions=read("public/rich-content-actions.js");

test("Blog/Collection editor and published pages load canonical typography after local styles",()=>{
  assert.match(editor,/cms-studio-rich-content\.css\?v=6/);
  assert.match(editor,/rich-content-typography\.css\?v=2/);
  assert.match(published,/collection-content\.css\?v=1/);
  assert.match(published,/rich-content-typography\.css\?v=1/);
  assert.ok(editor.indexOf("cms-studio-rich-content.css")<editor.indexOf("rich-content-typography.css"));
  assert.ok(published.indexOf("collection-content.css")<published.indexOf("rich-content-typography.css"));
});

test("rich editor placeholder is visually muted while entered text remains black",()=>{
  assert.match(editorCss,/\.rich-editor:empty:before\{[^}]*color:#9298a3;opacity:\.88/s);
  assert.match(editorCss,/\.rich-editor\{[^}]*color:#000000/s);
});

test("shared typography defines matching body rhythm and heading hierarchy",()=>{
  for(const selector of [".rich-editor,.reader-content",".rich-editor p,.reader-content p",".rich-editor h1,.reader-content h1",".rich-editor h2,.reader-content h2",".rich-editor h3,.reader-content h3",".rich-editor ul,.rich-editor ol,.reader-content ul,.reader-content ol",".rich-editor li,.reader-content li",".rich-editor blockquote,.reader-content blockquote"]){
    assert.ok(shared.includes(selector),`missing shared selector: ${selector}`);
  }
  assert.match(shared,/--ja-rich-body-size:16px/);
  assert.match(shared,/--ja-rich-body-leading:1\.8/);
  assert.match(shared,/font-size:29px/);
  assert.match(shared,/font-size:24px/);
  assert.match(shared,/font-size:20px/);
  assert.match(shared,/var\(--reader-font-scale,1\)/);
});

test("editor-only and published-only layout rules remain in their own stylesheets",()=>{
  assert.match(editorCss,/\.rich-editor\{[^}]*height:42vh/s);
  assert.match(editorCss,/\.rich-editor table\{[^}]*display:table/s);
  assert.match(readerCss,/\.reader-content table\{[^}]*display:block/s);
  assert.match(readerCss,/\.article-hero/);
  assert.match(read("public/collection-content.css"),/\.reader-size-controls/);
});

test("language fallbacks and rich-content editing/serialization contracts are untouched",()=>{
  assert.match(editorCss,/:lang\(hi\)/);
  assert.match(readerCss,/:lang\(hi\)/);
  assert.match(spec,/JA-RICH-1/);
  assert.match(core,/serializeRichBody/);
  assert.match(core,/deserializeRichBody/);
  assert.match(actions,/installRichEditorHistory/);
  assert.match(actions,/scaleRichEditorFontSize/);
});
