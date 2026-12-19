// Shared rich-content actions for Blog Studio and Collections Studio.
import { buildLogicalTableGrid } from "./rich-content-table-grid.js";
const $=(tag,attrs={})=>{const node=document.createElement(tag);for(const [key,value] of Object.entries(attrs)){if(key==="text")node.textContent=value;else node.setAttribute(key,value);}return node;};

const editorHistories=new WeakMap();
function selectionSnapshot(editor){
 const selection=window.getSelection();if(!selection?.rangeCount)return null;const range=selection.getRangeAt(0);if(!editor.contains(range.commonAncestorContainer))return null;
 const locate=node=>{const path=[];while(node&&node!==editor){const parent=node.parentNode;if(!parent)return null;path.unshift(Array.prototype.indexOf.call(parent.childNodes,node));node=parent;}return node===editor?path:null;};
 return {start:locate(range.startContainer),startOffset:range.startOffset,end:locate(range.endContainer),endOffset:range.endOffset};
}
function restoreEditorSelection(editor,snapshot){
 if(!snapshot)return;const resolve=path=>path?.reduce((node,index)=>node?.childNodes?.[index]||null,editor)||editor;
 try{const start=resolve(snapshot.start),end=resolve(snapshot.end),range=document.createRange(),offset=(node,value)=>Math.min(value,node.nodeType===3?node.length:node.childNodes.length);range.setStart(start,offset(start,snapshot.startOffset));range.setEnd(end,offset(end,snapshot.endOffset));const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);}catch{}
}
function editorState(editor){const snapshot=editor.cloneNode(true);snapshot.querySelectorAll("[data-ja-selection-bookmark]").forEach(node=>node.remove());return {html:snapshot.innerHTML,style:editor.getAttribute("style"),lang:editor.getAttribute("lang"),whitespace:editor.classList.contains("ja-show-whitespace"),selection:selectionSnapshot(editor)};}
function sameEditorState(a,b){return a.html===b.html&&a.style===b.style&&a.lang===b.lang&&a.whitespace===b.whitespace;}
export function resetRichEditorHistory(editor){
 if(!editor)return;const state=editorState(editor),existing=editorHistories.get(editor);if(existing){existing.undo.length=0;existing.redo.length=0;existing.current=state;existing.restoring=false;existing.lastRecordedAt=0;}else editorHistories.set(editor,{undo:[],redo:[],current:state,restoring:false,lastRecordedAt:0});
}
export function recordRichEditorChange(editor){
 const history=editorHistories.get(editor);if(!history||history.restoring)return;const next=editorState(editor);if(sameEditorState(next,history.current))return;const now=Date.now();if(!history.lastRecordedAt||now-history.lastRecordedAt>1000){history.undo.push(history.current);if(history.undo.length>100)history.undo.shift();}history.current=next;history.lastRecordedAt=now;history.redo.length=0;
}
export function installRichEditorHistory(editor,onChange){
 if(!editor||editor.dataset.jaHistoryInstalled==="1")return;editor.dataset.jaHistoryInstalled="1";resetRichEditorHistory(editor);const history=editorHistories.get(editor);
 const apply=state=>{history.restoring=true;try{editor.innerHTML=state.html;if(state.style===null)editor.removeAttribute("style");else editor.setAttribute("style",state.style);if(state.lang===null)editor.removeAttribute("lang");else editor.setAttribute("lang",state.lang);editor.classList.toggle("ja-show-whitespace",!!state.whitespace);const whitespaceButton=document.getElementById(editor.id==="bodyEditor"?"toggleBlogWhitespace":editor.id==="collectionBodyEditor"?"toggleCollectionWhitespace":"");if(whitespaceButton){whitespaceButton.setAttribute("aria-pressed",String(!!state.whitespace));whitespaceButton.textContent=state.whitespace?"¶ Hide marks":"¶";whitespaceButton.title=state.whitespace?"Hide non-printing characters":"Show non-printing characters";whitespaceButton.setAttribute("aria-label",whitespaceButton.title);}history.current=state;editor.focus();restoreEditorSelection(editor,state.selection);onChange?.();}finally{history.restoring=false;}};
 const undo=()=>{if(!history.undo.length)return;history.redo.push(editorState(editor));history.lastRecordedAt=0;apply(history.undo.pop());};
 const redo=()=>{if(!history.redo.length)return;history.undo.push(editorState(editor));history.lastRecordedAt=0;apply(history.redo.pop());};
 editor.addEventListener("keydown",event=>{if(!(event.ctrlKey||event.metaKey)||event.altKey)return;const key=event.key.toLowerCase();if(key==="z"||key==="y"){event.preventDefault();event.stopImmediatePropagation();if(key==="y"||event.shiftKey)redo();else undo();}},true);
 editor.addEventListener("beforeinput",event=>{if(event.inputType==="historyUndo"||event.inputType==="historyRedo"){event.preventDefault();if(event.inputType==="historyUndo")undo();else redo();}},true);
 const toolbar=editor.closest(".field")?.querySelector(".editor-toolbar-row .toolbar")||editor.parentElement?.querySelector(".toolbar");
 toolbar?.addEventListener("click",event=>{const button=event.target.closest('button[data-command="undo"],button[data-command="redo"],button[data-collection-command="undo"],button[data-collection-command="redo"]');if(!button)return;event.preventDefault();event.stopImmediatePropagation();if((button.dataset.command||button.dataset.collectionCommand)==="undo")undo();else redo();},true);
}

function selectionRange(editor){const selection=window.getSelection();if(!selection?.rangeCount)return null;const range=selection.getRangeAt(0);return editor.contains(range.commonAncestorContainer)?range:null;}

function unwrapQuote(quote){
 const parent=quote?.parentNode;if(!parent)return false;
 while(quote.firstChild)parent.insertBefore(quote.firstChild,quote);
 quote.remove();return true;
}
function wrapQuotedBlock(block){
 if(!block?.parentNode)return false;
 const quote=document.createElement("blockquote");
 if(block.tagName==="LI"){
  while(block.firstChild)quote.append(block.firstChild);
  block.append(quote);
 }else{
  block.before(quote);quote.append(block);
 }
 return true;
}
export function toggleRichEditorQuote(editor){
 if(!editor)return false;
 const range=selectionRange(editor);if(!range)return false;
 const bookmark=saveRichEditorSelection(editor);
 if(!bookmark)return false;
 const selectedQuote=(()=>{
  let node=range.startContainer;if(node?.nodeType===3)node=node.parentElement;
  const quote=node?.closest("blockquote");
  return quote&&editor.contains(quote)?quote:null;
 })();
 let changed=false;
 if(selectedQuote){
  changed=unwrapQuote(selectedQuote);
 }else{
  let blocks=[];
  if(range.collapsed){
   let node=range.startContainer;if(node?.nodeType===3)node=node.parentElement;
   const block=node?.closest("p,h1,h2,h3,h4,h5,h6,li,pre,ul,ol,div");
   if(block&&editor.contains(block)&&block!==editor)blocks=[block];
  }else{
   blocks=[...editor.querySelectorAll("p,h1,h2,h3,h4,h5,h6,li,pre")]
    .filter(block=>{try{return range.intersectsNode(block);}catch{return false;}});
   // Prefer the outer selected block when a selection intersects nested block markup.
   blocks=blocks.filter(block=>!blocks.some(other=>other!==block&&other.contains(block)));
  }
  if(!blocks.length){
   const p=document.createElement("p"),quote=document.createElement("blockquote");
   p.append(bookmark.start);if(bookmark.end)p.append(bookmark.end);
   p.append(document.createElement("br"));quote.append(p);editor.append(quote);
   changed=true;
  }else changed=blocks.every(wrapQuotedBlock);
 }
 const restored=restoreRichEditorSelection(bookmark);
 editor.focus();
 return changed&&restored;
}
function insertNonBreakingSpace(target){
 if(!target)return false;
 if(target.isContentEditable){
  const editor=target.closest?.('[contenteditable="true"]')||target;
  const range=selectionRange(editor);if(!range)return false;
  range.deleteContents();
  const text=document.createTextNode("\u00a0");
  range.insertNode(text);range.setStartAfter(text);range.collapse(true);
  const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);
  editor.focus();
  editor.dispatchEvent(new Event("input",{bubbles:true}));
  return true;
 }
 if(target instanceof HTMLInputElement||target instanceof HTMLTextAreaElement){
  if(target.disabled||target.readOnly)return false;
  const type=String(target.type||"text").toLowerCase();
  if(target instanceof HTMLInputElement&&!["text","search","email","url","tel"].includes(type))return false;
  const start=target.selectionStart??target.value.length,end=target.selectionEnd??start;
  if(typeof target.setRangeText==="function")target.setRangeText("\u00a0",start,end,"end");
  else target.value=target.value.slice(0,start)+"\u00a0"+target.value.slice(end);
  target.dispatchEvent(new Event("input",{bubbles:true}));
  return true;
 }
 return false;
}
export function installNonBreakingSpaceShortcut(form){
 if(!form||form.dataset.jaNbspShortcut==="1")return;
 form.dataset.jaNbspShortcut="1";
 form.addEventListener("keydown",event=>{
  if(!(event.ctrlKey||event.metaKey)||!event.shiftKey||event.altKey||
     !(event.code==="Space"||event.key===" "||event.key==="Spacebar"))return;
  const target=event.target;
  if(!(target instanceof HTMLInputElement||target instanceof HTMLTextAreaElement||target?.isContentEditable))return;
  if(target instanceof HTMLInputElement&&["button","submit","reset","checkbox","radio","file","hidden","image","range","color"].includes(target.type))return;
  event.preventDefault();event.stopPropagation();
  insertNonBreakingSpace(target);
 },true);
}

