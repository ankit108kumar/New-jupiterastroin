const $=id=>document.getElementById(id);
let role="contributor",entries=[],editingId=null,featuredImageUrl="",featuredPosition={x:50,y:50,zoom:1},activeMode="blog";
const labels={mantra:"Mantras",story:"Ancient Stories",scripture:"Scriptures",wisdom:"Traditional Wisdom",aarti:"Aarti",chalisa:"Chalisa",stotram:"Stotram",ashtakam:"Ashtakam","puja-vidhi":"Puja Vidhi",other:"Other"};
const esc=s=>String(s||"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
async function api(path,options={}){const response=await fetch(path,{...options,credentials:"same-origin",cache:"no-store",headers:options.body instanceof FormData?options.headers:{"Content-Type":"application/json",...options.headers}});const data=await response.json().catch(()=>({error:"Unexpected server response."}));if(response.status===401)throw new Error(data.error||"Your session has expired. Sign in again.");if(!response.ok)throw new Error(data.error||"Request failed.");return data;}
function notice(text,error=false){$("collectionNotice").textContent=text;$("collectionNotice").className="status show"+(error?" error":"");}
function structuredFromForm(){return {source:$("collectionSource").value,tradition:$("collectionTradition").value,sanskrit:$("collectionSanskrit").value,transliteration:$("collectionTransliteration").value,translation:$("collectionTranslation").value,word_meaning:$("collectionWordMeaning").value,characters:$("collectionCharacters").value,lesson:$("collectionLesson").value||$("collectionLessonWisdom").value,scripture:$("collectionScripture").value,chapter:$("collectionChapter").value,verse:$("collectionVerse").value};}
function setTypeFields(){const type=$("collectionType").value;document.querySelectorAll(".collection-meta-field").forEach(el=>{el.classList.toggle("hidden",!el.dataset.types.split(" ").includes(type));});}
function syncImagePosition(){$('collectionImageX').value=featuredPosition.x;$('collectionImageY').value=featuredPosition.y;$('collectionImageZoom').value=featuredPosition.zoom;}
function setImage(url){featuredImageUrl=url||"";$("collectionImagePreview").src=featuredImageUrl;$("collectionImagePreview").classList.toggle("hidden",!featuredImageUrl);$("collectionImageStatus").textContent=featuredImageUrl?"Featured image selected from the shared media library.":"No image selected.";syncImagePosition();}
function clearForm(){
 editingId=null;featuredPosition={x:50,y:50,zoom:1};$("collectionForm").reset();syncImagePosition();$("collectionType").value="mantra";$("collectionImageFile").value="";$("collectionImageAlt").value="";$("collectionSeoTitle").value="";$("collectionSeoDescription").value="";$("collectionSeoKeywords").value="";$("collectionBody").value="";setImage("");setTypeFields();$("collectionStatus").value="pending";$("collectionFormTitle").textContent="Create a collection entry";$("collectionSave").textContent=role==="editor"?"Publish entry":"Submit for approval";$("collectionNew").classList.add("hidden");$("collectionDelete").classList.add("hidden");$("collectionEditorControls").classList.toggle("hidden",role!=="editor");$("collectionNotice").classList.remove("show");$("collectionMediaGrid").classList.add("hidden");
}
function counts(){const count=id=>entries.filter(x=>x.status===id).length;$("collectionCountAll").textContent=entries.length;$("collectionCountPending").textContent=count("pending");$("collectionCountPublished").textContent=count("published");$("collectionCountRejected").textContent=count("rejected");}
function renderList(){
 counts();const list=$("collectionList");
 if(!entries.length){list.innerHTML='<div class="empty">No collection entries yet. Create your first entry.</div>';return;}
 list.innerHTML=entries.map(e=>'<div class="item"><div class="itemtop"><h3>'+esc(e.title)+'</h3><span class="tag '+esc(e.status)+'">'+esc(e.status)+'</span></div><small class="collection-entry-meta">'+esc(labels[e.collection_type]||"Traditional Wisdom")+' · '+esc(e.updated_at?.slice(0,10)||"")+'</small>'+(role==="editor"?'<button type="button" data-collection-edit="'+e.id+'">Review / Edit</button>':'<small>Submitted for editorial review</small>')+(e.status==="published"&&role==="editor"?' <a href="/collections/'+encodeURIComponent(e.slug)+'.html" target="_blank" rel="noopener">View</a>':"")+'</div>').join("");
 list.querySelectorAll("[data-collection-edit]").forEach(b=>b.addEventListener("click",()=>loadEntry(Number(b.dataset.collectionEdit))));
}
async function loadEntries(){const data=await api("/api/cms/collections");role=data.role;entries=data.entries||[];$("collectionRoleTag").textContent=role==="editor"?"Authorised editor":"Contributor";$("collectionListTitle").textContent=role==="editor"?"Editorial queue & collections":"My collection submissions";$("collectionEditorControls").classList.toggle("hidden",role!=="editor");$("collectionBrowseMedia").classList.toggle("hidden",role!=="editor");renderList();}
function loadEntry(id){
 if(role!=="editor"){notice("Your collection entry has been submitted. Only authorised editors can modify submitted entries.",true);return;}
 const e=entries.find(x=>x.id===id);if(!e)return;
 let data={};try{data=JSON.parse(e.structured_data||"{}")}catch{}
 editingId=id;$("collectionTitle").value=e.title||"";$("collectionSlug").value=e.slug||"";$("collectionType").value=e.collection_type||"wisdom";$("collectionAuthor").value=e.author||"";$("collectionSummary").value=e.summary||"";$("collectionBody").value=e.body||"";
 $("collectionSource").value=data.source||"";$("collectionTradition").value=data.tradition||"";$("collectionSanskrit").value=data.sanskrit||"";$("collectionTransliteration").value=data.transliteration||"";$("collectionTranslation").value=data.translation||"";$("collectionWordMeaning").value=data.word_meaning||"";$("collectionCharacters").value=data.characters||"";$("collectionLesson").value=data.lesson||"";$("collectionScripture").value=data.scripture||"";$("collectionChapter").value=data.chapter||"";$("collectionVerse").value=data.verse||"";$("collectionLessonWisdom").value=data.lesson||"";
 featuredPosition=(()=>{try{return JSON.parse(e.featured_image_position||'{"x":50,"y":50,"zoom":1}')}catch{return {x:50,y:50,zoom:1}}})();setImage(e.featured_image_url||"");$("collectionImageAlt").value=e.image_alt||"";$("collectionSeoTitle").value=e.seo_title||"";$("collectionSeoDescription").value=e.seo_description||"";$("collectionSeoKeywords").value=e.seo_keywords||"";$("collectionStatus").value=e.status||"pending";setTypeFields();
 $("collectionFormTitle").textContent="Review and edit collection entry";$("collectionSave").textContent="Save collection entry";$("collectionNew").classList.remove("hidden");$("collectionDelete").classList.toggle("hidden",role!=="editor");$("collectionEditorControls").classList.toggle("hidden",role!=="editor");window.scrollTo({top:0,behavior:"smooth"});
}
async function uploadImage(){
 const file=$("collectionImageFile").files?.[0];if(!file)return featuredImageUrl;
 if(file.size>5*1024*1024)throw new Error("Image exceeds the 5 MB upload limit.");
 if(!["image/jpeg","image/webp"].includes(file.type))throw new Error("Use a JPEG or WebP image.");
 const form=new FormData();form.append("featured",file);
 const result=await api("/api/cms/images",{method:"POST",body:form});
 featuredImageUrl=result.featuredImageUrl;$("collectionImageStatus").textContent=result.reused?"An identical image already exists in the shared library and has been reused.":"Image uploaded to the shared media library.";
 return featuredImageUrl;
}
async function browseMedia(){
 const grid=$("collectionMediaGrid");grid.classList.remove("hidden");grid.innerHTML='<p class="hint">Loading shared media…</p>';
 try{
  const data=await api("/api/cms/images"),images=data.images||[];
  if(!images.length){grid.innerHTML='<p class="hint">No images available in the shared library.</p>';return;}
  grid.innerHTML=images.map((im,i)=>'<button type="button" data-collection-image="'+i+'" style="border:1px solid var(--line);border-radius:9px;padding:6px;background:#fff;text-align:left;cursor:pointer"><img src="'+esc(im.featuredImageUrl)+'" alt="" style="display:block;width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:6px"><small>Select image</small></button>').join("");
  grid.querySelectorAll("[data-collection-image]").forEach(b=>b.addEventListener("click",()=>{const im=images[Number(b.dataset.collectionImage)];$("collectionImageFile").value="";setImage(im.featuredImageUrl);grid.classList.add("hidden");}));
 }catch(error){grid.innerHTML='<p class="hint">'+esc(error.message)+'</p>';}
}
$("collectionModeTab").addEventListener("click",async()=>{
 activeMode="collection";$("blogModeTab").classList.remove("active");$("blogModeTab").setAttribute("aria-selected","false");$("collectionModeTab").classList.add("active");$("collectionModeTab").setAttribute("aria-selected","true");$("blogWorkspace").classList.add("hidden");$("collectionsWorkspace").classList.remove("hidden");
 try{await loadEntries();if(!editingId)clearForm();}catch(error){notice(error.message,true);}
});
$("blogModeTab").addEventListener("click",()=>{activeMode="blog";$("collectionModeTab").classList.remove("active");$("collectionModeTab").setAttribute("aria-selected","false");$("blogModeTab").classList.add("active");$("blogModeTab").setAttribute("aria-selected","true");$("collectionsWorkspace").classList.add("hidden");$("blogWorkspace").classList.remove("hidden");});
$("collectionType").addEventListener("change",setTypeFields);
["collectionImageX","collectionImageY","collectionImageZoom"].forEach(id=>$(id).addEventListener("input",()=>{featuredPosition={x:Number($("collectionImageX").value),y:Number($("collectionImageY").value),zoom:Number($("collectionImageZoom").value)};}));
$("collectionImageFile").addEventListener("change",()=>{const file=$("collectionImageFile").files?.[0];if(!file)return;const url=URL.createObjectURL(file);$("collectionImagePreview").src=url;$("collectionImagePreview").classList.remove("hidden");$("collectionImageStatus").textContent="Image selected. It will be uploaded to the shared media library when saved.";});
$("collectionBrowseMedia").addEventListener("click",browseMedia);
$("collectionForm").addEventListener("submit",async event=>{
 event.preventDefault();const title=$("collectionTitle").value.trim(),body=$("collectionBody").value.trim();if(!title||!body){notice("Please enter a title and entry content.",true);return;}
 const button=$("collectionSave");button.disabled=true;button.textContent="Saving…";
 try{
  await uploadImage();
  const payload={title,slug:$("collectionSlug").value,collection_type:$("collectionType").value,summary:$("collectionSummary").value,body,structured_data:structuredFromForm(),author:$("collectionAuthor").value,featured_image_url:featuredImageUrl,featured_image_position:featuredPosition,image_alt:$("collectionImageAlt").value,seo_title:$("collectionSeoTitle").value,seo_description:$("collectionSeoDescription").value,seo_keywords:$("collectionSeoKeywords").value};
  if(role==="editor"){payload.status=$("collectionStatus").value;payload.publish=payload.status==="published";}
  const result=editingId?await api("/api/cms/collections/"+editingId,{method:"PUT",body:JSON.stringify(payload)}):await api("/api/cms/collections",{method:"POST",body:JSON.stringify(payload)});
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
