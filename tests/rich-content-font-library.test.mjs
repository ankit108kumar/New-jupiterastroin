import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const studio=fs.readFileSync("public/blog-studio.html","utf8");
const published=fs.readFileSync("public/collection-entry.html","utf8");
const added=["Raleway","Rubik","DM Sans","Nunito Sans","Work Sans","Manrope","Karla","Mulish","Quicksand","Ubuntu","Cabin","Libre Baskerville","Lora","DM Serif Display","EB Garamond","Roboto Slab","Fira Code","JetBrains Mono","IBM Plex Sans","IBM Plex Serif","IBM Plex Mono","Source Code Pro","Space Grotesk","Space Mono","Hind","Mukta","Khand","Rajdhani","Yantramanav","Tiro Devanagari Hindi","Hind Siliguri","Mukta Vaani","Arimo","Plus Jakarta Sans","Outfit","League Spartan","Kanit","Bebas Neue","Bricolage Grotesque","Urbanist","Figtree","Fraunces","Instrument Serif","Newsreader","Cinzel","Abril Fatface","Anton","Caveat","Great Vibes","Bodoni Moda","Italianno","Inconsolata"];

test("both Blog and Collection font selectors retain existing fonts and add 52 new families (50 initial additions plus Bodoni Moda and Italianno)",()=>{
  for(const id of ["blogFontFamily","collectionFontFamily"]){
    const start=studio.indexOf(`<select id="${id}"`);
    const open=studio.indexOf(">",start)+1;
    const close=studio.indexOf("</select>",open);
    assert.ok(start>=0&&close>open,id+" selector missing");
    const html=studio.slice(open,close);
    const options=[...html.matchAll(/<option value="([^"]+)"/g)].map(m=>m[1]);
    for(const name of added)assert.ok(options.includes(name),id+" missing "+name);
    assert.equal(options.filter(name=>added.includes(name)).length,52);
    assert.ok(options.includes("Inter"),"Inter must remain available");
    assert.ok(options.includes("Cormorant Garamond"),"existing signature/serif font must remain");
    assert.ok(options.includes("Great Vibes"),"signature font must remain");
    assert.ok(html.includes('<optgroup label="Additional free fonts (52)">'));
  }
});

test("new Google Fonts are loaded in editor and published Blog/Collection template",()=>{
  for(const font of added){
    const encoded=font.replace(/ /g,"+");
    assert.ok(studio.includes("family="+encoded),"editor font not loaded: "+font);
    assert.ok(published.includes("family="+encoded),"published font not loaded: "+font);
  }
});

test("the four reference fonts are available and Great Vibes remains the signature font",()=>{
  for(const font of ["Cormorant Garamond","Bodoni Moda","Italianno","Great Vibes"]){
    assert.ok(studio.includes(`value="${font}"`),font+" missing from font menu");
  }
  assert.match(studio,/Great Vibes — Signature/);
  assert.ok(studio.includes("family=Cormorant Garamond:ital"));
  assert.ok(published.includes("family=Cormorant Garamond:ital"));
  assert.ok(studio.includes("family=Bodoni+Moda"));
  assert.ok(published.includes("family=Bodoni+Moda"));
  assert.ok(studio.includes("family=Italianno"));
  assert.ok(published.includes("family=Italianno"));
  assert.ok(published.includes("family=Great+Vibes"));
});

test("Great Vibes is identified as the Jupiter Astro signature font",()=>{
  assert.match(studio,/Great Vibes — Signature/);
  assert.ok(published.includes("family=Great+Vibes"));
});
