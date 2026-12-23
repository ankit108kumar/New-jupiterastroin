const STORAGE_KEY="ja.cms.editorial-theme.v1";
const THEMES=new Set(["classic","lavender-peach","cosmic-indigo","pastel-mint","saffron-heritage","celestial-pastel"]);

export function initCmsEditorialTheme(){
 const root=document.getElementById("studio");
 const picker=document.getElementById("cmsEditorialThemePicker");
 const select=document.getElementById("cmsEditorialThemeSelect");
 if(!root||!picker||!select)return;
 let saved="classic";
 try{const value=localStorage.getItem(STORAGE_KEY);if(THEMES.has(value))saved=value;}catch{}
 const apply=theme=>{
  const safeTheme=THEMES.has(theme)?theme:"classic";
  root.dataset.cmsTheme=safeTheme;
  picker.dataset.theme=safeTheme;
  select.value=safeTheme;
  try{if(safeTheme==="classic")localStorage.removeItem(STORAGE_KEY);else localStorage.setItem(STORAGE_KEY,safeTheme);}catch{}
 };
 apply(saved);
 select.addEventListener("change",()=>apply(select.value));
}
