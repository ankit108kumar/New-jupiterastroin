// Shared on-demand queue drawer for Blog and Collection Studio.
// No outside-click dismissal: workspace pointer/tap interactions never close the queue.
export function installCmsQueueDrawer({drawerId,rootId,triggerId,closeId,listId,searchId,statusId,countId}){
 const $=id=>document.getElementById(id),drawer=$(drawerId),root=$(rootId),trigger=$(triggerId),close=$(closeId),list=$(listId),search=$(searchId),status=$(statusId),count=$(countId);
 if(!drawer||!trigger||!close||!list)return {open(){},close(){}};
 // The Studio panel uses backdrop-filter, which creates a fixed-position containing block.
 // Portal the existing queue node to body so the drawer is viewport-fixed without cloning it.
 if(drawer.parentElement!==document.body)document.body.append(drawer);
 const isEditable=target=>!!target?.closest?.('input,textarea,select,[contenteditable="true"],[role="textbox"]');
 const filter=()=>{const q=String(search?.value||"").trim().toLocaleLowerCase(),s=String(status?.value||"").toLowerCase();list.querySelectorAll(".item").forEach(item=>{const st=item.querySelector(".tag")?.textContent?.trim().toLowerCase()||"";item.hidden=!!((s&&st!==s)||(q&&!item.textContent.toLocaleLowerCase().includes(q)));});};
 const updateCount=()=>{if(count)count.textContent=String(list.querySelectorAll(".item").length);};
 const positionDrawer=()=>{
  const header=document.querySelector(".ja-site-header");
  const headerBottom=header?Math.max(0,header.getBoundingClientRect().bottom):0;
  const top=Math.min(Math.max(8,headerBottom+8),Math.max(8,window.innerHeight-120));
  const available=Math.max(120,window.innerHeight-top-8);
  const height=Math.min(window.innerHeight*0.75,available);
  drawer.style.top=top+"px";
  drawer.style.bottom="auto";
  drawer.style.height=height+"px";
  drawer.style.maxHeight=height+"px";
 };
 const open=()=>{drawer.hidden=false;drawer.classList.remove("hidden");positionDrawer();trigger.setAttribute("aria-expanded","true");search?.focus({preventScroll:true});};
 const closeDrawer=()=>{drawer.hidden=true;drawer.classList.add("hidden");trigger.setAttribute("aria-expanded","false");};
 trigger.addEventListener("click",open);close.addEventListener("click",closeDrawer);
 window.addEventListener("resize",()=>{if(!drawer.hidden)positionDrawer();},{passive:true});
 window.addEventListener("scroll",()=>{if(!drawer.hidden)positionDrawer();},{passive:true,capture:true});
 window.visualViewport?.addEventListener("resize",()=>{if(!drawer.hidden)positionDrawer();},{passive:true});
 search?.addEventListener("input",filter);status?.addEventListener("change",filter);
 list.addEventListener("click",event=>{if(event.target.closest("[data-edit],[data-collection-edit]"))closeDrawer();});
 document.addEventListener("keydown",event=>{if(event.key==="Escape"&&!drawer.hidden){closeDrawer();return;}if((event.key==="q"||event.key==="Q")&&root&&!root.hidden&&!root.classList.contains("hidden")&&!event.altKey&&!event.ctrlKey&&!event.metaKey&&!isEditable(event.target)){event.preventDefault();if(drawer.hidden)open();else closeDrawer();}});
 const observer=new MutationObserver(()=>{updateCount();filter();});observer.observe(list,{childList:true,subtree:true});updateCount();filter();
 return {open,close:closeDrawer,refresh:()=>{updateCount();filter();}};
}