// Selection bookmarks adapted from Jodit's marker-based selection strategy.
// Unlike a cloned Range, boundary markers remain anchored when toolbar focus changes.
export function saveRichEditorSelection(editor){
 const range=selectionRange(editor);if(!range)return null;
 const selection=window.getSelection(),backward=!!selection&&!range.collapsed&&selection.anchorNode===range.endContainer&&selection.anchorOffset===range.endOffset;
 const makeMarker=()=>{const marker=document.createElement("span");marker.setAttribute("data-ja-selection-bookmark","1");marker.setAttribute("aria-hidden","true");marker.contentEditable="false";marker.style.cssText="display:none!important;line-height:0!important";return marker;};
 const start=makeMarker(),end=range.collapsed?null:makeMarker();
 try{if(end){const endRange=range.cloneRange();endRange.collapse(false);endRange.insertNode(end);}const startRange=range.cloneRange();startRange.collapse(true);startRange.insertNode(start);return {editor,start,end,backward};}
 catch(error){start.remove();end?.remove();console.error("Could not bookmark editor selection.",error);return null;}
}
export function restoreRichEditorSelection(bookmark){
 if(!bookmark)return false;const {editor,start,end,backward}=bookmark;
 if(!start?.isConnected||!editor.contains(start)||(end&&(!end.isConnected||!editor.contains(end))))return false;
 try{
  const range=document.createRange();range.setStartAfter(start);if(end)range.setEndBefore(end);else range.collapse(true);
  start.remove();end?.remove();
  const selection=window.getSelection();if(!selection)return false;selection.removeAllRanges();
  if(backward&&end&&selection.setBaseAndExtent)selection.setBaseAndExtent(range.endContainer,range.endOffset,range.startContainer,range.startOffset);
  else selection.addRange(range);
  return true;
 }catch(error){start.remove();end?.remove();console.error("Could not restore editor selection.",error);return false;}
}
export function replaceRichEditorSelection(editor,node,{preserveSelection=false}={}){
 if(!editor||!node||(node.nodeType===11&&!node.firstChild))return false;
 const bookmark=saveRichEditorSelection(editor);
 // Never append to an arbitrary location when the user's selection cannot be recovered.
 if(!bookmark)return false;
 const firstNode=node.nodeType===11?node.firstChild:node;
 const lastNode=node.nodeType===11?node.lastChild:node;
 if(!firstNode||!lastNode){bookmark.start.remove();bookmark.end?.remove();return false;}
 let range,backup;
 try{
  range=document.createRange();range.setStartAfter(bookmark.start);
  if(bookmark.end)range.setEndBefore(bookmark.end);else range.collapse(true);
  backup=range.cloneContents();
  range.deleteContents();range.insertNode(node);
 }catch(error){
  try{
   const recovery=document.createRange();recovery.setStartAfter(bookmark.start);
   if(bookmark.end)recovery.setEndBefore(bookmark.end);else recovery.collapse(true);
   recovery.deleteContents();if(backup?.childNodes.length)recovery.insertNode(backup);
   restoreRichEditorSelection(bookmark);
  }catch(restoreError){
   bookmark.start.remove();bookmark.end?.remove();
   console.error("Could not restore content after editor insertion failed.",restoreError);
  }
  console.error("Rich editor replacement failed; original content recovery was attempted.",error);
  return false;
 }
 bookmark.start.remove();bookmark.end?.remove();
 const selection=window.getSelection();
 try{
  const caret=document.createRange();
  if(preserveSelection){
   caret.setStartBefore(firstNode);caret.setEndAfter(lastNode);
  }else{
   caret.setStartAfter(lastNode);caret.collapse(true);
  }
  selection?.removeAllRanges();selection?.addRange(caret);
 }catch(error){console.error("Inserted editor content, but could not update its selection.",error);}
 editor.focus();
 return true;
}
function replaceSelection(editor,node){replaceRichEditorSelection(editor,node);}
export function applyRichEditorInlineStyle(editor,property,value,onChange){
 const allowed={fontFamily:"fontFamily",color:"color",backgroundColor:"backgroundColor"};
 const styleProperty=allowed[property];
 const initialRange=selectionRange(editor);
 if(!editor||!styleProperty||!initialRange||initialRange.collapsed||!String(value||"").trim())return false;

 // Apply styles to the selected text nodes in place. This deliberately avoids
 // clone-and-replace of the selected fragment, which can discard content when
 // a selection crosses nested inline elements or multiple paragraphs.
 const bookmark=saveRichEditorSelection(editor);
 if(!bookmark||!restoreRichEditorSelection(bookmark))return false;
 const range=selectionRange(editor);
 if(!range||range.collapsed)return false;

 const walker=document.createTreeWalker(editor,NodeFilter.SHOW_TEXT);
 const segments=[];
 while(walker.nextNode()){
  const node=walker.currentNode;
  if(!node.nodeValue||!range.intersectsNode(node))continue;
  const start=node===range.startContainer?range.startOffset:0;
  const end=node===range.endContainer?range.endOffset:node.nodeValue.length;
  if(end>start)segments.push({node,start,end});
 }
 if(!segments.length)return false;

 const wrappers=new Array(segments.length);
 for(let i=segments.length-1;i>=0;i--){
  const {node,start,end}=segments[i];
  if(!node.parentNode)continue;
  let selected=node;
  if(end<selected.length)selected.splitText(end);
  if(start>0)selected=selected.splitText(start);
  const span=document.createElement("span");
  span.style[styleProperty]=value;
  selected.parentNode.insertBefore(span,selected);
  span.appendChild(selected);
  wrappers[i]=span;
 }
 const first=wrappers.find(Boolean),last=[...wrappers].reverse().find(Boolean);
 if(!first||!last)return false;
 try{
  const selectedRange=document.createRange();
  selectedRange.setStartBefore(first);
  selectedRange.setEndAfter(last);
  const selection=window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(selectedRange);
 }catch(error){console.error("Could not preserve the formatted text selection.",error);}
 editor.focus();
 onChange?.();
 return true;
}
function wrapSelection(editor,tag,attrs={}){
 const range=selectionRange(editor),wrapper=$(tag,attrs);
 if(range&&!range.collapsed){wrapper.append(range.cloneContents());replaceRichEditorSelection(editor,wrapper);}
 else{const p=editor.querySelector(":scope > p:last-child")||editor.appendChild($("p"));wrapper.append(document.createElement("br"));p.after(wrapper);}
 editor.focus();
}
function setRichEditorSelectionFontSize(editor,range,getNextSize,onChange){
 if(!editor||!range||range.collapsed||!editor.contains(range.commonAncestorContainer))return false;
 const walker=document.createTreeWalker(editor,NodeFilter.SHOW_TEXT),segments=[];
 while(walker.nextNode()){
  const node=walker.currentNode;
  if(!node.nodeValue||!range.intersectsNode(node))continue;
  const start=node===range.startContainer?range.startOffset:0;
  const end=node===range.endContainer?range.endOffset:node.nodeValue.length;
  if(end>start)segments.push({node,start,end});
 }
 if(!segments.length)return false;
 const wrappers=[];
 for(let i=segments.length-1;i>=0;i--){
  const {node,start,end}=segments[i];
  if(!node.parentNode)continue;
  const base=parseFloat(getComputedStyle(node.parentElement).fontSize)||16;
  let selected=node;
  if(end<selected.length)selected.splitText(end);
  if(start>0)selected=selected.splitText(start);
  const nextSize=getNextSize(base);
  if(!Number.isFinite(nextSize)||nextSize<=0)continue;
  const existing=selected.parentElement;
  // Reuse a dedicated size span when it contains only this selected text node.
  // Other inline attributes/styles remain untouched.
  if(existing?.tagName==="SPAN"&&existing.childNodes.length===1&&existing.firstChild===selected&&existing.style.fontSize){
   existing.style.fontSize=nextSize.toFixed(3)+"px";
   wrappers[i]=existing;
  }else{
   const span=document.createElement("span");
   span.style.fontSize=nextSize.toFixed(3)+"px";
   selected.parentNode.insertBefore(span,selected);
   span.append(selected);
   wrappers[i]=span;
  }
 }
 const first=wrappers.find(Boolean),last=[...wrappers].reverse().find(Boolean);
 if(!first||!last)return false;
 const selectedRange=document.createRange();
 selectedRange.setStartBefore(first);selectedRange.setEndAfter(last);
 const selection=window.getSelection();
 selection?.removeAllRanges();selection?.addRange(selectedRange);
 editor.focus();onChange?.();return true;
}
function applyRichEditorFontSize(editor,size,onChange){
 const range=selectionRange(editor);
 const target=Number(size);
 if(!range||range.collapsed||!Number.isFinite(target))return false;
 normalizeRichEditorLineHeight(editor,range);
 return setRichEditorSelectionFontSize(editor,range,()=>Math.max(8,Math.min(72,target)),onChange);
}
function wrapCallout(editor,kind){const range=selectionRange(editor);let node=range?.startContainer;if(node?.nodeType===3)node=node.parentElement;const block=node?.closest("p");if(block&&editor.contains(block)){const box=$("blockquote",{"data-ja-callout":kind});while(block.firstChild)box.append(block.firstChild);block.replaceWith(box);editor.focus();return;}wrapSelection(editor,"blockquote",{"data-ja-callout":kind});}

