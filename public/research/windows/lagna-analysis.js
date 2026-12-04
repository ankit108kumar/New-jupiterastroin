/* Jupiter Astro — Lagna Analysis window */
(function(){
  "use strict";
  if(window.JALagnaAnalysis)return;
  const sections=[
    {id:"identification",n:"01",title:"Lagna Identification",sub:"Ascendant sign, longitude and lunar divisions",items:[
      ["Lagna Sign","Rising sign and its fundamental classification.",["Ascendant sign","Sign lord","Element","Modality"]],
      ["Lagna Degree","Exact ecliptic longitude of the Ascendant.",["Degree · minute · second","Absolute longitude"]],
      ["Lagna Nakshatra","Lunar mansion occupied by the Ascendant.",["Nakshatra","Pada","Nakshatra lord","Pada Navamsa"]],
      ["Lagna Navamsa","Navamsa sign rising from the Ascendant degree.",["Navamsa sign","Navamsa sign lord"]]
    ]},
    {id:"lord",n:"02",title:"Lagna Lord Analysis",sub:"Condition, dignity, strength and planetary relationships",items:[
      ["Lagna Lord","Functional role of the planet ruling the Ascendant.",["Planet identity","Houses owned","Natural benefic / malefic nature","Functional benefic / malefic nature","Chara Karaka status"]],
      ["Lagna Lord Placement","Natal placement and motion of the Ascendant lord.",["House and sign","Exact longitude","Nakshatra and Pada","Direct / retrograde"]],
      ["Lagna Lord Dignity","Rashi dignity and cancellation conditions.",["Exalted / debilitated / own / Mooltrikona","Friend / neutral / enemy sign","Neecha Bhanga conditions"]],
      ["Lagna Lord SAV & BAV","Ashtakavarga contributions for the occupied sign.",["SAV of occupied sign","BAV of Lagna lord","BAV of Jupiter"]],
      ["Lagna Lord Dig Bala","Directional strength, assessed independently of Shadbala.",["Maximum / zero / intermediate","Directional reference","Dig Bala value (if calculated)"]],
      ["Lagna Lord Combustion","Proximity to the Sun using applicable planetary thresholds.",["Combustion status","Angular distance from Sun","Applicable threshold"]],
      ["Lagna Lord Aspects","Planetary aspects received and cast by the Lagna lord.",["Aspects received","Aspects cast","Influencing planets and their nature"]],
      ["Conjunctions","Planets sharing the Lagna lord's sign and their proximity.",["Conjoining planets","Natural / functional nature","Degree difference","Graha Yuddha, if applicable"]],
      ["Dispositor","Condition of the planet ruling the sign occupied by the Lagna lord.",["Dispositor identity","Sign and house","Dignity and condition","Aspects and conjunctions"]],
      ["Dispositor Chain","Trace the chain of sign dispositors to its endpoint.",["Complete dispositor chain","Dignity and placement at each link","Final dispositor / mutual dispositorship"]]
    ]},
    {id:"occupants",n:"03",title:"Planets Occupying Lagna",sub:"Influence of planets placed in the first house",items:[
      ["Planets in Lagna","Identity and natal condition of each Ascendant occupant.",["Planet identity","Natural benefic / malefic nature","Sign dignity","House ownership and functional nature","Chara Karaka status","Degree and Nakshatra / Pada"]],
      ["Occupant Dig Bala","Directional strength for each occupant, without using Shadbala.",["Maximum / zero / intermediate","Directional reference","Dig Bala value (if calculated)"]],
      ["Occupant Aspects & Conjunctions","Aspects to and from occupants, plus close conjunctions.",["Aspects received and cast","Conjoining planets","Benefic / malefic influences","Graha Yuddha, if applicable"]]
    ]},
    {id:"divisional",n:"04",title:"Divisional Confirmation",sub:"D9 and D10 assessment of the Lagna lord",items:[
      ["D9 · Navamsa Confirmation","Cross-check the Lagna lord's dignity and relationships in Navamsa.",["Navamsa sign and dignity","House placement","Conjunctions and aspects","Dispositor and overall condition"]],
      ["D10 · Dashamsha Confirmation","Assess the Lagna lord's condition in the career divisional chart.",["Dashamsha sign and dignity","House placement","Conjunctions and aspects","Dispositor and overall condition"]]
    ]},
    {id:"timing",n:"05",title:"Dasha & Transit",sub:"Time-based activation of the Ascendant and its lord",items:[
      ["Dasha Connection","Relationship of running Mahadasha and Antardasha lords to the Lagna.",["MD / AD lords","Relationship with Lagna and Lagna lord","Placement and house ownership","Conjunctions and aspects"]],
      ["Transit Influence","Major transits influencing the Ascendant, its lord and occupants.",["Transits over / aspecting Lagna","Transits over / aspecting Lagna lord","Influence on Lagna occupants","Jupiter, Saturn, Rahu and Ketu connections"]]
    ]}
  ];
  const $=id=>document.getElementById(id);
  const count=sections.reduce((n,s)=>n+s.items.length,0);
  const fieldCount=sections.reduce((n,s)=>n+s.items.reduce((m,i)=>m+i[2].length,0),0);
  let overlay,windowEl,main,active="identification",maximized=false,previousFocus=null;
  function esc(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
  function parameterCards(){
    let index=0;
    return sections.map(section=>{
      const cards=section.items.map(item=>{
        index++;
        const span=item[2].length>=6?3:item[2].length>=4?2:1;
        return '<article class="ja-lagna-card ja-lagna-card-span-'+span+'"><div class="ja-lagna-card-head"><span class="ja-lagna-card-index">'+String(index).padStart(2,"0")+'</span><h3>'+esc(item[0])+'</h3></div><div class="ja-lagna-card-fields">'+item[2].map(label=>'<div class="ja-lagna-field"><span class="ja-lagna-field-label">'+esc(label)+'</span><span class="ja-lagna-pending" data-field="'+esc(item[0]+'::'+label)+'">Awaiting chart data</span></div>').join("")+'</div></article>';
      }).join("");
      return '<section class="ja-lagna-group" id="ja-lagna-group-'+section.id+'"><header class="ja-lagna-group-head"><span class="ja-lagna-group-number">'+section.n+'</span><h2>'+esc(section.title)+'</h2></header><div class="ja-lagna-group-cards">'+cards+'</div></section>';
    }).join("");
  }
  function build(){
    overlay=document.createElement("div");overlay.id="jaLagnaOverlay";overlay.hidden=true;
    overlay.innerHTML='<section class="ja-lagna-window" role="dialog" aria-modal="true" aria-labelledby="jaLagnaTitle"><header class="ja-lagna-titlebar"><div class="ja-lagna-dots"><button class="close" type="button" data-close aria-label="Close"></button><button class="min" type="button" data-minimize aria-label="Minimize"></button><button class="max" type="button" data-maximize aria-label="Toggle maximize"></button></div><div class="ja-lagna-window-title"><img src="/favicon.svg" alt="" class="ja-lagna-title-favicon"> <span>Jupiter Astro · Birth Chart Analysis</span></div><div class="ja-lagna-titlebar-right"><button class="ja-lagna-icon-btn" type="button" data-info aria-label="Analysis information" title="Information"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 10.8v5.1M12 7.7h.01" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button><button class="ja-lagna-icon-btn" type="button" data-copy aria-label="Copy analysis" title="Copy analysis"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="11" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h2" fill="none" stroke="currentColor" stroke-width="1.7"/></svg></button><button class="ja-lagna-icon-btn" type="button" data-maximize aria-label="Toggle full screen" title="Toggle full screen"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3m13-5v3a2 2 0 0 1-2 2h-3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></button><button class="ja-lagna-icon-btn" type="button" data-print aria-label="Print analysis" title="Print"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 8V3h10v5M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2M7 14h10v7H7z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M17 11h.01" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button></div></header><div class="ja-lagna-body"><main class="ja-lagna-content"><div class="ja-lagna-top"><div class="ja-lagna-topline"><div><div class="ja-lagna-eyebrow">Comprehensive chart assessment</div><h1 class="ja-lagna-heading" id="jaLagnaTitle">Birth Chart Analysis</h1></div><div class="ja-lagna-chart-picker" id="jaLagnaChartPicker"><label for="jaLagnaChartSelect">Research Kundali</label><select id="jaLagnaChartSelect" aria-label="Select Research Kundali"><option value="">No active Research Kundali</option></select><div class="ja-lagna-chart-current" id="jaLagnaChartCurrent">No active Research Kundali</div></div></div><nav class="ja-lagna-mobile-nav">'+sections.map(s=>'<button type="button" data-jump="'+s.id+'" class="'+(s.id==="identification"?"active":"")+'">'+esc(s.title)+'</button>').join("")+'</nav></div><div class="ja-lagna-main">'+'<div class="ja-lagna-groups">'+parameterCards()+'</div>'+'<div class="ja-lagna-foot"><span>Dig Bala is assessed separately; Shadbala is not included.</span><span>Press P to close · Esc to dismiss</span></div></div></main></div></section>';
    document.body.appendChild(overlay);windowEl=overlay.querySelector(".ja-lagna-window");main=overlay.querySelector(".ja-lagna-content");
    overlay.addEventListener("click",e=>{
      const close=e.target.closest("[data-close]");if(close){closeWindow();return;}
      if(e.target===overlay){closeWindow();return;}
      const jump=e.target.closest("[data-jump]");if(jump){jumpTo(jump.dataset.jump);return;}
      if(e.target.closest("[data-print]"))window.print();
      if(e.target.closest("[data-copy]"))copyOutline();
      if(e.target.closest("[data-info]"))showInfo();
      if(e.target.closest("[data-maximize]"))toggleMaximize();
      if(e.target.closest("[data-chart-select]"))return;
      if(e.target.closest("[data-minimize]"))closeWindow();
    });
    const chartSelect=overlay.querySelector("#jaLagnaChartSelect");
    if(chartSelect)chartSelect.addEventListener("change",function(){
      const registry=window.JupiterTransitTimelineCharts;
      if(registry&&typeof registry.setActive==="function")registry.setActive(chartSelect.value,true);
      syncChartSelector();
    });
    overlay.addEventListener("keydown",e=>{if(e.key==="Tab"){const f=overlay.querySelectorAll('button:not([disabled])');if(!f.length)return;const first=f[0],last=f[f.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}}});
  }
  function refreshFromActiveChart(){
    const registry=window.JupiterTransitTimelineCharts;
    const charts=registry&&typeof registry.getCharts==="function"?registry.getCharts():[];
    const id=registry&&typeof registry.getActiveId==="function"?registry.getActiveId():"";
    const selected=charts.find(chart=>chart.id===id);
    const fields=selected&&selected.snapshot&&selected.snapshot.lagnaAnalysisFields;
    if(fields)setData({fields});
  }
  function syncChartSelector(){
    if(!overlay)return;
    const select=$("jaLagnaChartSelect"),current=$("jaLagnaChartCurrent");
    const registry=window.JupiterTransitTimelineCharts;
    const charts=registry&&typeof registry.getCharts==="function"?registry.getCharts():[];
    const activeId=registry&&typeof registry.getActiveId==="function"?registry.getActiveId():"";
    if(!select||!current)return;
    const label=overlay.querySelector(".ja-lagna-chart-picker label");
    select.replaceChildren();
    if(!charts.length){
      select.hidden=true;
      if(label)label.hidden=true;
      current.hidden=false;
      current.textContent="No active Research Kundali";
      return;
    }
    const selected=charts.find(chart=>chart.id===activeId)||charts[0];
    if(charts.length>1){
      if(label)label.hidden=false;
      select.hidden=false;
      charts.forEach(chart=>{
        const option=document.createElement("option");option.value=chart.id;option.textContent=chart.title;select.appendChild(option);
      });
      select.disabled=false;
      select.value=selected.id;
      current.hidden=true;
    }else{
      if(label)label.hidden=true;
      select.hidden=true;
      current.hidden=false;
      current.textContent=selected.title||"Research Kundali";
    }
    refreshFromActiveChart();
  }
  function jumpTo(id){ return; }
  function toggleMaximize(){maximized=!maximized;windowEl.classList.toggle("is-maximized",maximized);const button=overlay&&overlay.querySelector(".ja-lagna-titlebar-right [data-maximize]");if(button){button.setAttribute("aria-pressed",String(maximized));button.title=maximized?"Restore window":"Toggle full screen";}}
  function copyOutline(){const value=["Jupiter Astro — Lagna Analysis",...sections.map(s=>s.title+"\n"+s.items.map(x=>"• "+x[0]+": "+x[2].join("; ")).join("\n"))].join("\n\n");if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(value).then(()=>toast("Analysis outline copied")).catch(()=>fallbackCopy(value));else fallbackCopy(value);}
  function fallbackCopy(value){const t=document.createElement("textarea");t.value=value;t.style.position="fixed";t.style.opacity="0";document.body.appendChild(t);t.select();try{document.execCommand("copy");toast("Analysis outline copied")}catch(e){toast("Copy unavailable")}t.remove();}
  function showInfo(){toast("21 parameters across D1, D9, D10, Dasha and transit. Dig Bala is assessed independently; Shadbala is excluded.");}
  function toast(message){let el=overlay.querySelector(".ja-lagna-toast");if(!el){el=document.createElement("div");el.className="ja-lagna-toast";overlay.appendChild(el);}el.textContent=message;el.hidden=false;clearTimeout(toast.timer);toast.timer=setTimeout(()=>{el.hidden=true},3200);}
  function open(){if(!overlay)build();syncChartSelector();refreshFromActiveChart();previousFocus=document.activeElement;overlay.hidden=false;document.body.style.overflow="hidden";const close=overlay.querySelector("[data-close]");if(close)close.focus();}
  function closeWindow(){if(!overlay||overlay.hidden)return;overlay.hidden=true;document.body.style.overflow="";if(maximized){maximized=false;windowEl.classList.remove("is-maximized")}if(previousFocus&&previousFocus.focus)previousFocus.focus();}
  function toggle(){if(!overlay||overlay.hidden)open();else closeWindow();}
  function setData(data){
    if(!overlay)build();data=data||{};
    const values={lagna:data.lagna||data.ascendant,lord:data.lagnaLord||data.lord};
    Object.keys(values).forEach(key=>{const node=overlay.querySelector('[data-summary="'+key+'"]');if(node&&values[key])node.textContent=String(values[key]);});
    if(data.fields&&typeof data.fields==="object")Object.keys(data.fields).forEach(key=>{
      overlay.querySelectorAll("[data-field]").forEach(node=>{if(node.getAttribute("data-field")===key)node.textContent=String(data.fields[key]);});
    });
  }
  window.addEventListener("ja-transit-charts-changed",syncChartSelector);
  document.addEventListener("keydown",e=>{
    const t=e.target,editing=t&&(t.isContentEditable||(t.closest&&t.closest('input,textarea,select,[contenteditable="true"],[role="textbox"]')));
    if(editing||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey||e.repeat||e.isComposing)return;
    if(String(e.key).toLowerCase()==="p"){e.preventDefault();e.stopPropagation();toggle();}
    else if(e.key==="Escape"&&overlay&&!overlay.hidden){e.preventDefault();e.stopPropagation();closeWindow();}
  },true);
  window.JALagnaAnalysis={open,close:closeWindow,toggle,setData,isOpen:()=>!!overlay&&!overlay.hidden,sections};
})();