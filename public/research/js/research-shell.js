/* Header-only interactions for the protected research workspace.
   Authentication authority remains the Cloudflare Worker session. */
(function(){
  "use strict";
  const root=document.documentElement;
  let scale=1;
  const min=.9,max=1.15,step=.05;
  const decrease=document.getElementById("fontSizeDecrease");
  const increase=document.getElementById("fontSizeIncrease");
  const accountButton=document.getElementById("accountInitial");
  const menu=document.getElementById("accountMenu");

  const applyScale=()=>{
    root.style.setProperty("--header-scale",String(scale));
    if(decrease)decrease.setAttribute("aria-pressed",String(scale<1));
    if(increase)increase.setAttribute("aria-pressed",String(scale>1));
  };
  decrease?.addEventListener("click",()=>{
    scale=Math.max(min,+(scale-step).toFixed(2));
    applyScale();
  });
  increase?.addEventListener("click",()=>{
    scale=Math.min(max,+(scale+step).toFixed(2));
    applyScale();
  });

  const closeMenu=()=>{
    if(!menu||!accountButton)return;
    menu.hidden=true;
    accountButton.setAttribute("aria-expanded","false");
  };
  accountButton?.addEventListener("click",()=>{
    if(!menu)return;
    const opening=menu.hidden;
    menu.hidden=!opening;
    accountButton.setAttribute("aria-expanded",String(opening));
  });
  document.addEventListener("click",event=>{
    if(!event.target.closest(".account-menu-wrap"))closeMenu();
  });
  document.addEventListener("keydown",event=>{
    if(event.key==="Escape")closeMenu();
  });

})();
