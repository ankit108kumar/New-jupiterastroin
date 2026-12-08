// Shared rich-content actions for Blog Studio and Collections Studio.
import { buildLogicalTableGrid } from "./rich-content-table-grid.js";
const $=(tag,attrs={})=>{const node=document.createElement(tag);for(const [key,value] of Object.entries(attrs)){if(key==="text")node.textContent=value;else node.setAttribute(key,value);}return node;};
function selectionRange(editor){const selection=window.getSelection();if(!selection?.rangeCount)return null;const range=selection.getRangeAt(0);return editor.contains(range.commonAncestorContainer)?range:null;}
function replaceSelection(editor,node){const range=selectionRange(editor);if(range){range.deleteContents();range.insertNode(node);range.setStartAfter(node);range.collapse(true);const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);}else editor.append(node);editor.focus();}
function wrapSelection(editor,tag,attrs={}){const range=selectionRange(editor);const wrapper=$(tag,attrs);if(range&&!range.collapsed){wrapper.append(range.extractContents());range.insertNode(wrapper);}else{const p=editor.querySelector(":scope > p:last-child")||editor.appendChild($("p"));wrapper.append(document.createElement("br"));p.after(wrapper);}editor.focus();}
function wrapCallout(editor,kind){const range=selectionRange(editor);let node=range?.startContainer;if(node?.nodeType===3)node=node.parentElement;const block=node?.closest("p");if(block&&editor.contains(block)){const box=$("blockquote",{"data-ja-callout":kind});while(block.firstChild)box.append(block.firstChild);block.replaceWith(box);editor.focus();return;}wrapSelection(editor,"blockquote",{"data-ja-callout":kind});}
function addButton(toolbar,label,title,action){const b=$("button",{type:"button",class:"tool ja-rich-action",title,"aria-label":title});b.textContent=label;b.addEventListener("mousedown",e=>e.preventDefault());b.addEventListener("click",()=>action());toolbar.append(b);return b;}
function activeCell(editor){const range=selectionRange(editor);let node=range?.startContainer;if(node?.nodeType===3)node=node.parentElement;const cell=node?.closest("td,th");return cell&&editor.contains(cell)?cell:null;}
function tableAction(editor,action,onChange){
 const cell=activeCell(editor);if(!cell){alert("Place the cursor inside a table cell first.");return;}
 const row=cell.closest("tr"),table=cell.closest("table"),rows=Array.from(table.rows),mapping=buildLogicalTableGrid(rows),position=mapping.placements.get(cell);
 if(!position){alert("Could not determine this cell's logical table position.");return;}
 const rowIndex=rows.indexOf(row),column=position.column,endColumn=column+position.colSpan;
 if(action==="row-below"||action==="row-above"){const next=row.cloneNode(true);for(const c of next.cells)c.innerHTML="<br>";if(action==="row-below")row.after(next);else row.before(next);}
 if(action==="row-delete"){if(rows.length===1){alert("A table must contain at least one row.");return;}row.remove();}
 if(action==="column-right"){
  const boundary=endColumn;
  for(const tr of rows){
   const rowIndex=rows.indexOf(tr),cells=Array.from(tr.cells),left=mapping.grid[rowIndex]?.[boundary-1],rightAtBoundary=mapping.grid[rowIndex]?.[boundary];
   if(left&&left===rightAtBoundary){const p=mapping.placements.get(left);if(p?.row===rowIndex)left.setAttribute("colspan",String(p.colSpan+1));continue;}
   let handled=false;
   for(const candidate of cells){
    const p=mapping.placements.get(candidate);if(!p)continue;
    const cellEnd=p.column+p.colSpan;
    if(p.column<boundary&&cellEnd>boundary){candidate.setAttribute("colspan",String(p.colSpan+1));handled=true;break;}
    if(p.column>=boundary){const fresh=$(candidate.tagName==="TH"?"th":"td");fresh.innerHTML="<br>";candidate.before(fresh);handled=true;break;}
   }
   if(!handled){const fresh=$(cells.at(-1)?.tagName==="TH"?"th":"td");fresh.innerHTML="<br>";tr.append(fresh);}
  }
 }
 if(action==="column-delete"){
  if(mapping.width<=1){alert("A table must contain at least one column.");return;}
  const changed=new Set();
  for(const tr of rows)for(const candidate of Array.from(tr.cells)){
   if(changed.has(candidate))continue;const p=mapping.placements.get(candidate);if(!p)continue;
   if(p.column<=column&&column<p.column+p.colSpan){if(p.colSpan>1)candidate.setAttribute("colspan",String(p.colSpan-1));else candidate.remove();changed.add(candidate);}
  }
 }
 if(action==="merge-right"){
  const right=mapping.grid[rowIndex]?.[endColumn],rightPosition=right&&mapping.placements.get(right);
  if(!right||!rightPosition||rightPosition.row!==rowIndex||rightPosition.column!==endColumn||rightPosition.rowSpan!==position.rowSpan){alert("There is no unmerged adjacent cell with a matching row span to the right.");return;}
  if(cell.textContent.trim()&&right.textContent.trim())cell.append(document.createTextNode(" "));
  while(right.firstChild)cell.append(right.firstChild);
  cell.setAttribute("colspan",String(Math.min(100,position.colSpan+rightPosition.colSpan)));right.remove();
 }
 if(action==="split-right"){
  if(position.colSpan<2){alert("This cell is not horizontally merged.");return;}
  cell.setAttribute("colspan",String(position.colSpan-1));const fresh=$(cell.tagName==="TH"?"th":"td");fresh.innerHTML="<br>";if(position.rowSpan>1)fresh.setAttribute("rowspan",String(position.rowSpan));cell.after(fresh);
 }
 if(action==="header"){const next=$(cell.tagName==="TH"?"td":"th");next.innerHTML=cell.innerHTML;for(const attr of ["colspan","rowspan","style"])if(cell.hasAttribute(attr))next.setAttribute(attr,cell.getAttribute(attr));cell.replaceWith(next);}
 editor.focus();onChange();
}
async function blobFromCanvas(canvas,type,quality){return new Promise(resolve=>canvas.toBlob(resolve,type,quality));}
async function uploadInlineImage(file){
 const bitmap=await createImageBitmap(file);
 const maxSide=8000,scale=Math.min(1,maxSide/Math.max(bitmap.width,bitmap.height),Math.sqrt(40000000/(bitmap.width*bitmap.height)));
 const canvas=$("canvas");canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));canvas.getContext("2d").drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close?.();
 let original=await blobFromCanvas(canvas,"image/webp",.86);if(!original)throw new Error("Your browser could not prepare this image.");
 if(original.size>5*1024*1024)throw new Error("Inline image exceeds the 5 MB upload limit after optimisation.");
 const thumbCanvas=$("canvas");const thumbScale=Math.min(1,960/Math.max(canvas.width,canvas.height));thumbCanvas.width=Math.max(1,Math.round(canvas.width*thumbScale));thumbCanvas.height=Math.max(1,Math.round(canvas.height*thumbScale));thumbCanvas.getContext("2d").drawImage(canvas,0,0,thumbCanvas.width,thumbCanvas.height);
 let thumbnail=null;for(const quality of [.76,.64,.52]){thumbnail=await blobFromCanvas(thumbCanvas,"image/webp",quality);if(thumbnail&&thumbnail.size<=512*1024)break;}
 if(!thumbnail||thumbnail.size>512*1024)throw new Error("Could not create a small preview image.");
 const form=new FormData();form.append("featured",original,"inline.webp");form.append("thumbnail",thumbnail,"thumbnail.webp");
 const response=await fetch("/api/cms/images",{method:"POST",body:form,credentials:"same-origin",cache:"no-store"}),result=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error(result.error||"Image upload failed.");
 return result.featuredImageUrl;
}
export function installRichContentEnhancements(editor,onChange){
 if(!editor||editor.dataset.jaRichEnhancements==="1")return;
 const field=editor.closest(".field")||editor.parentElement;
 const toolbar=field?.querySelector(".editor-toolbar-row .ribbon-toolbar")||field?.querySelector(".editor-toolbar-row .toolbar")||field?.querySelector(".toolbar")||editor.parentElement?.querySelector(".toolbar");
 if(!toolbar)return;
 editor.dataset.jaRichEnhancements="1";
 addButton(toolbar,"H₁","Heading 1",()=>{editor.focus();document.execCommand("formatBlock",false,"H1");onChange();});
 addButton(toolbar,"</>","Code block",()=>{const selected=window.getSelection()?.toString()||"";const source=selected||prompt("Enter or paste code for the code block:");if(source===null||source==="")return;const pre=$("pre"),code=$("code");code.textContent=source;pre.append(code);replaceSelection(editor,pre);onChange();});
 addButton(toolbar,"▤","Callout box",()=>{const kind=(prompt("Callout type: note, important, or warning","note")||"").toLowerCase();if(!["note","important","warning"].includes(kind))return;wrapCallout(editor,kind);onChange();});
 addButton(toolbar,"▣","Collapsible section",()=>{const heading=prompt("Section heading:","Read more");if(!heading?.trim())return;const details=$("details"),summary=$("summary");summary.textContent=heading.trim();details.append(summary);const range=selectionRange(editor);if(range&&!range.collapsed)details.append(range.extractContents());else{const p=$("p");p.append(document.createElement("br"));details.append(p);}replaceSelection(editor,details);onChange();});
 addButton(toolbar,"¶","Expandable references",()=>{let details=editor.querySelector("details[data-ja-references]"),list=details?.querySelector("ol[data-ja-footnotes]");if(!details){details=$("details",{"data-ja-references":"1"});const summary=$("summary");summary.textContent="References & source notes";list=$("ol",{"data-ja-footnotes":"1"});details.append(summary,list);editor.append(details);}const note=prompt("Add a reference or source note:");if(!note?.trim())return;const item=$("li");item.textContent=note.trim();list.append(item);onChange();});
 addButton(toolbar,"¹","Insert numbered footnote",()=>{const note=prompt("Footnote or reference text:");if(!note?.trim())return;let details=editor.querySelector("details[data-ja-references]"),list=details?.querySelector("ol[data-ja-footnotes]");if(!details){details=$("details",{"data-ja-references":"1"});const summary=$("summary");summary.textContent="References & footnotes";list=$("ol",{"data-ja-footnotes":"1"});details.append(summary,list);editor.append(details);}if(!list){list=$("ol",{"data-ja-footnotes":"1"});details.append(list);}const number=list.querySelectorAll("li[data-ja-footnote]").length+1,id="ja-fn-"+number,refId=id+"-ref",sup=$("sup"),link=$("a",{href:"#"+id,id:refId});link.textContent=String(number);sup.append(link);replaceSelection(editor,sup);const item=$("li",{id,"data-ja-footnote":"1"});item.append(document.createTextNode(note.trim()+" "));const back=$("a",{href:"#"+refId,"aria-label":"Return to footnote reference"});back.textContent="↩";item.append(back);list.append(item);details.open=false;onChange();});
 addButton(toolbar,"▧","Insert inline image",()=>{const savedRange=selectionRange(editor)?.cloneRange()||null;const picker=$("input",{type:"file",accept:"image/jpeg,image/png,image/webp,image/avif"});picker.hidden=true;document.body.append(picker);picker.addEventListener("change",async()=>{const file=picker.files?.[0];picker.remove();if(!file)return;if(file.size>5*1024*1024){alert("Choose an image no larger than 5 MB.");return;}const alt=prompt("Image alt text (required for accessibility):");if(!alt?.trim()){alert("Please provide descriptive alt text.");return;}const caption=prompt("Optional image caption:","");try{const url=await uploadInlineImage(file),figure=$("figure"),img=$("img",{src:url,alt:alt.trim()});figure.append(img);if(savedRange){const selection=window.getSelection();selection.removeAllRanges();selection.addRange(savedRange);}if(caption?.trim()){const figcaption=$("figcaption");figcaption.textContent=caption.trim();figure.append(figcaption);}replaceSelection(editor,figure);onChange();}catch(error){alert(error.message||"Unable to upload this image.");}});picker.click();});
 addButton(toolbar,"▦","Insert structured content block",()=>{const types=[["definition","Definition / terminology"],["verse","Sanskrit verse or mantra"],["example","Worked example"],["takeaway","Key takeaway"],["quotation","Quotation"],["source","Source attribution"]];const choice=prompt("Choose block type:\n"+types.map((x,i)=>(i+1)+". "+x[1]).join("\n"),"1");const type=types[Number(choice)-1]?.[0];if(!type)return;const title=prompt("Block heading:",types[Number(choice)-1][1]);if(!title?.trim())return;const block=$("div",{"data-ja-block":type}),heading=$("h3");heading.textContent=title.trim();block.append(heading);const range=selectionRange(editor);if(range&&!range.collapsed)block.append(range.extractContents());else{const p=$("p");p.append(document.createElement("br"));block.append(p);}replaceSelection(editor,block);onChange();});
 addButton(toolbar,"↧","Add table row below",()=>tableAction(editor,"row-below",onChange));
 addButton(toolbar,"↥","Add table row above",()=>tableAction(editor,"row-above",onChange));
 addButton(toolbar,"↦","Add table column right",()=>tableAction(editor,"column-right",onChange));
 addButton(toolbar,"×r","Delete table row",()=>tableAction(editor,"row-delete",onChange));
 addButton(toolbar,"×c","Delete table column",()=>tableAction(editor,"column-delete",onChange));
 addButton(toolbar,"⇥","Merge cell right",()=>tableAction(editor,"merge-right",onChange));
 addButton(toolbar,"⇤","Split merged cell",()=>tableAction(editor,"split-right",onChange));
 addButton(toolbar,"TH","Toggle header cell",()=>tableAction(editor,"header",onChange));
 const referenceDetails=editor.querySelector("details[data-ja-references]");if(referenceDetails)referenceDetails.open=false;
 const size=$("select",{class:"ja-rich-select ja-rich-size", "aria-label":"Selected text size",title:"Apply saved font size"});size.append($("option",{value:"",text:"Size"}));for(const n of [12,13,14,15,16,18,20,22,24,28,32])size.append($("option",{value:String(n),text:n+" px"}));size.addEventListener("change",()=>{const n=Number(size.value);if(!n)return;const range=selectionRange(editor);if(!range||range.collapsed){alert("Select text before applying a custom font size.");size.value="";return;}const span=$("span");span.style.fontSize=n+"px";span.append(range.extractContents());range.insertNode(span);editor.focus();size.value="";onChange();});toolbar.append(size);
 const leading=$("select",{class:"ja-rich-select ja-rich-leading","aria-label":"Paragraph line spacing",title:"Apply saved line spacing"});leading.append($("option",{value:"",text:"Line spacing"}));for(const n of ["1.2","1.4","1.5","1.6","1.8","2","2.2"])leading.append($("option",{value:n,text:n+"×"}));leading.addEventListener("change",()=>{const value=leading.value;if(!value)return;const range=selectionRange(editor);let node=range?.startContainer;if(node?.nodeType===3)node=node.parentElement;const block=node?.closest("p,h1,h2,h3,li,blockquote,div");if(!block||!editor.contains(block)){alert("Place the cursor in a paragraph or select a paragraph first.");leading.value="";return;}block.style.lineHeight=value;editor.focus();leading.value="";onChange();});toolbar.append(leading);
}