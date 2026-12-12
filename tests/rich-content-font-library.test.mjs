import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { GOOGLE_FONT_VARIANTS, LOCAL_FONT_ASSETS, DEFAULT_GOOGLE_FONTS, extractRichContentFontFamilies, buildPublishedFontLinks } from "../public/rich-content-fonts.js";

const studio=fs.readFileSync("public/blog-studio.html","utf8");
const blogController=fs.readFileSync("public/blog-studio.js","utf8");
const collectionController=fs.readFileSync("public/collections-studio.js","utf8");
const published=fs.readFileSync("public/collection-entry.html","utf8");
const css=fs.readFileSync("public/rich-content-fonts.css","utf8");
const worker=fs.readFileSync("src/worker.js","utf8");
const fontModule=fs.readFileSync("public/rich-content-fonts.js","utf8");
const options=["Arial","Arial Black","Arial Narrow","Aptos","Aptos Display","Book Antiqua","Bookman Old Style","Calibri","Cambria","Candara","Century Gothic","Comic Sans MS","Consolas","Constantia","Corbel","Courier New","Garamond","Georgia","Helvetica","Impact","Lucida Console","Lucida Sans Unicode","Microsoft Sans Serif","Monaco","MS Gothic","Noto Sans","Noto Sans Devanagari","Noto Serif","Noto Serif Devanagari","Nunito","Open Sans","Palatino Linotype","Segoe UI","Tahoma","Times New Roman","Trebuchet MS","Verdana","Baskerville","Bodoni MT","Brush Script MT","Copperplate","Franklin Gothic Medium","Futura","Gill Sans","Hoefler Text","Lato","Merriweather","Montserrat","Oswald","Poppins","Roboto","Source Sans 3","Source Serif 4","PT Sans","PT Serif","Playfair Display","Cormorant Garamond","Inter","Raleway","Rubik","DM Sans","Nunito Sans","Work Sans","Manrope","Karla","Mulish","Quicksand","Ubuntu","Cabin","Libre Baskerville","Lora","DM Serif Display","EB Garamond","Roboto Slab","Fira Code","JetBrains Mono","IBM Plex Sans","IBM Plex Serif","IBM Plex Mono","Source Code Pro","Space Grotesk","Space Mono","Hind","Mukta","Khand","Rajdhani","Yantramanav","Tiro Devanagari Hindi","Hind Siliguri","Mukta Vaani","Arimo","Plus Jakarta Sans","Outfit","League Spartan","Kanit","Bebas Neue","Bricolage Grotesque","Urbanist","Figtree","Fraunces","Instrument Serif","Newsreader","Cinzel","Abril Fatface","Anton","Caveat","Great Vibes","Bodoni Moda","Italianno","Inconsolata"];

test("both Studio font selectors retain all 110 font choices",()=>{
 for(const id of ["blogFontFamily","collectionFontFamily"]){
  const start=studio.indexOf(`<select id="${id}"`),open=studio.indexOf(">",start)+1,close=studio.indexOf("</select>",open);
  assert.ok(start>=0&&close>open,id+" selector missing");
  const html=studio.slice(open,close);
  const values=[...html.matchAll(/<option value="([^"]+)"/g)].map(m=>m[1]);
  assert.equal(values.length,110,id+" option count changed");
  for(const name of options)assert.ok(values.includes(name),id+" missing "+name);
  assert.match(html,/Great Vibes — Signature/);
 }
});

test("every offered web font has a local self-hosted asset and system fonts remain local",()=>{
 const webFonts=Object.keys(GOOGLE_FONT_VARIANTS);
 assert.equal(webFonts.length,71);
 for(const name of webFonts){
  assert.ok(Array.isArray(LOCAL_FONT_ASSETS[name])&&LOCAL_FONT_ASSETS[name].length,name+" has no local asset");
  assert.ok(css.includes(`font-family:"${name}"`),name+" missing @font-face");
 }
 for(const name of ["Arial","Aptos","Calibri","Georgia","Times New Roman","Segoe UI","Verdana","Futura"])assert.ok(!LOCAL_FONT_ASSETS[name],name+" must remain a native system font");
 assert.equal(DEFAULT_GOOGLE_FONTS.length,3);
 const nativeItalicFamilies=Object.entries(GOOGLE_FONT_VARIANTS).filter(([name,spec])=>spec.italic&&LOCAL_FONT_ASSETS[name].some(url=>url.includes("-italic.")));
 assert.equal(nativeItalicFamilies.length,41,"native italic WOFF2 coverage changed");
 for(const [name] of nativeItalicFamilies)assert.ok(css.includes(`font-family:"${name}";font-style:italic`),name+" missing native italic face");
});

test("local font CSS points only to same-origin WOFF2 assets and declares supported variable weights",()=>{
 assert.doesNotMatch(css,/fonts\.googleapis\.com|fonts\.gstatic\.com/);
 assert.match(css,/font-display:swap/);
 assert.match(css,/font-weight:400 800/);
 assert.match(css,/format\("woff2"\)/);
 for(const urls of Object.values(LOCAL_FONT_ASSETS))for(const url of urls)assert.ok(url.startsWith("/assets/fonts/")&&url.endsWith("?v=1"));
});

test("both Studio editors preload the complete local font library into browser cache",()=>{
 assert.match(blogController,/preloadAllLocalFonts\(\)/);
 assert.match(collectionController,/preloadAllLocalFonts\(\)/);
 assert.match(fontModule,/cache:"force-cache"/);
 assert.match(fontModule,/credentials:"same-origin"/);
 assert.match(fontModule,/urls\.slice\(i,i\+4\)/);
 assert.doesNotMatch(fontModule,/fonts\.googleapis\.com|fonts\.gstatic\.com/);
 assert.ok(studio.includes("/rich-content-fonts.css?v=1"));
 assert.ok(!studio.includes("fonts.googleapis.com"));
});

test("published template uses local font-face CSS without a Google Fonts dependency",()=>{
 assert.ok(published.includes("/rich-content-fonts.css?v=1"));
 assert.doesNotMatch(published,/fonts\.googleapis\.com|fonts\.gstatic\.com/);
 assert.match(worker,/Cache-Control","public, max-age=31536000, immutable/);
 assert.match(worker,/url\.pathname\.startsWith\("\/assets\/fonts\/"\)/);
});

test("published font preloads resolve to local assets and are deduplicated",()=>{
 const body='<div style="font-family:Inter"><p style="font-family:Bodoni Moda">A</p><span style="font-family:Arial">B</span><p style="font-family:Bodoni Moda">C</p><em style="font-family:Great Vibes">D</em></div>';
 assert.deepEqual(extractRichContentFontFamilies(body),["Bodoni Moda","Great Vibes","Inter"]);
 const links=buildPublishedFontLinks(body);
 assert.match(links,/\/assets\/fonts\/bodoni-moda\//);
 assert.match(links,/\/assets\/fonts\/great-vibes\//);
 assert.doesNotMatch(links,/fonts\.googleapis\.com|fonts\.gstatic\.com|Arial/);
 assert.equal((links.match(/rel="preload"/g)||[]).length,3);
 assert.equal(buildPublishedFontLinks('<p>Default content without inline font declaration</p>'),"");
});

test("font extraction ignores unknown families and malformed declarations",()=>{
 const body='<p style="font-family:Unknown Font">x</p><p style="font-family:Arial, sans-serif">y</p><p style="color:red">z</p>';
 assert.deepEqual(extractRichContentFontFamilies(body),[]);
 assert.equal(buildPublishedFontLinks(body),"");
});
