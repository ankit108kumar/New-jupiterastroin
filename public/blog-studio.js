import { processCmsImage, createCmsThumbnail, showCmsToast } from "./cms-image-processing.js";
import { renderCmsSeoChecklistItems, updateCmsSeoCharacterCounts, updateCmsSocialPreview } from "./cms-studio-seo.js?v=1";
import { initInternalLinkingAssistant } from "./cms-internal-linking.js?v=1";


import { renderMarkdownSource } from "./rich-content.js";
import { loadGoogleFont, observeRichEditorFonts, preloadAllLocalFonts } from "./rich-content-fonts.js";
import { serializeRichBody, deserializeRichBody, serializeRichNode, readableRichTextMetrics } from "./rich-content-core.js?v=6";
import { JA_RICH_PREFIX, JA_RICH_BODY_MAX_CHARS } from "./rich-content-spec.js";
import { normalizeRichPasteHtml } from "./rich-content-paste.js?v=1";
import { installRichContentEnhancements, toggleRichEditorBlockFormat, installRichEditorHistory, installNonBreakingSpaceShortcut, recordRichEditorChange, resetRichEditorHistory, scaleRichEditorFontSize, saveRichEditorSelection, restoreRichEditorSelection, applyRichEditorInlineStyle, replaceRichEditorSelection } from "./rich-content-actions.js?v=26";
import { createCmsStudioApi } from "./cms-studio-api.js?v=2";
import { isCmsPublicationComplete, finalizeCmsPublication } from "./cms-studio-publication.js";
import { createUploadGuard } from "./cms-upload-guard.js";
import { installCmsQueueDrawer } from "./cms-studio-queue-drawer.js?v=2";
preloadAllLocalFonts();
const $=id=>document.getElementById(id);let accountEmail="",role="contributor",articles=[],editingId=null,expectedUpdatedAt=null,saveDraftRequested=false,seoIssues=[];
const fields=["title","slug","category","author","excerpt","body"];let featuredImageUrl="",thumbnailImageUrl="",pendingImageFile=null,imageUploadPromise=null,activeBlogImageFile=null,blogImageUploadGuard=createUploadGuard(),featuredPosition={x:50,y:50,zoom:1};
let noticeTimer=null;function msg(text,error=false){const notice=$("notice");clearTimeout(noticeTimer);notice.textContent=text;notice.className="status show"+(error?" error":"");noticeTimer=setTimeout(()=>{notice.classList.remove("show");},error?5000:2800);}
const api=createCmsStudioApi({onUnauthorized:showSignedOut});
installNonBreakingSpaceShortcut($("articleForm"));
function escapeHtml(s){return String(s||"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function jaRichNode(node){return serializeRichNode(node);}
function jaRichBody(root){return serializeRichBody(root);}
function jaEditorHtml(source,editor){return deserializeRichBody(source,editor);}


window.jaToggleWhitespaceMarks=function(editor,button){
 if(!editor||!button)return;
 const show=button.getAttribute("aria-pressed")!=="true";
 if(show){
  const walker=document.createTreeWalker(editor,NodeFilter.SHOW_TEXT,{acceptNode(node){
   return /[ \\t\\u00a0]/.test(node.nodeValue||"")&&!node.parentElement?.closest("[data-ja-ws]")?NodeFilter.FILTER_ACCEPT:NodeFilter.FILTER_REJECT;
  }});
  const nodes=[];while(walker.nextNode())nodes.push(walker.currentNode);
  for(const node of nodes){
   const fragment=document.createDocumentFragment();
   for(const character of node.nodeValue){
    if(character===" "||character==="\\t"||character==="\\u00a0"){
     const marker=document.createElement("span");marker.className="ja-ws-mark";marker.setAttribute("data-ja-ws","1");marker.setAttribute("data-ja-marker",character===" "?"·":character==="\\t"?"→":"°");marker.textContent=character;fragment.append(marker);
    }else fragment.append(document.createTextNode(character));
   }
   node.replaceWith(fragment);
  }
  editor.classList.add("ja-show-whitespace");
 }else{
  editor.querySelectorAll("[data-ja-ws]").forEach(marker=>marker.replaceWith(document.createTextNode(marker.textContent||"")));
  editor.classList.remove("ja-show-whitespace");
 }
 button.setAttribute("aria-pressed",String(show));
 button.textContent=show?"¶ Hide marks":"¶";
 button.title=show?"Hide non-printing characters":"Show non-printing characters";
 button.setAttribute("aria-label",button.title);
};

function jaApplyEditorTools(prefix,editor){
 observeRichEditorFonts(editor);
 const family=$(prefix+"FontFamily"),textColor=$(prefix+"TextColor"),highlight=$(prefix+"HighlightColor");
 let familyBookmark=null,colorBookmark=null;
 family?.addEventListener("pointerdown",()=>{familyBookmark=saveRichEditorSelection(editor);});
 [textColor,highlight].forEach(control=>control?.addEventListener("pointerdown",()=>{colorBookmark=saveRichEditorSelection(editor);}));
 family?.addEventListener("change",()=>{
  const selectedFamily=family.value;
  const bookmark=familyBookmark;familyBookmark=null;
  const restored=bookmark?restoreRichEditorSelection(bookmark):false;
  if(restored){loadGoogleFont(selectedFamily);applyRichEditorInlineStyle(editor,"fontFamily",selectedFamily,syncEditor);}
 });
 const applyColor=(property,control)=>{
  const selectedColor=control.value;
  const bookmark=colorBookmark;colorBookmark=null;
  const restored=bookmark?restoreRichEditorSelection(bookmark):false;
  if(!restored)return;
  applyRichEditorInlineStyle(editor,property,selectedColor,syncEditor);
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
 bindPalette(textColor,"color");
 bindPalette(highlight,"backgroundColor");
}

function previewMarkdown(source){return renderMarkdownSource(source);}

function editorInline(node){
 if(node.nodeType===3)return node.nodeValue;
 if(node.nodeType!==1)return "";
 const tag=node.tagName.toLowerCase(),inner=[...node.childNodes].map(editorInline).join("");
 if(tag==="strong"||tag==="b")return "**"+inner+"**";
 if(tag==="em"||tag==="i")return "*"+inner+"*";
 if(tag==="u")return "<u>"+inner+"</u>";
 if(tag==="a")return "["+inner+"]("+node.getAttribute("href")+")";
 return inner;
}
function editorToMarkdown(root){
 const blocks=[];
 for(const child of root.childNodes){
  if(child.nodeType===3){const t=child.nodeValue.trim();if(t)blocks.push(t);continue;}
  if(child.nodeType!==1)continue;
  const tag=child.tagName.toLowerCase();
  const inline=[...child.childNodes].map(editorInline).join("").trim();
  if(tag==="ul"||tag==="ol"){const items=[...child.children].filter(x=>x.tagName==="LI").map((li,i)=>(tag==="ol"?(i+1)+". ":"- ")+[...li.childNodes].map(editorInline).join("").trim());blocks.push(items.join("\n"));}
  else if(tag==="blockquote")blocks.push("> "+inline);
  else if(tag==="hr")blocks.push("---");
  else if(/^h[1-6]$/.test(tag))blocks.push("#".repeat(tag==="h1"?1:tag==="h2"?2:3)+" "+inline);
  else if(tag==="div"||tag==="p")blocks.push(inline);
  else if(inline)blocks.push(inline);
 }
 return blocks.filter(Boolean).join("\n\n").replace(/\n{3,}/g,"\n\n").trim();
}
function syncEditor(){ $("body").value=jaRichBody($("bodyEditor"));updateCounts();updateSocialPreview();recordRichEditorChange($("bodyEditor")); }
const blogInternalLinking=initInternalLinkingAssistant({rootId:"blogInternalLinking",editor:$("bodyEditor"),getRecords:()=>articles,getCurrentId:()=>editingId,getType:()=>"blog",onChange:syncEditor});
function resetBlogTypography(){const editor=$("bodyEditor");editor.removeAttribute("style");editor.removeAttribute("lang");$("blogFontFamily").value="Inter";}
function syncBlogTypographyControls(){const editor=$("bodyEditor"),family=(editor.style.fontFamily||"").replace(/[\u0022\u0027]/g,"").split(",")[0].trim(),familySelect=$("blogFontFamily");familySelect.value=[...familySelect.options].some(option=>option.value===family)?family:"Inter";}
["fontSmaller","fontLarger"].forEach(id=>$(id).addEventListener("mousedown",event=>event.preventDefault()));
$("fontSmaller").addEventListener("click",()=>scaleRichEditorFontSize($("bodyEditor"),-1,syncEditor));
$("fontLarger").addEventListener("click",()=>scaleRichEditorFontSize($("bodyEditor"),1,syncEditor));
$("fontSmaller").title="Decrease saved content font size";$("fontLarger").title="Increase saved content font size";$("fontSmaller").setAttribute("aria-label","Decrease saved content font size");$("fontLarger").setAttribute("aria-label","Increase saved content font size");
function updateCounts(){const {words,characters} = readableRichTextMetrics($("bodyEditor"));$("wordCount").textContent=words+" "+(words===1?"word":"words");$("charCount").textContent=characters.toLocaleString("en-IN")+" "+(characters===1?"character":"characters");}
function clearForm(){blogInternalLinking?.scan?.();invalidateBlogImageUpload();editingId=null;expectedUpdatedAt=null;saveDraftRequested=false;$("revisionBtn").disabled=true;$("revisionHistory").classList.remove("show");featuredImageUrl="";thumbnailImageUrl="";pendingImageFile=null;featuredPosition={x:50,y:50,zoom:1};$("blogImageFile").value="";setBlogPreviewSource("");$("blogImagePreview").classList.add("hidden");$("editBlogImage").classList.add("hidden");$("imageAlt").value="";$("imagePrompt").value="";$("seoTitle").value="";$("seoDescription").value="";$("seoKeywords").value="";$("imageStatus").textContent="No image selected.";fields.forEach(x=>$(x).value="");resetBlogTypography();$("bodyEditor").innerHTML="";resetRichEditorHistory($("bodyEditor"));$("category").value="Research";$("author").value="";$("articleStatus").value="pending";$("pinned").checked=false;updateSeoCounts();updateSocialPreview();updateImageDisplayPreviews();$("formTitle").textContent="Write a new article";$("submitBtn").textContent=role==="editor"?"Save article":"Submit for approval";$("editorControls").classList.toggle("hidden",role!=="editor");$("newBtn").classList.add("hidden");$("deleteBtn").classList.add("hidden");updateCounts();$("preview").classList.remove("show");$("notice").classList.remove("show");blogInternalLinking.scan();}
const BLOG_RECOVERY_KEY="ja_blog_cms_recovery_v1";let blogRecoveryTimer=null;
function clearBlogRecovery(){clearTimeout(blogRecoveryTimer);blogRecoveryTimer=null;try{localStorage.removeItem(BLOG_RECOVERY_KEY);}catch{}}
document.getElementById("clearBlogFormBtn").addEventListener("click",()=>{clearTimeout(blogRecoveryTimer);clearBlogRecovery();clearForm();msg("Form cleared. Local recovery data deleted.");});
function scheduleBlogRecovery(){clearTimeout(blogRecoveryTimer);blogRecoveryTimer=setTimeout(()=>{try{syncEditor();const data={email:accountEmail,updatedAt:new Date().toISOString(),editingId,expectedUpdatedAt,fields:Object.fromEntries(fields.map(k=>[k,$(k).value])),featuredImageUrl,thumbnailImageUrl,imageAlt:$("imageAlt").value,imagePrompt:$("imagePrompt").value,seoTitle:$("seoTitle").value,seoDescription:$("seoDescription").value,seoKeywords:$("seoKeywords").value,featuredPosition,status:$("articleStatus").value,pinned:$("pinned").checked};localStorage.setItem(BLOG_RECOVERY_KEY,JSON.stringify(data));}catch{}},700);}
async function restoreBlogRecovery(){try{const data=JSON.parse(localStorage.getItem(BLOG_RECOVERY_KEY)||"null");if(!data||data.email!==accountEmail||!data.fields){msg("No local data recovered.");return;}if(data.editingId){const id=Number(data.editingId);if(!articles.some(article=>Number(article.id)===id)){msg("The article being edited is no longer available. The recovered draft was not converted into a new article.",true);return;}await loadArticle(id);expectedUpdatedAt=data.expectedUpdatedAt||expectedUpdatedAt;}else clearForm();fields.forEach(k=>$(k).value=data.fields[k]??"");const savedBody=data.fields.body||"";resetBlogTypography();$("bodyEditor").innerHTML=savedBody.startsWith(JA_RICH_PREFIX)?jaEditorHtml(savedBody.slice(JA_RICH_PREFIX.length),$("bodyEditor")):jaEditorHtml(previewMarkdown(savedBody),$("bodyEditor"));syncBlogTypographyControls();resetRichEditorHistory($("bodyEditor"));featuredImageUrl=data.featuredImageUrl??featuredImageUrl;thumbnailImageUrl=data.thumbnailImageUrl??thumbnailImageUrl;featuredPosition=parseImagePosition(data.featuredPosition||featuredPosition);$("imageAlt").value=data.imageAlt||"";$("imagePrompt").value=data.imagePrompt||"";$("seoTitle").value=data.seoTitle||"";$("seoDescription").value=data.seoDescription||"";$("seoKeywords").value=data.seoKeywords||"";$("articleStatus").value=data.status||$("articleStatus").value;$("pinned").checked=!!data.pinned;setBlogPreviewSource(featuredImageUrl);$("blogImagePreview").classList.toggle("hidden",!featuredImageUrl);$("editBlogImage").classList.toggle("hidden",!featuredImageUrl);syncEditor();updateSocialPreview();updateImageDisplayPreviews();msg(data.editingId?"Locally recovered blog changes restored.":"Locally recovered blog draft restored.");}catch(error){msg("Could not restore the local blog draft: "+error.message,true);}}
$("articleForm").addEventListener("input",scheduleBlogRecovery);$("articleForm").addEventListener("change",scheduleBlogRecovery);
const blogQueueDrawer=installCmsQueueDrawer({drawerId:"blogQueueDrawer",rootId:"blogWorkspace",triggerId:"blogQueueOpen",closeId:"blogQueueClose",listId:"articleList",searchId:"blogQueueSearch",statusId:"blogQueueStatus",countId:"blogQueueCount"});
function counts(){ $("countAll").textContent=articles.length;$("countPending").textContent=articles.filter(a=>a.status==="pending").length;$("countPublished").textContent=articles.filter(a=>a.status==="published").length;$("countRejected").textContent=articles.filter(a=>a.status==="rejected").length;}
function renderList(){counts();const list=$("articleList");if(!articles.length){list.innerHTML='<div class="empty">No articles yet. Start writing your first article.</div>';return;}list.innerHTML=articles.map(a=>'<div class="item"><div class="itemtop"><h3>'+escapeHtml(a.title)+'</h3><span class="tag '+a.status+'">'+a.status+'</span></div><small>'+escapeHtml(a.author)+' · '+escapeHtml(a.category)+' · '+escapeHtml(a.updated_at?.slice(0,10)||"")+'</small><button type="button" data-edit="'+a.id+'">'+(role==="editor"?"Review / Edit":(["pending","draft"].includes(a.status)?"Edit submission":"View status"))+'</button></div>').join("");list.querySelectorAll("[data-edit]").forEach(b=>b.addEventListener("click",()=>{b.disabled=true;loadArticle(Number(b.dataset.edit)).catch(()=>{}).finally(()=>{b.disabled=false;});}));}
async function loadArticles(){$("articleList").textContent="Loading editorial queue…";const data=await api("/api/cms/blogs");accountEmail=data.email||accountEmail;role=data.role;articles=data.articles||[];$("openMediaLibrary").classList.toggle("hidden",role!=="editor");$("listTitle").textContent=role==="editor"?"Editorial queue & articles":"My submissions";$("editorControls").classList.toggle("hidden",role!=="editor");$("submitBtn").textContent=role==="editor"?"Publish article":"Submit for approval";renderList();}
async function loadArticle(id){
 const summary=articles.find(x=>Number(x.id)===Number(id));if(!summary)return;
 const owner=String(summary.created_by_email||"").toLowerCase()===String(accountEmail||"").toLowerCase();
 if(role!=="editor"&&(!owner||!["pending","draft"].includes(summary.status))){msg("You can edit only your own pending submissions or drafts.",true);return;}
 invalidateBlogImageUpload();$("blogImageFile").value="";
 try{
  const response=await api("/api/cms/blogs/"+encodeURIComponent(id));
  const a=response.article;if(!a||Number(a.id)!==Number(id))throw new Error("The selected article could not be loaded.");
  editingId=id;expectedUpdatedAt=a.updated_at||null;$("revisionBtn").disabled=false;
  fields.forEach(k=>$(k).value=a[k]??"");
  resetBlogTypography();$("bodyEditor").innerHTML=jaEditorHtml((a.body||"").startsWith(JA_RICH_PREFIX)?a.body.slice(JA_RICH_PREFIX.length):previewMarkdown(a.body||""),$("bodyEditor"));
  syncBlogTypographyControls();resetRichEditorHistory($("bodyEditor"));
  featuredImageUrl=a.featured_image_url||"";thumbnailImageUrl=a.thumbnail_image_url||"";featuredPosition=parseImagePosition(a.featured_image_position);
  $("imageAlt").value=a.image_alt||"";$("imagePrompt").value=a.image_prompt||"";$("seoTitle").value=a.seo_title||"";$("seoDescription").value=a.seo_description||"";$("seoKeywords").value=a.seo_keywords||"";
  $("blogImagePreview").src=featuredImageUrl;$("blogImagePreview").classList.toggle("hidden",!featuredImageUrl);$("editBlogImage").classList.toggle("hidden",!featuredImageUrl);$("imageStatus").textContent=featuredImageUrl?"Saved featured image loaded.":"No featured image attached.";
  updateSeoCounts();updateSocialPreview();updateImageDisplayPreviews();updateCounts();$("articleStatus").value=a.status;$("pinned").checked=!!a.pinned;
  $("formTitle").textContent="Review and edit article";$("submitBtn").textContent="Save editorial changes";$("newBtn").classList.remove("hidden");$("deleteBtn").classList.toggle("hidden",role!=="editor");$("editorControls").classList.toggle("hidden",role!=="editor");$("preview").classList.remove("show");$("notice").classList.remove("show");blogInternalLinking.scan();window.scrollTo({top:0,behavior:"smooth"});
 }catch(error){msg("Could not open this article: "+error.message,true);throw error;}
}
$("articleForm").addEventListener("submit",async e=>{e.preventDefault();if(imageUploadPromise){try{await imageUploadPromise;}catch(error){msg(error.message,true);return;}}if(pendingImageFile){try{await startBlogImageUpload(pendingImageFile);}catch(error){msg(error.message,true);return;}}if(pendingImageFile){msg("Image upload is still pending. Please retry the upload before saving.",true);return;}syncEditor();const articleMetrics=readableRichTextMetrics($("bodyEditor")),articleText=articleMetrics.text;if(!articleText.trim()){msg("Please enter article content.",true);$("bodyEditor").focus();return;}if(articleMetrics.characters>JA_RICH_BODY_MAX_CHARS){msg("Article text must be 300,000 characters or fewer ("+articleMetrics.characters.toLocaleString("en-IN")+" currently).",true);$("bodyEditor").focus();return;}const payload={};fields.forEach(k=>payload[k]=$(k).value);payload.featured_image_url=featuredImageUrl;payload.thumbnail_image_url=thumbnailImageUrl;payload.featured_image_position=JSON.stringify(featuredPosition);payload.thumbnail_image_position=JSON.stringify(featuredPosition);payload.image_alt=$("imageAlt").value;payload.image_prompt=$("imagePrompt").value;payload.seo_title=$("seoTitle").value;payload.seo_description=$("seoDescription").value;payload.seo_keywords=$("seoKeywords").value;payload.expected_updated_at=expectedUpdatedAt;payload.save_draft=saveDraftRequested;if(role==="editor"){payload.status=$("articleStatus").value;payload.pinned=$("pinned").checked;payload.publish=payload.status==="published";}else{payload.publish=false;payload.pinned=false;}if(payload.publish&&seoIssues.some(issue=>!issue.ok)&&!confirm("Some SEO recommendations are incomplete. You can still publish, but search presentation may be weaker. Continue?"))return;const btn=$("submitBtn");btn.disabled=true;try{const result=editingId?await api("/api/cms/blogs/"+editingId,{method:"PUT",body:JSON.stringify(payload)}):await api("/api/cms/blogs",{method:"POST",body:JSON.stringify(payload)});msg(result.message||"Saved successfully.");expectedUpdatedAt=result.updated_at||expectedUpdatedAt;saveDraftRequested=false;if(isCmsPublicationComplete({role,status:result.status})){finalizeCmsPublication({timer:blogRecoveryTimer,clearTimeoutFn:clearTimeout,storage:localStorage,recoveryKey:BLOG_RECOVERY_KEY,resetForm:clearForm});blogRecoveryTimer=null;}else{clearBlogRecovery();if(!editingId||role!=="editor")clearForm();}await loadArticles();if(result.slug&&result.status==="published"&&role==="editor")msg("Published successfully. View: /blogs/"+result.slug+".html");}catch(err){msg(err.message,true);}finally{btn.disabled=false;saveDraftRequested=false;}});
$("revisionBtn").addEventListener("click",async()=>{if(!editingId)return;const panel=$("revisionHistory");panel.classList.add("show");try{const data=await api("/api/cms/blogs/"+editingId+"/revisions"),rows=data.revisions||[];panel.innerHTML=rows.length?rows.map((r,i)=>'<div style="padding:9px 0;border-bottom:1px solid var(--line)"><strong>Version '+(rows.length-i)+'</strong> · '+escapeHtml(r.created_at)+' · '+escapeHtml(r.actor_email)+'<p>'+escapeHtml(r.title)+'</p><button type="button" data-restore-blog-revision="'+r.id+'">Restore text version</button></div>').join(""):"No previous text revisions.";panel.innerHTML+='<h3>Editorial activity</h3>'+((data.audit||[]).map(a=>'<p>'+escapeHtml(a.created_at)+' · '+escapeHtml(a.actor_email)+' · '+escapeHtml(a.action)+' · '+escapeHtml(a.summary||"")+"</p>").join("")||"<p>No editorial activity recorded.</p>");panel.querySelectorAll("[data-restore-blog-revision]").forEach(button=>button.addEventListener("click",()=>{const r=rows.find(x=>x.id===Number(button.dataset.restoreBlogRevision));if(!r||!confirm("Restore this text version? The current image and crop settings will remain unchanged."))return;$("title").value=r.title;$("excerpt").value=r.excerpt;$("category").value=r.category;$("author").value=r.author;$("body").value=r.body;$("bodyEditor").innerHTML=jaEditorHtml((r.body||"").startsWith(JA_RICH_PREFIX)?r.body.slice(JA_RICH_PREFIX.length):previewMarkdown(r.body||""),$("bodyEditor"));resetRichEditorHistory($("bodyEditor"));$("seoTitle").value=r.seo_title||"";$("seoDescription").value=r.seo_description||"";$("seoKeywords").value=r.seo_keywords||"";syncEditor();updateSocialPreview();msg("Previous text restored in the editor. Save to apply it.");}));}catch(error){panel.textContent=error.message;}});
$("previewBtn").addEventListener("click",()=>{
 const preview=$("preview");preview.replaceChildren();
 if(featuredImageUrl){const image=document.createElement("img");image.src=featuredImageUrl;image.alt=$("imageAlt").value;image.style.cssText="width:100%;max-height:280px;object-fit:contain";preview.append(image);}
 const title=document.createElement("h1");title.textContent=$("title").value;preview.append(title);
 const body=document.createElement("div");body.innerHTML=previewMarkdown($("body").value);preview.append(body);
 preview.classList.add("show");
});
$("newBtn").addEventListener("click",clearForm);$("saveDraftBtn").addEventListener("click",()=>{saveDraftRequested=true;$("articleForm").requestSubmit();});$("bodyEditor").addEventListener("input",()=>{syncEditor();updateSocialPreview();scheduleBlogRecovery();});$("bodyEditor").addEventListener("paste",event=>{event.preventDefault();const clipboard=event.clipboardData,html=clipboard?.getData("text/html")||"",plain=clipboard?.getData("text/plain")||"";if(html){const holder=document.createElement("div");holder.innerHTML=normalizeRichPasteHtml(html);const safe=[...holder.childNodes].map(jaRichNode).join("");document.execCommand("insertHTML",false,safe);}else document.execCommand("insertText",false,plain);syncEditor();});document.execCommand("defaultParagraphSeparator",false,"p");$("bodyEditor").addEventListener("keydown",event=>{if(event.key==="Enter"){event.preventDefault();document.execCommand(event.shiftKey?"insertLineBreak":"insertParagraph",false);syncEditor();return;}if(!(event.ctrlKey||event.metaKey))return;const key=event.key.toLowerCase();if(["b","i","u"].includes(key)){event.preventDefault();document.execCommand(({b:"bold",i:"italic",u:"underline"})[key],false);syncEditor();}else if(key==="k"){event.preventDefault();const selection=window.getSelection(),selected=selection?.toString()||"",url=prompt("Enter the link URL (https://…)");if(!url)return;if(!/^https?:\/\//i.test(url)){msg("Please enter a valid URL beginning with http:// or https://.",true);return;}if(selected){document.execCommand("createLink",false,url);}else{const label=prompt("Enter the text to display for this link:",url);if(label){document.execCommand("insertHTML",false,'<a href="'+escapeHtml(url)+'" rel="noopener noreferrer">'+escapeHtml(label)+'</a>');}}syncEditor();}});$("deleteBtn").addEventListener("click",async()=>{if(role!=="editor"||!editingId)return;const article=articles.find(a=>a.id===editingId);if(!article)return;if(!confirm("Delete this article permanently?\n\n"+article.title+"\n\nThis cannot be undone."))return;const btn=$("deleteBtn");btn.disabled=true;try{await api("/api/cms/blogs/"+editingId,{method:"DELETE"});clearForm();await loadArticles();msg("Article deleted.");}catch(err){msg(err.message,true);}finally{btn.disabled=false;}});$("refresh").addEventListener("click",()=>loadArticles().catch(e=>msg(e.message,true)));
const blogWhitespaceButton=$("toggleBlogWhitespace");blogWhitespaceButton?.addEventListener("mousedown",event=>event.preventDefault());blogWhitespaceButton?.addEventListener("click",()=>{window.jaToggleWhitespaceMarks($("bodyEditor"),blogWhitespaceButton);syncEditor();});
jaApplyEditorTools("blog",$("bodyEditor"));
installRichContentEnhancements($("bodyEditor"),syncEditor);
installRichEditorHistory($("bodyEditor"),()=>{syncEditor();syncBlogTypographyControls();});
function jaInsertTable(editor){const rows=Math.max(1,Math.min(12,Number(prompt("Number of rows (1–12):","3"))||0));if(!rows)return;const cols=Math.max(1,Math.min(8,Number(prompt("Number of columns (1–8):","3"))||0));if(!cols)return;const table=document.createElement("table"),body=document.createElement("tbody");for(let r=0;r<rows;r++){const tr=document.createElement("tr");for(let col=0;col<cols;col++){const cell=document.createElement(r===0?"th":"td");cell.append(document.createElement("br"));tr.append(cell);}body.append(tr);}table.append(body);if(!replaceRichEditorSelection(editor,table))msg("Select an insertion point inside the article before inserting a table.",true);}
document.querySelectorAll(".toolbar [data-command]").forEach(button=>{button.addEventListener("mousedown",event=>event.preventDefault());button.addEventListener("click",()=>{const editor=$("bodyEditor");editor.focus();const command=button.dataset.command;if(command==="formatBlock")toggleRichEditorBlockFormat(editor,button.dataset.value||"P");else if(command==="createLink"){const url=prompt("Enter the link URL (https://…)");if(url&&/^https?:\/\//i.test(url))document.execCommand("createLink",false,url);}else if(command==="insertTable")jaInsertTable(editor);else document.execCommand(command,false,button.dataset.value||null);syncEditor();});});
function updateSeoCounts(){updateCmsSeoCharacterCounts({title:$("seoTitle").value,description:$("seoDescription").value,titleCountElement:$("seoTitleCount"),descriptionCountElement:$("seoDescriptionCount")});}
["seoTitle","seoDescription"].forEach(id=>$(id).addEventListener("input",updateSeoCounts));
let cropCanvas=null,cropCtx=null,cropStage=null;
let cropBitmap=null,cropScale=1,cropOffsetX=0,cropOffsetY=0,cropDragging=false,cropLastX=0,cropLastY=0,cropSourceFile=null,cropSourceBlob=null,cropRectHeight=0,cropRectTop=0,cropEditorInitialized=false;
function cropBaseScale(){return Math.max(cropCanvas.width/cropBitmap.width,cropRectHeight/cropBitmap.height)*cropScale;}
function clampCropOffsets(){
 const scale=cropBaseScale(),w=cropBitmap.width*scale,h=cropBitmap.height*scale;
 cropOffsetX=Math.min(0,Math.max(cropCanvas.width-w,cropOffsetX));
 cropOffsetY=Math.max(cropRectTop+cropRectHeight-h,Math.min(cropRectTop,cropOffsetY));
}
function drawCrop(){
 if(!cropBitmap)return;clampCropOffsets();const scale=cropBaseScale();
 cropCtx.clearRect(0,0,cropCanvas.width,cropCanvas.height);cropCtx.fillStyle="#211a15";cropCtx.fillRect(0,0,cropCanvas.width,cropCanvas.height);
 cropCtx.drawImage(cropBitmap,cropOffsetX,cropOffsetY,cropBitmap.width*scale,cropBitmap.height*scale);
}
let cropPageScrollY=0,cropBodyOverflowBefore="",cropBodyOverscrollBefore="";
function lockCropPageScroll(){
 if($("cropModal").dataset.scrollLocked==="1")return;
 cropPageScrollY=window.scrollY;cropBodyOverflowBefore=document.body.style.overflow;cropBodyOverscrollBefore=document.body.style.overscrollBehavior;
 document.body.style.overflow="hidden";document.body.style.overscrollBehavior="none";
 $("cropModal").dataset.scrollLocked="1";
}
function unlockCropPageScroll(){
 if($("cropModal").dataset.scrollLocked!=="1")return;
 document.body.style.overflow=cropBodyOverflowBefore;document.body.style.overscrollBehavior=cropBodyOverscrollBefore;
 delete $("cropModal").dataset.scrollLocked;
 window.scrollTo({top:cropPageScrollY,left:0,behavior:"instant"});
}
function cropModalIsOpen(){return !$("cropModal").classList.contains("hidden");}
/* Capture at document level: the overlay is a custom div, not a native <dialog>,
   so modal semantics alone do not suppress document wheel/keyboard scrolling. */

function initializeCropEditor(){
 if(cropEditorInitialized)return;
 cropCanvas=$("cropCanvas");cropCtx=cropCanvas.getContext("2d");cropStage=document.querySelector(".crop-stage");
 cropRectHeight=cropCanvas.height/4.1;cropRectTop=(cropCanvas.height-cropRectHeight)/2;
 if(!cropCtx)throw new Error("Your browser could not initialize the image editor.");
document.addEventListener("wheel",e=>{
 if(!cropModalIsOpen())return;
 e.preventDefault();e.stopImmediatePropagation();
},{capture:true,passive:false});
document.addEventListener("touchmove",e=>{
 if(!cropModalIsOpen())return;
 if(!e.target.closest("#cropModal")){e.preventDefault();e.stopImmediatePropagation();}
},{capture:true,passive:false});
document.addEventListener("keydown",e=>{
 if(!cropModalIsOpen())return;
 const key=e.key,range=e.target instanceof HTMLInputElement&&e.target.type==="range";
 if(range&&key.startsWith("Arrow"))return;
 if(["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(key)){
  e.preventDefault();e.stopImmediatePropagation();
  if(!cropBitmap)return;
  const step=e.shiftKey?20:5;
  if(key==="ArrowLeft")cropOffsetX+=step;
  if(key==="ArrowRight")cropOffsetX-=step;
  if(key==="ArrowUp")cropOffsetY+=step;
  if(key==="ArrowDown")cropOffsetY-=step;
  drawCrop();return;
 }
 if([" ","PageUp","PageDown","Home","End"].includes(key)){
  e.preventDefault();e.stopImmediatePropagation();
 }
},{capture:true});
cropStage.addEventListener("pointerdown",cropPointerDown);window.addEventListener("pointermove",cropPointerMove,{passive:false});window.addEventListener("pointerup",cropPointerUp);window.addEventListener("pointercancel",cropPointerUp);cropStage.addEventListener("dragstart",e=>e.preventDefault());
cropStage.setAttribute("tabindex","0");cropStage.setAttribute("aria-label","Image crop area. Drag to reposition, or use arrow keys.");
$("cropModal").addEventListener("keydown",e=>{
 if(e.key==="Escape"){e.preventDefault();e.stopPropagation();closeCropEditor();return;}
 if(!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(e.key))return;
 if(e.target instanceof HTMLInputElement&&e.target.type==="range")return;
 e.preventDefault();e.stopPropagation();if(!cropBitmap)return;
 const step=e.shiftKey?20:5;
 if(e.key==="ArrowLeft")cropOffsetX+=step;if(e.key==="ArrowRight")cropOffsetX-=step;
 if(e.key==="ArrowUp")cropOffsetY+=step;if(e.key==="ArrowDown")cropOffsetY-=step;drawCrop();
},true);
$("resetCrop").addEventListener("click",()=>{if(!cropBitmap)return;cropScale=1;$("cropZoom").value="1";const scale=Math.max(cropCanvas.width/cropBitmap.width,cropRectHeight/cropBitmap.height);cropOffsetX=(cropCanvas.width-cropBitmap.width*scale)/2;cropOffsetY=cropRectTop+(cropRectHeight-cropBitmap.height*scale)/2;drawCrop();});
["closeCropEditor","cancelCrop"].forEach(id=>$(id).addEventListener("click",closeCropEditor));
$("applyCrop").addEventListener("click",uploadCroppedImage);
 cropEditorInitialized=true;
}
function openCropEditor(bitmap,file=null,sourceBlob=null){
 initializeCropEditor();
 if(cropBitmap&&cropBitmap!==bitmap)cropBitmap.close?.();cropBitmap=bitmap;cropSourceFile=file;cropSourceBlob=sourceBlob||file||null;cropCanvas.height=675;cropStage.style.aspectRatio="16 / 9";cropRectHeight=cropCanvas.width/4.1;cropRectTop=(cropCanvas.height-cropRectHeight)/2;const frame=document.querySelector(".crop-frame");frame.style.aspectRatio="4.1 / 1";frame.style.width="100%";frame.style.left="0";frame.style.top="50%";frame.style.transform="translateY(-50%)";$("cropTitle").textContent="Position article banner";$("cropHelpText").textContent="Drag and zoom to choose what appears in this layout. The original image is never cropped or replaced.";cropScale=1;
 const scale=Math.max(cropCanvas.width/bitmap.width,cropRectHeight/bitmap.height),w=bitmap.width*scale,h=bitmap.height*scale;
 const saved=featuredPosition;cropScale=saved.zoom;const finalScale=scale*cropScale;cropOffsetX=(cropCanvas.width-bitmap.width*finalScale)*(saved.x/100);cropOffsetY=cropRectTop+(cropRectHeight-bitmap.height*finalScale)*(saved.y/100);
 $("cropZoom").value=String(cropScale);drawCrop();lockCropPageScroll();$("cropModal").classList.remove("hidden");requestAnimationFrame(()=>cropStage.focus({preventScroll:true}));
}
function closeCropEditor(){$("cropModal").classList.add("hidden");unlockCropPageScroll();if(cropBitmap){cropBitmap.close?.();cropBitmap=null;}cropSourceFile=null;cropSourceBlob=null;cropDragging=false;}
async function uploadCroppedImage(){
 if(!cropBitmap||!cropSourceBlob)return;const status=$("imageStatus");$("applyCrop").disabled=true;
 try{
  const baseScale=Math.max(cropCanvas.width/cropBitmap.width,cropRectHeight/cropBitmap.height)*cropScale,imageW=cropBitmap.width*baseScale,imageH=cropBitmap.height*baseScale;
  featuredPosition={x:Math.max(0,Math.min(100,(cropOffsetX/(cropCanvas.width-imageW||1))*100)),y:Math.max(0,Math.min(100,((cropOffsetY-cropRectTop)/(cropRectHeight-imageH||1))*100)),zoom:cropScale};
  status.textContent="✓ Image positioning updated.";status.style.color="#15803d";updateSocialPreview();updateImageDisplayPreviews();closeCropEditor();
 }catch(error){status.textContent=error.message;status.style.color="#b42318";msg(error.message,true);}finally{$("applyCrop").disabled=false;}
}

let blogPreviewObjectUrl="";
function setBlogPreviewSource(url){const image=$("blogImagePreview");if(blogPreviewObjectUrl){URL.revokeObjectURL(blogPreviewObjectUrl);blogPreviewObjectUrl="";}image.src=url||"";}
function invalidateBlogImageUpload(){
 blogImageUploadGuard.invalidate();
 imageUploadPromise=null;activeBlogImageFile=null;pendingImageFile=null;
}
async function uploadSelectedBlogImage(file,uploadToken,controller){
 const status=$("imageStatus");pendingImageFile=file;status.style.color="#15803d";status.textContent="Optimizing image and thumbnail…";
 try{
  const {featuredBlob,thumbnailBlob,featuredName}=await processCmsImage(file);
  if(!blogImageUploadGuard.isCurrent(uploadToken)||pendingImageFile!==file)return;
  const form=new FormData();form.append("featured",featuredBlob,featuredName);form.append("thumbnail",thumbnailBlob,"thumbnail.webp");
  status.textContent="Uploading optimized image and thumbnail…";
  const response=await fetch("/api/cms/images",{method:"POST",body:form,credentials:"same-origin",cache:"no-store",signal:controller.signal}),result=await response.json().catch(()=>({}));
  if(!blogImageUploadGuard.isCurrent(uploadToken)||pendingImageFile!==file)return;
  if(!response.ok)throw new Error(result.error||"Image upload failed.");
  featuredImageUrl=result.featuredImageUrl;thumbnailImageUrl=result.thumbnailImageUrl||"";pendingImageFile=null;$("blogImageFile").value="";
  setBlogPreviewSource(featuredImageUrl);$("blogImagePreview").classList.remove("hidden");$("editBlogImage").classList.remove("hidden");
  status.textContent="";showCmsToast("✓ Image uploaded successfully.");updateSocialPreview();updateImageDisplayPreviews();
 }catch(error){
  if(!blogImageUploadGuard.isCurrent(uploadToken)||pendingImageFile!==file)return;
  pendingImageFile=file;status.textContent="Upload failed: "+error.message;status.style.color="#b42318";throw error;
 }
}
function startBlogImageUpload(file=pendingImageFile){
 if(!file)return Promise.resolve();
 if(imageUploadPromise&&activeBlogImageFile===file)return imageUploadPromise;
 if(imageUploadPromise)invalidateBlogImageUpload();
 pendingImageFile=file;activeBlogImageFile=file;
 const upload=blogImageUploadGuard.begin(),uploadToken=upload.token,controller=upload.controller;
 const task=uploadSelectedBlogImage(file,uploadToken,controller);
 const wrapped=task.finally(()=>{
  if(blogImageUploadGuard.isCurrent(uploadToken)){
   blogImageUploadGuard.finish(uploadToken);
   if(activeBlogImageFile===file)activeBlogImageFile=null;
   if(imageUploadPromise===wrapped)imageUploadPromise=null;
  }
 });
 imageUploadPromise=wrapped;return wrapped;
}
$("blogImageFile").addEventListener("change",()=>{
 const file=$("blogImageFile").files?.[0];if(!file)return;invalidateBlogImageUpload();const status=$("imageStatus");
 if(!/^image\/(jpeg|png|webp|avif)$/.test(file.type)){status.textContent="Use JPEG, PNG, WebP or AVIF.";status.style.color="#b42318";$("blogImageFile").value="";return;}
 if(file.size>25*1024*1024){status.textContent="Original image exceeds the 25 MB processing limit.";status.style.color="#b42318";$("blogImageFile").value="";return;}
 pendingImageFile=file;featuredPosition={x:50,y:50,zoom:1};const previewUrl=URL.createObjectURL(file);if(blogPreviewObjectUrl)URL.revokeObjectURL(blogPreviewObjectUrl);blogPreviewObjectUrl=previewUrl;$("blogImagePreview").src=previewUrl;$("blogImagePreview").classList.remove("hidden");$("editBlogImage").classList.remove("hidden");updateSocialPreview();updateImageDisplayPreviews();
 startBlogImageUpload(file).catch(error=>{if(pendingImageFile===file)pendingImageFile=file;msg(error.message,true);});
});

async function openPositioner(){try{if(pendingImageFile){openCropEditor(await createImageBitmap(pendingImageFile),pendingImageFile,pendingImageFile);return;}if(!featuredImageUrl)return;const response=await fetch(featuredImageUrl,{credentials:"same-origin",cache:"no-store"});if(!response.ok)throw new Error("Could not load the original image.");const blob=await response.blob();openCropEditor(await createImageBitmap(blob),null,blob);}catch(error){msg(error.message,true);}}
$("editBlogImage").addEventListener("click",()=>openPositioner());

$("cropZoom").addEventListener("input",()=>{
 if(!cropBitmap)return;const old=cropScale,next=Number($("cropZoom").value),ratio=next/old,cx=cropCanvas.width/2,cy=cropRectTop+cropRectHeight/2;
 cropScale=next;cropOffsetX=cx-(cx-cropOffsetX)*ratio;cropOffsetY=cy-(cy-cropOffsetY)*ratio;drawCrop();
});
function cropPointerDown(e){if(!cropBitmap||e.button!==undefined&&e.button!==0)return;e.preventDefault();cropDragging=true;cropLastX=e.clientX;cropLastY=e.clientY;cropStage.classList.add("is-dragging");if(cropStage.setPointerCapture&&e.pointerId!==undefined){try{cropStage.setPointerCapture(e.pointerId);}catch{}}}
function cropPointerMove(e){if(!cropDragging||!cropBitmap)return;const r=cropCanvas.getBoundingClientRect();if(!r.width||!r.height)return;cropOffsetX+=(e.clientX-cropLastX)*cropCanvas.width/r.width;cropOffsetY+=(e.clientY-cropLastY)*cropCanvas.height/r.height;cropLastX=e.clientX;cropLastY=e.clientY;drawCrop();}
function cropPointerUp(){cropDragging=false;cropStage.classList.remove("is-dragging");}

$("removeBlogImage").addEventListener("click",()=>{invalidateBlogImageUpload();featuredImageUrl="";thumbnailImageUrl="";pendingImageFile=null;featuredPosition={x:50,y:50,zoom:1};$("blogImageFile").value="";setBlogPreviewSource("");$("blogImagePreview").classList.add("hidden");$("editBlogImage").classList.add("hidden");$("imageStatus").textContent="Image removed from this article. Save the article to apply the change.";updateSocialPreview();updateImageDisplayPreviews();});


function parseImagePosition(value){try{const p=typeof value==="string"?JSON.parse(value):value;return {x:Math.max(0,Math.min(100,Number(p?.x??50))),y:Math.max(0,Math.min(100,Number(p?.y??50))),zoom:Math.max(1,Math.min(3,Number(p?.zoom??1)))}}catch{return {x:50,y:50,zoom:1}}}
function updateImageDisplayPreviews(){
 const hasImage=!!(pendingImageFile||featuredImageUrl);
 $("imageDisplayPreviews").classList.toggle("hidden",!hasImage);
 $("removeBlogImage").classList.toggle("hidden",!hasImage);
 const url=pendingImageFile?$("blogImagePreview").src:featuredImageUrl;
 const stage=$("articleImageStage");
 if(!url){stage.replaceChildren();return;}
 const img=document.createElement("img");img.src=url;img.alt="";img.loading="eager";img.decoding="async";img.style.objectPosition=featuredPosition.x+"% "+featuredPosition.y+"%";img.style.transform="scale("+featuredPosition.zoom+")";img.style.transformOrigin=featuredPosition.x+"% "+featuredPosition.y+"%";stage.replaceChildren(img);
}
function seoReadableContent(){
 const editor=$("bodyEditor"),body=$("body").value||"";
 return String(editor?.innerText||editor?.textContent||body.replace(/^JA-RICH-1:/,"").replace(/<[^>]*>/g," ")).replace(/\s+/g," ").trim();
}
function updateSocialPreview(){
 const title=$("seoTitle").value.trim()||$("title").value.trim()||"Your article title",desc=$("seoDescription").value.trim()||$("excerpt").value.trim()||"Your article description will appear here.";
 updateCmsSocialPreview({title,description:desc,imageUrl:featuredImageUrl,imageAlt:$("imageAlt").value,titleElement:$("socialPreviewTitle"),descriptionElement:$("socialPreviewDescription"),imageElement:$("socialPreviewImage")});
 const seoTitle=$("seoTitle").value.trim(),meta=$("seoDescription").value.trim(),body=$("body").value.trim(),readableText=seoReadableContent(),slug=$("slug").value.trim(),editor=$("bodyEditor");
 // The published template renders the article title as the page's sole H1.
 // Check body H2/H3 separately; a second H1 is neither required nor desirable.
 const markdownHeadings=body.replace(/^JA-RICH-1:/,"");
 const hasMainHeading=!!$("title").value.trim();
 const hasH2=!!editor?.querySelector("h2")||/^##\s+.+/m.test(markdownHeadings);
 const hasH3=!!editor?.querySelector("h3")||/^###\s+.+/m.test(markdownHeadings);
 const hasInternalLink=!!editor?.querySelector('a[href^="/"],a[href^="https://jupiterastro.in"],a[href^="https://www.jupiterastro.in"]')||/\[[^\]]+\]\((?:\/|https?:\/\/(?:www\.)?jupiterastro\.in)/i.test(body);
 const primary=($("seoKeywords").value.split(",")[0]||"").trim().toLocaleLowerCase();
 const containsPrimaryKeyword=!!primary&&$("title").value.toLocaleLowerCase().includes(primary);
 const groups=[
  {id:"seoSearchChecklist",items:[
   {ok:!!$("title").value.trim(),text:"Article has a descriptive title"},
   {ok:seoTitle.length>=30&&seoTitle.length<=60,text:"SEO title is approximately 30–60 characters ("+seoTitle.length+")"},
   {ok:meta.length>=120&&meta.length<=160,text:"Meta description is approximately 120–160 characters ("+meta.length+")"},
   {ok:!!slug&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug),text:"URL slug is lowercase with hyphen-separated words"},
   {ok:containsPrimaryKeyword,text:"Primary keyword is reflected naturally in the title (add a keyword to assess)"},
   {ok:!!$("excerpt").value.trim(),text:"Short introduction is provided"}
  ]},
  {id:"seoContentChecklist",items:[
   {ok:hasMainHeading,text:"Page H1 is provided by the article title"},
   {ok:hasH2,text:"Article body includes an H2 section heading"},
   {ok:true,text:hasH3?"Article body includes an H3 subsection heading":"H3 subsection heading is optional"},
   {ok:readableText.length>=300,text:"Article has substantive content ("+readableText.length+" readable characters; editorial judgement still matters)"},
   {ok:hasInternalLink,text:"Relevant internal JupiterAstro link is included"},
   {ok:readableText.length>=600,text:"Article provides enough context to address its subject in depth"}
  ]},
  {id:"seoImageChecklist",items:[
   {ok:!!featuredImageUrl,text:"Relevant featured image is attached"},
   {ok:!!$("imageAlt").value.trim(),text:"Featured image has descriptive alt text"}
  ]}
 ];
 seoIssues=groups.flatMap(group=>group.items);
 for(const group of groups){const list=$(group.id);if(list)list.innerHTML=renderCmsSeoChecklistItems(group.items);}
}
const keywordStopWords=new Set(("a an and are as at be been being by for from had has have he her hers him his how i if in into is it its itself of on or our ours she that the their them then there these they this those through to was we were what when where which who why will with you your about after again all also any because before between both but can could did do does doing down during each few further get got here just more most no nor not now off once only other out over own same so some such than too under until up very via would article blog read reader guide overview introduction conclusion").split(" "));
function generateBlogKeywordSuggestions(){
 syncEditor();
 const editor=$("bodyEditor"),title=$("title").value||"",excerpt=$("excerpt").value||"",body=seoReadableContent();
 const headings=[...(editor?.querySelectorAll("h1,h2,h3")||[])].map(node=>node.innerText||node.textContent||"").join(" ");
 const source=(title+" "+title+" "+excerpt+" "+headings+" "+body).toLocaleLowerCase();
 const tokens=source.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu)||[],scores=new Map();
 const add=(phrase,weight)=>{const key=phrase.trim().replace(/\s+/g," ");if(key.length<3||keywordStopWords.has(key))return;scores.set(key,(scores.get(key)||0)+weight);};
 tokens.forEach(word=>{if(!keywordStopWords.has(word)&&word.length>2)add(word,1);});
 const phrases=source.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*(?:\s+[\p{L}\p{N}][\p{L}\p{N}'’-]*){1,2}/gu)||[];
 for(const phrase of phrases){const parts=phrase.split(/\s+/);if(parts.some(word=>keywordStopWords.has(word))||parts.some(word=>word.length<3))continue;add(phrase,parts.length===2?2.8:3.5);}
 const titleTerms=(title+" "+headings).toLocaleLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*(?:\s+[\p{L}\p{N}][\p{L}\p{N}'’-]*){1,2}/gu)||[];
 titleTerms.forEach(phrase=>{const parts=phrase.split(/\s+/);if(!parts.some(word=>keywordStopWords.has(word)))add(phrase,5);});
 const current=new Set($("seoKeywords").value.split(",").map(x=>x.trim().toLocaleLowerCase()).filter(Boolean));
 const suggestions=[...scores.entries()].filter(([phrase])=>!current.has(phrase)).sort((a,b)=>b[1]-a[1]||b[0].length-a[0].length).slice(0,8).map(([phrase])=>phrase);
 const wrap=$("keywordSuggestions"),list=$("keywordSuggestionList");if(!wrap||!list)return;
 list.replaceChildren();
 if(!suggestions.length){list.textContent="Add article content to generate suggestions, or all suggested terms may already be listed.";wrap.classList.remove("hidden");return;}
 suggestions.forEach(phrase=>{const button=document.createElement("button");button.type="button";button.className="cms-keyword-chip";button.textContent="+ "+phrase;button.addEventListener("click",()=>{const values=$("seoKeywords").value.split(",").map(x=>x.trim()).filter(Boolean);if(!values.some(x=>x.toLocaleLowerCase()===phrase.toLocaleLowerCase()))values.push(phrase);$("seoKeywords").value=values.join(", ");button.disabled=true;button.textContent="✓ "+phrase;updateSocialPreview();});list.append(button);});
 wrap.classList.remove("hidden");
}

["title","excerpt","seoTitle","seoDescription","slug","body","imageAlt","seoKeywords"].forEach(id=>$(id).addEventListener("input",()=>{updateSeoCounts();updateSocialPreview();}));
$("generateKeywordsBtn").addEventListener("click",generateBlogKeywordSuggestions);
async function loadMediaLibrary(){
 $("mediaLibrary").classList.remove("hidden");$("mediaStatus").textContent="Loading shared images…";
 try{
  const data=await api("/api/cms/images"),images=data.images||[];
  if(!images.length){$("mediaStatus").textContent="No images in the shared library yet.";return;}
  $("mediaGrid").innerHTML=images.map((im,i)=>'<article class="cms-image-library-card"><img class="cms-media-thumb" src="'+escapeHtml(im.thumbnailImageUrl||im.featuredImageUrl)+'" alt=""><button type="button" data-media-index="'+i+'" class="btn secondary cms-image-library-action">Use this image</button>'+(im.thumbnailImageUrl?'<p class="cms-media-ready">Thumbnail ready</p>':'<button type="button" data-media-thumbnail="'+i+'" class="btn secondary cms-image-library-action">Generate thumbnail</button>')+'<button type="button" data-media-delete="'+i+'" class="btn secondary cms-image-library-action cms-media-delete">Delete from library</button></article>').join("");
  $("mediaGrid").querySelectorAll("[data-media-index]").forEach(button=>button.addEventListener("click",()=>{
   const im=images[Number(button.dataset.mediaIndex)];featuredPosition={x:50,y:50,zoom:1};featuredImageUrl=im.featuredImageUrl;thumbnailImageUrl=im.thumbnailImageUrl||"";setBlogPreviewSource(featuredImageUrl);$("blogImagePreview").classList.remove("hidden");$("editBlogImage").classList.remove("hidden");$("imageStatus").textContent="Existing image selected from the shared library.";$("mediaLibrary").classList.add("hidden");updateSocialPreview();updateImageDisplayPreviews();
  }));
  $("mediaGrid").querySelectorAll("[data-media-thumbnail]").forEach(button=>button.addEventListener("click",async()=>{
   const im=images[Number(button.dataset.mediaThumbnail)];if(!im)return;button.disabled=true;button.textContent="Generating…";
   try{const source=await fetch(im.featuredImageUrl,{credentials:"same-origin",cache:"no-store"});if(!source.ok)throw new Error("Could not load the original image.");const bitmap=await createImageBitmap(await source.blob());let thumbnail;try{thumbnail=await createCmsThumbnail(bitmap);}finally{bitmap.close?.();}const form=new FormData();form.append("featuredImageUrl",im.featuredImageUrl);form.append("thumbnail",thumbnail,"thumbnail.webp");const response=await fetch("/api/cms/images/thumbnail",{method:"POST",body:form,credentials:"same-origin",cache:"no-store"}),result=await response.json().catch(()=>({}));if(!response.ok)throw new Error(result.error||"Thumbnail generation failed.");$("mediaStatus").textContent="Thumbnail generated and linked to existing content.";await loadMediaLibrary();}
   catch(error){$("mediaStatus").textContent=error.message;button.disabled=false;button.textContent="Generate thumbnail";}
  }));
  $("mediaGrid").querySelectorAll("[data-media-delete]").forEach(button=>button.addEventListener("click",async()=>{
   const im=images[Number(button.dataset.mediaDelete)];if(!im)return;
   if(!confirm("Delete this image from the shared media library? Images used by any article cannot be deleted."))return;
   button.disabled=true;button.textContent="Deleting…";
   try{await api("/api/cms/images",{method:"DELETE",body:JSON.stringify({featuredImageUrl:im.featuredImageUrl})});$("mediaStatus").textContent="Image deleted from the shared media library.";await loadMediaLibrary();}
   catch(error){$("mediaStatus").textContent=error.message;button.disabled=false;button.textContent="Delete from library";}
  }));
  $("mediaStatus").textContent=(data.truncated?"Showing the first 1,000 media entries. ":"")+images.length+" image sets available. Identical new uploads are automatically reused.";
 }catch(error){$("mediaStatus").textContent=error.message;}
}
$("openMediaLibrary").addEventListener("click",loadMediaLibrary);$("closeMediaLibrary").addEventListener("click",()=>$("mediaLibrary").classList.add("hidden"));

function showSignedOut(){$("welcome").classList.add("hidden");$("signedout").classList.remove("hidden");$("studio").classList.add("hidden");$("signout").classList.add("hidden");$("authorPill").classList.add("hidden");$("studioConnectionError").classList.add("hidden");$("studioConnectionRetry").classList.add("hidden");$("signedout").querySelector(".auth-login").classList.remove("hidden");$("signedout").querySelector(".auth-note:not(#studioConnectionError)").classList.remove("hidden");}
function showStudioConnectionError(message){$("welcome").classList.add("hidden");$("signedout").classList.remove("hidden");$("studio").classList.add("hidden");$("signedout").querySelector(".auth-login").classList.add("hidden");$("signedout").querySelector(".auth-note:not(#studioConnectionError)").classList.add("hidden");$("studioConnectionError").textContent=message||"The sign-in service is temporarily unavailable.";const retry=$("studioConnectionRetry");retry.classList.remove("hidden");retry.disabled=false;}
window.jaHandleStudioSessionExpired=showSignedOut;
let collectionStudioLoad=null;
$("collectionModeTab").addEventListener("click",event=>{
 blogQueueDrawer.close();
 if(collectionStudioLoad)return;
 event.stopImmediatePropagation();
 const button=event.currentTarget;button.disabled=true;
 collectionStudioLoad=import("./collections-studio.js?v=25").catch(error=>{collectionStudioLoad=null;msg("Collections workspace could not be loaded: "+(error?.message||error),true);throw error;}).finally(()=>{button.disabled=false;});
 collectionStudioLoad.then(()=>button.click()).catch(()=>{});
},{capture:true});
$("studioConnectionRetry").addEventListener("click",initialiseStudio);
$("signout").addEventListener("click",async()=>{const button=$("signout");button.disabled=true;try{await fetch("/api/session",{method:"DELETE",credentials:"same-origin",cache:"no-store",signal:AbortSignal.timeout(8000)});}finally{location.replace("/");}});
async function initialiseStudio(){const retry=$("studioConnectionRetry");retry.disabled=true;try{await loadArticles();$("welcome").classList.add("hidden");$("authorEmail").textContent=accountEmail;$("authorPill").classList.toggle("hidden",!accountEmail);$("signedout").classList.add("hidden");$("studio").classList.remove("hidden");$("signout").classList.remove("hidden");clearForm();requestAnimationFrame(()=>setTimeout(async()=>{if(document.visibilityState==="visible")await restoreBlogRecovery();},250));}catch(error){if(error?.status===401||error?.status===403){showSignedOut();return;}showStudioConnectionError(error.message||"Unable to connect to the Jupiter Astro editorial service.");}finally{retry.disabled=false;}}
initialiseStudio();
