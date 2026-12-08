const JA_RICH_PREFIX="JA-RICH-1:";
export function sanitizeRichBody(value,max=100000){
 let raw=String(value??"").trim().slice(0,max);
 if(!raw.startsWith(JA_RICH_PREFIX))return raw;
 let html=raw.slice(JA_RICH_PREFIX.length)
  .replace(/<!--[\s\S]*?-->/g,"")
  .replace(/<(script|style|iframe|object|svg|math)[^>]*>[\s\S]*?<\/\1\s*>/gi,"");
 const allowed=new Set(["p","div","span","h1","h2","h3","strong","b","em","i","u","s","sup","sub","ul","ol","li","blockquote","br","a","hr","table","thead","tbody","tfoot","tr","th","td"]);
 html=html.replace(/<\/?([a-z0-9]+)\b([^>]*)>/gi,(whole,name,attrs)=>{
  const tag=name.toLowerCase();
  if(!allowed.has(tag))return "";
  if(whole.startsWith("</"))return "</"+tag+">";
  let safe="";
  if(["span","div","p","h1","h2","h3","blockquote","li","td","th"].includes(tag)){
   const style=(attrs.match(/\bstyle\s*=\s*["']([^"']*)["']/i)||[])[1]||"",parts=[];
   for(const decl of style.split(";")){
    const pair=decl.split(":");if(pair.length<2)continue;
    const key=pair[0].trim().toLowerCase(),val=pair.slice(1).join(":").trim();
    if(key==="font-family"&&/^[a-z0-9 ,'_-]{2,120}$/i.test(val))parts.push("font-family:"+val);
    if(key==="text-align"&&/^(left|center|right|justify)$/i.test(val))parts.push("text-align:"+val.toLowerCase());
    if((key==="color"||key==="background-color")&&/^#[0-9a-f]{3,8}$/i.test(val))parts.push(key+":"+val);
   }
   if(parts.length)safe+=' style="'+parts.join(";")+'"';
   const lang=(attrs.match(/\blang\s*=\s*["'](en|hi|sa)["']/i)||[])[1];
   if(lang)safe+=' lang="'+lang.toLowerCase()+'"';
  }
  if(tag==="a"){
   const href=(attrs.match(/\bhref\s*=\s*["'](https?:\/\/[^"']+)["']/i)||[])[1];
   if(href)safe+=' href="'+href.replace(/&/g,"&amp;").replace(/"/g,"&quot;")+'" rel="noopener noreferrer"';
  }
  if(tag==="td"||tag==="th"){
   for(const match of attrs.matchAll(/\b(colspan|rowspan)\s*=\s*["']([0-9]+)["']/gi)){
    const number=Number(match[2]);
    if(Number.isInteger(number)&&number>=1&&number<=20)safe+=" "+match[1].toLowerCase()+'="'+number+'"';
   }
  }
  return "<"+tag+safe+">";
 });
 // Remove only genuinely empty structural blocks. Preserve punctuation-only text and blocks.
 html=html.replace(/<(p|div|h1|h2|h3|li|blockquote)\b[^>]*>\s*<\/\1>/gi,"");
 return JA_RICH_PREFIX+html;
}


import { renderMarkdownSource } from "../public/rich-content.js";
export function renderMarkdownBody(value){const source=String(value??"");if(source.startsWith(JA_RICH_PREFIX))return sanitizeRichBody(source).slice(JA_RICH_PREFIX.length);return renderMarkdownSource(source);}
