import { JA_RICH_PREFIX, JA_RICH_TAG_SET, JA_RICH_BLOCK_TAGS, JA_RICH_STYLE_TAGS, JA_RICH_LANGUAGES, JA_RICH_ALIGNMENTS, JA_RICH_CELL_SPAN_MAX } from "./rich-content-spec.js";
const esc = value => String(value ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const hexColor = value => {const m=String(value||"").match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);return m?"#"+[m[1],m[2],m[3]].map(v=>Number(v).toString(16).padStart(2,"0")).join(""):value;};
const orphan = node => !String(node?.textContent ?? node?.nodeValue ?? "").replace(/\u00a0/g," ").trim();
const orphanBlock = node => node?.nodeType===1 && JA_RICH_BLOCK_TAGS.includes(node.tagName.toLowerCase()) && orphan(node);
// Read only rendered, human-readable editor content; never serialized HTML or style metadata.
export function readableRichText(root){
 if(!root)return "";
 const value=typeof root.innerText==="string"?root.innerText:String(root.textContent??"");
 return value.replace(/\\r\\n?/g,"\\n").replace(/\\u200b/g,"");
}
export function readableRichTextMetrics(root){
 const text=readableRichText(root);
 const trimmed=text.trim();
 return {text,words:trimmed?trimmed.split(/\\s+/u).length:0,characters:Array.from(text).length};
}
export function serializeRichNode(node){
 if(node.nodeType===1&&node.hasAttribute("data-ja-ws"))return esc(node.textContent||"");
 if(node.nodeType===1&&node.hasAttribute("data-ja-selection-bookmark"))return "";
 if(node.nodeType===3)return esc(node.nodeValue);
 if(node.nodeType!==1)return "";
 if(/^(style|script|meta|link|xml|head|title|iframe|object|embed)$/i.test(node.tagName))return "";
 const tag=node.tagName.toLowerCase();
 if(JA_RICH_BLOCK_TAGS.includes(tag)&&orphan(node))return "";
 if(tag==="font"){const span=document.createElement("span");span.style.fontFamily=node.getAttribute("face")||"";span.style.color=node.getAttribute("color")||"";while(node.firstChild)span.append(node.firstChild);return serializeRichNode(span);}
 if(!JA_RICH_TAG_SET.has(tag))return [...node.childNodes].map(serializeRichNode).join("");
 if(tag==="hr")return "<hr>";
 if(tag==="img"){const src=node.getAttribute("src")||"";if(!/^\/media\/blogs\/[A-Za-z0-9_-]{8,80}\/featured\.(?:webp|jpg)$/i.test(src))return "";return "<img src=\""+esc(src)+"\" alt=\""+esc(node.getAttribute("alt")||"")+"\">";}
 let attrs="";
 if(JA_RICH_STYLE_TAGS.includes(tag)){
  const st=node.style,parts=[];
  if(JA_RICH_ALIGNMENTS.includes(st.textAlign))parts.push("text-align:"+st.textAlign);
  if(st.fontFamily){const f=st.fontFamily.replace(/["']/g,"").split(",")[0].trim();if(/^[a-z0-9 -]{2,40}$/i.test(f))parts.push("font-family:"+f);}
  const fg=hexColor(st.color),bg=hexColor(st.backgroundColor);
  if(/^#[0-9a-f]{6}$/i.test(fg))parts.push("color:"+fg);
  if(/^#[0-9a-f]{6}$/i.test(bg))parts.push("background-color:"+bg);
  if(/^(\d+(?:\.\d+)?)(px|pt|em|rem|%)$/.test(st.fontSize||""))parts.push("font-size:"+st.fontSize);
  if(/^(?:1(?:\.\d+)?|2(?:\.\d+)?)$/.test(st.lineHeight||""))parts.push("line-height:"+st.lineHeight);
  if(parts.length)attrs+=' style="'+esc(parts.join(";"))+'"';
  const lang=node.getAttribute("lang");if(JA_RICH_LANGUAGES.includes(lang))attrs+=' lang="'+lang+'"';
  if(tag==="td"||tag==="th")for(const key of ["colspan","rowspan"]){const n=Number(node.getAttribute(key));if(Number.isInteger(n)&&n>=1&&n<=JA_RICH_CELL_SPAN_MAX)attrs+=" "+key+'="'+n+'"';}
 }
 if(tag==="a"){const href=node.getAttribute("href")||"";if(/^https?:\/\//i.test(href)||/^#ja-fn-[a-z0-9-]+(?:-ref)?$/i.test(href))attrs+=' href="'+esc(href)+'" rel="noopener noreferrer"';}
 if((tag==="div"||tag==="blockquote")&&["note","important","warning"].includes(node.getAttribute("data-ja-callout")))attrs+=' data-ja-callout="'+node.getAttribute("data-ja-callout")+'"';
 if(tag==="ol"&&node.hasAttribute("data-ja-footnotes"))attrs+=' data-ja-footnotes="1"';
 if(tag==="details"&&node.hasAttribute("data-ja-references"))attrs+=' data-ja-references="1"';
 if(tag==="div"&&["definition","verse","example","takeaway","quotation","source"].includes(node.getAttribute("data-ja-block")))attrs+=' data-ja-block="'+node.getAttribute("data-ja-block")+'"';
 if(tag==="li"&&node.hasAttribute("data-ja-footnote"))attrs+=' data-ja-footnote="1"';
 const id=node.getAttribute("id")||"";if(/^ja-fn-[a-z0-9-]+$/i.test(id))attrs+=' id="'+id+'"';
 if(tag==="br"||tag==="hr"||tag==="img")return "<"+tag+attrs+">";
 return "<"+tag+attrs+">"+[...node.childNodes].map(serializeRichNode).join("")+"</"+tag+">";
}
export function serializeRichBody(root){
 const lang=JA_RICH_LANGUAGES.includes(root.lang)?' lang="'+root.lang+'"':"";
 const family=(root.style.fontFamily||"").replace(/["']/g,"").split(",")[0].trim();
 const rootStyles=[];
 if(/^[a-z0-9 -]{2,40}$/i.test(family))rootStyles.push("font-family:"+esc(family));
 if(/^\d+(?:\.\d+)?(?:px|pt|em|rem|%)$/i.test(root.style.fontSize||""))rootStyles.push("font-size:"+root.style.fontSize);
 const style=rootStyles.length?' style="'+rootStyles.join(";")+'"':"";
 return JA_RICH_PREFIX+"<div"+lang+style+">"+[...root.childNodes].filter(n=>!(n.nodeType===3&&orphan(n))&&!orphanBlock(n)).map(serializeRichNode).join("")+"</div>";
}
export function deserializeRichBody(source,editor){
 if(editor){editor.removeAttribute("style");editor.removeAttribute("lang");}
 const holder=document.createElement("div");holder.innerHTML=String(source||"");
 const first=holder.firstElementChild;
 if(holder.childElementCount===1&&first?.tagName==="DIV"&&(!first.hasAttribute("style")||/^(?:font-family|font-size)\s*:/i.test(first.getAttribute("style")||""))){
  if(JA_RICH_LANGUAGES.includes(first.getAttribute("lang"))&&editor)editor.lang=first.getAttribute("lang");
  const family=(first.style.fontFamily||"").replace(/["']/g,"").split(",")[0].trim();
  if(editor&&/^[a-z0-9 -]{2,40}$/i.test(family))editor.style.fontFamily='"'+family+'", "Noto Serif Devanagari", "Noto Sans Devanagari", serif';
  if(editor&&/^\d+(?:\.\d+)?(?:px|pt|em|rem|%)$/i.test(first.style.fontSize||""))editor.style.fontSize=first.style.fontSize;
  holder.innerHTML=first.innerHTML;
 }
 const clean=parent=>{[...parent.childNodes].forEach(node=>{
  if(node.nodeType===3){if(node.nodeValue==="")node.remove();return;}
  if(node.nodeType!==1)return;clean(node);
  if(JA_RICH_BLOCK_TAGS.includes(node.tagName.toLowerCase())&&orphan(node))node.remove();
 });};
 clean(holder);return holder.innerHTML;
}
