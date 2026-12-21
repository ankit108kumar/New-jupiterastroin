import { loadGoogleFont, observeRichEditorFonts } from "./rich-content-fonts.js";
import { saveRichEditorSelection, restoreRichEditorSelection, applyRichEditorInlineStyle } from "./rich-content-actions.js";

export function installCmsRichEditorTools({editor,family,textColor,highlight,onChange}) {
 if(!editor)return;
 observeRichEditorFonts(editor);
 let familyBookmark=null,colorBookmark=null;
 family?.addEventListener("pointerdown",()=>{familyBookmark=saveRichEditorSelection(editor);});
 [textColor,highlight].forEach(control=>control?.addEventListener("pointerdown",()=>{colorBookmark=saveRichEditorSelection(editor);}));
 family?.addEventListener("change",()=>{
  const selectedFamily=family.value,bookmark=familyBookmark;familyBookmark=null;
  if(bookmark&&restoreRichEditorSelection(bookmark)){loadGoogleFont(selectedFamily);applyRichEditorInlineStyle(editor,"fontFamily",selectedFamily,onChange);}
 });
 const applyColor=(property,control)=>{
  const selectedColor=control.value,bookmark=colorBookmark;colorBookmark=null;
  if(bookmark&&restoreRichEditorSelection(bookmark))applyRichEditorInlineStyle(editor,property,selectedColor,onChange);
 };
 const bindPalette=(control,property)=>{
  const palette=control?.closest(".editor-color-palette");
  control?.addEventListener("click",event=>{event.preventDefault();event.stopPropagation();palette?.classList.toggle("is-open");});
  palette?.querySelectorAll("[data-color-value]").forEach(swatch=>{
   swatch.addEventListener("pointerdown",event=>event.preventDefault());
   swatch.addEventListener("click",event=>{
    event.preventDefault();event.stopPropagation();control.value=swatch.dataset.colorValue;
    palette.querySelectorAll("[data-color-value]").forEach(item=>item.classList.toggle("is-selected",item===swatch));
    const current=control.querySelector(".editor-color-current");if(current)current.style.backgroundColor=control.value;
    palette.classList.remove("is-open");applyColor(property,control);
   });
  });
 };
 bindPalette(textColor,"color");
 bindPalette(highlight,"backgroundColor");
}