const JA_TOOL_ICONS={
 heading:"M4 5v14|M4 12h10|M14 5v14|M18 8v11|M18 8h3|M18 19h3",
 paragraph:"M5 5h14|M5 9h14|M5 13h10|M5 17h10",
 clearFormat:"M4 6h16|M7 6v12|M17 6v12|M4 18h16|M3 3l18 18",
 subheading:"M4 5v14|M4 12h9|M13 5v14|M17 14l2 2 2-2|M19 16v4",
 undo:"M9 14 4 9l5-5|M4 9h10a6 6 0 0 1 0 12h-2",
 redo:"m15 14 5-5-5-5|M20 9H10a6 6 0 0 0 0 12h2",
 bold:"M7 5h6a4 4 0 0 1 0 8H7z|M7 13h7a4 4 0 0 1 0 8H7z",
 italic:"M15 4h-6|M15 20H9|M14 4 10 20",
 underline:"M6 4v7a6 6 0 0 0 12 0V4|M4 21h16",
 superscript:"M4 7l7 10|M11 7l-7 10|M15 6h5l-5 5h5",
 subscript:"M4 6l7 10|M11 6 4 16|M15 17h5l-5 4h5",
 alignLeft:"M4 6h16|M4 10h11|M4 14h16|M4 18h11",
 alignCenter:"M4 6h16|M7 10h10|M4 14h16|M7 18h10",
 alignRight:"M4 6h16|M9 10h11|M4 14h16|M9 18h11",
 justify:"M4 6h16|M4 10h16|M4 14h16|M4 18h16",
 list:"M9 6h11|M9 12h11|M9 18h11|M4 6h.01|M4 12h.01|M4 18h.01",
 orderedList:"M10 6h10|M10 12h10|M10 18h10|M4 5h2v3|M4 11h2l-2 2h2|M4 17h2v2H4",
 quote:"M4 11h7v7H4z|M13 11h7v7h-7z|M4 11a4 4 0 0 1 4-4|M13 11a4 4 0 0 1 4-4",
 link:"M10 13a5 5 0 0 0 7.1 0l2-2a5 5 0 0 0-7.1-7.1l-1.1 1.1|M14 11a5 5 0 0 0-7.1 0l-2 2a5 5 0 0 0 7.1 7.1l1.1-1.1",
 divider:"M4 12h16|M7 8v8|M17 8v8",
 table:"M4 5h16v14H4z|M4 10h16|M10 5v14|M15 5v14",
 code:"M8 8 4 12l4 4|M16 8l4 4-4 4|M14 5l-4 14",
 callout:"M4 5h16v14H4z|M8 9h8|M8 13h5",
 collapse:"M5 5h14v14H5z|M8 9h8|M8 13h5|M12 16v-4",
 reference:"M6 4h12v16H6z|M9 8h6|M9 12h6|M9 16h4",
 footnote:"M5 4v16|M5 8h8a3 3 0 0 1 0 6H5|M16 16h4l-4 4h4",
 image:"M4 5h16v14H4z|M8 10h.01|m4 16 5-5 4 4 3-3 4 4",
 block:"M4 5h16v14H4z|M8 9h8|M8 13h8|M8 17h5",
 rowBelow:"M4 5h16v10H4z|M4 10h16|M12 18v5|M9 20.5h6",
 rowAbove:"M4 9h16v10H4z|M4 14h16|M12 1v5|M9 3.5h6",
 columnRight:"M4 5h10v14H4z|M9 5v14|M18 8v8|M15.5 12h5",
 deleteRow:"M4 5h16v14H4z|M4 10h16|M8 16h8",
 deleteColumn:"M4 5h16v14H4z|M10 5v14|M15 8v8",
 merge:"M4 5h16v14H4z|M10 5v14|M10 12h7|M14 9l3 3-3 3",
 split:"M4 5h16v14H4z|M10 5v14|M10 12H6|M8 10l-2 2 2 2",
 header:"M4 5h16v14H4z|M4 10h16|M8 7.5h8",
 whitespace:"M4 12h16|M7 8v8|M12 8v8|M17 8v8",
 editLink:"M13 5l6 6|M4 20l4.5-1 10-10a2.1 2.1 0 0 0-3-3l-10 10L4 20|M14 7l3 3",
 unlink:"M9.5 14.5a4.5 4.5 0 0 0 6.4 0l1.2-1.2|M14.5 9.5a4.5 4.5 0 0 0-6.4 0l-1.2 1.2|M3 3l18 18|M16 16l5 5|M21 16l-5 5",
 imageEdit:"M3.5 5.5h13v12h-13z|M6.5 14l3-3 3 3|M7.5 9h.01|M14 19l5-5 2 2-5 5-3 1z",
 imageReplace:"M3.5 5.5h13v12h-13z|M6.5 14l3-3 3 3|M7.5 9h.01|M19 5v-3l3 3-3 3V5h-3|M19 19v3l-3-3 3-3v3h3",
 imageRemove:"M3.5 5.5h13v12h-13z|M6.5 14l3-3 3 3|M7.5 9h.01|M16 16l6 6|M22 16l-6 6",
 blockEdit:"M4 4h16v16H4z|M8 8h7|M8 12h5|M13 18l5-5 2 2-5 5-3 1z",
 unwrap:"M4 4h16v16H4z|M8 9h8|M8 13h8|M8 17h4|M2 12h5|M2 12l2-2|M2 12l2 2|M22 12h-5|M22 12l-2-2|M22 12l-2 2",
 footnoteRemove:"M5 3v18|M5 7h7a3 3 0 0 1 0 6H5|M16 16l6 6|M22 16l-6 6",
 dividerRemove:"M3 12h18|M6 8v8|M18 8v8|M16 16l6 6|M22 16l-6 6",
 tableDelete:"M3 4h18v16H3z|M3 9h18|M9 4v16|M15 13l6 6|M21 13l-6 6",
};
function jaIconMarkup(name){
 const paths=JA_TOOL_ICONS[name];if(!paths)return "";
 return '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">'+paths.split("|").map(d=>'<path d="'+d+'"/>').join("")+'</svg>';
}
export function toggleRichEditorBlockFormat(editor,tag){
 const range=selectionRange(editor);if(!range)return false;
 const blocks=richToolbarBlocks(editor,range,richToolbarTextNodes(editor,range));if(!blocks.length)return false;
 const target=String(tag||"P").toUpperCase(),next=blocks.every(node=>node.tagName===target)?"P":target;
 const replacements=[];
 for(const block of blocks){
  if(!block.isConnected||!editor.contains(block))continue;
  const replacement=document.createElement(next);
  for(const attribute of [...block.attributes])if(attribute.name!=="style")replacement.setAttribute(attribute.name,attribute.value);
  while(block.firstChild)replacement.append(block.firstChild);
  if(block.hasAttribute("style")&&next==="P"&&block.style.textAlign)replacement.style.textAlign=block.style.textAlign;
  block.replaceWith(replacement);replacements.push(replacement);
 }
 const selection=window.getSelection();if(selection&&replacements.length){const nextRange=document.createRange();nextRange.selectNodeContents(replacements[0]);nextRange.collapse(true);selection.removeAllRanges();selection.addRange(nextRange);}
 editor.focus();return replacements.length>0;
}
function clearRichEditorFormatting(editor){
 const range=selectionRange(editor);if(!range)return false;
 editor.focus();document.execCommand("removeFormat",false,null);
 const blocks=richToolbarBlocks(editor,range,richToolbarTextNodes(editor,range));
 for(const block of blocks){
  if(!editor.contains(block))continue;
  const p=document.createElement("p");while(block.firstChild)p.append(block.firstChild);
  block.removeAttribute("style");block.replaceWith(p);
 }
 return true;
}
function enhanceToolbarIcons(toolbar){
 if(!toolbar)return;
 const commands={formatBlock:"heading",undo:"undo",redo:"redo",bold:"bold",italic:"italic",underline:"underline",superscript:"superscript",subscript:"subscript",justifyLeft:"alignLeft",justifyCenter:"alignCenter",justifyRight:"alignRight",justifyFull:"justify",insertUnorderedList:"list",insertOrderedList:"orderedList",createLink:"link",insertHorizontalRule:"divider",insertTable:"table"};
 const titles={"Heading":"heading","Subheading":"subheading","Normal paragraph":"paragraph","Clear formatting":"clearFormat","Undo (Ctrl+Z)":"undo","Redo (Ctrl+Y)":"redo","Bold (Ctrl+B)":"bold","Italic (Ctrl+I)":"italic","Underline (Ctrl+U)":"underline","Superscript":"superscript","Subscript":"subscript","Align left":"alignLeft","Align centre":"alignCenter","Align right":"alignRight","Justify":"justify","Bullet list":"list","Numbered list":"orderedList","Quote":"quote","Insert link (Ctrl+K)":"link","Horizontal divider":"divider","Insert table":"table","Heading 1":"heading","Code block":"code","Callout box":"callout","Collapsible section":"collapse","Expandable references":"reference","Insert numbered footnote":"footnote","Insert inline image":"image","Insert structured content block":"block","Add table row below":"rowBelow","Add table row above":"rowAbove","Add table column right":"columnRight","Delete table row":"deleteRow","Delete table column":"deleteColumn","Merge cell right":"merge","Split merged cell":"split","Toggle header cell":"header"};
 toolbar.querySelectorAll(".tool").forEach(button=>{
  if(button.classList.contains("whitespace-toggle"))return;
  const command=button.dataset.command||button.dataset.collectionCommand;
  const name=button.dataset.jaIcon||titles[button.getAttribute("aria-label")]||commands[command];
  if(!name||!JA_TOOL_ICONS[name])return;
  button.dataset.jaIcon=name;button.innerHTML=jaIconMarkup(name);
 });
}

