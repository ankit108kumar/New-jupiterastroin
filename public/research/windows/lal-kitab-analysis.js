(function () {
  "use strict";
  if (window.JALalKitabAnalysis) return;
  const PLANETS = ["Sun","Moon","Mars","Mercury","Jupiter","Venus","Saturn","Rahu","Ketu"];
  const DATA_URLS = {
    fundamental: "/research/data/lal-kitab/lal-kitab-fundamental-rules.json",
    varshphal: "/research/data/lal-kitab/lal-kitab-varshphal-planet-in-houses.json",
    activation: "/research/data/lal-kitab/lal-kitab-varshphal-house-sign-activation.json",
    remedies: "/research/data/lal-kitab/lal-kitab-remedies-planet-in-houses.json"
  };
  let dataPromise;
  function loadData() {
    if (!dataPromise) dataPromise = Promise.all([
      fetch(DATA_URLS.fundamental,{cache:"force-cache"}).then(r=>{if(!r.ok)throw new Error("Fundamental rules unavailable");return r.json();}),
      fetch(DATA_URLS.varshphal,{cache:"force-cache"}).then(r=>{if(!r.ok)throw new Error("Varshphal rules unavailable");return r.json();}),
      fetch(DATA_URLS.activation,{cache:"force-cache"}).then(r=>{if(!r.ok)throw new Error("Activation periods unavailable");return r.json();}),
      fetch(DATA_URLS.remedies,{cache:"force-cache"}).then(r=>{if(!r.ok)throw new Error("Planet-in-house remedies unavailable");return r.json();})
    ]).then(([fundamental,varshphal,activation,remedies])=>({fundamental,varshphal,activation,remedies})).catch(e=>{dataPromise=null;throw e;});
    return dataPromise;
  }
  function el(tag,cls,text) {
    const n=document.createElement(tag);
    if(cls)n.className=cls;
    if(text!=null)n.textContent=String(text);
    return n;
  }
  function classify(placement,house) {
    if(!placement || !Number.isFinite(house)) return "neutral";
    const good=(placement.normally_good_houses||[]).includes(house);
    const bad=(placement.normally_bad_houses||[]).includes(house);
    return good===bad ? "neutral" : good ? "good" : "bad";
  }
  function appendRichText(parent,value) {
    // Render only the source formatting we support (bold and line breaks).
    // All other HTML-like input is treated as literal text, never executed.
    const tokens=String(value).split(/(\*\*.*?\*\*|<br\s*\/?\s*>)/gi);
    tokens.forEach(token=>{
      if(!token)return;
      if(/^<br\s*\/?\s*>$/i.test(token)){parent.appendChild(document.createElement("br"));return;}
      if(token.startsWith("**")&&token.endsWith("**")&&token.length>=4){
        const strong=document.createElement("strong");
        strong.textContent=decodeEntities(token.slice(2,-2));
        parent.appendChild(strong);
      } else {
        parent.appendChild(document.createTextNode(decodeEntities(token)));
      }
    });
  }
  function decodeEntities(value) {
    const textarea=document.createElement("textarea");
    textarea.innerHTML=String(value);
    return textarea.value;
  }
  function addRow(parent,label,value) {
    if(value==null || !String(value).trim()) return;
    const row=el("div","ja-lk-analysis-row");
    const copy=el("div","ja-lk-analysis-copy");
    appendRichText(copy,value);
    row.append(el("div","ja-lk-analysis-category-title",label),copy);
    parent.appendChild(row);
  }
  function makeCard(title,house,items,emptyMessage) {
    const card=el("article","ja-lk-analysis-card");
    // Do not render a separate chart-scope title row; the scope is already selected in the toolbar.
    let count=0;
    items.forEach(item=>{if(item.value!=null && String(item.value).trim()){addRow(card,item.label,item.value);count++;}});
    if(!count && emptyMessage) card.appendChild(el("p","ja-lk-analysis-status",emptyMessage));
    return card;
  }
  function installCompactStyles() {
    if (document.getElementById("ja-lk-analysis-refinement-styles")) return;
    const style = document.createElement("style");
    style.id = "ja-lk-analysis-refinement-styles";
    style.textContent = `
      .ja-lk-analysis-section { margin-top: 6px !important; }
      .ja-lk-analysis-toggle { gap: 5px !important; padding-top: 4px !important; padding-bottom: 4px !important; }
      .ja-lk-analysis-heading-year,
      .ja-lk-analysis-heading-activation { margin-left: 0 !important; }
      .ja-lk-analysis-body { padding-top: 5px !important; }
      .ja-lk-analysis-toolbar { gap: 8px !important; margin-bottom: 8px !important; }
      .ja-lk-analysis-results { gap: 10px !important; margin-top: 6px !important; }
      .ja-lk-analysis-card { padding: 14px 18px !important; }
      .ja-lk-analysis-row { padding-top: 8px !important; padding-bottom: 8px !important; }
      .ja-lk-analysis-category-title { font-size: 16px !important; }
      .ja-lk-analysis-copy { font-size: 17px !important; line-height: 1.55 !important; }
      .ja-lk-analysis-planet {
        border-radius: 999px !important;
        transition: background-color .16s ease, color .16s ease, box-shadow .16s ease, transform .16s ease;
      }
      .ja-lk-analysis-planet[aria-pressed="true"] {
        border-color: transparent !important;
        box-shadow: 0 3px 10px rgba(25, 45, 70, .18), inset 0 1px 0 rgba(255,255,255,.35) !important;
        transform: translateY(-1px);
        font-weight: 700 !important;
      }
      .ja-lk-analysis-planet.ja-lk-analysis-good[aria-pressed="true"] {
        background: #278b45 !important; color: #fff !important;
      }
      .ja-lk-analysis-planet.ja-lk-analysis-bad[aria-pressed="true"] {
        background: #c93630 !important; color: #fff !important;
      }
      .ja-lk-analysis-planet.ja-lk-analysis-neutral[aria-pressed="true"],
      .ja-lk-analysis-planet.ja-lk-analysis-mixed[aria-pressed="true"] {
        background: #334e75 !important; color: #fff !important;
      }
      .ja-lk-analysis-planet:not([aria-pressed="true"]) { box-shadow: none !important; }
      .ja-lk-analysis-planets { gap: 8px !important; }\n      .ja-lk-analysis-planets { gap: 8px !important; }
      @media (max-width: 700px) {
        .ja-lk-analysis-copy { font-size: 16px !important; }
        .ja-lk-analysis-card { padding: 11px 12px !important; }
      }
    `;
    document.head.appendChild(style);
  }
  function mount(root,context) {
    if(!root || !context)return;
    installCompactStyles();
    const divider=el("div","ja-lk-analysis-divider");
    divider.setAttribute("role","separator");
    const section=el("section","ja-lk-analysis-section");
    section.setAttribute("aria-label","Lal Kitab Analysis");
    const heading=el("div","ja-lk-analysis-toggle");
    const headingText=el("span","ja-lk-analysis-heading-text","Lal Kitab Analysis");
    const yearText=el("span","ja-lk-analysis-heading-year","· Varshphal Year "+context.activeYear);
    const activationText=el("span","ja-lk-analysis-heading-activation","");
    heading.append(headingText,yearText);
    const body=el("div","ja-lk-analysis-body");
    const toolbar=el("div","ja-lk-analysis-toolbar");
    const planetNav=el("div","ja-lk-analysis-planets");
    planetNav.setAttribute("role","group");
    planetNav.setAttribute("aria-label","Select planet");
    const scope=el("div","ja-lk-analysis-scope");
    scope.setAttribute("role","group");
    scope.setAttribute("aria-label","Analysis scope");
    const content=el("div","ja-lk-analysis-results");
    const status=el("p","ja-lk-analysis-status","Loading source rules…");
    let selectedPlanet="Sun";
    let selectedScope="varshphal";
    let loaded=null;
    const scopeOptions=[["natal","Natal"],["varshphal","Varshphal"]];
    scopeOptions.forEach(([value,label])=>{
      const b=el("button","",label);
      b.type="button";b.dataset.scope=value;
      b.setAttribute("aria-pressed",String(value===selectedScope));
      b.addEventListener("click",()=>{
        selectedScope=value;
        scope.querySelectorAll("button").forEach(x=>x.setAttribute("aria-pressed",String(x.dataset.scope===value)));
        updatePlanetButtons();renderResults();
      });
      scope.appendChild(b);
    });
    const planetButtons={};
    PLANETS.forEach(planet=>{
      const b=el("button","ja-lk-analysis-planet",planet);
      b.type="button";b.dataset.planet=planet;
      b.setAttribute("aria-pressed",String(planet===selectedPlanet));
      b.addEventListener("click",()=>{
        selectedPlanet=planet;
        planetNav.querySelectorAll("button").forEach(x=>x.setAttribute("aria-pressed",String(x.dataset.planet===planet)));
        renderResults();
      });
      planetButtons[planet]=b;planetNav.appendChild(b);
    });
    toolbar.append(planetNav,scope);
    body.append(toolbar,status,content);
    section.append(heading,body);
    root.append(divider,section);

    function updatePlanetButtons() {
      if(!loaded)return;
      const rules=loaded.fundamental.planetary_placement||{};
      PLANETS.forEach(planet=>{
        const b=planetButtons[planet];
        const nh=Number(context.natalPlanetHouses&&context.natalPlanetHouses[planet]);
        const vh=Number(context.varshPlanetHouses&&context.varshPlanetHouses[planet]);
        const nc=classify(rules[planet],nh),vc=classify(rules[planet],vh);
        b.className="ja-lk-analysis-planet";
        let label=planet+" ";
        if(selectedScope==="natal"){
          label+=Number.isFinite(nh)?nh+"H":"—";
          b.classList.add("ja-lk-analysis-"+nc);
          b.title="Natal placement: "+nc;
        } else if(selectedScope==="varshphal"){
          label+=Number.isFinite(vh)?vh+"H":"—";
          b.classList.add("ja-lk-analysis-"+vc);
          b.title="Varshphal placement: "+vc;
        } else {
          label+="N:"+(Number.isFinite(nh)?nh+"H":"—")+" / V:"+(Number.isFinite(vh)?vh+"H":"—");
          b.classList.add(nc===vc ? "ja-lk-analysis-"+nc : "ja-lk-analysis-mixed");
          b.title="Natal: "+nc+"; Varshphal: "+vc;
        }
        b.textContent=label;
        b.setAttribute("aria-pressed",String(planet===selectedPlanet));
      });
    }
    function natalCard(planet,house) {
      const items=[];
      const rows=(loaded.varshphal&&loaded.varshphal.houses&&loaded.varshphal.houses[String(house)])||[];
      const entry=rows.find(row=>row.planet===planet);
      if(entry){
        items.push(
          {label:"Good result",value:entry.good_result},
          {label:"If bad",value:entry.if_bad},
          {label:"Special rules",value:entry.special_rules},
          {label:"Offline class notes",value:entry.offline_class_notes},
          {label:"Recommendation",value:entry.recommendation},
          {label:"Symptom",value:entry.symptom},
          {label:"Impact",value:entry.impact}
        );
      }
      const natalRemedyPlanet=String(planet).toLowerCase();
      const natalRemedyHouse=String(house)+"H";
      const natalRemedyEntry=loaded.remedies && loaded.remedies.planets &&
        loaded.remedies.planets[natalRemedyPlanet] &&
        loaded.remedies.planets[natalRemedyPlanet].houses &&
        loaded.remedies.planets[natalRemedyPlanet].houses[natalRemedyHouse];
      if(natalRemedyEntry){
        items.push({label:"Precautions",value:natalRemedyEntry.precautions_symptoms});
      }
      return makeCard("Natal",house,items,"No planet-in-house interpretation is available for this Natal placement in the shared reference data.");
    }
    function varshphalCard(planet,house) {
      const rows=(loaded.varshphal&&loaded.varshphal.houses&&loaded.varshphal.houses[String(house)])||[];
      const entry=rows.find(row=>row.planet===planet);
      if(!entry)return makeCard("Varshphal · Year "+context.activeYear,house,[],"No entry for this planet and house is present in the loaded Varshphal reference.");
      const items=[
        {label:"Good result",value:entry.good_result},
        {label:"If bad",value:entry.if_bad},
        {label:"Special rules",value:entry.special_rules},
        {label:"Offline class notes",value:entry.offline_class_notes},
        {label:"Recommendation",value:entry.recommendation},
        {label:"Symptom",value:entry.symptom},
        {label:"Impact",value:entry.impact}
      ];
      // Remedies and precautions are evaluated only against the selected Varshphal house.
      const remedyPlanet=String(planet).toLowerCase();
      const remedyHouse=String(house)+"H";
      const remedyEntry=loaded.remedies && loaded.remedies.planets &&
        loaded.remedies.planets[remedyPlanet] &&
        loaded.remedies.planets[remedyPlanet].houses &&
        loaded.remedies.planets[remedyPlanet].houses[remedyHouse];
      if(remedyEntry){
        items.push(
          {label:"Precautions / Symptoms",value:remedyEntry.precautions_symptoms},
          {label:"Remedies",value:remedyEntry.remedies}
        );
      }
      return makeCard("Varshphal · Year "+context.activeYear,house,items,"No result fields are populated for this entry.");
    }
    function renderResults() {
      if(!loaded)return;
      content.replaceChildren();
      const planet=selectedPlanet;
      const nh=Number(context.natalPlanetHouses&&context.natalPlanetHouses[planet]);
      const vh=Number(context.varshPlanetHouses&&context.varshPlanetHouses[planet]);
      if(selectedScope==="both"){
        content.append(natalCard(planet,nh),varshphalCard(planet,vh));
      } else if(selectedScope==="natal") content.append(natalCard(planet,nh));
      else content.append(varshphalCard(planet,vh));
    }
    loadData().then(data=>{
      loaded=data;
      const activatedHouse=(data.activation.houses||[]).find(item=>
        Object.values(item.activationAges||{}).some(range=>
          range && Number(context.activeYear)>=Number(range.start) && Number(context.activeYear)<=Number(range.end)
        )
      );
      if(activatedHouse){
        activationText.textContent="· "+(activatedHouse.houseLabel||activatedHouse.house+"H")+" "+activatedHouse.sign+" Activated";
        heading.appendChild(activationText);
      }
      updatePlanetButtons();renderResults();status.remove();
    }).catch(error=>{status.textContent="Analysis rules could not be loaded. "+error.message;});
  }
  window.JALalKitabAnalysis={mount};
})();