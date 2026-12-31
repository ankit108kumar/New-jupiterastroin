/* Homepage Panchang controller — local calculation only; no location data leaves the browser. */
(() => {
  "use strict";
  const core = window.JupiterAstroPanchangCore;
  const byId = id => document.getElementById(id);
  const trigger = byId("jaLocationTrigger");
  const menu = byId("jaLocationMenu");
  const useDevice = byId("jaUseMyLocation");
  const useDefault = byId("jaUseDefaultLocation");
  const locationNode = byId("jaPanchangLocation");
  const dateNode = byId("jaPanchangDate");
  const vaarNode = byId("jaPanchangVaar");
  const expandButton = byId("jaPanchangExpand");
  const morePanel = byId("jaPanchangMore");

  const DEFAULT_LOCATION = {latitude:28.6139,longitude:77.2090,timezoneOffsetHours:5.5,label:"New Delhi"};
  let selectedLocation = {...DEFAULT_LOCATION};
  const setText = (id,value) => { const node=byId(id); if(node) node.textContent=value==null||value===""?"—":String(value); };
  const localDate = (ms,offset) => new Date(ms+offset*3600000);
  const formatDate = (ms,offset) => new Intl.DateTimeFormat("en-IN",{day:"2-digit",month:"short",year:"numeric",timeZone:"UTC"}).format(localDate(ms,offset));
  const formatTime = (ms,offset) => new Intl.DateTimeFormat("en-IN",{hour:"2-digit",minute:"2-digit",hour12:true,timeZone:"UTC"}).format(localDate(ms,offset));
  const formatRange = (period,offset) => period ? formatTime(period.start,offset)+" – "+formatTime(period.end,offset) : "Not applicable";
  const duration = ms => {
    const minutes=Math.max(0,Math.round(ms/60000));
    return Math.floor(minutes/60)+"h "+String(minutes%60).padStart(2,"0")+"m";
  };
  const currentPeriod = (periods,now) => {
    const index=periods.findIndex(p=>now>=p.start&&now<p.end);
    return {current:index>=0?periods[index]:null,next:index>=0?periods[index+1]||null:periods.find(p=>p.start>now)||null};
  };
  const buildSchedule = (id,periods,offset,kind) => {
    const host=byId(id); if(!host)return;
    host.replaceChildren();
    ["day","night"].forEach(segment=>{
      const items=periods.filter(p=>p.segment===segment);
      if(!items.length)return;
      const group=document.createElement("div");
      group.className="ja-panchang-period-group";
      const heading=document.createElement("h4");
      heading.textContent=segment==="day"?"Daytime":"Night-time";
      group.appendChild(heading);
      const list=document.createElement("div");
      list.className="ja-panchang-period-list";
      items.forEach(p=>{
        const chip=document.createElement("div");
        chip.className="ja-panchang-period-chip";
        const name=document.createElement("strong");
        name.textContent=kind==="hora"?p.planet:p.name;
        const time=document.createElement("span");
        time.textContent=formatTime(p.start,offset)+" – "+formatTime(p.end,offset);
        chip.append(name,time);
        list.appendChild(chip);
      });
      group.appendChild(list);
      host.appendChild(group);
    });
  };
  const render = () => {
    if(!core||typeof core.calculate!=="function") { ["jaPanchangTithi","jaPanchangNakshatra","jaPanchangYoga","jaPanchangKarana"].forEach(id=>setText(id,"Unavailable"));return; }
    try {
      const now=Date.now();
      const base=core.calculate({...selectedLocation,timestampMs:now});
      /* Use sunrise as the daily limb reference; the current instant is still used for current Hora/Chaughadiya. */
      const daily=core.calculate({...selectedLocation,timestampMs:base.sunrise});
      const offset=selectedLocation.timezoneOffsetHours;
      const sunriseLocal=localDate(base.sunrise,offset);
      setText("jaPanchangDate",formatDate(base.sunrise,offset));
      setText("jaPanchangVaar",new Intl.DateTimeFormat("en-IN",{weekday:"long",timeZone:"UTC"}).format(sunriseLocal));
      setText("jaPanchangLocation",selectedLocation.label);
      setText("jaPanchangTithi",daily.tithi.paksha+" "+daily.tithi.name);
      setText("jaPanchangNakshatra",daily.nakshatra.name+" (Pada "+daily.nakshatra.pada+")");
      setText("jaPanchangYoga",daily.yoga.name);
      setText("jaPanchangKarana",daily.karana.name);
      setText("jaPanchangSunrise",formatTime(base.sunrise,offset));
      setText("jaPanchangSunset",formatTime(base.sunset,offset));
      setText("jaPanchangNextSunrise",formatTime(base.nextSunrise,offset));
      setText("jaPanchangDayDuration",duration(base.sunset-base.sunrise));
      setText("jaPanchangNightDuration",duration(base.nextSunrise-base.sunset));
      setText("jaPanchangRahu",formatRange(base.daytimePeriods.rahuKaal,offset));
      setText("jaPanchangGulika",formatRange(base.daytimePeriods.gulikaKaal,offset));
      setText("jaPanchangYama",formatRange(base.daytimePeriods.yamaghanta,offset));
      setText("jaPanchangAbhijit",formatRange(base.daytimePeriods.abhijitMuhurta,offset));
      const hora=currentPeriod(base.hora,now), chaughadiya=currentPeriod(base.chaughadiya,now);
      setText("jaPanchangCurrentHora",hora.current?hora.current.planet+" ("+formatRange(hora.current,offset)+")":"Outside calculated Hora day");
      setText("jaPanchangNextHora",hora.next?hora.next.planet+" ("+formatRange(hora.next,offset)+")":"—");
      setText("jaPanchangCurrentChaughadiya",chaughadiya.current?chaughadiya.current.name+" ("+formatRange(chaughadiya.current,offset)+")":"Outside calculated Chaughadiya day");
      setText("jaPanchangNextChaughadiya",chaughadiya.next?chaughadiya.next.name+" ("+formatRange(chaughadiya.next,offset)+")":"—");
      buildSchedule("jaPanchangHoraSchedule",base.hora,offset,"hora");
      buildSchedule("jaPanchangChaughadiyaSchedule",base.chaughadiya,offset,"chaughadiya");
      setText("jaPanchangSunLongitude",daily.sunLongitude.toFixed(4)+"°");
      setText("jaPanchangMoonLongitude",daily.moonLongitude.toFixed(4)+"°");
      setText("jaPanchangAyanamsa",daily.ayanamsa.toFixed(4)+"°");
      setText("jaPanchangGandanta",daily.gandanta.active?daily.gandanta.nakshatra+" · "+daily.gandanta.junction:"Not active");
    } catch(error) {
      console.error("Panchang calculation failed:",error);
      setText("jaPanchangTithi","Unavailable");
      setText("jaPanchangNakshatra","Unavailable");
      setText("jaPanchangYoga","Unavailable");
      setText("jaPanchangKarana","Unavailable");
    }
  };

  if(dateNode&&vaarNode) render();
  if(expandButton&&morePanel) expandButton.addEventListener("click",()=>{
    const expanded=expandButton.getAttribute("aria-expanded")!=="true";
    expandButton.setAttribute("aria-expanded",String(expanded));
    morePanel.hidden=!expanded;
    expandButton.innerHTML=expanded?'See less <span aria-hidden="true">↑</span>':'See more <span aria-hidden="true">↓</span>';
  });

  if(!trigger||!menu||!useDevice||!useDefault)return;
  const setMenuOpen=open=>{trigger.setAttribute("aria-expanded",String(open));menu.hidden=!open;};
  const setSelection=(location,selectedButton)=>{
    selectedLocation=location;
    [useDevice,useDefault].forEach(button=>{
      const selected=button===selectedButton;
      button.classList.toggle("is-selected",selected);
      if(selected)button.setAttribute("aria-current","true");else button.removeAttribute("aria-current");
      const old=button.querySelector(".ja-location-check");if(old)old.remove();
      if(selected){const check=document.createElement("span");check.className="ja-location-check";check.setAttribute("aria-hidden","true");check.textContent="✓";button.appendChild(check);}
    });
    render();
    window.dispatchEvent(new CustomEvent("ja-panchang-location-change",{detail:{...location}}));
  };
  trigger.addEventListener("click",()=>setMenuOpen(trigger.getAttribute("aria-expanded")!=="true"));
  useDefault.addEventListener("click",()=>{setSelection({...DEFAULT_LOCATION},useDefault);setMenuOpen(false);});
  useDevice.addEventListener("click",()=>{
    if(!navigator.geolocation)return;
    useDevice.disabled=true;
    navigator.geolocation.getCurrentPosition(position=>{
      const location={latitude:position.coords.latitude,longitude:position.coords.longitude,timezoneOffsetHours:-new Date().getTimezoneOffset()/60,label:"Your location"};
      setSelection(location,useDevice);useDevice.disabled=false;setMenuOpen(false);
    },()=>{useDevice.disabled=false;},{enableHighAccuracy:false,timeout:10000,maximumAge:300000});
  });
  document.addEventListener("click",event=>{if(!event.target.closest(".ja-location-control"))setMenuOpen(false);});
  document.addEventListener("keydown",event=>{if(event.key==="Escape"&&trigger.getAttribute("aria-expanded")==="true"){setMenuOpen(false);trigger.focus();}});
})();