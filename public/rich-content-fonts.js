// Shared Google Fonts catalogue and on-demand loader for Jupiter Astro rich content.
// System fonts are intentionally absent: they use the platform font stack and need no network request.
export const GOOGLE_FONT_VARIANTS = Object.freeze({
  "Inter":{weights:[400,500,600,700,800],italic:true},
  "Noto Sans":{weights:[400,500,600,700,800,900],italic:false},
  "Noto Serif":{weights:[400,500,600,700,800,900],italic:false},
  "Noto Sans Devanagari":{weights:[400,500,600,700],italic:false},
  "Noto Serif Devanagari":{weights:[400,500,600,700],italic:false},
  "Cormorant Garamond":{weights:[300,400,500,600,700],italic:true},
  "Raleway":{weights:[400,500,600,700,800],italic:true},
  "Rubik":{weights:[300,400,500,600,700,800,900],italic:true},
  "DM Sans":{weights:[400,500,600,700,800],italic:true},
  "Nunito Sans":{weights:[400,500,600,700,800,900],italic:true},
  "Work Sans":{weights:[400,500,600,700,800,900],italic:true},
  "Manrope":{weights:[400,500,600,700,800],italic:false},
  "Karla":{weights:[400,500,600,700,800],italic:true},
  "Mulish":{weights:[400,500,600,700,800,900],italic:true},
  "Quicksand":{weights:[400,500,600,700],italic:false},
  "Ubuntu":{weights:[400,500,700],italic:true},
  "Cabin":{weights:[400,500,600,700],italic:true},
  "Libre Baskerville":{weights:[400,700],italic:true},
  "Lora":{weights:[400,500,600,700],italic:true},
  "DM Serif Display":{weights:[400],italic:true},
  "EB Garamond":{weights:[400,500,600,700,800],italic:true},
  "Roboto Slab":{weights:[400,500,600,700,800,900],italic:false},
  "Fira Code":{weights:[400,500,600,700],italic:false},
  "JetBrains Mono":{weights:[400,500,600,700,800],italic:false},
  "IBM Plex Sans":{weights:[400,500,600,700],italic:true},
  "IBM Plex Serif":{weights:[400,500,600,700],italic:true},
  "IBM Plex Mono":{weights:[400,500,600,700],italic:true},
  "Source Code Pro":{weights:[400,500,600,700,800,900],italic:true},
  "Space Grotesk":{weights:[400,500,600,700],italic:false},
  "Space Mono":{weights:[400,700],italic:true},
  "Hind":{weights:[300,400,500,600,700],italic:false},
  "Mukta":{weights:[300,400,500,600,700,800],italic:false},
  "Khand":{weights:[300,400,500,600,700],italic:false},
  "Rajdhani":{weights:[300,400,500,600,700],italic:false},
  "Yantramanav":{weights:[300,400,500,700,900],italic:false},
  "Tiro Devanagari Hindi":{weights:[400],italic:false},
  "Hind Siliguri":{weights:[300,400,500,600,700],italic:false},
  "Mukta Vaani":{weights:[300,400,500,600,700,800],italic:false},
  "Arimo":{weights:[400,500,600,700],italic:true},
  "Plus Jakarta Sans":{weights:[400,500,600,700,800],italic:true},
  "Outfit":{weights:[400,500,600,700,800,900],italic:false},
  "League Spartan":{weights:[400,500,600,700,800,900],italic:false},
  "Kanit":{weights:[400,500,600,700,800,900],italic:true},
  "Bebas Neue":{weights:[400],italic:false},
  "Bricolage Grotesque":{weights:[400,500,600,700,800],italic:true},
  "Urbanist":{weights:[400,500,600,700,800,900],italic:true},
  "Figtree":{weights:[400,500,600,700,800,900],italic:true},
  "Fraunces":{weights:[400,500,600,700,800,900],italic:true},
  "Instrument Serif":{weights:[400],italic:true},
  "Newsreader":{weights:[400,500,600,700,800],italic:true},
  "Cinzel":{weights:[400,500,600,700,800,900],italic:false},
  "Abril Fatface":{weights:[400],italic:false},
  "Anton":{weights:[400],italic:false},
  "Caveat":{weights:[400,500,600,700],italic:false},
  "Great Vibes":{weights:[400],italic:false},
  "Bodoni Moda":{weights:[400,500,600,700,800,900],italic:true},
  "Italianno":{weights:[400],italic:false},
  "Inconsolata":{weights:[400,500,600,700,800,900],italic:true},
  "Lato":{weights:[400,700,900],italic:true},
  "Merriweather":{weights:[300,400,700,900],italic:true},
  "Montserrat":{weights:[400,500,600,700,800,900],italic:true},
  "Oswald":{weights:[300,400,500,600,700],italic:false},
  "Poppins":{weights:[300,400,500,600,700,800,900],italic:true},
  "Roboto":{weights:[300,400,500,700,900],italic:true},
  "Source Sans 3":{weights:[300,400,500,600,700,800,900],italic:true},
  "Source Serif 4":{weights:[300,400,500,600,700,800,900],italic:true},
  "PT Sans":{weights:[400,700],italic:true},
  "PT Serif":{weights:[400,700],italic:true},
  "Playfair Display":{weights:[400,500,600,700,800,900],italic:true},
  "Open Sans":{weights:[300,400,500,600,700,800],italic:true},
  "Nunito":{weights:[300,400,500,600,700,800,900],italic:true}
});

