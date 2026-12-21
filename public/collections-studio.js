import { processCmsImage, createCmsThumbnail, showCmsToast } from "./cms-image-processing.js";
import { renderCmsSeoChecklistItems, updateCmsSeoCharacterCounts, updateCmsSocialPreview } from "./cms-studio-seo.js?v=1";
import { initInternalLinkingAssistant } from "./cms-internal-linking.js?v=1";
import { renderMarkdownSource } from "./rich-content.js";
import { loadGoogleFont, observeRichEditorFonts, preloadAllLocalFonts } from "./rich-content-fonts.js";
import { serializeRichBody, deserializeRichBody, serializeRichNode, readableRichTextMetrics } from "./rich-content-core.js?v=6";
import { JA_RICH_PREFIX, JA_RICH_BODY_MAX_CHARS } from "./rich-content-spec.js";
import { normalizeRichPasteHtml } from "./rich-content-paste.js?v=1";
import { installRichContentEnhancements, toggleRichEditorBlockFormat, installRichEditorHistory, installNonBreakingSpaceShortcut, recordRichEditorChange, resetRichEditorHistory, scaleRichEditorFontSize, saveRichEditorSelection, restoreRichEditorSelection, replaceRichEditorSelection, applyRichEditorInlineStyle } from "./rich-content-actions.js?v=26";
import { createCmsStudioApi } from "./cms-studio-api.js?v=2";
import { isCmsPublicationComplete, finalizeCmsPublication } from "./cms-studio-publication.js";
import { createUploadGuard } from "./cms-upload-guard.js";
import { installCmsQueueDrawer } from "./cms-studio-queue-drawer.js?v=2";
const COLLECTION_RICH_PREFIX=JA_RICH_PREFIX;
preloadAllLocalFonts();
const $=id=>document.getElementById(id);
installNonBreakingSpaceShortcut($("collectionForm"));
const collectionQueue=$("collectionSubmissions");
const collectionWorkspaceLayout=$("collectionsWorkspace")?.querySelector(".cms-workspace-layout");
// Keep the submissions queue inside the Collections workspace and hidden until that tab is opened.
if(collectionQueue&&collectionWorkspaceLayout)collectionWorkspaceLayout.append(collectionQueue);
const collectionQueueDrawer=installCmsQueueDrawer({drawerId:"collectionSubmissions",rootId:"collectionsWorkspace",triggerId:"collectionQueueOpen",closeId:"collectionQueueClose",listId:"collectionList",searchId:"collectionQueueSearch",statusId:"collectionQueueStatus",countId:"collectionQueueCount"});
function setCollectionQueueVisible(visible){if(!visible)collectionQueueDrawer.close();}

