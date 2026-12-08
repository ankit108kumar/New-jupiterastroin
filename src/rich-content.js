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


const escapeMarkdownHtml = value => String(value ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function renderInlineMarkdown(value){
 return escapeMarkdownHtml(value)
  .replace(/\x60([^\x60]+)\x60/g,"<code>$1</code>")
  .replace(/&lt;u&gt;(.*?)&lt;\/u&gt;/g,"<u>$1</u>")
  .replace(/\*\*(.+?)\*\*/g,"<strong>$1</strong>")
  .replace(/\*(.+?)\*/g,"<em>$1</em>")
  .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g,'<a href="$2" rel="noopener noreferrer">$1</a>');
}
export function renderMarkdownBody(value){
 const source=String(value??"");
 if(source.startsWith(JA_RICH_PREFIX))return sanitizeRichBody(source).slice(JA_RICH_PREFIX.length);
 const blocks=source.replace(/\r\n?/g,"\n").trim().split(/\n{2,}/).filter(Boolean);
 return blocks.map(block=>{
  const lines=block.split("\n"),first=lines[0].trim();
  if(/^\s*(?:---+|\*\*\*+|___+)\s*$/.test(block))return "<hr>";
  if(lines.length>=2&&/^\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?$/.test(lines[1])){
   const cells=line=>line.trim().replace(/^\||\|$/g,"").split("|").map(cell=>cell.trim());
   const heads=cells(lines[0]),rows=lines.slice(2).filter(Boolean);
   return "<table><thead><tr>"+heads.map(cell=>"<th>"+renderInlineMarkdown(cell)+"</th>").join("")+"</tr></thead><tbody>"+rows.map(row=>"<tr>"+cells(row).map(cell=>"<td>"+renderInlineMarkdown(cell)+"</td>").join("")+"</tr>").join("")+"</tbody></table>";
  }
  if(/^###\s/.test(first))return "<h3>"+renderInlineMarkdown(first.slice(4))+"</h3>";
  if(/^##\s/.test(first))return "<h2>"+renderInlineMarkdown(first.slice(3))+"</h2>";
  if(/^#\s/.test(first))return "<h2>"+renderInlineMarkdown(first.slice(2))+"</h2>";
  if(lines.every(line=>/^\s*[-*]\s+/.test(line)))return "<ul>"+lines.map(line=>"<li>"+renderInlineMarkdown(line.replace(/^\s*[-*]\s+/,""))+"</li>").join("")+"</ul>";
  if(lines.every(line=>/^\s*\d+\.\s+/.test(line)))return "<ol>"+lines.map(line=>"<li>"+renderInlineMarkdown(line.replace(/^\s*\d+\.\s+/,""))+"</li>").join("")+"</ol>";
  if(lines.every(line=>/^\s*>/.test(line)))return "<blockquote>"+renderInlineMarkdown(lines.map(line=>line.replace(/^\s*>\s?/,"")).join("<br>"))+"</blockquote>";
  return "<p>"+lines.map(renderInlineMarkdown).join("<br>")+"</p>";
 }).join("");
}
