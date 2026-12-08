const $=id=>document.getElementById(id);
let role="contributor",entries=[],editingId=null,expectedUpdatedAt=null,saveDraftRequested=false,currentEmail="",featuredImageUrl="",featuredPosition={x:50,y:50,zoom:1},activeMode="blog";
const labels={mantra:"Mantras",story:"Ancient Stories",scripture:"Scriptures",wisdom:"Traditional Wisdom",aarti:"Aarti",chalisa:"Chalisa",stotram:"Stotram",ashtakam:"Ashtakam","puja-vidhi":"Puja Vidhi",other:"Other"};
const esc=s=>String(s||"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
async function api(path,options={}){const response=await fetch(path,{...options,credentials:"same-origin",cache:"no-store",headers:options.body instanceof FormData?options.headers:{"Content-Type":"application/json",...options.headers}});const data=await response.json().catch(()=>({error:"Unexpected server response."}));if(response.status===401)throw new Error(data.error||"Your session has expired. Sign in again.");if(!response.ok)throw new Error(data.error||"Request failed.");return data;}
function notice(text,error=false){$("collectionNotice").textContent=text;$("collectionNotice").className="status show"+(error?" error":"");}
const COLLECTION_RICH_PREFIX="JA-RICH-1:";
const COLLECTION_RICH_TAGS=new Set(["p","div","span","h1","h2","h3","strong","b","em","i","u","s","sup","sub","ul","ol","li","blockquote","br","a","hr","table","thead","tbody","tfoot","tr","th","td"]);
function collectionHexColor(value){const m=String(value||"").match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);return m?"#"+[m[1],m[2],m[3]].map(v=>Number(v).toString(16).padStart(2,"0")).join(""):value;}
function collectionIsOrphanRichBlock(node){
 const text=String(node?.textContent??node?.nodeValue??"").replace(/\u00a0/g," ").trim();
 // Punctuation is content, not an orphan. Remove only genuinely empty blocks.
 return !text;
}
function collectionRichNode(node){
 if(node.nodeType===3)return collectionEscapeHtml(node.nodeValue);
 if(node.nodeType!==1)return "";
 let tag=node.tagName.toLowerCase();
 if(["p","div","h1","h2","h3","li","blockquote"].includes(tag)&&collectionIsOrphanRichBlock(node))return "";
 if(tag==="font"){const span=document.createElement("span");span.style.fontFamily=node.getAttribute("face")||"";span.style.color=node.getAttribute("color")||"";while(node.firstChild)span.append(node.firstChild);return collectionRichNode(span);}
 if(!COLLECTION_RICH_TAGS.has(tag))return [...node.childNodes].map(collectionRichNode).join("");
 if(tag==="hr")return "<hr>";
 let attrs="";
 if(["span","p","div","h1","h2","h3","blockquote","li","td","th"].includes(tag)){
  const st=node.style,parts=[];
  if(["left","center","right","justify"].includes(st.textAlign))parts.push("text-align:"+st.textAlign);
  if(st.fontFamily){const f=st.fontFamily.replace(/["']/g,"").split(",")[0].trim();if(/^[a-z0-9 -]{2,40}$/i.test(f))parts.push("font-family:"+f);}
  const fg=collectionHexColor(st.color),bg=collectionHexColor(st.backgroundColor);if(/^#[0-9a-f]{6}$/i.test(fg))parts.push("color:"+fg);
  if(/^#[0-9a-f]{6}$/i.test(bg))parts.push("background-color:"+bg);
  if(parts.length)attrs+=' style="'+collectionEscapeHtml(parts.join(";"))+'"';
  if(["en","hi","sa"].includes(node.getAttribute("lang")))attrs+=' lang="'+node.getAttribute("lang")+'"';
  if(["td","th"].includes(tag)){for(const key of ["colspan","rowspan"]){const value=Number(node.getAttribute(key));if(Number.isInteger(value)&&value>=1&&value<=20)attrs+=" "+key+'="'+value+'"';}}
 }
 if(tag==="a"){const href=node.getAttribute("href")||"";if(/^https?:\/\//i.test(href))attrs+=' href="'+collectionEscapeHtml(href)+'" rel="noopener noreferrer"';}
 if(["br","hr"].includes(tag))return "<"+tag+attrs+">";
 return "<"+tag+attrs+">"+[...node.childNodes].map(collectionRichNode).join()+"</"+tag+">";
}
function collectionRichBody(root){const lang=["en","hi","sa"].includes(root.lang)?' lang="'+root.lang+'"':"";const family=(root.style.fontFamily||"").replace(/["']/g,"").split(",")[0].trim();const style=/^[a-z0-9 -]{2,40}$/i.test(family)?' style="font-family:'+collectionEscapeHtml(family)+'"':"";return COLLECTION_RICH_PREFIX+"<div"+lang+style+">"+[...root.childNodes].filter(node=>!collectionIsOrphanRichBlock(node)).map(collectionRichNode).join()+"</div>";}
function collectionEditorHtml(source,editor){
 const holder=document.createElement("div");holder.innerHTML=String(source||"");
 const first=holder.firstElementChild;
 if(holder.childElementCount===1&&first?.tagName==="DIV"&&(!first.hasAttribute("style")||/^font-family\s*:/i.test(first.getAttribute("style")||""))){
  if(["en","hi","sa"].includes(first.getAttribute("lang"))&&editor)editor.lang=first.getAttribute("lang");
  const family=(first.style.fontFamily||"").replace(/["']/g,"").split(",")[0].trim();
  if(editor&&/^[a-z0-9 -]{2,40}$/i.test(family))editor.style.fontFamily='"'+family+'", "Noto Serif Devanagari", "Noto Sans Devanagari", serif';
  holder.innerHTML=first.innerHTML;
 }
 const clean=parent=>{[...parent.childNodes].forEach(node=>{
  if(node.nodeType===3){if(!node.nodeValue.trim()||/^[,،，;؛.·\s]+$/.test(node.nodeValue))node.remove();return;}
  if(node.nodeType!==1)return;clean(node);
  if(["P","DIV","H1","H2","H3","LI","BLOCKQUOTE"].includes(node.tagName)&&collectionIsOrphanRichBlock(node))node.remove();
 });};
 clean(holder);return holder.innerHTML;
}
function collectionApplyEditorTools(){
 const editor=$("collectionBodyEditor"),family=$("collectionFontFamily"),language=$("collectionLanguage"),color=$("collectionTextColor"),highlight=$("collectionHighlightColor");
 family?.addEventListener("change",()=>{editor.focus();const selection=window.getSelection();if(!selection||!selection.rangeCount||selection.isCollapsed){editor.style.fontFamily='"'+family.value+'", "Noto Serif Devanagari", "Noto Sans Devanagari", serif';syncCollectionEditor();return;}const range=selection.getRangeAt(0),span=document.createElement("span");span.style.fontFamily='"'+family.value+'"';try{range.surroundContents(span);}catch{const fragment=range.extractContents();span.append(fragment);range.insertNode(span);}syncCollectionEditor();});
 color?.addEventListener("input",()=>{editor.focus();document.execCommand("foreColor",false,color.value);});
 highlight?.addEventListener("input",()=>{editor.focus();document.execCommand("hiliteColor",false,highlight.value);});
 language?.addEventListener("change",()=>{if(language.value==="auto"){editor.removeAttribute("lang");editor.style.fontFamily="";syncCollectionEditor();return;}editor.lang=language.value;editor.style.fontFamily=language.value==="hi"||language.value==="sa"?"Noto Serif Devanagari, Noto Sans Devanagari, serif":"Inter, sans-serif";editor.focus();const sel=window.getSelection();if(!sel||!sel.rangeCount||sel.isCollapsed)return;const range=sel.getRangeAt(0),span=document.createElement("span");span.lang=language.value;if(language.value!=="en")span.style.fontFamily="'Noto Serif Devanagari', 'Noto Sans Devanagari', serif";try{range.surroundContents(span);}catch{const frag=range.extractContents();span.append(frag);range.insertNode(span);}syncCollectionEditor();});
}
function collectionEscapeHtml(value){return String(value||"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function collectionInlineHtml(value){return value.replace(/\*\*(.+?)\*\*/g,"<strong>$1</strong>").replace(/\*(.+?)\*/g,"<em>$1</em>").replace(/&lt;u&gt;(.*?)&lt;\/u&gt;/g,"<u>$1</u>").replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g,'<a href="$2" rel="noopener noreferrer">$1</a>');}
function collectionMarkdownToHtml(source){if(String(source||"").startsWith(COLLECTION_RICH_PREFIX))return String(source).slice(COLLECTION_RICH_PREFIX.length);
 return collectionEscapeHtml(source||"").replace(/\r\n?/g,"\n").split(/\n{2,}/).map(block=>{
  const lines=block.split("\n"),first=lines[0],heading=first.match(/^(#{1,3})\s+(.+)$/);
  if(heading){const tag=heading[1].length===3?"h3":"h2";return "<"+tag+">"+collectionInlineHtml(heading[2])+"</"+tag+">"+(lines.slice(1).join("<br>").trim()?"<p>"+collectionInlineHtml(lines.slice(1).join("<br>"))+"</p>":"");}
  if(lines.every(x=>/^[-*]\s+/.test(x)))return "<ul>"+lines.map(x=>"<li>"+collectionInlineHtml(x.replace(/^[-*]\s+/,""))+"</li>").join("")+"</ul>";
  if(lines.every(x=>/^\d+\.\s+/.test(x)))return "<ol>"+lines.map(x=>"<li>"+collectionInlineHtml(x.replace(/^\d+\.\s+/,""))+"</li>").join("")+"</ol>";
  if(/^\>\s?/.test(first))return "<blockquote>"+collectionInlineHtml(lines.map(x=>x.replace(/^>\s?/,"")).join("<br>"))+"</blockquote>";
  return "<p>"+collectionInlineHtml(lines.join("<br>"))+"</p>";
 }).join("");
}
function collectionEditorInline(node){
 if(node.nodeType===3)return node.nodeValue;
 if(node.nodeType!==1)return "";
 const tag=node.tagName.toLowerCase(),inner=[...node.childNodes].map(collectionEditorInline).join("");
 if(tag==="strong"||tag==="b")return "**"+inner+"**";
 if(tag==="em"||tag==="i")return "*"+inner+"*";
 if(tag==="u")return "<u>"+inner+"</u>";
 if(tag==="a"){const href=node.getAttribute("href")||"";return /^https?:\/\//i.test(href)?"["+inner+"]("+href+")":inner;}
 return inner;
}
function collectionEditorToMarkdown(root){
 const blocks=[];
 for(const child of root.childNodes){
  if(child.nodeType===3){const value=child.nodeValue.trim();if(value)blocks.push(value);continue;}
  if(child.nodeType!==1)continue;
  const tag=child.tagName.toLowerCase(),inline=[...child.childNodes].map(collectionEditorInline).join("").trim();
  if(tag==="ul"||tag==="ol"){const items=[...child.children].filter(x=>x.tagName==="LI").map((li,i)=>(tag==="ol"?(i+1)+". ":"- ")+[...li.childNodes].map(collectionEditorInline).join("").trim());blocks.push(items.join("\n"));}
  else if(tag==="blockquote")blocks.push("> "+inline);
  else if(tag==="hr")blocks.push("---");
  else if(/^h[1-6]$/.test(tag))blocks.push("#".repeat(tag==="h1"?1:tag==="h2"?2:3)+" "+inline);
  else if(tag==="div"||tag==="p")blocks.push(inline);
  else if(inline)blocks.push(inline);
 }
 return blocks.filter(Boolean).join("\n\n").replace(/\n{3,}/g,"\n\n").trim();
}
function updateCollectionEditorCounts(){const value=$("collectionBody").value,words=value.trim()?value.trim().split(/\s+/).length:0;$("collectionWordCount").textContent=words+" "+(words===1?"word":"words");$("collectionCharCount").textContent=value.length.toLocaleString("en-IN")+" "+(value.length===1?"character":"characters");}
function syncCollectionEditor(){$("collectionBody").value=collectionRichBody($("collectionBodyEditor"));updateCollectionEditorCounts();}
const COLLECTION_EDITOR_FONT_KEY="ja_collection_editor_font_size_v1";let collectionEditorFontSize=16;
try{const saved=Number(localStorage.getItem(COLLECTION_EDITOR_FONT_KEY));if(Number.isFinite(saved)&&saved>=14&&saved<=22)collectionEditorFontSize=saved;}catch{}
function applyCollectionEditorFontSize(){const editor=$("collectionBodyEditor");editor.style.fontSize=collectionEditorFontSize+"px";$("collectionFontSmaller").disabled=collectionEditorFontSize<=14;$("collectionFontLarger").disabled=collectionEditorFontSize>=22;}
$("collectionFontSmaller").addEventListener("click",()=>{collectionEditorFontSize=Math.max(14,collectionEditorFontSize-1);applyCollectionEditorFontSize();try{localStorage.setItem(COLLECTION_EDITOR_FONT_KEY,String(collectionEditorFontSize));}catch{}});
$("collectionFontLarger").addEventListener("click",()=>{collectionEditorFontSize=Math.min(22,collectionEditorFontSize+1);applyCollectionEditorFontSize();try{localStorage.setItem(COLLECTION_EDITOR_FONT_KEY,String(collectionEditorFontSize));}catch{}});
function collectionInsertTable(editor){const rows=Math.max(1,Math.min(12,Number(prompt("Number of rows (1–12):","3"))||0));if(!rows)return;const cols=Math.max(1,Math.min(8,Number(prompt("Number of columns (1–8):","3"))||0));if(!cols)return;const table=document.createElement("table"),body=document.createElement("tbody");for(let r=0;r<rows;r++){const tr=document.createElement("tr");for(let col=0;col<cols;col++){const cell=document.createElement(r===0?"th":"td");cell.append(document.createElement("br"));tr.append(cell);}body.append(tr);}table.append(body);const sel=window.getSelection();if(sel&&sel.rangeCount){const range=sel.getRangeAt(0);range.deleteContents();range.insertNode(table);range.setStartAfter(table);range.collapse(true);sel.removeAllRanges();sel.addRange(range);}else editor.append(table);}
function installCollectionToolbar(){const editor=$("collectionBodyEditor");if(!editor||$("collectionAcademicToolbar"))return;const toolbar=document.createElement("div");toolbar.id="collectionAcademicToolbar";toolbar.className="toolbar collection-academic-toolbar";toolbar.setAttribute("role","toolbar");toolbar.setAttribute("aria-label","Academic formatting");const items=[ ["superscript","x²","Superscript"],["subscript","x₂","Subscript"],["insertHorizontalRule","―","Horizontal divider"],["justifyLeft","⇤","Align left"],["justifyCenter","↔","Align centre"],["justifyRight","⇥","Align right"],["justifyFull","☰","Justify"],["insertTable","▦","Insert table"],["undo","↶","Undo"],["redo","↷","Redo"] ];for(const [command,label,title] of items){const button=document.createElement("button");button.type="button";button.className="tool";button.dataset.academicCommand=command;button.title=title;button.setAttribute("aria-label",title);button.addEventListener("mousedown",event=>event.preventDefault());button.textContent=label;toolbar.append(button);}editor.parentNode.insertBefore(toolbar,editor);toolbar.addEventListener("click",event=>{const button=event.target.closest("button[data-academic-command]");if(!button)return;editor.focus();const command=button.dataset.academicCommand;if(command==="insertTable")collectionInsertTable(editor);else document.execCommand(command,false);syncCollectionEditor();});}
installCollectionToolbar();
$("collectionBodyEditor").addEventListener("input",syncCollectionEditor);
$("collectionBodyEditor").addEventListener("paste",event=>{event.preventDefault();const clipboard=event.clipboardData,html=clipboard?.getData("text/html")||"",plain=clipboard?.getData("text/plain")||"";if(html){const holder=document.createElement("div");holder.innerHTML=html;const safe=[...holder.childNodes].map(collectionRichNode).join("");document.execCommand("insertHTML",false,safe);}else document.execCommand("insertText",false,plain);syncCollectionEditor();});
$("collectionBodyEditor").addEventListener("keydown",event=>{
 if(!(event.ctrlKey||event.metaKey))return;const key=event.key.toLowerCase();
 if(["b","i","u"].includes(key)){event.preventDefault();document.execCommand(({b:"bold",i:"italic",u:"underline"})[key],false);syncCollectionEditor();}
 else if(key==="k"){event.preventDefault();const selected=window.getSelection()?.toString()||"",url=prompt("Enter the link URL (https://…)");if(!url)return;if(!/^https?:\/\//i.test(url)){notice("Please enter a valid URL beginning with http:// or https://.",true);return;}if(selected)document.execCommand("createLink",false,url);else{const label=prompt("Enter the text to display for this link:",url);if(label)document.execCommand("insertHTML",false,'<a href="'+collectionEscapeHtml(url)+'" rel="noopener noreferrer">'+collectionEscapeHtml(label)+'</a>');}syncCollectionEditor();}
});
collectionApplyEditorTools();
document.querySelectorAll("[data-collection-command]").forEach(button=>{button.addEventListener("mousedown",event=>event.preventDefault());button.addEventListener("click",()=>{
 const editor=$("collectionBodyEditor");editor.focus();const command=button.dataset.collectionCommand;
 if(command==="createLink"){const url=prompt("Enter the link URL (https://…)");if(url&&/^https?:\/\//i.test(url))document.execCommand("createLink",false,url);}
 else document.execCommand(command,false,button.dataset.value||null);
 syncCollectionEditor();
});});
$("collectionPreviewBtn").addEventListener("click",()=>{syncCollectionEditor();$("collectionPreview").innerHTML="<h1>"+collectionEscapeHtml($("collectionTitle").value)+"</h1>"+collectionMarkdownToHtml($("collectionBody").value);$("collectionPreview").classList.add("show");});
applyCollectionEditorFontSize();updateCollectionEditorCounts();

function structuredFromForm(){return {source:$("collectionSource").value,tradition:$("collectionTradition").value,sanskrit:$("collectionSanskrit").value,transliteration:$("collectionTransliteration").value,translation:$("collectionTranslation").value,word_meaning:$("collectionWordMeaning").value,characters:$("collectionCharacters").value,lesson:$("collectionLesson").value||$("collectionLessonWisdom").value,scripture:$("collectionScripture").value,chapter:$("collectionChapter").value,verse:$("collectionVerse").value,image_prompt:$("collectionImagePrompt").value};}
function setTypeFields(){const type=$("collectionType").value;document.querySelectorAll(".collection-meta-field").forEach(el=>{el.classList.toggle("hidden",!el.dataset.types.split(" ").includes(type));});}
function syncImagePosition(){}
function setImage(url){featuredImageUrl=url||"";$("collectionImagePreview").src=featuredImageUrl;$("collectionImagePreview").classList.toggle("hidden",!featuredImageUrl);$("collectionImageStatus").textContent=featuredImageUrl?"Featured image selected from the shared media library.":"No image selected.";syncImagePosition();updateCollectionImagePreview();}
function clearForm(){
 editingId=null;expectedUpdatedAt=null;saveDraftRequested=false;$("collectionRevisionBtn").disabled=true;$("collectionRevisionHistory").classList.remove("show");featuredPosition={x:50,y:50,zoom:1};$("collectionForm").reset();syncImagePosition();$("collectionType").value="mantra";$("collectionImageFile").value="";$("collectionEditImage").disabled=true;$("collectionRemoveImage").disabled=true;$("collectionImageAlt").value="";$("collectionImagePrompt").value="";updateCollectionImagePreview();$("collectionSeoTitle").value="";$("collectionSeoDescription").value="";$("collectionSeoKeywords").value="";$("collectionBody").value="";$("collectionBodyEditor").innerHTML="";updateCollectionEditorCounts();$("collectionPreview").classList.remove("show");setImage("");setTypeFields();$("collectionStatus").value="pending";$("collectionFormTitle").textContent="Create a collection entry";$("collectionSave").textContent=role==="editor"?"Publish entry":"Submit for approval";$("collectionNew").classList.add("hidden");$("collectionDelete").classList.add("hidden");$("collectionEditorControls").classList.toggle("hidden",role!=="editor");$("collectionNotice").classList.remove("show");$("collectionMediaGrid").classList.add("hidden");$("collectionImageFile").value="";
}
const COLLECTION_RECOVERY_KEY="ja_collection_cms_recovery_v1";let collectionRecoveryTimer=null;
function clearCollectionRecovery(){try{localStorage.removeItem(COLLECTION_RECOVERY_KEY);}catch{}}
function scheduleCollectionRecovery(){clearTimeout(collectionRecoveryTimer);collectionRecoveryTimer=setTimeout(()=>{try{syncCollectionEditor();const data={email:currentEmail,updatedAt:new Date().toISOString(),title:$("collectionTitle").value,slug:$("collectionSlug").value,type:$("collectionType").value,author:$("collectionAuthor").value,summary:$("collectionSummary").value,body:$("collectionBody").value,source:$("collectionSource").value,tradition:$("collectionTradition").value,sanskrit:$("collectionSanskrit").value,transliteration:$("collectionTransliteration").value,translation:$("collectionTranslation").value,wordMeaning:$("collectionWordMeaning").value,characters:$("collectionCharacters").value,lesson:$("collectionLesson").value,scripture:$("collectionScripture").value,chapter:$("collectionChapter").value,verse:$("collectionVerse").value,imagePrompt:$("collectionImagePrompt").value,seoTitle:$("collectionSeoTitle").value,seoDescription:$("collectionSeoDescription").value,seoKeywords:$("collectionSeoKeywords").value};localStorage.setItem(COLLECTION_RECOVERY_KEY,JSON.stringify(data));}catch{}},700);}
function restoreCollectionRecovery(){try{const d=JSON.parse(localStorage.getItem(COLLECTION_RECOVERY_KEY)||"null");if(!d||d.email!==currentEmail||!confirm("A locally autosaved collection draft was found. Restore it?"))return;$("collectionTitle").value=d.title||"";$("collectionSlug").value=d.slug||"";$("collectionType").value=d.type||"mantra";$("collectionAuthor").value=d.author||"";$("collectionSummary").value=d.summary||"";$("collectionBody").value=d.body||"";$("collectionBodyEditor").innerHTML=(d.body||"").startsWith(COLLECTION_RICH_PREFIX)?collectionEditorHtml(d.body.slice(COLLECTION_RICH_PREFIX.length),$("collectionBodyEditor")):collectionMarkdownToHtml(d.body||"");$("collectionSource").value=d.source||"";$("collectionTradition").value=d.tradition||"";$("collectionSanskrit").value=d.sanskrit||"";$("collectionTransliteration").value=d.transliteration||"";$("collectionTranslation").value=d.translation||"";$("collectionWordMeaning").value=d.wordMeaning||"";$("collectionCharacters").value=d.characters||"";$("collectionLesson").value=d.lesson||"";$("collectionScripture").value=d.scripture||"";$("collectionChapter").value=d.chapter||"";$("collectionVerse").value=d.verse||"";$("collectionLessonWisdom").value=d.lesson||"";$("collectionImagePrompt").value=d.imagePrompt||"";$("collectionSeoTitle").value=d.seoTitle||"";$("collectionSeoDescription").value=d.seoDescription||"";$("collectionSeoKeywords").value=d.seoKeywords||"";updateCollectionEditorCounts();notice("Recovered your locally autosaved collection draft. Save or submit it when ready.");}catch{}}
function counts(){const count=id=>entries.filter(x=>x.status===id).length;$("collectionCountAll").textContent=entries.length;$("collectionCountPending").textContent=count("pending");$("collectionCountPublished").textContent=count("published");$("collectionCountRejected").textContent=count("rejected");}
function renderList(){
 counts();const list=$("collectionList");
 if(!entries.length){list.innerHTML='<div class="empty">No collection entries yet. Create your first entry.</div>';return;}
 list.innerHTML=entries.map(e=>'<div class="item"><div class="itemtop"><h3>'+esc(e.title)+'</h3><span class="tag '+esc(e.status)+'">'+esc(e.status)+'</span>'+(e.created_by_email==="samples@jupiterastro.in"?' <span class="tag">Sample</span>':"")+'</div><small class="collection-entry-meta">'+esc(labels[e.collection_type]||"Traditional Wisdom")+' · '+esc(e.updated_at?.slice(0,10)||"")+'</small>'+(role==="editor"?'<button type="button" data-collection-edit="'+e.id+'">Review / Edit</button>':'<small>Submitted for editorial review</small>')+(e.status==="published"&&role==="editor"?' <a href="/collections/'+encodeURIComponent(e.slug)+'.html" target="_blank" rel="noopener">View</a>':"")+'</div>').join("");
 list.querySelectorAll("[data-collection-edit]").forEach(b=>b.addEventListener("click",()=>loadEntry(Number(b.dataset.collectionEdit))));
}
async function loadEntries(){const data=await api("/api/cms/collections");role=data.role;currentEmail=data.email||"";entries=data.entries||[];$("collectionRoleTag").textContent=role==="editor"?"Authorised editor":"Contributor";$("collectionListTitle").textContent=role==="editor"?"Editorial queue & collections":"My collection submissions";$("collectionEditorControls").classList.toggle("hidden",role!=="editor");$("collectionBrowseMedia").classList.toggle("hidden",role!=="editor");renderList();}
function loadEntry(id){
 const e=entries.find(x=>x.id===id);if(!e)return;const owner=String(e.created_by_email||"").toLowerCase()===String(currentEmail||"").toLowerCase();if(role!=="editor"&&(!owner||!["pending","draft"].includes(e.status))){notice("You can edit only your own pending submissions or drafts.",true);return;}
 let data={};try{data=JSON.parse(e.structured_data||"{}")}catch{}
 editingId=id;expectedUpdatedAt=e.updated_at||null;$("collectionRevisionBtn").disabled=false;$("collectionTitle").value=e.title||"";$("collectionSlug").value=e.slug||"";$("collectionType").value=e.collection_type||"wisdom";$("collectionAuthor").value=e.author||"";$("collectionSummary").value=e.summary||"";$("collectionBody").value=e.body||"";$("collectionBodyEditor").innerHTML=(e.body||"").startsWith(COLLECTION_RICH_PREFIX)?collectionEditorHtml(e.body.slice(COLLECTION_RICH_PREFIX.length),$("collectionBodyEditor")):collectionMarkdownToHtml(e.body||"");updateCollectionEditorCounts();$("collectionPreview").classList.remove("show");
 $("collectionSource").value=data.source||"";$("collectionTradition").value=data.tradition||"";$("collectionSanskrit").value=data.sanskrit||"";$("collectionTransliteration").value=data.transliteration||"";$("collectionTranslation").value=data.translation||"";$("collectionWordMeaning").value=data.word_meaning||"";$("collectionCharacters").value=data.characters||"";$("collectionLesson").value=data.lesson||"";$("collectionScripture").value=data.scripture||"";$("collectionChapter").value=data.chapter||"";$("collectionVerse").value=data.verse||"";$("collectionLessonWisdom").value=data.lesson||"";
 featuredPosition=(()=>{try{return JSON.parse(e.featured_image_position||'{"x":50,"y":50,"zoom":1}')}catch{return {x:50,y:50,zoom:1}}})();setImage(e.featured_image_url||"");$("collectionEditImage").disabled=!e.featured_image_url;$("collectionRemoveImage").disabled=!e.featured_image_url;updateCollectionImagePreview();$("collectionImageAlt").value=e.image_alt||"";$("collectionImagePrompt").value=data.image_prompt||"";$("collectionSeoTitle").value=e.seo_title||"";$("collectionSeoDescription").value=e.seo_description||"";$("collectionSeoKeywords").value=e.seo_keywords||"";$("collectionStatus").value=e.status||"pending";setTypeFields();
 $("collectionFormTitle").textContent="Review and edit collection entry";$("collectionSave").textContent=role==="editor"?"Save collection entry":"Update submission";$("collectionNew").classList.remove("hidden");$("collectionDelete").classList.toggle("hidden",role!=="editor");$("collectionEditorControls").classList.toggle("hidden",role!=="editor");window.scrollTo({top:0,behavior:"smooth"});
}
async function uploadImage(){
 const file=$("collectionImageFile").files?.[0];if(!file)return featuredImageUrl;
 throw new Error("Please apply the image position before saving.");
}
async function browseMedia(){
 const grid=$("collectionMediaGrid");grid.classList.remove("hidden");grid.innerHTML='<p class="hint">Loading shared media…</p>';
 try{
  const data=await api("/api/cms/images"),images=data.images||[];
  if(!images.length){grid.innerHTML='<p class="hint">No images available in the shared library.</p>';return;}
  grid.innerHTML=images.map((im,i)=>'<div style="border:1px solid var(--line);border-radius:9px;padding:6px;background:#fff;display:grid;gap:6px"><button type="button" data-collection-image="'+i+'" style="border:0;padding:0;background:none;text-align:left;cursor:pointer"><img src="'+esc(im.featuredImageUrl)+'" alt="" style="display:block;width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:6px"><small>Select image</small></button><button type="button" data-collection-delete="'+i+'" class="btn secondary" style="padding:7px 9px;font-size:11px">Delete unused image</button></div>').join("");
  grid.querySelectorAll("[data-collection-image]").forEach(b=>b.addEventListener("click",()=>{const im=images[Number(b.dataset.collectionImage)];$("collectionImageFile").value="";setImage(im.featuredImageUrl);grid.classList.add("hidden");updateCollectionImagePreview();$("collectionEditImage").disabled=false;$("collectionRemoveImage").disabled=false;}));
  grid.querySelectorAll("[data-collection-delete]").forEach(b=>b.addEventListener("click",async()=>{const im=images[Number(b.dataset.collectionDelete)];if(!im||!confirm("Delete this image from the shared media library? Images used by any blog or collection cannot be deleted."))return;b.disabled=true;try{await api("/api/cms/images",{method:"DELETE",body:JSON.stringify({featuredImageUrl:im.featuredImageUrl})});await browseMedia();}catch(error){notice(error.message,true);b.disabled=false;}}));
 }catch(error){grid.innerHTML='<p class="hint">'+esc(error.message)+'</p>';}
}
$("collectionModeTab").addEventListener("click",async()=>{
 activeMode="collection";$("blogModeTab").classList.remove("active");$("blogModeTab").setAttribute("aria-selected","false");$("collectionModeTab").classList.add("active");$("collectionModeTab").setAttribute("aria-selected","true");$("blogWorkspace").classList.add("hidden");$("collectionsWorkspace").classList.remove("hidden");
 try{await loadEntries();if(!editingId){clearForm();restoreCollectionRecovery();}}catch(error){notice(error.message,true);}
});
$("blogModeTab").addEventListener("click",()=>{activeMode="blog";$("collectionModeTab").classList.remove("active");$("collectionModeTab").setAttribute("aria-selected","false");$("blogModeTab").classList.add("active");$("blogModeTab").setAttribute("aria-selected","true");$("collectionsWorkspace").classList.add("hidden");$("blogWorkspace").classList.remove("hidden");});
$("collectionType").addEventListener("change",setTypeFields);
// Shared media workflow: same content-addressed library and crop-position model as Blog Studio.
let collectionCropBitmap=null,collectionCropBlob=null,collectionCropFile=null,collectionCropScale=1,collectionCropX=0,collectionCropY=0,collectionCropDragging=false,collectionCropLastX=0,collectionCropLastY=0,collectionCropCtx=null,collectionCropScrollY=0;
const COLLECTION_CROP_W=1200,COLLECTION_CROP_H=900;
function collectionCropBase(){return Math.max(COLLECTION_CROP_W/collectionCropBitmap.width,COLLECTION_CROP_H/collectionCropBitmap.height)*collectionCropScale;}
function collectionCropDraw(){if(!collectionCropBitmap||!collectionCropCtx)return;const scale=collectionCropBase(),w=collectionCropBitmap.width*scale,h=collectionCropBitmap.height*scale;collectionCropX=Math.min(0,Math.max(COLLECTION_CROP_W-w,collectionCropX));collectionCropY=Math.min(0,Math.max(COLLECTION_CROP_H-h,collectionCropY));const canvas=$("collectionCropCanvas");collectionCropCtx.clearRect(0,0,COLLECTION_CROP_W,COLLECTION_CROP_H);collectionCropCtx.fillStyle="#211a15";collectionCropCtx.fillRect(0,0,COLLECTION_CROP_W,COLLECTION_CROP_H);collectionCropCtx.drawImage(collectionCropBitmap,collectionCropX,collectionCropY,w,h);}
function updateCollectionImagePreview(){const stage=$("collectionImageStage"),preview=$("collectionImageDisplayPreview"),hasImage=!!(featuredImageUrl||$("collectionImageFile").files?.[0]);preview?.classList.toggle("hidden",!hasImage);if(!hasImage){stage.replaceChildren();return;}const img=document.createElement("img");img.src=$("collectionImagePreview").src||featuredImageUrl;img.alt="";img.style.width="100%";img.style.aspectRatio="4 / 3";img.style.objectFit="cover";img.style.objectPosition=featuredPosition.x+"% "+featuredPosition.y+"%";img.style.transform="scale("+featuredPosition.zoom+")";img.style.transformOrigin=featuredPosition.x+"% "+featuredPosition.y+"%";stage.replaceChildren(img);}
function collectionCropOpen(bitmap,file,blob){if(collectionCropBitmap)collectionCropBitmap.close?.();collectionCropBitmap=bitmap;collectionCropFile=file||null;collectionCropBlob=blob||file;const canvas=$("collectionCropCanvas");collectionCropCtx=canvas.getContext("2d");const scale=Math.max(COLLECTION_CROP_W/bitmap.width,COLLECTION_CROP_H/bitmap.height),saved=featuredPosition;collectionCropScale=Math.max(1,Math.min(3,Number(saved.zoom)||1));const finalScale=scale*collectionCropScale;collectionCropX=(COLLECTION_CROP_W-bitmap.width*finalScale)*(Number(saved.x??50)/100);collectionCropY=(COLLECTION_CROP_H-bitmap.height*finalScale)*(Number(saved.y??50)/100);$("collectionCropZoom").value=String(collectionCropScale);collectionCropDraw();collectionCropScrollY=window.scrollY;document.body.dataset.collectionCropOverflow=document.body.style.overflow;document.body.style.overflow="hidden";$("collectionCropModal").classList.remove("hidden");requestAnimationFrame(()=>$("collectionCropStage").focus({preventScroll:true}));}
function collectionCropClose(){ $("collectionCropModal").classList.add("hidden");document.body.style.overflow=document.body.dataset.collectionCropOverflow||"";delete document.body.dataset.collectionCropOverflow;window.scrollTo({top:collectionCropScrollY,behavior:"instant"});if(collectionCropBitmap)collectionCropBitmap.close?.();collectionCropBitmap=null;collectionCropBlob=null;collectionCropFile=null;collectionCropDragging=false;}
async function collectionOpenPositioner(){try{const file=$("collectionImageFile").files?.[0];if(file){collectionCropOpen(await createImageBitmap(file),file,file);return;}if(!featuredImageUrl)return;const response=await fetch(featuredImageUrl,{credentials:"same-origin",cache:"no-store"});if(!response.ok)throw new Error("Could not load the shared image.");const blob=await response.blob();collectionCropOpen(await createImageBitmap(blob),null,blob);}catch(error){notice(error.message,true);}}
async function collectionApplyCrop(){if(!collectionCropBitmap||!collectionCropBlob)return;const button=$("collectionCropApply");button.disabled=true;try{const scale=collectionCropBase(),w=collectionCropBitmap.width*scale,h=collectionCropBitmap.height*scale;featuredPosition={x:Math.max(0,Math.min(100,collectionCropX/(COLLECTION_CROP_W-w||1)*100)),y:Math.max(0,Math.min(100,collectionCropY/(COLLECTION_CROP_H-h||1)*100)),zoom:collectionCropScale};if(collectionCropFile){const full=document.createElement("canvas");full.width=collectionCropBitmap.width;full.height=collectionCropBitmap.height;full.getContext("2d").drawImage(collectionCropBitmap,0,0);let blob=await new Promise(resolve=>full.toBlob(resolve,"image/webp",.86));if(!blob)throw new Error("Could not prepare this image.");if(blob.size>5*1024*1024)throw new Error("Optimised image exceeds the 5 MB upload limit.");const form=new FormData();form.append("featured",blob,"featured.webp");$("collectionImageStatus").textContent="Uploading to the shared media library…";const result=await api("/api/cms/images",{method:"POST",body:form});featuredImageUrl=result.featuredImageUrl;$("collectionImageFile").value="";$("collectionImagePreview").src=URL.createObjectURL(blob);$("collectionImagePreview").classList.remove("hidden");$("collectionImageStatus").textContent=result.reused?"Identical image found. The existing shared file is reused.":"Image uploaded to the shared media library."; }else{$("collectionImageStatus").textContent="Image position updated. The shared original remains unchanged.";} $("collectionEditImage").disabled=false;$("collectionRemoveImage").disabled=false;syncImagePosition();updateCollectionImagePreview();collectionCropClose();}catch(error){notice(error.message,true);$("collectionImageStatus").textContent=error.message;}finally{button.disabled=false;}}
$("collectionImageFile").addEventListener("change",async()=>{const file=$("collectionImageFile").files?.[0];if(!file)return;if(file.size>5*1024*1024||!/^image\/(jpeg|png|webp|avif)$/.test(file.type)){notice("Use a JPEG, PNG, WebP or AVIF image up to 5 MB.",true);$("collectionImageFile").value="";return;}const url=URL.createObjectURL(file);$("collectionImagePreview").src=url;$("collectionImagePreview").classList.remove("hidden");$("collectionImageStatus").textContent="Image selected. Position it and upload to the shared library.";try{collectionCropOpen(await createImageBitmap(file),file,file);}catch(error){notice(error.message,true);}});
$("collectionEditImage").addEventListener("click",collectionOpenPositioner);$("collectionRemoveImage").addEventListener("click",()=>{featuredImageUrl="";featuredPosition={x:50,y:50,zoom:1};$("collectionImageFile").value="";$("collectionImagePreview").removeAttribute("src");$("collectionImagePreview").classList.add("hidden");$("collectionEditImage").disabled=true;$("collectionRemoveImage").disabled=true;$("collectionImageStatus").textContent="Image removed from this collection entry. Save to apply.";updateCollectionImagePreview();syncImagePosition();});
$("collectionCropZoom").addEventListener("input",()=>{if(!collectionCropBitmap)return;const next=Number($("collectionCropZoom").value),ratio=next/collectionCropScale,cx=COLLECTION_CROP_W/2,cy=COLLECTION_CROP_H/2;collectionCropScale=next;collectionCropX=cx-(cx-collectionCropX)*ratio;collectionCropY=cy-(cy-collectionCropY)*ratio;collectionCropDraw();});
$("collectionCropReset").addEventListener("click",()=>{if(!collectionCropBitmap)return;collectionCropScale=1;$("collectionCropZoom").value="1";const s=Math.max(COLLECTION_CROP_W/collectionCropBitmap.width,COLLECTION_CROP_H/collectionCropBitmap.height);collectionCropX=(COLLECTION_CROP_W-collectionCropBitmap.width*s)/2;collectionCropY=(COLLECTION_CROP_H-collectionCropBitmap.height*s)/2;collectionCropDraw();});
$("collectionCropClose").addEventListener("click",collectionCropClose);$("collectionCropCancel").addEventListener("click",collectionCropClose);$("collectionCropApply").addEventListener("click",collectionApplyCrop);
$("collectionCropStage").addEventListener("pointerdown",e=>{if(!collectionCropBitmap||e.button!==undefined&&e.button!==0)return;e.preventDefault();collectionCropDragging=true;collectionCropLastX=e.clientX;collectionCropLastY=e.clientY;$("collectionCropStage").classList.add("is-dragging");});
window.addEventListener("pointermove",e=>{if(!collectionCropDragging||!collectionCropBitmap)return;const r=$("collectionCropCanvas").getBoundingClientRect();collectionCropX+=(e.clientX-collectionCropLastX)*COLLECTION_CROP_W/r.width;collectionCropY+=(e.clientY-collectionCropLastY)*COLLECTION_CROP_H/r.height;collectionCropLastX=e.clientX;collectionCropLastY=e.clientY;collectionCropDraw();});
window.addEventListener("pointerup",()=>{collectionCropDragging=false;$("collectionCropStage").classList.remove("is-dragging");});
$("collectionCropModal").addEventListener("keydown",e=>{if(e.key==="Escape"){e.preventDefault();collectionCropClose();}});


$("collectionBrowseMedia").addEventListener("click",browseMedia);
$("collectionSaveDraft").addEventListener("click",()=>{saveDraftRequested=true;$("collectionForm").requestSubmit();});
$("collectionRevisionBtn").addEventListener("click",async()=>{if(!editingId)return;const panel=$("collectionRevisionHistory");panel.classList.add("show");panel.textContent="Loading text revisions…";try{const data=await api("/api/cms/collections/"+editingId+"/revisions"),rows=data.revisions||[];panel.innerHTML=rows.length?rows.map((r,i)=>'<div style="padding:9px 0;border-bottom:1px solid var(--line)"><strong>Version '+(rows.length-i)+'</strong> · '+esc(r.created_at)+' · '+esc(r.actor_email)+'<p>'+esc(r.title)+'</p><button type="button" data-restore-collection-revision="'+r.id+'">Restore text version</button></div>').join(""):"No previous text revisions.";panel.querySelectorAll("[data-restore-collection-revision]").forEach(button=>button.addEventListener("click",()=>{const r=rows.find(x=>x.id===Number(button.dataset.restoreCollectionRevision));if(!r||!confirm("Restore this text version? The current image and crop settings will remain unchanged."))return;$("collectionTitle").value=r.title;$("collectionSummary").value=r.summary;$("collectionBody").value=r.body;$("collectionBodyEditor").innerHTML=(r.body||"").startsWith(COLLECTION_RICH_PREFIX)?collectionEditorHtml(r.body.slice(COLLECTION_RICH_PREFIX.length),$("collectionBodyEditor")):collectionMarkdownToHtml(r.body||"");$("collectionAuthor").value=r.author;const d=JSON.parse(r.structured_data||"{}");$("collectionSource").value=d.source||"";$("collectionTradition").value=d.tradition||"";$("collectionSanskrit").value=d.sanskrit||"";$("collectionTransliteration").value=d.transliteration||"";$("collectionTranslation").value=d.translation||"";$("collectionWordMeaning").value=d.word_meaning||"";$("collectionCharacters").value=d.characters||"";$("collectionLesson").value=d.lesson||"";$("collectionScripture").value=d.scripture||"";$("collectionChapter").value=d.chapter||"";$("collectionVerse").value=d.verse||"";$("collectionLessonWisdom").value=d.lesson||"";$("collectionImagePrompt").value=d.image_prompt||"";$("collectionSeoTitle").value=r.seo_title||"";$("collectionSeoDescription").value=r.seo_description||"";$("collectionSeoKeywords").value=r.seo_keywords||"";syncCollectionEditor();notice("Previous text restored in the editor. Save to apply it.");}));}catch(error){panel.textContent=error.message;}});
$("collectionForm").addEventListener("input",scheduleCollectionRecovery);$("collectionForm").addEventListener("change",scheduleCollectionRecovery);
$("collectionForm").addEventListener("submit",async event=>{
 event.preventDefault();syncCollectionEditor();const title=$("collectionTitle").value.trim(),body=$("collectionBody").value.trim();if(!title||!body){notice("Please enter a title and entry content.",true);return;}
 const button=$("collectionSave");button.disabled=true;button.textContent="Saving…";
 try{
  await uploadImage();
  const payload={title,slug:$("collectionSlug").value,collection_type:$("collectionType").value,summary:$("collectionSummary").value,body,structured_data:structuredFromForm(),author:$("collectionAuthor").value,expected_updated_at:expectedUpdatedAt,save_draft:saveDraftRequested,featured_image_url:featuredImageUrl,featured_image_position:featuredPosition,image_alt:$("collectionImageAlt").value,seo_title:$("collectionSeoTitle").value,seo_description:$("collectionSeoDescription").value,seo_keywords:$("collectionSeoKeywords").value};
  if(role==="editor"){payload.status=$("collectionStatus").value;payload.publish=payload.status==="published";}
  const result=editingId?await api("/api/cms/collections/"+editingId,{method:"PUT",body:JSON.stringify(payload)}):await api("/api/cms/collections",{method:"POST",body:JSON.stringify(payload)});saveDraftRequested=false;clearCollectionRecovery();
  notice(result.message||"Collection entry saved.");
  await loadEntries();if(!editingId||role!=="editor")clearForm();else if(result.status==="published"&&result.slug)notice("Published. View: /collections/"+result.slug+".html");
 }catch(error){notice(error.message,true);}finally{button.disabled=false;button.textContent=editingId?"Save collection entry":(role==="editor"?"Publish entry":"Submit for approval");}
});
$("collectionNew").addEventListener("click",clearForm);
$("collectionDelete").addEventListener("click",async()=>{
 if(role!=="editor"||!editingId)return;const entry=entries.find(x=>x.id===editingId);if(!entry||!confirm("Delete this collection entry permanently?\n\n"+entry.title+"\n\nThis cannot be undone."))return;
 const button=$("collectionDelete");button.disabled=true;try{await api("/api/cms/collections/"+editingId,{method:"DELETE"});clearForm();await loadEntries();notice("Collection entry deleted.");}catch(error){notice(error.message,true);}finally{button.disabled=false;}
});
$("collectionRefresh").addEventListener("click",()=>loadEntries().catch(error=>notice(error.message,true)));