export const DEFAULT_GOOGLE_FONTS = Object.freeze(["Inter","Noto Sans Devanagari","Noto Serif Devanagari"]);

export function googleFontStylesheetUrl(family) {
  const spec=GOOGLE_FONT_VARIANTS[family];
  if(!spec)return "";
  const weights=[...new Set(spec.weights)].sort((a,b)=>a-b);
  const axes=spec.italic
    ? "ital,wght@"+[...weights.map(w=>"0,"+w),...weights.map(w=>"1,"+w)].join(";")
    : "wght@"+weights.join(";");
  return "https://fonts.googleapis.com/css2?family="+encodeURIComponent(family).replace(/%20/g,"+")+":"+axes+"&display=swap";
}

export function extractRichContentFontFamilies(html) {
  const source=String(html??"");
  const found=new Set();
  const stylePattern=/\bstyle\s*=\s*(["'])(.*?)\1/gi;
  let match;
  while((match=stylePattern.exec(source))){
    const declarations=match[2].replace(/&quot;/gi,'"').replace(/&#39;|&apos;/gi,"'");
    const familyPattern=/(?:^|;)\s*font-family\s*:\s*([^;]+)/gi;
    let declaration;
    while((declaration=familyPattern.exec(declarations))){
      const first=declaration[1].trim().split(",")[0].trim().replace(/^["']|["']$/g,"");
      if(GOOGLE_FONT_VARIANTS[first])found.add(first);
    }
  }
  return [...found].sort();
}

export function buildPublishedFontLinks(html) {
  const used=extractRichContentFontFamilies(html).filter(name=>!DEFAULT_GOOGLE_FONTS.includes(name));
  const links=[];
  if(used.length){
    links.push('<link rel="preconnect" href="https://fonts.googleapis.com">');
    links.push('<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>');
  }
  for(const family of used){
    const href=googleFontStylesheetUrl(family);
    if(href)links.push('<link rel="stylesheet" href="'+href+'">');
  }
  return links.join("");
}

const loadedFonts=new Set();
export function loadGoogleFont(family) {
  if(typeof document==="undefined"||!GOOGLE_FONT_VARIANTS[family])return false;
  const href=googleFontStylesheetUrl(family);
  if(!href)return false;
  const key=family.toLowerCase();
  if(loadedFonts.has(key)||[...document.querySelectorAll("link[data-ja-google-font]")].some(node=>node.dataset.jaGoogleFont===family))return true;
  const link=document.createElement("link");
  link.rel="stylesheet";
  link.href=href;
  link.dataset.jaGoogleFont=family;
  link.onerror=()=>{loadedFonts.delete(key);link.remove();};
  document.head.append(link);
  loadedFonts.add(key);
  return true;
}

export function loadRichEditorFonts(editor) {
  if(!editor)return;
  const read=node=>{
    const value=node?.style?.fontFamily||"";
    const family=value.replace(/["']/g,"").split(",")[0].trim();
    if(family)loadGoogleFont(family);
  };
  read(editor);
  editor.querySelectorAll("[style*='font-family']").forEach(read);
}

const editorFontObservers=new WeakMap();
export function observeRichEditorFonts(editor) {
  if(!editor||typeof MutationObserver==="undefined"||editorFontObservers.has(editor))return;
  const observer=new MutationObserver(()=>loadRichEditorFonts(editor));
  observer.observe(editor,{subtree:true,childList:true,attributes:true,attributeFilter:["style"]});
  editorFontObservers.set(editor,observer);
  loadRichEditorFonts(editor);
}