let role="contributor",entries=[],editingId=null,expectedUpdatedAt=null,saveDraftRequested=false,currentEmail="",featuredImageUrl="",thumbnailImageUrl="",collectionUploadPromise=null,collectionUploadGuard=createUploadGuard(),featuredPosition={x:50,y:50,zoom:1},activeMode="blog";
const labels={mantra:"Mantras",story:"Ancient Stories",scripture:"Scriptures",wisdom:"Traditional Wisdom",aarti:"Aarti",chalisa:"Chalisa",stotram:"Stotram",ashtakam:"Ashtakam","puja-vidhi":"Puja Vidhi",other:"Other"};
const esc=s=>String(s||"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const api=createCmsStudioApi({onUnauthorized:()=>window.jaHandleStudioSessionExpired?.()});
let collectionNoticeTimer=null;function notice(text,error=false){const el=$("collectionNotice");clearTimeout(collectionNoticeTimer);el.textContent=text;el.className="status show"+(error?" error":"");collectionNoticeTimer=setTimeout(()=>el.classList.remove("show"),error?4000:1000);}
function collectionRichNode(node){return serializeRichNode(node);}
function collectionRichBody(root){return serializeRichBody(root);}
function collectionEditorHtml(source,editor){return deserializeRichBody(source,editor);}

function collectionApplyEditorTools(){
 const editor=$("collectionBodyEditor"),family=$("collectionFontFamily"),color=$("collectionTextColor"),highlight=$("collectionHighlightColor");
 observeRichEditorFonts(editor);
 let familyBookmark=null,colorBookmark=null;
 family?.addEventListener("pointerdown",()=>{familyBookmark=saveRichEditorSelection(editor);});
 [color,highlight].forEach(control=>control?.addEventListener("pointerdown",()=>{colorBookmark=saveRichEditorSelection(editor);}));
 family?.addEventListener("change",()=>{
  const selectedFamily=family.value;
  const bookmark=familyBookmark;familyBookmark=null;
  const restored=bookmark?restoreRichEditorSelection(bookmark):false;
  if(restored){loadGoogleFont(selectedFamily);applyRichEditorInlineStyle(editor,"fontFamily",selectedFamily,syncCollectionEditor);}
 });
 const applyColor=(property,control)=>{
  const selectedColor=control.value;
  const bookmark=colorBookmark;colorBookmark=null;
  const restored=bookmark?restoreRichEditorSelection(bookmark):false;
  if(!restored)return;
  applyRichEditorInlineStyle(editor,property,selectedColor,syncCollectionEditor);
 };
 const bindPalette=(control,property)=>{
  const palette=control?.closest(".editor-color-palette");
  control?.addEventListener("click",event=>{event.preventDefault();event.stopPropagation();palette?.classList.toggle("is-open");});
  palette?.querySelectorAll("[data-color-value]").forEach(swatch=>{
   swatch.addEventListener("pointerdown",event=>event.preventDefault());
   swatch.addEventListener("click",event=>{
    event.preventDefault();event.stopPropagation();
    control.value=swatch.dataset.colorValue;
    palette.querySelectorAll("[data-color-value]").forEach(item=>item.classList.toggle("is-selected",item===swatch));
    const current=control.querySelector(".editor-color-current");
    if(current)current.style.backgroundColor=control.value;
    palette.classList.remove("is-open");
    applyColor(property,control);
   });
  });
 };
 bindPalette(color,"color");
 bindPalette(highlight,"backgroundColor");
}

function collectionEscapeHtml(value){return String(value||"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function collectionInlineHtml(value){return value.replace(/\*\*(.+?)\*\*/g,"<strong>$1</strong>").replace(/\*(.+?)\*/g,"<em>$1</em>").replace(/&lt;u&gt;(.*?)&lt;\/u&gt;/g,"<u>$1</u>").replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g,'<a href="$2" rel="noopener noreferrer">$1</a>');}
function collectionMarkdownToHtml(source){return renderMarkdownSource(source);}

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
function updateCollectionEditorCounts(){const {words,characters}=readableRichTextMetrics($("collectionBodyEditor"));$("collectionWordCount").textContent=words+" "+(words===1?"word":"words");$("collectionCharCount").textContent=characters.toLocaleString("en-IN")+" "+(characters===1?"character":"characters");}
function syncCollectionEditor(){$("collectionBody").value=collectionRichBody($("collectionBodyEditor"));updateCollectionEditorCounts();recordRichEditorChange($("collectionBodyEditor"));updateCollectionSeo();}
const collectionInternalLinking=initInternalLinkingAssistant({rootId:"collectionInternalLinking",editor:$("collectionBodyEditor"),getRecords:()=>entries,getCurrentId:()=>editingId,getType:()=>"collection",onChange:syncCollectionEditor});
function resetCollectionTypography(){const editor=$("collectionBodyEditor");editor.removeAttribute("style");editor.removeAttribute("lang");$("collectionFontFamily").value="Inter";}
function syncCollectionTypographyControls(){const editor=$("collectionBodyEditor"),family=(editor.style.fontFamily||"").replace(/[\u0022\u0027]/g,"").split(",")[0].trim(),select=$("collectionFontFamily");select.value=[...select.options].some(option=>option.value===family)?family:"Inter";}
resetCollectionTypography();
const collectionWhitespaceButton=$("toggleCollectionWhitespace");collectionWhitespaceButton?.addEventListener("mousedown",event=>event.preventDefault());collectionWhitespaceButton?.addEventListener("click",()=>{window.jaToggleWhitespaceMarks($("collectionBodyEditor"),collectionWhitespaceButton);syncCollectionEditor();});
["collectionFontSmaller","collectionFontLarger"].forEach(id=>$(id).addEventListener("mousedown",event=>event.preventDefault()));
$("collectionFontSmaller").addEventListener("click",()=>scaleRichEditorFontSize($("collectionBodyEditor"),-1,syncCollectionEditor));
$("collectionFontLarger").addEventListener("click",()=>scaleRichEditorFontSize($("collectionBodyEditor"),1,syncCollectionEditor));
$("collectionFontSmaller").title="Decrease saved content font size";$("collectionFontLarger").title="Increase saved content font size";$("collectionFontSmaller").setAttribute("aria-label","Decrease saved content font size");$("collectionFontLarger").setAttribute("aria-label","Increase saved content font size");
function collectionInsertTable(editor){const rows=Math.max(1,Math.min(12,Number(prompt("Number of rows (1–12):","3"))||0));if(!rows)return;const cols=Math.max(1,Math.min(8,Number(prompt("Number of columns (1–8):","3"))||0));if(!cols)return;const table=document.createElement("table"),body=document.createElement("tbody");for(let r=0;r<rows;r++){const tr=document.createElement("tr");for(let col=0;col<cols;col++){const cell=document.createElement(r===0?"th":"td");cell.append(document.createElement("br"));tr.append(cell);}body.append(tr);}table.append(body);replaceRichEditorSelection(editor,table);}
installRichContentEnhancements($("collectionBodyEditor"),syncCollectionEditor);
$("collectionBodyEditor").addEventListener("input",syncCollectionEditor);
$("collectionBodyEditor").addEventListener("paste",event=>{event.preventDefault();const clipboard=event.clipboardData,html=clipboard?.getData("text/html")||"",plain=clipboard?.getData("text/plain")||"";if(html){const holder=document.createElement("div");holder.innerHTML=normalizeRichPasteHtml(html);const safe=[...holder.childNodes].map(collectionRichNode).join("");document.execCommand("insertHTML",false,safe);}else document.execCommand("insertText",false,plain);syncCollectionEditor();});
document.execCommand("defaultParagraphSeparator",false,"p");$("collectionBodyEditor").addEventListener("keydown",event=>{
 if(event.key==="Enter"){event.preventDefault();document.execCommand(event.shiftKey?"insertLineBreak":"insertParagraph",false);syncCollectionEditor();return;}
 if(!(event.ctrlKey||event.metaKey))return;const key=event.key.toLowerCase();
 if(["b","i","u"].includes(key)){event.preventDefault();document.execCommand(({b:"bold",i:"italic",u:"underline"})[key],false);syncCollectionEditor();}
 else if(key==="k"){event.preventDefault();const selected=window.getSelection()?.toString()||"",url=prompt("Enter the link URL (https://…)");if(!url)return;if(!/^https?:\/\//i.test(url)){notice("Please enter a valid URL beginning with http:// or https://.",true);return;}if(selected)document.execCommand("createLink",false,url);else{const label=prompt("Enter the text to display for this link:",url);if(label)document.execCommand("insertHTML",false,'<a href="'+collectionEscapeHtml(url)+'" rel="noopener noreferrer">'+collectionEscapeHtml(label)+'</a>');}syncCollectionEditor();}
});
collectionApplyEditorTools();
document.querySelectorAll("[data-collection-command]").forEach(button=>{button.addEventListener("mousedown",event=>event.preventDefault());button.addEventListener("click",()=>{
 const editor=$("collectionBodyEditor");editor.focus();const command=button.dataset.collectionCommand;
 if(command==="formatBlock")toggleRichEditorBlockFormat(editor,button.dataset.value||"P");
 else if(command==="createLink"){const url=prompt("Enter the link URL (https://…)");if(url&&/^https?:\/\//i.test(url))document.execCommand("createLink",false,url);}
 else if(command==="insertTable")collectionInsertTable(editor);
 else document.execCommand(command,false,button.dataset.value||null);
 syncCollectionEditor();
});});
installRichEditorHistory($("collectionBodyEditor"),()=>{syncCollectionEditor();syncCollectionTypographyControls();});
$("collectionPreviewBtn").addEventListener("click",()=>{syncCollectionEditor();$("collectionPreview").innerHTML="<h1>"+collectionEscapeHtml($("collectionTitle").value)+"</h1>"+collectionMarkdownToHtml($("collectionBody").value);$("collectionPreview").classList.add("show");});
updateCollectionEditorCounts();updateCollectionSeo();


function structuredFromForm(){return {source:$("collectionSource").value,tradition:$("collectionTradition").value,sanskrit:$("collectionSanskrit").value,transliteration:$("collectionTransliteration").value,translation:$("collectionTranslation").value,word_meaning:$("collectionWordMeaning").value,characters:$("collectionCharacters").value,lesson:$("collectionLesson").value||$("collectionLessonWisdom").value,scripture:$("collectionScripture").value,chapter:$("collectionChapter").value,verse:$("collectionVerse").value,image_prompt:$("collectionImagePrompt").value};}

function collectionSeoReadableContent(){
 const editor=$("collectionBodyEditor"),data=structuredFromForm(),bodyText=String(editor?.innerText||editor?.textContent||$("collectionBody").value.replace(/^JA-RICH-1:/,"").replace(/<[^>]*>/g," "));
 return [bodyText,$("collectionSummary").value,data.sanskrit,data.transliteration,data.translation,data.word_meaning,data.lesson,data.source,data.tradition,data.scripture,data.chapter,data.verse,data.characters].filter(Boolean).join(" ").replace(/\s+/g," ").trim();
}
function updateCollectionSeo(){
 const title=$("collectionTitle").value.trim(),slug=$("collectionSlug").value.trim(),seoTitle=$("collectionSeoTitle").value.trim(),meta=$("collectionSeoDescription").value.trim(),summary=$("collectionSummary").value.trim(),keywords=$("collectionSeoKeywords").value.trim(),readableText=collectionSeoReadableContent(),data=structuredFromForm(),editor=$("collectionBodyEditor"),imageAlt=$("collectionImageAlt").value.trim();
 updateCmsSeoCharacterCounts({title:$("collectionSeoTitle").value,description:$("collectionSeoDescription").value,titleCountElement:$("collectionSeoTitleCount"),descriptionCountElement:$("collectionSeoDescriptionCount")});
 updateCmsSocialPreview({title:seoTitle||title||"Your collection title",description:meta||summary||"Your collection description will appear here.",imageUrl:featuredImageUrl,imageAlt:imageAlt||title,titleElement:$("collectionSocialPreviewTitle"),descriptionElement:$("collectionSocialPreviewDescription"),imageElement:$("collectionSocialPreviewImage")});
 const previewImage=$("collectionImagePreview");if(previewImage)previewImage.alt=imageAlt||title||"Collection image preview";
 const explanatoryText=[summary,editor?.innerText||"",data.transliteration,data.translation,data.word_meaning,data.lesson].filter(Boolean).join(" ").replace(/\s+/g," ").trim();
 const hasH2=!!editor?.querySelector("h2")||!!(data.sanskrit||data.source||data.tradition||data.scripture||data.chapter||data.verse||data.characters||data.lesson||data.transliteration||data.translation||data.word_meaning);
 const hasH3=!!editor?.querySelector("h3");
 const hasInternalLink=!!editor?.querySelector('a[href^="/"],a[href^="https://jupiterastro.in"],a[href^="https://www.jupiterastro.in"]')||/\[[^\]]+\]\((?:\/|https?:\/\/(?:www\.)?jupiterastro\.in)/i.test($("collectionBody").value);
 const primary=(keywords.split(",")[0]||"").trim().toLocaleLowerCase();
 const containsPrimaryKeyword=!!primary&&(title+" "+summary+" "+readableText).toLocaleLowerCase().includes(primary);
 const groups=[
  {id:"collectionSeoSearchChecklist",items:[
   {ok:!!title,text:"Collection entry has a descriptive title"},
   {ok:seoTitle.length>=30&&seoTitle.length<=60,text:"SEO title is approximately 30–60 characters ("+seoTitle.length+")"},
   {ok:(meta||summary).length>=120&&(meta||summary).length<=160,text:"Meta description or introduction is approximately 120–160 characters ("+(meta||summary).length+")"},
   {ok:!!slug&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug),text:"URL slug is lowercase with hyphen-separated words"},
   {ok:containsPrimaryKeyword,text:"Primary keyword appears naturally in the title or content (add a keyword to assess)"},
   {ok:!!summary,text:"Short introduction is provided for collection cards and search snippets"}
  ]},
  {id:"collectionSeoContentChecklist",items:[
   {ok:!!title,text:"Page H1 is provided by the collection title"},
   {ok:hasH2,text:"Section heading is provided by the body or structured collection fields"},
   {ok:true,text:hasH3?"Entry body includes an H3 subsection heading":"H3 subsection heading is optional"},
   {ok:explanatoryText.length>=120,text:"Entry includes explanatory content ("+explanatoryText.length+" readable characters; Sanskrit source text is not counted alone)"},
   {ok:hasInternalLink,text:"Relevant internal JupiterAstro link is included"},
   {ok:explanatoryText.length>=350,text:"Entry provides additional context, meaning or interpretation"}
  ]},
  {id:"collectionSeoImageChecklist",items:[
   {ok:!!featuredImageUrl,text:"Relevant featured image is attached"},
   {ok:!!imageAlt,text:"Featured image has descriptive ALT text"}
  ]}
 ];
 for(const group of groups){const list=$(group.id);if(list)list.innerHTML=renderCmsSeoChecklistItems(group.items);}
}

function setTypeFields(){const type=$("collectionType").value;document.querySelectorAll(".collection-meta-field").forEach(el=>{el.classList.toggle("hidden",!el.dataset.types.split(" ").includes(type));});}
let collectionPreviewObjectUrl="";
function setCollectionPreviewSource(url){const image=$("collectionImagePreview");if(collectionPreviewObjectUrl){URL.revokeObjectURL(collectionPreviewObjectUrl);collectionPreviewObjectUrl="";}image.src=url||"";}
function syncImagePosition(){}
function setImage(url,thumbnail=""){featuredImageUrl=url||"";thumbnailImageUrl=thumbnail||"";setCollectionPreviewSource(featuredImageUrl);$("collectionImagePreview").classList.toggle("hidden",!featuredImageUrl);$("collectionImageStatus").textContent=featuredImageUrl?"Featured image selected from the shared media library.":"No image selected.";syncImagePosition();updateCollectionImagePreview();updateCollectionSeo();}
function invalidateCollectionImageUpload(){collectionUploadGuard.invalidate();collectionUploadPromise=null;}
function clearForm(){
 collectionInternalLinking?.scan?.();invalidateCollectionImageUpload();editingId=null;expectedUpdatedAt=null;saveDraftRequested=false;$("collectionRevisionBtn").disabled=true;$("collectionRevisionHistory").classList.remove("show");featuredPosition={x:50,y:50,zoom:1};$("collectionForm").reset();syncImagePosition();$("collectionType").value="mantra";$("collectionImageFile").value="";$("collectionEditImage").disabled=true;$("collectionRemoveImage").disabled=true;$("collectionImageAlt").value="";$("collectionImagePrompt").value="";updateCollectionImagePreview();$("collectionSeoTitle").value="";$("collectionSeoDescription").value="";$("collectionSeoKeywords").value="";$("collectionBody").value="";resetCollectionTypography();$("collectionBodyEditor").innerHTML="";resetRichEditorHistory($("collectionBodyEditor"));syncCollectionTypographyControls();updateCollectionEditorCounts();$("collectionPreview").classList.remove("show");setImage("");setTypeFields();$("collectionStatus").value="pending";$("collectionFormTitle").textContent="Create a collection entry";$("collectionSave").textContent=role==="editor"?"Publish entry":"Submit for approval";$("collectionNew").classList.add("hidden");$("collectionDelete").classList.add("hidden");$("collectionEditorControls").classList.toggle("hidden",role!=="editor");$("collectionNotice").classList.remove("show");$("collectionMediaGrid").classList.add("hidden");$("collectionImageFile").value="";collectionInternalLinking.scan();
}
const COLLECTION_RECOVERY_KEY="ja_collection_cms_recovery_v1";let collectionRecoveryTimer=null;
function clearCollectionRecovery(){clearTimeout(collectionRecoveryTimer);collectionRecoveryTimer=null;try{localStorage.removeItem(COLLECTION_RECOVERY_KEY);}catch{}}
function scheduleCollectionRecovery(){clearTimeout(collectionRecoveryTimer);collectionRecoveryTimer=setTimeout(()=>{try{syncCollectionEditor();const data={email:currentEmail,updatedAt:new Date().toISOString(),editingId,expectedUpdatedAt,featuredImageUrl,thumbnailImageUrl,featuredPosition,imageAlt:$("collectionImageAlt").value,imagePrompt:$("collectionImagePrompt").value,status:$("collectionStatus").value,title:$("collectionTitle").value,slug:$("collectionSlug").value,type:$("collectionType").value,author:$("collectionAuthor").value,summary:$("collectionSummary").value,body:$("collectionBody").value,source:$("collectionSource").value,tradition:$("collectionTradition").value,sanskrit:$("collectionSanskrit").value,transliteration:$("collectionTransliteration").value,translation:$("collectionTranslation").value,wordMeaning:$("collectionWordMeaning").value,characters:$("collectionCharacters").value,lesson:$("collectionLesson").value,scripture:$("collectionScripture").value,chapter:$("collectionChapter").value,verse:$("collectionVerse").value,imagePrompt:$("collectionImagePrompt").value,seoTitle:$("collectionSeoTitle").value,seoDescription:$("collectionSeoDescription").value,seoKeywords:$("collectionSeoKeywords").value};localStorage.setItem(COLLECTION_RECOVERY_KEY,JSON.stringify(data));}catch{}},700);}
async function restoreCollectionRecovery(){
 try{
  const d=JSON.parse(localStorage.getItem(COLLECTION_RECOVERY_KEY)||"null");if(!d||d.email!==currentEmail){notice("No local data recovered.");return;}
  if(d.editingId){
   const id=Number(d.editingId);
   if(!Number.isSafeInteger(id)||!entries.some(entry=>Number(entry.id)===id)){notice("The collection entry being edited is no longer available. The recovered draft was not converted into a new entry.",true);return;}
   const loaded=await loadEntry(id);if(!loaded||Number(editingId)!==id)throw new Error("The original collection entry could not be loaded. Recovery was stopped to protect the saved record.");
   if(!d.expectedUpdatedAt||expectedUpdatedAt!==d.expectedUpdatedAt){notice("The collection changed after these local edits were saved. The recovered text is retained locally, but saving is blocked until you reload and reconcile the latest record.",true);return;}
   expectedUpdatedAt=d.expectedUpdatedAt;
  }else clearForm();
  const values={collectionTitle:d.title,collectionSlug:d.slug,collectionType:d.type,collectionAuthor:d.author,collectionSummary:d.summary,collectionBody:d.body,collectionSource:d.source,collectionTradition:d.tradition,collectionSanskrit:d.sanskrit,collectionTransliteration:d.transliteration,collectionTranslation:d.translation,collectionWordMeaning:d.wordMeaning,collectionCharacters:d.characters,collectionLesson:d.lesson,collectionScripture:d.scripture,collectionChapter:d.chapter,collectionVerse:d.verse,collectionImagePrompt:d.imagePrompt,collectionSeoTitle:d.seoTitle,collectionSeoDescription:d.seoDescription,collectionSeoKeywords:d.seoKeywords};
  for(const [id,value] of Object.entries(values))if(value!==undefined)$(id).value=value||"";
  featuredImageUrl=d.featuredImageUrl??featuredImageUrl;thumbnailImageUrl=d.thumbnailImageUrl??thumbnailImageUrl;featuredPosition=d.featuredPosition||featuredPosition;setImage(featuredImageUrl,thumbnailImageUrl);
  $("collectionImageAlt").value=d.imageAlt||"";$("collectionImagePrompt").value=d.imagePrompt||"";$("collectionStatus").value=d.status||$("collectionStatus").value;
  resetCollectionTypography();$("collectionBodyEditor").innerHTML=(d.body||"").startsWith(COLLECTION_RICH_PREFIX)?collectionEditorHtml(d.body.slice(COLLECTION_RICH_PREFIX.length),$("collectionBodyEditor")):collectionMarkdownToHtml(d.body||"");
  syncCollectionTypographyControls();resetRichEditorHistory($("collectionBodyEditor"));updateCollectionEditorCounts();setTypeFields();$("collectionEditImage").disabled=!featuredImageUrl;$("collectionRemoveImage").disabled=!featuredImageUrl;updateCollectionImagePreview();updateCollectionSeo();
  notice(d.editingId?"Locally recovered collection changes restored.":"Locally recovered collection draft restored.");
 }catch(error){notice("Could not restore the local collection draft: "+error.message,true);}
}
function counts(){const count=id=>entries.filter(x=>x.status===id).length;$("collectionCountAll").textContent=entries.length;$("collectionCountPending").textContent=count("pending");$("collectionCountPublished").textContent=count("published");$("collectionCountRejected").textContent=count("rejected");}
function renderList(){
 counts();const list=$("collectionList");
 if(!entries.length){list.innerHTML='<div class="empty">No collection entries yet. Create your first entry.</div>';return;}
 list.innerHTML=entries.map(e=>'<div class="item"><div class="itemtop"><h3>'+esc(e.title)+'</h3><span class="tag '+esc(e.status)+'">'+esc(e.status)+'</span>'+(e.created_by_email==="samples@jupiterastro.in"?' <span class="tag">Sample</span>':"")+'</div><small class="collection-entry-meta">'+esc(labels[e.collection_type]||"Traditional Wisdom")+' · '+esc(e.updated_at?.slice(0,10)||"")+'</small>'+(role==="editor"?'<button type="button" data-collection-edit="'+e.id+'">Review / Edit</button>':(["pending","draft"].includes(e.status)?'<button type="button" data-collection-edit="'+e.id+'">Edit submission</button>':'<small>Submitted for editorial review</small>'))+(e.status==="published"&&role==="editor"?' <a href="/collections/'+encodeURIComponent(e.slug)+'.html" target="_blank" rel="noopener">View</a>':"")+'</div>').join("");
 list.querySelectorAll("[data-collection-edit]").forEach(b=>b.addEventListener("click",async()=>{b.disabled=true;try{await loadEntry(Number(b.dataset.collectionEdit));}catch(error){notice("Could not load this collection entry: "+error.message,true);}finally{b.disabled=false;}}));
}
async function loadEntries(){const data=await api("/api/cms/collections");role=data.role;currentEmail=data.email||"";entries=data.entries||[];$("collectionListTitle").textContent=role==="editor"?"Editorial queue & collections":"My collection submissions";$("collectionEditorControls").classList.toggle("hidden",role!=="editor");$("collectionBrowseMedia").classList.toggle("hidden",role!=="editor");renderList();}
async function loadEntry(id){
 const metadata=entries.find(x=>Number(x.id)===Number(id));if(!metadata)throw new Error("Collection entry is no longer present in the editorial queue.");
 const owner=String(metadata.created_by_email||"").toLowerCase()===String(currentEmail||"").toLowerCase();
 if(role!=="editor"&&(!owner||!["pending","draft"].includes(metadata.status))){notice("You can edit only your own pending submissions or drafts.",true);return false;}
 const dataResponse=await api("/api/cms/collections/"+encodeURIComponent(id));
 const e=dataResponse.entry;
 if(!e||Number(e.id)!==Number(id))throw new Error("The requested collection entry could not be verified.");
 const loadedOwner=String(e.created_by_email||"").toLowerCase()===String(currentEmail||"").toLowerCase();
 if(role!=="editor"&&(!loadedOwner||!["pending","draft"].includes(e.status))){notice("You can edit only your own pending submissions or drafts.",true);return false;}
 invalidateCollectionImageUpload();$("collectionImageFile").value="";
 let data={};try{data=JSON.parse(e.structured_data||"{}")}catch{}
 editingId=Number(e.id);expectedUpdatedAt=e.updated_at||null;resetCollectionTypography();$("collectionRevisionBtn").disabled=false;$("collectionTitle").value=e.title||"";$("collectionSlug").value=e.slug||"";$("collectionType").value=e.collection_type||"wisdom";$("collectionAuthor").value=e.author||"";$("collectionSummary").value=e.summary||"";$("collectionBody").value=e.body||"";$("collectionBodyEditor").innerHTML=(e.body||"").startsWith(COLLECTION_RICH_PREFIX)?collectionEditorHtml(e.body.slice(COLLECTION_RICH_PREFIX.length),$("collectionBodyEditor")):collectionMarkdownToHtml(e.body||"");syncCollectionTypographyControls();resetRichEditorHistory($("collectionBodyEditor"));updateCollectionEditorCounts();$("collectionPreview").classList.remove("show");
 $("collectionSource").value=data.source||"";$("collectionTradition").value=data.tradition||"";$("collectionSanskrit").value=data.sanskrit||"";$("collectionTransliteration").value=data.transliteration||"";$("collectionTranslation").value=data.translation||"";$("collectionWordMeaning").value=data.word_meaning||"";$("collectionCharacters").value=data.characters||"";$("collectionLesson").value=data.lesson||"";$("collectionScripture").value=data.scripture||"";$("collectionChapter").value=data.chapter||"";$("collectionVerse").value=data.verse||"";$("collectionLessonWisdom").value=data.lesson||"";
 featuredPosition=(()=>{try{return JSON.parse(e.featured_image_position||'{"x":50,"y":50,"zoom":1}')}catch{return {x:50,y:50,zoom:1}}})();setImage(e.featured_image_url||"",e.thumbnail_image_url||"");$("collectionEditImage").disabled=!e.featured_image_url;$("collectionRemoveImage").disabled=!e.featured_image_url;updateCollectionImagePreview();$("collectionImageAlt").value=e.image_alt||"";$("collectionImagePrompt").value=data.image_prompt||"";$("collectionSeoTitle").value=e.seo_title||"";$("collectionSeoDescription").value=e.seo_description||"";$("collectionSeoKeywords").value=e.seo_keywords||"";$("collectionStatus").value=e.status||"pending";setTypeFields();
 updateCollectionSeo();$("collectionFormTitle").textContent="Review and edit collection entry";$("collectionSave").textContent=role==="editor"?"Save collection entry":"Update submission";$("collectionNew").classList.remove("hidden");$("collectionDelete").classList.toggle("hidden",role!=="editor");$("collectionEditorControls").classList.toggle("hidden",role!=="editor");collectionInternalLinking.scan();window.scrollTo({top:0,behavior:"smooth"});return true;
}
async function uploadImage(){
 if(collectionUploadPromise)return collectionUploadPromise;const file=$("collectionImageFile").files?.[0];if(!file)return featuredImageUrl;const upload=collectionUploadGuard.begin(),uploadToken=upload.token,controller=upload.controller;
 const task=(async()=>{try{
  $("collectionImageStatus").style.color="#15803d";$("collectionImageStatus").textContent="Optimizing image and thumbnail…";
  const {featuredBlob,thumbnailBlob,featuredName}=await processCmsImage(file);
  if(!collectionUploadGuard.isCurrent(uploadToken))return featuredImageUrl;
  const form=new FormData();form.append("featured",featuredBlob,featuredName);form.append("thumbnail",thumbnailBlob,"thumbnail.webp");
  $("collectionImageStatus").textContent="Uploading optimized image and thumbnail…";
  const result=await api("/api/cms/images",{method:"POST",body:form,signal:controller.signal});if(!collectionUploadGuard.isCurrent(uploadToken))return featuredImageUrl;featuredImageUrl=result.featuredImageUrl;thumbnailImageUrl=result.thumbnailImageUrl||"";featuredPosition={x:50,y:50,zoom:1};
  $("collectionImageFile").value="";setCollectionPreviewSource(featuredImageUrl);$("collectionImagePreview").classList.remove("hidden");$("collectionEditImage").disabled=false;$("collectionRemoveImage").disabled=false;
  $("collectionImageStatus").textContent="";showCmsToast("✓ Image uploaded successfully.");syncImagePosition();updateCollectionImagePreview();updateCollectionSeo();return featuredImageUrl;
 }catch(error){if(!collectionUploadGuard.isCurrent(uploadToken))return featuredImageUrl;$("collectionImageStatus").textContent="Upload failed: "+error.message;$("collectionImageStatus").style.color="#b42318";throw error;}})();
 const wrapped=task.finally(()=>{if(collectionUploadGuard.isCurrent(uploadToken))collectionUploadGuard.finish(uploadToken);if(collectionUploadPromise===wrapped)collectionUploadPromise=null;});collectionUploadPromise=wrapped;return wrapped;
}
async function browseMedia(){
 const grid=$("collectionMediaGrid");grid.classList.remove("hidden");
 try{
  const data=await api("/api/cms/images"),images=data.images||[];
  if(!images.length){grid.innerHTML='<p class="hint">No images available in the shared library.</p>';return;}
  grid.innerHTML=images.map((im,i)=>'<article class="cms-image-library-card"><img class="cms-media-thumb" src="'+esc(im.thumbnailImageUrl||im.featuredImageUrl)+'" alt=""><button type="button" data-collection-image="'+i+'" class="btn secondary cms-image-library-action">Use this image</button>'+(im.thumbnailImageUrl?'<p class="cms-media-ready">Thumbnail ready</p>':'<button type="button" data-collection-thumbnail="'+i+'" class="btn secondary cms-image-library-action">Generate thumbnail</button>')+'<button type="button" data-collection-delete="'+i+'" class="btn secondary cms-image-library-action cms-media-delete">Delete from library</button></article>').join("");
  grid.querySelectorAll("[data-collection-image]").forEach(b=>b.addEventListener("click",()=>{const im=images[Number(b.dataset.collectionImage)];featuredPosition={x:50,y:50,zoom:1};$("collectionImageFile").value="";setImage(im.featuredImageUrl,im.thumbnailImageUrl||"");grid.classList.add("hidden");updateCollectionImagePreview();$("collectionEditImage").disabled=false;$("collectionRemoveImage").disabled=false;}));
  grid.querySelectorAll("[data-collection-thumbnail]").forEach(b=>b.addEventListener("click",async()=>{const im=images[Number(b.dataset.collectionThumbnail)];if(!im)return;b.disabled=true;b.textContent="Generating…";try{const source=await fetch(im.featuredImageUrl,{credentials:"same-origin",cache:"no-store"});if(!source.ok)throw new Error("Could not load the original image.");const bitmap=await createImageBitmap(await source.blob());let thumbnail;try{thumbnail=await createCmsThumbnail(bitmap);}finally{bitmap.close?.();}const form=new FormData();form.append("featuredImageUrl",im.featuredImageUrl);form.append("thumbnail",thumbnail,"thumbnail.webp");const response=await fetch("/api/cms/images/thumbnail",{method:"POST",body:form,credentials:"same-origin",cache:"no-store"}),result=await response.json().catch(()=>({}));if(!response.ok)throw new Error(result.error||"Thumbnail generation failed.");await browseMedia();}catch(error){notice(error.message,true);b.disabled=false;b.textContent="Generate thumbnail";}}));
  grid.querySelectorAll("[data-collection-delete]").forEach(b=>b.addEventListener("click",async()=>{const im=images[Number(b.dataset.collectionDelete)];if(!im||!confirm("Delete this image from the shared media library? Images used by any blog or collection cannot be deleted."))return;b.disabled=true;try{await api("/api/cms/images",{method:"DELETE",body:JSON.stringify({featuredImageUrl:im.featuredImageUrl})});await browseMedia();}catch(error){notice(error.message,true);b.disabled=false;}}));
 }catch(error){grid.innerHTML='<p class="hint">'+esc(error.message)+'</p>';}
}
$("collectionModeTab").addEventListener("click",async()=>{
 activeMode="collection";setCollectionQueueVisible(true);$("blogModeTab").classList.remove("active");$("blogModeTab").setAttribute("aria-selected","false");$("collectionModeTab").classList.add("active");$("collectionModeTab").setAttribute("aria-selected","true");$("blogWorkspace").hidden=true;$("blogWorkspace").classList.add("hidden");$("collectionsWorkspace").hidden=false;$("collectionsWorkspace").classList.remove("hidden");
 try{await loadEntries();if(!editingId){clearForm();requestAnimationFrame(()=>setTimeout(async()=>{if(document.visibilityState==="visible"&&activeMode==="collection")await restoreCollectionRecovery();},250));}}catch(error){notice(error.message,true);}
});
$("blogModeTab").addEventListener("click",()=>{activeMode="blog";setCollectionQueueVisible(false);$("collectionModeTab").classList.remove("active");$("collectionModeTab").setAttribute("aria-selected","false");$("blogModeTab").classList.add("active");$("blogModeTab").setAttribute("aria-selected","true");$("collectionsWorkspace").hidden=true;$("collectionsWorkspace").classList.add("hidden");$("blogWorkspace").hidden=false;$("blogWorkspace").classList.remove("hidden");});
$("collectionType").addEventListener("change",setTypeFields);
// Shared media workflow: same content-addressed library and crop-position model as Blog Studio.
let collectionCropBitmap=null,collectionCropScale=1,collectionCropX=0,collectionCropY=0,collectionCropDragging=false,collectionCropLastX=0,collectionCropLastY=0,collectionCropCtx=null,collectionCropScrollY=0;
const COLLECTION_CROP_W=1230,COLLECTION_CROP_H=300;
function collectionCropBase(){return Math.max(COLLECTION_CROP_W/collectionCropBitmap.width,COLLECTION_CROP_H/collectionCropBitmap.height)*collectionCropScale;}
function collectionCropDraw(){if(!collectionCropBitmap||!collectionCropCtx)return;const scale=collectionCropBase(),w=collectionCropBitmap.width*scale,h=collectionCropBitmap.height*scale;collectionCropX=Math.min(0,Math.max(COLLECTION_CROP_W-w,collectionCropX));collectionCropY=Math.min(0,Math.max(COLLECTION_CROP_H-h,collectionCropY));const canvas=$("collectionCropCanvas");collectionCropCtx.clearRect(0,0,COLLECTION_CROP_W,COLLECTION_CROP_H);collectionCropCtx.fillStyle="#211a15";collectionCropCtx.fillRect(0,0,COLLECTION_CROP_W,COLLECTION_CROP_H);collectionCropCtx.drawImage(collectionCropBitmap,collectionCropX,collectionCropY,w,h);}
function updateCollectionImagePreview(){const stage=$("collectionImageStage"),preview=$("collectionImageDisplayPreview"),hasImage=!!(featuredImageUrl||$("collectionImageFile").files?.[0]);preview?.classList.toggle("hidden",!hasImage);if(!hasImage){stage.replaceChildren();return;}const img=document.createElement("img");img.src=$("collectionImagePreview").src||featuredImageUrl;img.alt="";img.style.width="100%";img.style.aspectRatio="4.1 / 1";img.style.objectFit="cover";img.style.objectPosition=featuredPosition.x+"% "+featuredPosition.y+"%";img.style.transform="scale("+featuredPosition.zoom+")";img.style.transformOrigin=featuredPosition.x+"% "+featuredPosition.y+"%";stage.replaceChildren(img);}
function collectionCropOpen(bitmap){if(collectionCropBitmap)collectionCropBitmap.close?.();collectionCropBitmap=bitmap;const canvas=$("collectionCropCanvas");canvas.width=COLLECTION_CROP_W;canvas.height=COLLECTION_CROP_H;collectionCropCtx=canvas.getContext("2d");const scale=Math.max(COLLECTION_CROP_W/bitmap.width,COLLECTION_CROP_H/bitmap.height),saved=featuredPosition;collectionCropScale=Math.max(1,Math.min(3,Number(saved.zoom)||1));const finalScale=scale*collectionCropScale;collectionCropX=(COLLECTION_CROP_W-bitmap.width*finalScale)*(Number(saved.x??50)/100);collectionCropY=(COLLECTION_CROP_H-bitmap.height*finalScale)*(Number(saved.y??50)/100);$("collectionCropZoom").value=String(collectionCropScale);collectionCropDraw();collectionCropScrollY=window.scrollY;document.body.dataset.collectionCropOverflow=document.body.style.overflow;document.body.style.overflow="hidden";$("collectionCropModal").classList.remove("hidden");requestAnimationFrame(()=>$("collectionCropStage").focus({preventScroll:true}));}
function collectionCropClose(){ $("collectionCropModal").classList.add("hidden");document.body.style.overflow=document.body.dataset.collectionCropOverflow||"";delete document.body.dataset.collectionCropOverflow;window.scrollTo({top:collectionCropScrollY,behavior:"instant"});if(collectionCropBitmap)collectionCropBitmap.close?.();collectionCropBitmap=null;collectionCropDragging=false;}
async function collectionOpenPositioner(){try{const file=$("collectionImageFile").files?.[0];if(file){collectionCropOpen(await createImageBitmap(file));return;}if(!featuredImageUrl)return;const response=await fetch(featuredImageUrl,{credentials:"same-origin",cache:"no-store"});if(!response.ok)throw new Error("Could not load the shared image.");const blob=await response.blob();collectionCropOpen(await createImageBitmap(blob));}catch(error){notice(error.message,true);}}
async function collectionApplyCrop(){if(!collectionCropBitmap)return;const button=$("collectionCropApply");button.disabled=true;try{const scale=collectionCropBase(),w=collectionCropBitmap.width*scale,h=collectionCropBitmap.height*scale;featuredPosition={x:Math.max(0,Math.min(100,collectionCropX/(COLLECTION_CROP_W-w||1)*100)),y:Math.max(0,Math.min(100,collectionCropY/(COLLECTION_CROP_H-h||1)*100)),zoom:collectionCropScale};$("collectionImageStatus").textContent="✓ Image positioning updated.";$("collectionImageStatus").style.color="#15803d";$("collectionEditImage").disabled=false;$("collectionRemoveImage").disabled=false;syncImagePosition();updateCollectionImagePreview();collectionCropClose();}catch(error){notice(error.message,true);$("collectionImageStatus").textContent=error.message;}finally{button.disabled=false;}}
$("collectionImageFile").addEventListener("change",()=>{const file=$("collectionImageFile").files?.[0];if(!file)return;if(!/^image\/(jpeg|png|webp|avif)$/.test(file.type)){notice("Use a JPEG, PNG, WebP or AVIF image.",true);$("collectionImageFile").value="";return;}if(file.size>25*1024*1024){notice("Original image exceeds the 25 MB processing limit.",true);$("collectionImageFile").value="";return;}featuredPosition={x:50,y:50,zoom:1};invalidateCollectionImageUpload();const url=URL.createObjectURL(file);if(collectionPreviewObjectUrl)URL.revokeObjectURL(collectionPreviewObjectUrl);collectionPreviewObjectUrl=url;$("collectionImagePreview").src=url;$("collectionImagePreview").classList.remove("hidden");updateCollectionImagePreview();uploadImage().catch(error=>notice(error.message,true));});
$("collectionEditImage").addEventListener("click",collectionOpenPositioner);$("collectionRemoveImage").addEventListener("click",()=>{invalidateCollectionImageUpload();featuredImageUrl="";thumbnailImageUrl="";featuredPosition={x:50,y:50,zoom:1};$("collectionImageFile").value="";setCollectionPreviewSource("");$("collectionImagePreview").classList.add("hidden");$("collectionEditImage").disabled=true;$("collectionRemoveImage").disabled=true;$("collectionImageStatus").textContent="Image removed from this collection entry. Save to apply.";$("collectionImageStatus").style.color="";updateCollectionImagePreview();syncImagePosition();updateCollectionSeo();});
$("collectionCropZoom").addEventListener("input",()=>{if(!collectionCropBitmap)return;const next=Number($("collectionCropZoom").value),ratio=next/collectionCropScale,cx=COLLECTION_CROP_W/2,cy=COLLECTION_CROP_H/2;collectionCropScale=next;collectionCropX=cx-(cx-collectionCropX)*ratio;collectionCropY=cy-(cy-collectionCropY)*ratio;collectionCropDraw();});
$("collectionCropReset").addEventListener("click",()=>{if(!collectionCropBitmap)return;collectionCropScale=1;$("collectionCropZoom").value="1";const s=Math.max(COLLECTION_CROP_W/collectionCropBitmap.width,COLLECTION_CROP_H/collectionCropBitmap.height);collectionCropX=(COLLECTION_CROP_W-collectionCropBitmap.width*s)/2;collectionCropY=(COLLECTION_CROP_H-collectionCropBitmap.height*s)/2;collectionCropDraw();});
$("collectionCropClose").addEventListener("click",collectionCropClose);$("collectionCropCancel").addEventListener("click",collectionCropClose);$("collectionCropApply").addEventListener("click",collectionApplyCrop);
$("collectionCropStage").addEventListener("pointerdown",e=>{if(!collectionCropBitmap||e.button!==undefined&&e.button!==0)return;e.preventDefault();collectionCropDragging=true;collectionCropLastX=e.clientX;collectionCropLastY=e.clientY;$("collectionCropStage").classList.add("is-dragging");});
window.addEventListener("pointermove",e=>{if(!collectionCropDragging||!collectionCropBitmap)return;const r=$("collectionCropCanvas").getBoundingClientRect();collectionCropX+=(e.clientX-collectionCropLastX)*COLLECTION_CROP_W/r.width;collectionCropY+=(e.clientY-collectionCropLastY)*COLLECTION_CROP_H/r.height;collectionCropLastX=e.clientX;collectionCropLastY=e.clientY;collectionCropDraw();});
window.addEventListener("pointerup",()=>{collectionCropDragging=false;$("collectionCropStage").classList.remove("is-dragging");});
$("collectionCropModal").addEventListener("keydown",e=>{if(e.key==="Escape"){e.preventDefault();collectionCropClose();}});


$("collectionBrowseMedia").addEventListener("click",browseMedia);
$("collectionSaveDraft").addEventListener("click",()=>{saveDraftRequested=true;$("collectionForm").requestSubmit();});
$("collectionRevisionBtn").addEventListener("click",async()=>{if(!editingId)return;const panel=$("collectionRevisionHistory");panel.classList.add("show");try{const data=await api("/api/cms/collections/"+editingId+"/revisions"),rows=data.revisions||[];panel.innerHTML=rows.length?rows.map((r,i)=>'<div class="cms-revision-row"><strong>Version '+(rows.length-i)+'</strong> · '+esc(r.created_at)+' · '+esc(r.actor_email)+'<p>'+esc(r.title)+'</p><button type="button" data-restore-collection-revision="'+r.id+'">Restore text version</button></div>').join(""):"No previous text revisions.";panel.innerHTML+='<h3>Editorial activity</h3>'+((data.audit||[]).map(a=>'<p>'+esc(a.created_at)+' · '+esc(a.actor_email)+' · '+esc(a.action)+' · '+esc(a.summary||"")+"</p>").join("")||"<p>No editorial activity recorded.</p>");panel.querySelectorAll("[data-restore-collection-revision]").forEach(button=>button.addEventListener("click",()=>{const r=rows.find(x=>x.id===Number(button.dataset.restoreCollectionRevision));if(!r||!confirm("Restore this text version? The current image and crop settings will remain unchanged."))return;$("collectionTitle").value=r.title;$("collectionSummary").value=r.summary;$("collectionBody").value=r.body;$("collectionBodyEditor").innerHTML=(r.body||"").startsWith(COLLECTION_RICH_PREFIX)?collectionEditorHtml(r.body.slice(COLLECTION_RICH_PREFIX.length),$("collectionBodyEditor")):collectionMarkdownToHtml(r.body||"");$("collectionAuthor").value=r.author;const d=JSON.parse(r.structured_data||"{}");$("collectionSource").value=d.source||"";$("collectionTradition").value=d.tradition||"";$("collectionSanskrit").value=d.sanskrit||"";$("collectionTransliteration").value=d.transliteration||"";$("collectionTranslation").value=d.translation||"";$("collectionWordMeaning").value=d.word_meaning||"";$("collectionCharacters").value=d.characters||"";$("collectionLesson").value=d.lesson||"";$("collectionScripture").value=d.scripture||"";$("collectionChapter").value=d.chapter||"";$("collectionVerse").value=d.verse||"";$("collectionLessonWisdom").value=d.lesson||"";$("collectionImagePrompt").value=d.image_prompt||"";$("collectionSeoTitle").value=r.seo_title||"";$("collectionSeoDescription").value=r.seo_description||"";$("collectionSeoKeywords").value=r.seo_keywords||"";syncCollectionEditor();notice("Previous text restored in the editor. Save to apply it.");}));}catch(error){panel.textContent=error.message;}});
$("collectionForm").addEventListener("input",()=>{scheduleCollectionRecovery();updateCollectionSeo();});$("collectionForm").addEventListener("change",()=>{scheduleCollectionRecovery();updateCollectionSeo();});
$("collectionForm").addEventListener("submit",async event=>{
 event.preventDefault();syncCollectionEditor();const title=$("collectionTitle").value.trim(),body=$("collectionBody").value.trim(),bodyMetrics=readableRichTextMetrics($("collectionBodyEditor")),bodyText=bodyMetrics.text;if(!title||!bodyText.trim()){notice("Please enter a title and entry content.",true);return;}
 if(bodyMetrics.characters>JA_RICH_BODY_MAX_CHARS){notice("Collection text must be 300,000 characters or fewer ("+bodyMetrics.characters.toLocaleString("en-IN")+" currently).",true);$("collectionBodyEditor").focus();return;}const button=$("collectionSave");button.disabled=true;button.textContent="Saving…";
 try{
  await uploadImage();
  const payload={title,slug:$("collectionSlug").value,collection_type:$("collectionType").value,summary:$("collectionSummary").value,body,structured_data:structuredFromForm(),author:$("collectionAuthor").value,expected_updated_at:expectedUpdatedAt,save_draft:saveDraftRequested,featured_image_url:featuredImageUrl,thumbnail_image_url:thumbnailImageUrl,featured_image_position:featuredPosition,image_alt:$("collectionImageAlt").value,seo_title:$("collectionSeoTitle").value,seo_description:$("collectionSeoDescription").value,seo_keywords:$("collectionSeoKeywords").value};
  if(role==="editor"){payload.status=$("collectionStatus").value;payload.publish=payload.status==="published";}
  const result=editingId?await api("/api/cms/collections/"+editingId,{method:"PUT",body:JSON.stringify(payload)}):await api("/api/cms/collections",{method:"POST",body:JSON.stringify(payload)});expectedUpdatedAt=result.updated_at||expectedUpdatedAt;saveDraftRequested=false;const published=isCmsPublicationComplete({role,status:result.status});if(published){finalizeCmsPublication({timer:collectionRecoveryTimer,clearTimeoutFn:clearTimeout,storage:localStorage,recoveryKey:COLLECTION_RECOVERY_KEY,resetForm:clearForm});collectionRecoveryTimer=null;}else clearCollectionRecovery();
  notice(result.message||"Collection entry saved.");
  await loadEntries();if(!published&&(!editingId||role!=="editor"))clearForm();if(published&&result.slug)notice("Published. View: /collections/"+result.slug+".html");
 }catch(error){notice(error.message,true);}finally{button.disabled=false;saveDraftRequested=false;button.textContent=editingId?"Save collection entry":(role==="editor"?"Publish entry":"Submit for approval");}
});
$("collectionNew").addEventListener("click",()=>{clearForm();clearCollectionRecovery();});
$("clearCollectionFormBtn").addEventListener("click",()=>{clearTimeout(collectionRecoveryTimer);clearCollectionRecovery();clearForm();notice("Form cleared. Local recovery data deleted.");});
$("collectionDelete").addEventListener("click",async()=>{
 if(role!=="editor"||!editingId)return;const entry=entries.find(x=>x.id===editingId);if(!entry||!confirm("Delete this collection entry permanently?\n\n"+entry.title+"\n\nThis cannot be undone."))return;
 const button=$("collectionDelete");button.disabled=true;try{await api("/api/cms/collections/"+editingId,{method:"DELETE"});clearForm();await loadEntries();notice("Collection entry deleted.");}catch(error){notice(error.message,true);}finally{button.disabled=false;}
});
$("collectionRefresh").addEventListener("click",()=>loadEntries().catch(error=>notice(error.message,true)));
