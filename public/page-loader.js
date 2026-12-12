/* Universal full-page navigation loader. Keep this file dependency-free. */
(function(){
  "use strict";
  var overlay=document.getElementById("jaPageLoadingOverlay");
  if(!overlay||overlay.dataset.jaLoaderReady==="1")return;
  overlay.dataset.jaLoaderReady="1";
  var isWelcome=location.pathname==="/"||location.pathname==="/index.html";
  var hideTimer=0;
  function show(){
    clearTimeout(hideTimer);
    overlay.classList.remove("is-hidden");
    overlay.setAttribute("aria-hidden","false");
    document.body.classList.add("ja-page-navigation-loading");
  }
  function hide(){
    clearTimeout(hideTimer);
    overlay.classList.add("is-hidden");
    overlay.setAttribute("aria-hidden","true");
    document.body.classList.remove("ja-page-navigation-loading");
  }
  // The welcome page's existing Firebase/session flow owns its initial overlay.
  if(!isWelcome){
    if(document.readyState==="complete")hide();
    else window.addEventListener("load",hide,{once:true});
    // Do not strand the page behind the overlay if a load event is interrupted.
    hideTimer=window.setTimeout(hide,15000);
  }else{
    // Keep the welcome page's initial overlay under Firebase/Worker session control.
  }
  document.addEventListener("click",function(event){
    if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
    var link=event.target&&event.target.closest?event.target.closest("a[href]"):null;
    if(!link||link.hasAttribute("download")||link.target&&link.target.toLowerCase()!=="_self")return;
    if(link.hasAttribute("data-no-page-loader")||link.getAttribute("aria-disabled")==="true")return;
    var raw=link.getAttribute("href");
    if(!raw||raw.charAt(0)==="#"||/^\s*(javascript:|mailto:|tel:)/i.test(raw))return;
    var destination;
    try{destination=new URL(link.href,location.href)}catch(_){return}
    if(destination.origin!==location.origin)return;
    if(destination.pathname===location.pathname&&destination.search===location.search){
      if(destination.hash!==location.hash)return;
      return;
    }
    show();
  },true);
  window.addEventListener("pageshow",function(event){
    if(!isWelcome||event.persisted)hide();
  });
  window.addEventListener("pagehide",function(){show();});
  // Expose a tiny opt-in API for programmatic same-document navigation only.
  window.JupiterPageLoader={show:show,hide:hide};
})();