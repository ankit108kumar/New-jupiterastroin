import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { GOOGLE_FONT_VARIANTS, DEFAULT_GOOGLE_FONTS, googleFontStylesheetUrl, extractRichContentFontFamilies, buildPublishedFontLinks } from "../public/rich-content-fonts.js";

const studio=fs.readFileSync("public/blog-studio.html","utf8");
const blogController=fs.readFileSync("public/blog-studio.js","utf8");
const collectionController=fs.readFileSync("public/collections-studio.js","utf8");
const published=fs.readFileSync("public/collection-entry.html","utf8");
const added=["Raleway","Rubik","DM Sans","Nunito Sans","Work Sans","Manrope","Karla","Mulish","Quicksand","Ubuntu","Cabin","Libre Baskerville","Lora","DM Serif Display","EB Garamond","Roboto Slab","Fira Code","JetBrains Mono","IBM Plex Sans","IBM Plex Serif","IBM Plex Mono","Source Code Pro","Space Grotesk","Space Mono","Hind","Mukta","Khand","Rajdhani","Yantramanav","Tiro Devanagari Hindi","Hind Siliguri","Mukta Vaani","Arimo","Plus Jakarta Sans","Outfit","League Spartan","Kanit","Bebas Neue","Bricolage Grotesque","Urbanist","Figtree","Fraunces","Instrument Serif","Newsreader","Cinzel","Abril Fatface","Anton","Caveat","Great Vibes","Bodoni Moda","Italianno","Inconsolata"];
const selectors=["blogFontFamily","collectionFontFamily"];

test("both Studio font selectors retain all 110 choices and the signature label",()=>{
  for(const id of selectors){
    const start=studio.indexOf(`<select id="${id}"`),open=studio.indexOf(">",start)+1,close=studio.indexOf("</select>",open);
    assert.ok(start>=0&&close>open,id+" selector missing");
    const html=studio.slice(open,close);
    const options=[...html.matchAll(/<option value="([^"]+)"/g)].map(m=>m[1]);
    assert.equal(options.length,110,id+" option count changed");
    for(const name of added)assert.ok(options.includes(name),id+" missing "+name);
    assert.ok(html.includes('<optgroup label="Additional free fonts (52)">'));
    assert.match(html,/Great Vibes — Signature/);
  }
});

test("every offered Google font has an explicit supported weight/style catalogue entry",()=>{
  for(const name of added)assert.ok(GOOGLE_FONT_VARIANTS[name],name+" missing from Google Fonts catalogue");
  for(const name of ["Lato","Merriweather","Montserrat","Oswald","Poppins","Roboto","Source Sans 3","Source Serif 4","PT Sans","PT Serif","Playfair Display","Open Sans","Nunito"])assert.ok(GOOGLE_FONT_VARIANTS[name],name+" original web font missing");
  for(const system of ["Arial","Arial Black","Aptos","Calibri","Georgia","Times New Roman","Segoe UI","Verdana","Baskerville","Futura"])assert.ok(!GOOGLE_FONT_VARIANTS[system],system+" should remain a local/system font");
});

test("Google Fonts URLs request only catalogued weights and supported italics",()=>{
  const italic=googleFontStylesheetUrl("Bodoni Moda");
  assert.match(italic,/family=Bodoni\+Moda:ital,wght@0,400;0,500;0,600;0,700;0,800;0,900;1,400;1,500;1,600;1,700;1,800;1,900/);
  const upright=googleFontStylesheetUrl("Great Vibes");
  assert.match(upright,/family=Great\+Vibes:wght@400/);
  assert.doesNotMatch(upright,/ital/);
  assert.equal(googleFontStylesheetUrl("Arial"),"");
});

test("Studio loads a chosen font and observes loaded rich content without preloading the catalogue",()=>{
  assert.match(blogController,/loadGoogleFont\(family\.value\)/);
  assert.match(collectionController,/loadGoogleFont\(family\.value\)/);
  assert.match(blogController,/observeRichEditorFonts\(editor\)/);
  assert.match(collectionController,/observeRichEditorFonts\(editor\)/);
  assert.ok(studio.includes("family=Inter:wght@400;500;600;700;800"));
  assert.ok(!studio.includes("family=Great+Vibes"));
  assert.ok(!studio.includes("family=Bodoni+Moda"));
});

test("published template requests only the three default font families statically",()=>{
  assert.ok(published.includes("family=Inter:wght@400;500;600;700;800"));
  assert.ok(published.includes("family=Noto+Sans+Devanagari"));
  assert.ok(published.includes("family=Noto+Serif+Devanagari"));
  assert.ok(!published.includes("family=Great+Vibes"));
  assert.ok(!published.includes("family=Bodoni+Moda"));
  assert.equal(DEFAULT_GOOGLE_FONTS.length,3);
});

test("published font extraction deduplicates used web fonts and ignores local fonts",()=>{
  const body='<div style="font-family:Inter"><p style="font-family:Bodoni Moda">A</p><span style="font-family:Arial">B</span><p style="font-family:Bodoni Moda">C</p><em style="font-family:Great Vibes">D</em></div>';
  assert.deepEqual(extractRichContentFontFamilies(body),["Bodoni Moda","Great Vibes","Inter"]);
  const links=buildPublishedFontLinks(body);
  assert.match(links,/family=Bodoni\+Moda/);
  assert.match(links,/family=Great\+Vibes/);
  assert.doesNotMatch(links,/family=Inter/);
  assert.doesNotMatch(links,/family=Arial/);
  assert.equal(buildPublishedFontLinks('<p>Default Inter content</p>'),"");
});

test("font extraction accepts only approved families and ignores malformed declarations",()=>{
  const body='<p style="font-family:Unknown Font">x</p><p style="font-family:Arial, sans-serif">y</p><p style="color:red">z</p>';
  assert.deepEqual(extractRichContentFontFamilies(body),[]);
  assert.equal(buildPublishedFontLinks(body),"");
});