function arrangeToolbar(toolbar){
 const find=(selector)=>toolbar.querySelector(selector);
 const byLabel=(label)=>find('[aria-label="'+label+'"]');
 const byTitle=(title)=>find('[title="'+title+'"]');
 const textSize=[...find('.ribbon-group[aria-label="Text size"]').querySelectorAll(".tool")];
 const separator=()=>{const node=document.createElement("span");node.className="ribbon-divider";node.setAttribute("aria-hidden","true");return node;};
 const groups=[
  [byTitle("Normal paragraph"),byTitle("Heading 1"),byLabel("Heading"),byLabel("Subheading"),byTitle("Font family"),byTitle("Language and script"),...textSize,find(".ja-rich-size"),byTitle("Clear formatting")],
  [byLabel("Bold (Ctrl+B)"),byLabel("Italic (Ctrl+I)"),byLabel("Underline (Ctrl+U)"),byLabel("Superscript"),byLabel("Subscript"),byTitle("Text colour")?.closest(".editor-color-palette"),byTitle("Highlight colour")?.closest(".editor-color-palette")],
  [byLabel("Align left"),byLabel("Align centre"),byLabel("Align right"),byLabel("Justify")],
  [byLabel("Bullet list"),byLabel("Numbered list"),find(".ja-rich-leading")],
  [byLabel("Quote"),byLabel("Insert link (Ctrl+K)"),byTitle("Insert inline image"),byTitle("Insert non-breaking space (Ctrl+Shift+Space)"),byLabel("Insert table"),byLabel("Horizontal divider")],
  [byTitle("Code block"),byTitle("Insert numbered footnote"),byTitle("Expandable references"),byTitle("Insert structured content block"),byTitle("Callout box"),byTitle("Collapsible section")],
  [byTitle("Add table row above"),byTitle("Add table row below"),byTitle("Add table column right"),byTitle("Delete table row"),byTitle("Delete table column"),byTitle("Merge cell right"),byTitle("Split merged cell"),byTitle("Toggle header cell")],
  [byLabel("Undo (Ctrl+Z)"),byLabel("Redo (Ctrl+Y)"),byLabel("Show non-printing characters"),byTitle("Clear editor permanently")]
 ];
 const ordered=[];
 const groupClassPrefix="ja-toolbar-group-";
 for(const [groupIndex,group] of groups.entries()){
  const controls=group.filter(Boolean);
  if(!controls.length)continue;
  controls.forEach(node=>node.classList.add(groupClassPrefix+groupIndex));
  if(ordered.length)ordered.push(separator());
  ordered.push(...controls);
 }
 const unique=[...new Set(ordered)];
 const allControls=[...toolbar.querySelectorAll(".tool,.editor-select-label,.editor-color-label,.font-size-controls,.ja-rich-select")];
 for(const node of allControls)if(!unique.includes(node))unique.push(node);
 toolbar.replaceChildren(...unique);
}
function addButton(toolbar,label,title,action){const b=$("button",{type:"button",class:"tool ja-rich-action",title,"aria-label":title});b.textContent=label;b.addEventListener("mousedown",e=>e.preventDefault());b.addEventListener("click",()=>action());toolbar.append(b);return b;}

