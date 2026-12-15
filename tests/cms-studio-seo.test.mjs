import test from "node:test";
import assert from "node:assert/strict";
import {renderCmsSeoChecklistItems,cmsSeoCharacterCounts,updateCmsSeoCharacterCounts,updateCmsSocialPreview} from "../public/cms-studio-seo.js";

test("shared SEO checklist renderer escapes editor-controlled text",()=>{
 const markup=renderCmsSeoChecklistItems([{ok:true,text:"Title is valid"},{ok:false,text:"Avoid <script>alert(1)</script>"}]);
 assert.match(markup,/<li class="is-ok">/);
 assert.match(markup,/Avoid &lt;script&gt;alert\(1\)&lt;\/script&gt;/);
 assert.doesNotMatch(markup,/<script>/);
});

test("shared SEO character counts use JavaScript string lengths consistently",()=>{
 assert.deepEqual(cmsSeoCharacterCounts("Jupiter Astro","A concise description"),{titleCount:13,descriptionCount:21});
 const titleCountElement={textContent:""},descriptionCountElement={textContent:""};
 const result=updateCmsSeoCharacterCounts({title:"Jyotish",description:"Vedic astrology",titleCountElement,descriptionCountElement});
 assert.deepEqual(result,{titleCount:7,descriptionCount:15});
 assert.equal(titleCountElement.textContent,"7");
 assert.equal(descriptionCountElement.textContent,"15");
});

test("shared social preview updates text and image accessibly",()=>{
 const classes=new Set(["hidden"]);
 const image={src:"",alt:"",classList:{remove:value=>classes.delete(value),add:value=>classes.add(value)},removeAttribute(name){if(name==="src")this.src="";}};
 const titleElement={textContent:""},descriptionElement={textContent:""};
 updateCmsSocialPreview({title:"Collection title",description:"Summary",imageUrl:"/media/blogs/example/featured.webp",imageAlt:"Temple image",titleElement,descriptionElement,imageElement:image});
 assert.equal(titleElement.textContent,"Collection title");
 assert.equal(descriptionElement.textContent,"Summary");
 assert.equal(image.src,"/media/blogs/example/featured.webp");
 assert.equal(image.alt,"Temple image");
 assert.equal(classes.has("hidden"),false);
 updateCmsSocialPreview({title:"Empty",description:"No image",titleElement,descriptionElement,imageElement:image});
 assert.equal(image.src,"");
 assert.equal(image.alt,"");
 assert.equal(classes.has("hidden"),true);
});
