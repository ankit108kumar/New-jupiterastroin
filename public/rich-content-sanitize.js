import { JA_RICH_PREFIX, JA_RICH_BODY_MAX_CHARS, JA_RICH_TAG_SET, JA_RICH_STYLE_TAGS, JA_RICH_CELL_SPAN_MAX } from "./rich-content-spec.js";
export function sanitizeRichBody(value,max=JA_RICH_BODY_MAX_CHARS){
 let raw=String(value??"").trim();
 if(!raw.startsWith(JA_RICH_PREFIX))return raw.length>max?"":raw;
 // Rich HTML contains structural and formatting markup. Limit its transport size
 // separately, then enforce the 100k limit against the actual text content below.
 if(raw.length>Math.max(max*32,1000000))return "";
 let html=raw.slice(JA_RICH_PREFIX.length)
  .replace(/<!--[\s\S]*?-->/g,"")
  .replace(/<(script|style|iframe|object|svg|math)[^>]*>[\s\S]*?<\/\1\s*>/gi,"");
 const allowed=JA_RICH_TAG_SET;
 html=html.replace(/<\/?([a-z0-9]+)\b([^>]*)>/gi,(whole,name,attrs)=>{
  const tag=name.toLowerCase();
  if(!allowed.has(tag))return "";
  if(whole.startsWith("</"))return tag==="img"?"":"</"+tag+">";
  let safe="";
  if(JA_RICH_STYLE_TAGS.includes(tag)){
   const style=(attrs.match(/\bstyle\s*=\s*["']([^"']*)["']/i)||[])[1]||"",parts=[];
   for(const decl of style.split(";")){
    const pair=decl.split(":");if(pair.length<2)continue;
    const key=pair[0].trim().toLowerCase(),val=pair.slice(1).join(":").trim();
    if(key==="font-family"&&/^[a-z0-9 ,'_-]{2,120}$/i.test(val))parts.push("font-family:"+val);
    if(key==="text-align"&&/^(left|center|right|justify)$/i.test(val))parts.push("text-align:"+val.toLowerCase());
    if((key==="color"||key==="background-color")&&/^#[0-9a-f]{3,8}$/i.test(val))parts.push(key+":"+val);
    if(key==="font-size"&&/^\d+(?:\.\d+)?(?:px|pt|em|rem|%)$/i.test(val))parts.push(key+":"+val);
    if(key==="line-height"&&/^(?:1(?:\.\d+)?|2(?:\.\d+)?)$/.test(val))parts.push(key+":"+val);
   }
   if(parts.length)safe+=' style="'+parts.join(";")+'"';
   const lang=(attrs.match(/\blang\s*=\s*["'](en|hi|sa)["']/i)||[])[1];
   if(lang)safe+=' lang="'+lang.toLowerCase()+'"';
  }
  if(tag==="img"){const src=(attrs.match(/\bsrc\s*=\s*["']([^"']+)["']/i)||[])[1]||"";const alt=(attrs.match(/\balt\s*=\s*["']([^"']*)["']/i)||[])[1]||"";if(!/^\/media\/blogs\/[A-Za-z0-9_-]{8,80}\/featured\.(?:webp|jpg)$/i.test(src))return "";safe+=' src="'+src.replace(/&/g,"&amp;").replace(/"/g,"&quot;")+'" alt="'+alt.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/"/g,"&quot;")+'" loading="lazy" decoding="async"';}
  if(tag==="a"){
   const href=(attrs.match(/\bhref\s*=\s*["']((?:https?:\/\/|#ja-fn-)[^"']+)["']/i)||[])[1];
   if(href)safe+=' href="'+href.replace(/&/g,"&amp;").replace(/"/g,"&quot;")+'" rel="noopener noreferrer"';
  }
  const id=(attrs.match(/\bid\s*=\s*["'](ja-fn-[a-z0-9-]+)["']/i)||[])[1];if(id)safe+=' id="'+id+'"';
  if(tag==="div"||tag==="blockquote"){const callout=(attrs.match(/\bdata-ja-callout\s*=\s*["'](note|important|warning)["']/i)||[])[1];if(callout)safe+=' data-ja-callout="'+callout.toLowerCase()+'"';}
  if(tag==="ol"&&/\bdata-ja-footnotes\b/i.test(attrs))safe+=' data-ja-footnotes="1"';
  if(tag==="li"&&/\bdata-ja-footnote\b/i.test(attrs))safe+=' data-ja-footnote="1"';
  if(tag==="details"&&/data-ja-references/.test(attrs))safe+=' data-ja-references="1"';
  if(tag==="div"){const block=(attrs.match(/data-ja-block="(definition|verse|example|takeaway|quotation|source)"/i)||[])[1];if(block)safe+=' data-ja-block="'+block.toLowerCase()+'"';}
  if(tag==="td"||tag==="th"){
   for(const match of attrs.matchAll(/\b(colspan|rowspan)\s*=\s*["']([0-9]+)["']/gi)){
    const number=Number(match[2]);
    if(Number.isInteger(number)&&number>=1&&number<=JA_RICH_CELL_SPAN_MAX)safe+=" "+match[1].toLowerCase()+'="'+number+'"';
   }
  }
  return "<"+tag+safe+">";
 });
 // Remove only genuinely empty structural blocks. Preserve punctuation-only text and blocks.
 html=html.replace(/<(p|div|h1|h2|h3|li|blockquote)\b[^>]*>\s*<\/\1>/gi,"");
 // Enforce the limit against visible text, not HTML tags or formatting attributes.
 // Decode serialized entities as one visible character; Hindi and English count
 // identically, regardless of the formatting markup around them.
 const visibleText=html.replace(/<[^>]*>/g,"").replace(/&(?:amp|lt|gt|quot|#39|nbsp|#\d+|#x[0-9a-f]+);/gi,"x");
 if(visibleText.length>max)return "";
 return JA_RICH_PREFIX+html;
}
