const escapeHtml=value=>String(value??"").replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));

export function renderCmsSeoChecklistItems(items=[]){
 return items.map(item=>'<li class="'+(item.ok?"is-ok":"is-pending")+'"><span aria-hidden="true">'+(item.ok?"✓":"○")+'</span>'+escapeHtml(item.text)+'</li>').join("");
}

export function cmsSeoCharacterCounts(title="",description=""){
 return {titleCount:String(title??"").length,descriptionCount:String(description??"").length};
}

export function updateCmsSeoCharacterCounts({title="",description="",titleCountElement,descriptionCountElement}={}){
 const counts=cmsSeoCharacterCounts(title,description);
 if(titleCountElement)titleCountElement.textContent=String(counts.titleCount);
 if(descriptionCountElement)descriptionCountElement.textContent=String(counts.descriptionCount);
 return counts;
}

export function updateCmsSocialPreview({title,description,imageUrl="",imageAlt="",titleElement,descriptionElement,imageElement}={}){
 if(titleElement)titleElement.textContent=title||"Your title";
 if(descriptionElement)descriptionElement.textContent=description||"Your description will appear here.";
 if(!imageElement)return;
 if(imageUrl){imageElement.src=imageUrl;imageElement.alt=imageAlt||title||"";imageElement.classList.remove("hidden");}
 else{imageElement.removeAttribute("src");imageElement.alt="";imageElement.classList.add("hidden");}
}
