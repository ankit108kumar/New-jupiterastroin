import { JA_RICH_PREFIX } from "./rich-content-spec.js";
import { sanitizeRichBody } from "./rich-content-sanitize.js";
const escapeMarkdownHtml = value => String(value ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function renderInlineMarkdown(value){
 return escapeMarkdownHtml(value)
  .replace(/\x60([^\x60]+)\x60/g,"<code>$1</code>")
  .replace(/&lt;u&gt;(.*?)&lt;\/u&gt;/g,"<u>$1</u>")
  .replace(/\*\*(.+?)\*\*/g,"<strong>$1</strong>")
  .replace(/\*(.+?)\*/g,"<em>$1</em>")
  .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g,'<a href="$2" rel="noopener noreferrer">$1</a>');
}
export function renderMarkdownSource(value){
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