function editorNodeAtSelection(editor,selector){
 const clicked=editor.__jaRichContextTarget;if(clicked?.matches?.(selector)&&editor.contains(clicked))return clicked;
 const range=selectionRange(editor);if(!range)return null;
 let node=range.startContainer;if(node?.nodeType===3)node=node.parentElement;
 const direct=node?.closest?.(selector);if(direct&&editor.contains(direct))return direct;
 const candidates=[...editor.querySelectorAll(selector)];
 return candidates.find(candidate=>{try{return range.intersectsNode(candidate);}catch{return false;}})||null;
}
function unwrapEditorNode(node,{keepSummary=false}={}){
 if(!node?.parentNode)return false;
 const parent=node.parentNode;
 if(keepSummary&&node.matches("details")){
  const summary=node.querySelector(":scope > summary");
  if(summary){const p=document.createElement("p");while(summary.firstChild)p.append(summary.firstChild);node.insertBefore(p,node.firstChild);summary.remove();}
 }
 while(node.firstChild)parent.insertBefore(node.firstChild,node);
 node.remove();return true;
}
function validEditorLink(value){
 try{const url=new URL(String(value||"").trim(),window.location.href);return ["http:","https:"].includes(url.protocol)&&/^https?:\/\//i.test(String(value||"").trim())?url.href:null;}catch{return null;}
}
function editAnchor(editor){
 const anchor=editorNodeAtSelection(editor,"a[href]");
 if(!anchor)return;
 const current=anchor.getAttribute("href")||"";
 const next=prompt("Update hyperlink destination (https://…):",current);
 if(next===null)return;
 const href=validEditorLink(next);
 if(!href){alert("Enter a valid URL beginning with http:// or https://.");return;}
 anchor.setAttribute("href",href);anchor.setAttribute("rel","noopener noreferrer");
 editor.focus();editor.dispatchEvent(new Event("input",{bubbles:true}));
}
function unlinkAnchor(editor){
 const anchor=editorNodeAtSelection(editor,"a[href]");
 if(!anchor)return;
 const parent=anchor.parentNode;if(!parent)return;
 while(anchor.firstChild)parent.insertBefore(anchor.firstChild,anchor);
 anchor.remove();editor.focus();editor.dispatchEvent(new Event("input",{bubbles:true}));
}
function imageFigure(editor){
 const node=editorNodeAtSelection(editor,"figure,img");
 if(!node)return null;
 return node.tagName==="FIGURE"?node:node.closest("figure")||node;
}
function editInlineImage(editor,onChange){
 const figure=imageFigure(editor);if(!figure)return;
 const img=figure.matches("img")?figure:figure.querySelector("img");if(!img)return;
 const alt=prompt("Image ALT text:",img.getAttribute("alt")||"");if(alt===null)return;
 const captionNode=figure.matches("figure")?figure.querySelector("figcaption"):null;
 const caption=prompt("Image caption (leave blank for none):",captionNode?.textContent||"");
 if(caption===null)return;
 img.setAttribute("alt",alt.trim());
 if(figure.matches("figure")){
  if(caption.trim()){let node=captionNode;if(!node){node=document.createElement("figcaption");figure.append(node);}node.textContent=caption.trim();}
  else captionNode?.remove();
 }
 editor.focus();editor.dispatchEvent(new Event("input",{bubbles:true}));onChange?.();
}
async function replaceInlineImage(editor,onChange){
 const figure=imageFigure(editor);if(!figure)return;
 const img=figure.matches("img")?figure:figure.querySelector("img");if(!img)return;
 const picker=$("input",{type:"file",accept:"image/jpeg,image/png,image/webp,image/avif"});picker.hidden=true;document.body.append(picker);
 picker.addEventListener("change",async()=>{
  const file=picker.files?.[0];picker.remove();if(!file)return;
  if(file.size>5*1024*1024){alert("Choose an image no larger than 5 MB.");return;}
  try{const url=await uploadInlineImage(file);img.setAttribute("src",url);editor.focus();editor.dispatchEvent(new Event("input",{bubbles:true}));onChange?.();}
  catch(error){alert(error.message||"Unable to replace this image.");}
 },{once:true});picker.click();
}
function removeInlineImage(editor,onChange){
 const figure=imageFigure(editor);if(!figure)return;
 if(figure.tagName==="FIGURE"){
  const caption=figure.querySelector("figcaption")?.textContent?.trim()||"";
  if(caption){const p=document.createElement("p");p.textContent=caption;figure.replaceWith(p);}else figure.remove();
 }else figure.remove();
 editor.focus();editor.dispatchEvent(new Event("input",{bubbles:true}));onChange?.();
}
function unwrapSelectedStructure(editor,onChange){
 const node=editorNodeAtSelection(editor,'blockquote[data-ja-callout],details,pre,div[data-ja-block]');
 if(!node)return;
 if(node.matches("details"))unwrapEditorNode(node,{keepSummary:true});else{if(node.matches("pre"))node.querySelectorAll("code").forEach(code=>unwrapEditorNode(code));unwrapEditorNode(node);}
 editor.focus();editor.dispatchEvent(new Event("input",{bubbles:true}));onChange?.();
}
function editSelectedStructure(editor,onChange){
 const node=editorNodeAtSelection(editor,'blockquote[data-ja-callout],details,div[data-ja-block]');
 if(!node)return;
 if(node.matches("blockquote[data-ja-callout]")){
  const current=node.getAttribute("data-ja-callout")||"note";
  const next=(prompt("Callout type: note, important, or warning:",current)||"").toLowerCase();
  if(!["note","important","warning"].includes(next))return;
  node.setAttribute("data-ja-callout",next);
 }else if(node.matches("details")){
  const summary=node.querySelector(":scope > summary");if(!summary)return;
  const next=prompt("Collapsible section heading:",summary.textContent||"");if(next===null)return;
  summary.textContent=next.trim();
 }else{
  const heading=node.querySelector(":scope > h3");if(!heading)return;
  const next=prompt("Structured block heading:",heading.textContent||"");if(next===null)return;
  heading.textContent=next.trim();
 }
 editor.focus();editor.dispatchEvent(new Event("input",{bubbles:true}));onChange?.();
}
function removeSelectedDivider(editor,onChange){
 const hr=editorNodeAtSelection(editor,"hr");if(!hr)return;
 const p=document.createElement("p");p.append(document.createElement("br"));hr.replaceWith(p);
 editor.focus();editor.dispatchEvent(new Event("input",{bubbles:true}));onChange?.();
}
function removeSelectedTable(editor,onChange){
 const table=editorNodeAtSelection(editor,"table");if(!table)return;
 if(!confirm("Delete this entire table and all its cell contents?"))return;
 table.remove();editor.focus();editor.dispatchEvent(new Event("input",{bubbles:true}));onChange?.();
}
function removeSelectedFootnote(editor,onChange){
 let node=editorNodeAtSelection(editor,'li[data-ja-footnote],a[id^="ja-fn-"][id$="-ref"],a[href^="#ja-fn-"]');
 if(!node)return;
 let item=node.matches('li[data-ja-footnote]')?node:node.closest('li[data-ja-footnote]');
 if(!item&&node.matches('a[id$="-ref"]')){const id=node.getAttribute("href")?.slice(1);item=id?editor.querySelector('li[data-ja-footnote][id="'+CSS.escape(id)+'"]'):null;}
 if(!item&&node.matches('a[href^="#ja-fn-"]')){const id=node.getAttribute("href").slice(1);item=editor.querySelector('li[data-ja-footnote][id="'+CSS.escape(id)+'"]');}
 if(!item)return;
 const oldId=item.id,oldRef=oldId+"-ref";
 const ref=editor.querySelector('[id="'+CSS.escape(oldRef)+'"]');
 const sup=ref?.closest("sup");if(sup){const parent=sup.parentNode;if(sup.textContent.trim()===String(parseInt(oldId.replace("ja-fn-",""),10)))sup.remove();else ref.remove();if(parent?.tagName==="P"&&!parent.textContent.trim())parent.remove();}
 item.remove();
 [...editor.querySelectorAll("li[data-ja-footnote]")].forEach((entry,index)=>{
  const number=index+1,newId="ja-fn-"+number,newRef=newId+"-ref",priorId=entry.id,priorRef=priorId+"-ref";
  const refNode=editor.querySelector('[id="'+CSS.escape(priorRef)+'"]');
  const back=entry.querySelector('a[href="#'+priorRef+'"]');
  entry.id=newId;if(refNode){refNode.id=newRef;refNode.textContent=String(number);}
  if(back)back.setAttribute("href","#"+newRef);
 });
 editor.focus();editor.dispatchEvent(new Event("input",{bubbles:true}));onChange?.();
}
function installContextActions(editor,toolbar,onChange){
 const group=$("div",{class:"ja-rich-context-actions","aria-label":"Edit selected content"});group.hidden=true;
 group.style.cssText="align-items:center;gap:4px;flex-wrap:wrap;padding-left:8px;margin-left:4px;border-left:1px solid var(--line,#d8dce5)";
 const controls=[];
 const add=(label,title,icon,handler,{destructive=false}={})=>{const button=$("button",{type:"button",class:"tool ja-rich-context-action"+(destructive?" ja-rich-context-destructive":""),title,"aria-label":title});button.innerHTML=jaIconMarkup(icon);button.querySelector("svg")?.setAttribute("width","19");button.querySelector("svg")?.setAttribute("height","19");button.addEventListener("mousedown",event=>event.preventDefault());button.addEventListener("click",handler);group.append(button);controls.push({button,label});};
 add("Edit URL","Edit hyperlink URL","editLink",()=>editAnchor(editor));
 add("Unlink","Remove hyperlink but keep its text","unlink",()=>unlinkAnchor(editor),{destructive:true});
 add("Edit image","Edit inline image ALT text and caption","imageEdit",()=>editInlineImage(editor,onChange));
 add("Replace","Replace selected inline image","imageReplace",()=>replaceInlineImage(editor,onChange));
 add("Remove image","Remove inline image and preserve its caption as text","imageRemove",()=>removeInlineImage(editor,onChange),{destructive:true});
 add("Edit block","Edit callout, collapsible heading or structured block","blockEdit",()=>editSelectedStructure(editor,onChange));
 add("Unwrap","Remove selected block formatting but keep its contents","unwrap",()=>unwrapSelectedStructure(editor,onChange),{destructive:true});
 add("Remove footnote","Remove selected footnote and its matching reference","footnoteRemove",()=>removeSelectedFootnote(editor,onChange),{destructive:true});
 add("Remove divider","Remove selected horizontal divider","dividerRemove",()=>removeSelectedDivider(editor,onChange),{destructive:true});
 add("Delete table","Delete selected table","tableDelete",()=>removeSelectedTable(editor,onChange),{destructive:true});
 toolbar.append(group);
 let clickedTarget=null;
 const refresh=()=>{
  const range=selectionRange(editor);let node=range?.startContainer;if(node?.nodeType===3)node=node.parentElement;
  const find=(selector)=>{if(clickedTarget?.matches?.(selector)&&editor.contains(clickedTarget))return clickedTarget;const direct=node?.closest?.(selector);if(direct&&editor.contains(direct))return direct;return editorNodeAtSelection(editor,selector);};
  const states=[
   ["Edit URL",!!find("a[href]")],["Unlink",!!find("a[href]")],
   ["Edit image",!!find("figure,img")],["Replace",!!find("figure,img")],["Remove image",!!find("figure,img")],
   ["Edit block",!!find('blockquote[data-ja-callout],details,div[data-ja-block]')],
   ["Unwrap",!!find('blockquote[data-ja-callout],details,pre,div[data-ja-block]')],
   ["Remove footnote",!!find('li[data-ja-footnote],a[id^="ja-fn-"][id$="-ref"],a[href^="#ja-fn-"]')],
   ["Remove divider",!!find("hr")],["Delete table",!!find("table")]
  ];
  controls.forEach(({button,label})=>{const state=states.find(item=>item[0]===label);button.style.display=state?.[1]?"":"none";});
  const visible=controls.some(({button})=>button.style.display!=="none");group.hidden=!visible;group.style.display=visible?"flex":"none";
 };
 editor.addEventListener("click",event=>{const target=event.target?.closest?.("a[href],figure,img,hr,table,blockquote[data-ja-callout],details,pre,div[data-ja-block],li[data-ja-footnote]");clickedTarget=target&&editor.contains(target)?target:null;editor.__jaRichContextTarget=clickedTarget;refresh();});
 editor.addEventListener("keyup",()=>{clickedTarget=null;editor.__jaRichContextTarget=null;refresh();});
 editor.addEventListener("mouseup",()=>{clickedTarget=null;editor.__jaRichContextTarget=null;refresh();});
 document.addEventListener("selectionchange",()=>{if(document.activeElement===editor||editor.contains(document.activeElement))refresh();});
 refresh();
}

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

function richToolbarTextNodes(editor,range){
 const nodes=[];
 if(!range)return nodes;
 if(range.collapsed){let node=range.startContainer;if(node?.nodeType===3)node=node.parentElement;if(node&&editor.contains(node))nodes.push(node);return nodes;}
 const walker=document.createTreeWalker(editor,NodeFilter.SHOW_TEXT);
 while(walker.nextNode()){const node=walker.currentNode;if(!node.nodeValue?.trim())continue;try{if(range.intersectsNode(node))nodes.push(node.parentElement);}catch{}}
 if(!nodes.length){let node=range.startContainer;if(node?.nodeType===3)node=node.parentElement;if(node&&editor.contains(node))nodes.push(node);}
 return [...new Set(nodes)];
}
function richToolbarBlocks(editor,range,elements){
 const selector="p,h1,h2,h3,h4,h5,h6,li,blockquote,pre,div";
 if(range?.collapsed){const block=elements[0]?.closest?.(selector);return block&&editor.contains(block)?[block]:[];}
 const blocks=[...editor.querySelectorAll(selector)].filter(node=>{try{return range.intersectsNode(node);}catch{return false;}});
 return blocks.filter(node=>!blocks.some(other=>other!==node&&other.contains(node)));
}
function richToolbarState(values){
 if(!values.length)return null;
 return values.every(Boolean)?true:values.every(value=>!value)?false:"mixed";
}
function setToolbarButtonState(button,state){
 if(state===null)return;
 button.classList.toggle("is-active",state===true);
 button.classList.toggle("is-mixed",state==="mixed");
 button.setAttribute("aria-pressed",state==="mixed"?"mixed":String(state));button.dataset.jaStateSync="true";
 if(state==="mixed")button.dataset.jaMixed="true";else delete button.dataset.jaMixed;
}
function setToolbarSelectState(select,value,{mixed=false}={}){
 let option=select.querySelector('option[data-ja-mixed-option="true"]');
 if(mixed){
  if(!option){option=document.createElement("option");option.dataset.jaMixedOption="true";option.value="__ja_mixed__";option.textContent="Mixed";select.prepend(option);}
  select.value="__ja_mixed__";select.dataset.jaMixed="true";select.setAttribute("aria-label",(select.getAttribute("aria-label")||"Formatting")+", mixed selection");return;
 }
 option?.remove();delete select.dataset.jaMixed;
 const label=select.getAttribute("aria-label")||"Formatting";select.setAttribute("aria-label",label.replace(/, mixed selection$/,""));
 select.value=[...select.options].some(item=>item.value===value)?value:"";
}
function syncRichEditorToolbarState(editor,toolbar){
 const range=selectionRange(editor);
 if(!range){
  toolbar.querySelectorAll("[data-ja-state-sync=true]").forEach(button=>{button.classList.remove("is-active","is-mixed");button.removeAttribute("aria-pressed");button.removeAttribute("data-ja-mixed");button.removeAttribute("data-ja-state-sync");});
  toolbar.querySelectorAll("select[data-ja-mixed=true]").forEach(select=>{select.querySelector('option[data-ja-mixed-option="true"]')?.remove();delete select.dataset.jaMixed;});
  toolbar.querySelectorAll(".editor-color-trigger").forEach(trigger=>{trigger.classList.remove("is-mixed");delete trigger.dataset.jaMixed;trigger.removeAttribute("aria-description");const current=trigger.querySelector(".editor-color-current");if(current){current.style.backgroundImage="";current.style.backgroundColor=trigger.value||"";}});
  return false;
 }
 const elements=richToolbarTextNodes(editor,range),blocks=richToolbarBlocks(editor,range,elements);
 if(!elements.length)return false;
 const styles=elements.map(node=>getComputedStyle(node));
 const hasAncestor=(node,selector)=>!!node.closest?.(selector);
 const states={
  bold:elements.map((node,i)=>hasAncestor(node,"b,strong")||Number.parseInt(styles[i].fontWeight,10)>=600||styles[i].fontWeight==="bold"),
  italic:elements.map((node,i)=>hasAncestor(node,"i,em")||styles[i].fontStyle==="italic"||styles[i].fontStyle==="oblique"),
  underline:elements.map((node,i)=>hasAncestor(node,"u")||styles[i].textDecorationLine.split(/\s+/).includes("underline")),
  superscript:elements.map((node,i)=>hasAncestor(node,"sup")||styles[i].verticalAlign==="super"),
  subscript:elements.map((node,i)=>hasAncestor(node,"sub")||styles[i].verticalAlign==="sub"),
  justifyLeft:blocks.map(node=>["left","start"].includes(getComputedStyle(node).textAlign)),
  justifyCenter:blocks.map(node=>getComputedStyle(node).textAlign==="center"),
  justifyRight:blocks.map(node=>getComputedStyle(node).textAlign==="right"),
  justifyFull:blocks.map(node=>getComputedStyle(node).textAlign==="justify"),
  insertUnorderedList:elements.map(node=>!!node.closest("ul")),
  insertOrderedList:elements.map(node=>!!node.closest("ol")),
  quote:elements.map(node=>!!node.closest("blockquote")),
  createLink:elements.map(node=>!!node.closest("a[href]"))
 };
 const commandLabels={bold:"Bold (Ctrl+B)",italic:"Italic (Ctrl+I)",underline:"Underline (Ctrl+U)",superscript:"Superscript",subscript:"Subscript",justifyLeft:"Align left",justifyCenter:"Align centre",justifyRight:"Align right",justifyFull:"Justify",insertUnorderedList:"Bullet list",insertOrderedList:"Numbered list",quote:"Quote","createLink":"Insert link (Ctrl+K)"};
 for(const [command,values] of Object.entries(states)){
  const state=richToolbarState(values);if(state===null)continue;
  const label=commandLabels[command];
  const button=label?toolbar.querySelector('button[aria-label="'+label+'"]'):toolbar.querySelector('button[data-command="'+command+'"],button[data-collection-command="'+command+'"]');
  if(button)setToolbarButtonState(button,state);
 }
 const blockTags=blocks.map(node=>node.tagName);
 for(const [tag,label] of [["H1","Heading 1"],["H2","Heading"],["H3","Subheading"],["P","Normal paragraph"]]){
  const button=toolbar.querySelector('button[title="'+label+'"],button[aria-label="'+label+'"]');
  if(button&&blockTags.length)setToolbarButtonState(button,richToolbarState(blockTags.map(value=>value===tag)));
 }
 const family=toolbar.querySelector('select[aria-label="Font family"]');
 if(family){
  const values=styles.map(style=>style.fontFamily.replace(/["']/g,"").split(",")[0].trim());
  const unique=[...new Set(values)];
  setToolbarSelectState(family,unique.length===1?unique[0]:"",{mixed:unique.length>1});
 }
 const sizeSelect=toolbar.querySelector("select.ja-rich-size");
 if(sizeSelect){
  const values=styles.map(style=>String(Math.round(parseFloat(style.fontSize)||16)));
  const unique=[...new Set(values)];
  if(unique.length===1&&!([...sizeSelect.options].some(option=>option.value===unique[0]))){let option=sizeSelect.querySelector("option[data-ja-current-size=true]");if(!option){option=document.createElement("option");option.dataset.jaCurrentSize="true";sizeSelect.append(option);}option.value=unique[0];option.textContent=unique[0]+" px";}
  setToolbarSelectState(sizeSelect,unique.length===1?unique[0]:"",{mixed:unique.length>1});
 }
 const leading=toolbar.querySelector("select.ja-rich-leading");
 if(leading&&blocks.length){
  const values=blocks.map(node=>{const style=getComputedStyle(node),font=parseFloat(style.fontSize)||16,line=parseFloat(style.lineHeight);return Number.isFinite(line)?(line/font).toFixed(1):"";});
  const unique=[...new Set(values)];
  setToolbarSelectState(leading,unique.length===1?unique[0]:"",{mixed:unique.length>1});
 }
 for(const [id,property] of [["blogTextColor","color"],["collectionTextColor","color"],["blogHighlightColor","backgroundColor"],["collectionHighlightColor","backgroundColor"]]){
  const trigger=toolbar.querySelector("#"+id);if(!trigger)continue;
  const values=styles.map(style=>{const value=style[property];if(!value||value==="rgba(0, 0, 0, 0)")return "";const canvas=document.createElement("canvas"),ctx=canvas.getContext("2d");if(!ctx)return value;ctx.fillStyle=value;return ctx.fillStyle;});
  const unique=[...new Set(values)];
  const current=trigger.querySelector(".editor-color-current");
  trigger.classList.toggle("is-mixed",unique.length>1);trigger.dataset.jaMixed=unique.length>1?"true":"false";
  if(unique.length===1&&unique[0]){trigger.value=unique[0];if(current)current.style.backgroundColor=unique[0];}
  else if(unique.length>1&&current)current.style.background="repeating-linear-gradient(135deg,#fff 0 4px,#aab4c3 4px 8px)";
  else if(unique.length===1&&current)current.style.backgroundColor="";
  trigger.setAttribute("aria-description",unique.length>1?"Mixed formatting in selection":property==="color"?"Current text colour":"Current highlight colour");
 }
 return true;
}
function installRichToolbarStateSync(editor,toolbar){
 if(editor.dataset.jaToolbarStateSync==="1")return;
 editor.dataset.jaToolbarStateSync="1";
 const refresh=()=>syncRichEditorToolbarState(editor,toolbar);
 ["keyup","mouseup","input","focus"].forEach(type=>editor.addEventListener(type,refresh));
 document.addEventListener("selectionchange",refresh);
 toolbar.addEventListener("click",event=>{if(event.target.closest("button"))refresh();});
 toolbar.addEventListener("change",refresh);
 refresh();
}

export function installRichContentEnhancements(editor,onChange){
 if(!editor||editor.dataset.jaRichEnhancements==="1")return;
 const field=editor.closest(".field")||editor.parentElement;
 const toolbar=field?.querySelector(".editor-toolbar-row .ribbon-toolbar")||field?.querySelector(".editor-toolbar-row .toolbar")||field?.querySelector(".toolbar")||editor.parentElement?.querySelector(".toolbar");
 if(!toolbar)return;
 editor.dataset.jaRichEnhancements="1";
 addButton(toolbar,"¶","Normal paragraph",()=>{if(toggleRichEditorBlockFormat(editor,"P"))onChange();});
 addButton(toolbar,"H₁","Heading 1",()=>{if(toggleRichEditorBlockFormat(editor,"H1"))onChange();});
 addButton(toolbar,"Tx","Clear formatting",()=>{if(clearRichEditorFormatting(editor))onChange();});
 addButton(toolbar,"</>","Code block",()=>{const selected=window.getSelection()?.toString()||"";const source=selected||prompt("Enter or paste code for the code block:");if(source===null||source==="")return;const pre=$("pre"),code=$("code");code.textContent=source;pre.append(code);replaceSelection(editor,pre);onChange();});
 addButton(toolbar,"▤","Callout box",()=>{const kind=(prompt("Callout type: note, important, or warning","note")||"").toLowerCase();if(!["note","important","warning"].includes(kind))return;wrapCallout(editor,kind);onChange();});
 addButton(toolbar,"▣","Collapsible section",()=>{const heading=prompt("Section heading:","Read more");if(!heading?.trim())return;const details=$("details"),summary=$("summary");summary.textContent=heading.trim();details.append(summary);const range=selectionRange(editor);if(range&&!range.collapsed)details.append(range.cloneContents());else{const p=$("p");p.append(document.createElement("br"));details.append(p);}replaceSelection(editor,details);onChange();});
 addButton(toolbar,"¶","Expandable references",()=>{let details=editor.querySelector("details[data-ja-references]"),list=details?.querySelector("ol[data-ja-footnotes]");if(!details){details=$("details",{"data-ja-references":"1"});const summary=$("summary");summary.textContent="References & source notes";list=$("ol",{"data-ja-footnotes":"1"});details.append(summary,list);editor.append(details);}const note=prompt("Add a reference or source note:");if(!note?.trim())return;const item=$("li");item.textContent=note.trim();list.append(item);onChange();});
 addButton(toolbar,"¹","Insert numbered footnote",()=>{const note=prompt("Footnote or reference text:");if(!note?.trim())return;let details=editor.querySelector("details[data-ja-references]"),list=details?.querySelector("ol[data-ja-footnotes]");if(!details){details=$("details",{"data-ja-references":"1"});const summary=$("summary");summary.textContent="References & footnotes";list=$("ol",{"data-ja-footnotes":"1"});details.append(summary,list);editor.append(details);}if(!list){list=$("ol",{"data-ja-footnotes":"1"});details.append(list);}let number=1;while(editor.querySelector('[id="ja-fn-'+number+'"],[id="ja-fn-'+number+'-ref"]'))number++;const id="ja-fn-"+number,refId=id+"-ref",sup=$("sup"),link=$("a",{href:"#"+id,id:refId});link.textContent=String(number);sup.append(link);replaceSelection(editor,sup);const item=$("li",{id,"data-ja-footnote":"1"});item.append(document.createTextNode(note.trim()+" "));const back=$("a",{href:"#"+refId,"aria-label":"Return to footnote reference"});back.textContent="↩";item.append(back);list.append(item);details.open=false;onChange();});
 addButton(toolbar,"▧","Insert inline image",()=>{const savedBookmark=saveRichEditorSelection(editor);const picker=$("input",{type:"file",accept:"image/jpeg,image/png,image/webp,image/avif"});picker.hidden=true;document.body.append(picker);picker.addEventListener("cancel",()=>restoreRichEditorSelection(savedBookmark));picker.addEventListener("change",async()=>{const file=picker.files?.[0];picker.remove();if(!file){restoreRichEditorSelection(savedBookmark);return;}if(file.size>5*1024*1024){restoreRichEditorSelection(savedBookmark);alert("Choose an image no larger than 5 MB.");return;}const alt=prompt("Image alt text (required for accessibility):");if(!alt?.trim()){restoreRichEditorSelection(savedBookmark);alert("Please provide descriptive alt text.");return;}const caption=prompt("Optional image caption:","");try{const url=await uploadInlineImage(file);restoreRichEditorSelection(savedBookmark);const figure=$("figure"),img=$("img",{src:url,alt:alt.trim()});figure.append(img);if(caption?.trim()){const figcaption=$("figcaption");figcaption.textContent=caption.trim();figure.append(figcaption);}replaceSelection(editor,figure);onChange();}catch(error){restoreRichEditorSelection(savedBookmark);alert(error.message||"Unable to upload this image.");}});picker.click();});
 addButton(toolbar,"▦","Insert structured content block",()=>{const types=[["definition","Definition / terminology"],["verse","Sanskrit verse or mantra"],["example","Worked example"],["takeaway","Key takeaway"],["quotation","Quotation"],["source","Source attribution"]];const choice=prompt("Choose block type:\n"+types.map((x,i)=>(i+1)+". "+x[1]).join("\n"),"1");const type=types[Number(choice)-1]?.[0];if(!type)return;const title=prompt("Block heading:",types[Number(choice)-1][1]);if(!title?.trim())return;const block=$("div",{"data-ja-block":type}),heading=$("h3");heading.textContent=title.trim();block.append(heading);const range=selectionRange(editor);if(range&&!range.collapsed)block.append(range.cloneContents());else{const p=$("p");p.append(document.createElement("br"));block.append(p);}replaceSelection(editor,block);onChange();});
 addButton(toolbar,"↧","Add table row below",()=>tableAction(editor,"row-below",onChange));
 addButton(toolbar,"↥","Add table row above",()=>tableAction(editor,"row-above",onChange));
 addButton(toolbar,"↦","Add table column right",()=>tableAction(editor,"column-right",onChange));
 addButton(toolbar,"×r","Delete table row",()=>tableAction(editor,"row-delete",onChange));
 addButton(toolbar,"×c","Delete table column",()=>tableAction(editor,"column-delete",onChange));
 addButton(toolbar,"⇥","Merge cell right",()=>tableAction(editor,"merge-right",onChange));
 addButton(toolbar,"⇤","Split merged cell",()=>tableAction(editor,"split-right",onChange));
 addButton(toolbar,"TH","Toggle header cell",()=>tableAction(editor,"header",onChange));
 addButton(toolbar,"NBSP","Insert non-breaking space (Ctrl+Shift+Space)",()=>{if(insertNonBreakingSpace(editor))onChange();});
 const clearButton=addButton(toolbar,"✖","Clear editor permanently",()=>{
  if(!window.confirm("Permanently clear all content and formatting in this editor? This action cannot be undone."))return;
  editor.replaceChildren();
  editor.removeAttribute("style");
  editor.removeAttribute("lang");
  editor.classList.remove("ja-show-whitespace");
  const whitespaceButton=document.getElementById(editor.id==="bodyEditor"?"toggleBlogWhitespace":editor.id==="collectionBodyEditor"?"toggleCollectionWhitespace":"");
  if(whitespaceButton){whitespaceButton.setAttribute("aria-pressed","false");whitespaceButton.textContent="¶";whitespaceButton.title="Show non-printing characters";whitespaceButton.setAttribute("aria-label",whitespaceButton.title);}
  const fontFamily=document.getElementById(editor.id==="bodyEditor"?"blogFontFamily":editor.id==="collectionBodyEditor"?"collectionFontFamily":"");
  if(fontFamily)fontFamily.value="Inter";
  editor.focus();
  const caret=document.createRange();caret.setStart(editor,0);caret.collapse(true);
  const selection=window.getSelection();selection?.removeAllRanges();selection?.addRange(caret);
  resetRichEditorHistory(editor);
  onChange?.();
  editor.dispatchEvent(new Event("input",{bubbles:true}));
 });
 clearButton.classList.add("ja-clear-editor-btn");
 toolbar.addEventListener("click",event=>{const button=event.target.closest('button[aria-label="Quote"]');if(!button)return;event.preventDefault();event.stopImmediatePropagation();if(toggleRichEditorQuote(editor))onChange();},true);
 enhanceToolbarIcons(toolbar);
 const referenceDetails=editor.querySelector("details[data-ja-references]");if(referenceDetails)referenceDetails.open=false;
 const size=$("select",{class:"ja-rich-select ja-rich-size", "aria-label":"Selected text size",title:"Apply saved font size"});size.append($("option",{value:"",text:"Size"}));for(const n of [12,13,14,15,16,18,20,22,24,28,32])size.append($("option",{value:String(n),text:n+" px"}));let savedSizeBookmark=null;size.addEventListener("pointerdown",()=>{savedSizeBookmark=saveRichEditorSelection(editor);});size.addEventListener("change",()=>{const n=Number(size.value);if(!n)return;if(savedSizeBookmark)restoreRichEditorSelection(savedSizeBookmark);savedSizeBookmark=null;const range=selectionRange(editor);if(!range||range.collapsed){alert("Select text before applying a custom font size.");size.value="";return;}editor.focus();if(!applyRichEditorFontSize(editor,n,onChange))alert("The selected content could not be formatted. No content was removed.");size.value="";});toolbar.append(size);
 const leading=$("select",{class:"ja-rich-select ja-rich-leading","aria-label":"Paragraph line spacing",title:"Apply line spacing to the selected paragraph(s)"});leading.append($("option",{value:"",text:"Line spacing"}));for(const n of ["1.2","1.4","1.5","1.6","1.8","2","2.2"])leading.append($("option",{value:n,text:n+"×"}));let leadingBookmark=null;leading.addEventListener("pointerdown",()=>{leadingBookmark=saveRichEditorSelection(editor);});leading.addEventListener("change",()=>{
  const value=leading.value;if(!value)return;
  const bookmark=leadingBookmark;leadingBookmark=null;
  const restored=bookmark?restoreRichEditorSelection(bookmark):false;
  if(!restored){leading.value="";return;}
  const range=selectionRange(editor);
  if(!range){leading.value="";return;}
  let blocks=[];
  if(range.collapsed){
   let node=range.startContainer;if(node?.nodeType===3)node=node.parentElement;
   const block=node?.closest("p,h1,h2,h3,h4,h5,h6,li,blockquote,pre");
   if(block&&editor.contains(block))blocks=[block];
  }else{
   const candidates=[...editor.querySelectorAll("p,h1,h2,h3,h4,h5,h6,li,blockquote,pre,div")];
   blocks=candidates.filter(block=>{
    if(block.tagName==="DIV"&&block.querySelector("p,h1,h2,h3,h4,h5,h6,li,blockquote,pre"))return false;
    try{return range.intersectsNode(block);}catch{return false;}
   });
  }
  if(!blocks.length){alert("Place the cursor in a paragraph or select text within the paragraph(s) to change line spacing.");leading.value="";return;}
  blocks.forEach(block=>{block.style.setProperty("line-height",value,"important");});
  editor.focus();leading.value="";onChange();
 });toolbar.append(leading);
 arrangeToolbar(toolbar);
 installContextActions(editor,toolbar,onChange);
 installRichToolbarStateSync(editor,toolbar);
}
 // Apply proportional typography changes to saved content, not editor-only zoom.
 function scaleAbsoluteInlineFontSizes(editor,factor){
  if(!Number.isFinite(factor)||factor<=0||Math.abs(factor-1)<.000001)return;
  for(const node of editor.querySelectorAll("[style]")){
   const inline=node.style.fontSize.trim();
   if(!/^(?:\d+\.?\d*|\.\d+)(?:px|pt|pc|in|cm|mm|q)$/i.test(inline))continue;
   const current=parseFloat(getComputedStyle(node).fontSize);
   if(!Number.isFinite(current)||current<=0)continue;
   node.style.setProperty("font-size",(current*factor).toFixed(3)+"px",node.style.getPropertyPriority("font-size"));
  }
 }
 function normalizeRichEditorLineHeight(editor,range,wholeEditor=false){
  const candidates=[editor,...editor.querySelectorAll("[style]")].filter(node=>{
   if(!node.style?.lineHeight)return false;
   try{return node===editor||wholeEditor||range?.intersectsNode(node);}catch{return false;}
  });
  for(const node of candidates){
   const inline=node.style.lineHeight.trim();
   if(!/^(?:\d+\.?\d*|\.\d+)px$/i.test(inline))continue;
   const computed=getComputedStyle(node),line=parseFloat(computed.lineHeight),font=parseFloat(computed.fontSize);
   if(!Number.isFinite(line)||!Number.isFinite(font)||font<=0||line<=0)continue;
   // Convert fixed leading to its equivalent unitless ratio without clamping;
   // the rendered line box remains the same at conversion time and scales thereafter.
   node.style.setProperty("line-height",(line/font).toFixed(4),node.style.getPropertyPriority("line-height"));
  }
 }
 export function scaleRichEditorFontSize(editor,direction,onChange){
  if(!editor||![-1,1].includes(direction))return false;
  const factor=direction>0?1.1:1/1.1;
  const bookmark=saveRichEditorSelection(editor);
  const hadSelection=!!bookmark?.end;
  if(bookmark&&!restoreRichEditorSelection(bookmark))return false;
  const range=selectionRange(editor);
  if(hadSelection&&range&&!range.collapsed){
   normalizeRichEditorLineHeight(editor,range);
   return setRichEditorSelectionFontSize(editor,range,base=>Math.max(8,Math.min(72,base*factor)),onChange);
  }
  normalizeRichEditorLineHeight(editor,range,true);
  const current=parseFloat(getComputedStyle(editor).fontSize)||16;
  const next=Math.max(10,Math.min(32,current*factor));
  if(Math.abs(next-current)<0.001)return false;
  scaleAbsoluteInlineFontSizes(editor,next/current);
  editor.style.fontSize=next.toFixed(3)+"px";
  editor.focus();onChange?.();return true;
}
