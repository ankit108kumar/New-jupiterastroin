import { showCmsToast } from "./cms-image-processing.js";

const ENTITIES = [
["Ashwini Nakshatra","Ashwini","Ashwini Nakshatra","अश्विनी"],["Bharani Nakshatra","Bharani","Bharani Nakshatra","भरणी"],["Krittika Nakshatra","Krittika","Krittika Nakshatra","कृत्तिका"],["Rohini Nakshatra","Rohini","Rohini Nakshatra","रोहिणी"],["Mrigashira Nakshatra","Mrigashira","Mrigashirsha","मृगशिरा"],["Ardra Nakshatra","Ardra","Ardra Nakshatra","आर्द्रा"],["Punarvasu Nakshatra","Punarvasu","Punarvasu Nakshatra","पुनर्वसु"],["Pushya Nakshatra","Pushya","Pushya Nakshatra","पुष्य"],["Ashlesha Nakshatra","Ashlesha","Ashlesha Nakshatra","आश्लेषा"],["Magha Nakshatra","Magha","Magha Nakshatra","मघा"],["Purva Phalguni Nakshatra","Purva Phalguni","Purva Phalguni","पूर्वा फाल्गुनी"],["Uttara Phalguni Nakshatra","Uttara Phalguni","Uttara Phalguni","उत्तरा फाल्गुनी"],["Hasta Nakshatra","Hasta","Hasta Nakshatra","हस्त"],["Chitra Nakshatra","Chitra","Chitra Nakshatra","चित्रा"],["Swati Nakshatra","Swati","Swati Nakshatra","स्वाति"],["Vishakha Nakshatra","Vishakha","Vishakha Nakshatra","विशाखा"],["Anuradha Nakshatra","Anuradha","Anuradha Nakshatra","अनुराधा"],["Jyeshtha Nakshatra","Jyeshtha","Jyeshtha Nakshatra","ज्येष्ठा"],["Mula Nakshatra","Mula","Moola","मूल"],["Purva Ashadha Nakshatra","Purva Ashadha","Purva Ashadha","पूर्वाषाढ़ा"],["Uttara Ashadha Nakshatra","Uttara Ashadha","Uttara Ashadha","उत्तराषाढ़ा"],["Shravana Nakshatra","Shravana","Shravana Nakshatra","श्रवण"],["Dhanishtha Nakshatra","Dhanishtha","Dhanishta","धनिष्ठा"],["Shatabhisha Nakshatra","Shatabhisha","Shatabhisha Nakshatra","शतभिषा"],["Purva Bhadrapada Nakshatra","Purva Bhadrapada","Purva Bhadrapada","पूर्वाभाद्रपदा"],["Uttara Bhadrapada Nakshatra","Uttara Bhadrapada","Uttara Bhadrapada","उत्तराभाद्रपदा"],["Revati Nakshatra","Revati","Revati Nakshatra","रेवती"],
["Sun","Sun","Surya","सूर्य"],["Moon","Moon","Chandra","चंद्र","चन्द्र"],["Mars","Mars","Mangal","मंगल"],["Mercury","Mercury","Budh","बुध"],["Jupiter","Jupiter","Guru","Brihaspati","बृहस्पति"],["Venus","Venus","Shukra","शुक्र"],["Saturn","Saturn","Shani","शनि"],["Rahu","Rahu","राहु"],["Ketu","Ketu","केतु"],
["Aries","Aries","Mesha","मेष"],["Taurus","Taurus","Vrishabha","वृषभ"],["Gemini","Gemini","Mithuna","मिथुन"],["Cancer","Cancer","Karka","कर्क"],["Leo","Leo","Simha","सिंह"],["Virgo","Virgo","Kanya","कन्या"],["Libra","Libra","Tula","तुला"],["Scorpio","Scorpio","Vrishchika","वृश्चिक"],["Sagittarius","Sagittarius","Dhanu","धनु"],["Capricorn","Capricorn","Makara","मकर"],["Aquarius","Aquarius","Kumbha","कुंभ"],["Pisces","Pisces","Meena","मीन"]
].map(([label,...aliases])=>({label,aliases}));

const normal = value => String(value || "").normalize("NFC").toLocaleLowerCase().trim().replace(/[-_]+/g," ").replace(/\s+/g," ");
const escapeRegExp = value => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const boundary = value => new RegExp("(^|[^\\p{L}\\p{N}])("+escapeRegExp(value)+")(?=$|[^\\p{L}\\p{N}])","giu");

/** Match complete words/phrases and collapse overlapping aliases to one occurrence. */
export function findAliasMatches(text, aliases=[]) {
 const candidates=[];
 for(const alias of [...new Set(aliases.map(normal).filter(Boolean))].sort((a,b)=>b.length-a.length)) {
  const re=boundary(alias);let match;
  while((match=re.exec(String(text||"")))) candidates.push({start:match.index+match[1].length,length:match[2].length,phrase:match[2]});
 }
 candidates.sort((a,b)=>a.start-b.start||b.length-a.length);
 const accepted=[];
 for(const candidate of candidates) {
  const previous=accepted[accepted.length-1];
  if(previous&&candidate.start<previous.start+previous.length)continue;
  accepted.push(candidate);
 }
 return accepted;
}

/** A destination must contain a complete alias in its title or slug, never a substring. */
export function matchesEntityDestination(item, aliases=[]) {
 const fields=[normal(item?.title),normal(item?.slug)];
 return aliases.some(alias=>fields.some(field=>findAliasMatches(field,[alias]).length>0));
}

export function getPublishedInternalLinkDestinations(records=[],currentId=null,currentType=null) {
 const published=records.filter(item=>String(item.status||"").toLowerCase()==="published"&&item.slug&&!(String(item.id)===String(currentId)&&item.contentType===currentType));
 const destinations=[];
 for(const entity of ENTITIES){
  const aliases=[...new Set(entity.aliases.map(normal).filter(Boolean))].sort((a,b)=>b.length-a.length);
  const matching=published.filter(item=>matchesEntityDestination(item,aliases));
  const counts=new Map();
  for(const item of matching)counts.set(item.contentType,(counts.get(item.contentType)||0)+1);
  for(const item of matching){
   if(counts.get(item.contentType)!==1)continue;
   const url=item.contentType==="collection"?"/collections/"+encodeURIComponent(item.slug)+".html":"/blogs/"+encodeURIComponent(item.slug)+".html";
   destinations.push({entity,item,url,aliases});
  }
 }
 return destinations;
}

export function buildInternalLinkSuggestions({editor,records=[],currentId=null,currentType=null}) {
 if(!editor)return [];
 const destinations=getPublishedInternalLinkDestinations(records,currentId,currentType);
 const alreadyLinked=new Set([...editor.querySelectorAll("a[href]")].map(a=>{try{return new URL(a.getAttribute("href"),location.origin).pathname.replace(/\/$/,"");}catch{return a.getAttribute("href");}}));
 const results=[];
 for(const dest of destinations){
  if(alreadyLinked.has(dest.url.replace(/\/$/,"")))continue;
  let occurrences=0,first=null;
  const walker=document.createTreeWalker(editor,NodeFilter.SHOW_TEXT,{acceptNode(node){
   const parent=node.parentElement;
   return parent&&!parent.closest("a,h1,h2,h3,h4,h5,h6,script,style,[contenteditable='false']")&&node.nodeValue.trim()?NodeFilter.FILTER_ACCEPT:NodeFilter.FILTER_REJECT;
  }});
  const nodes=[];while(walker.nextNode())nodes.push(walker.currentNode);
  for(const node of nodes){
   const matches=findAliasMatches(node.nodeValue,dest.aliases);
   occurrences+=matches.length;
   if(matches.length&&!first)first={node,...matches[0]};
  }
  if(first)results.push({...dest,occurrences,first});
 }
 return results.sort((a,b)=>b.occurrences-a.occurrences||a.entity.label.localeCompare(b.entity.label)).slice(0,25);
}

let publishedRecordsCache=null,publishedRecordsFetchedAt=0;
export async function fetchPublishedInternalLinkRecords(fetcher=fetch,options={}) {
 if(fetcher&&typeof fetcher==="object"){options=fetcher;fetcher=fetch;}
 const forceRefresh=options?.forceRefresh===true,strict=options?.strict===true;
 if(forceRefresh){publishedRecordsCache=null;publishedRecordsFetchedAt=0;}
 if(publishedRecordsCache&&Date.now()-publishedRecordsFetchedAt<30000)return publishedRecordsCache;
 const endpoints=[["blog","/api/blogs","articles"],["collection","/api/collections","entries"]];
 const pending=Promise.allSettled(endpoints.map(async([contentType,path,key])=>{
  const response=await fetcher(path,{credentials:"same-origin",cache:"no-store"});
  if(!response.ok)throw new Error("Could not load published "+contentType+" destinations.");
  const data=await response.json();
  return (Array.isArray(data[key])?data[key]:[]).map(item=>({...item,contentType}));
 })).then(results=>{
  if(results.every(result=>result.status==="rejected")||(strict&&results.some(result=>result.status==="rejected"))){
   const failures=results.filter(result=>result.status==="rejected").map(result=>result.reason?.message||"Request failed");
   throw new Error(failures.join(" "));
  }
  return results.flatMap(result=>result.status==="fulfilled"?result.value:[]);
 });
 publishedRecordsCache=pending;publishedRecordsFetchedAt=Date.now();
 try{return await pending;}catch(error){publishedRecordsCache=null;publishedRecordsFetchedAt=0;throw error;}
}

export function getAllPublishedBlogs(records=[]) {
 return records.filter(item=>item.contentType==="blog"&&String(item.status||"").toLowerCase()==="published"&&item.slug&&item.title).slice().sort((a,b)=>{
  const dateA=Date.parse(a.publishedAt||a.published_at||a.createdAt||a.created_at||"")||0;
  const dateB=Date.parse(b.publishedAt||b.published_at||b.createdAt||b.created_at||"")||0;
  return dateB-dateA||String(a.title).localeCompare(String(b.title));
 });
}
/** Resolve an internal destination to a fully-qualified URL for editor links and external reuse. */
export function getAbsoluteInternalLinkUrl(url, origin=globalThis.location?.origin||"https://jupiterastro.in") {
 const resolved=new URL(String(url||""),origin);
 if(resolved.origin!==new URL(origin).origin)throw new Error("Internal link destination must stay on the current site.");
 return resolved.href;
}

function createCopyUrlButton(url,label="Copy URL") {
 const button=document.createElement("button");button.type="button";button.className="btn secondary cms-il-copy";button.textContent=label;button.setAttribute("aria-label","Copy destination URL");
 button.addEventListener("click",async()=>{
  const absoluteUrl=getAbsoluteInternalLinkUrl(url,window.location.origin);
  try{
   if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(absoluteUrl);
   else{const field=document.createElement("textarea");field.value=absoluteUrl;field.setAttribute("readonly","");field.style.position="fixed";field.style.opacity="0";document.body.append(field);field.select();const copied=document.execCommand("copy");field.remove();if(!copied)throw new Error("Clipboard unavailable");}
   button.textContent="Copied";button.classList.add("is-copied");window.setTimeout(()=>{button.textContent=label;button.classList.remove("is-copied");},1600);
  }catch{button.textContent="Copy failed";window.setTimeout(()=>{button.textContent=label;},1800);}
 });
 return button;
}

export function initInternalLinkingAssistant({rootId,editor,getRecords,getCurrentId,getCurrentType,onChange}) {
 const root=document.getElementById(rootId);if(!root||!editor)return {scan(){}};
 const list=root.querySelector("[data-il-list]"),summary=root.querySelector("[data-il-summary]"),rescan=root.querySelector("[data-il-rescan]");
 const allToggle=document.createElement("button");allToggle.type="button";allToggle.className="btn secondary cms-il-all-toggle";allToggle.textContent="Show all published blogs";allToggle.setAttribute("aria-expanded","false");
 const allPanel=document.createElement("section");allPanel.className="cms-il-all-panel";allPanel.hidden=true;
 const allSummary=document.createElement("p");allSummary.className="cms-il-all-summary";
 const allList=document.createElement("div");allList.className="cms-il-all-list";
 const allRefresh=document.createElement("button");allRefresh.type="button";allRefresh.className="btn secondary cms-il-all-refresh";allRefresh.textContent="↻ Refresh list";
 allPanel.append(allSummary,allList,allRefresh);list.insertAdjacentElement("afterend",allToggle);allToggle.insertAdjacentElement("afterend",allPanel);
 let allBlogsLoaded=false,allBlogsLoading=false,allBlogsRefreshing=false;
 let suggestions=[];
 let scanVersion=0;
 const scan=async()=>{
  const version=++scanVersion;
  let records=[];
  try{records=await Promise.resolve(getRecords?.()||[]);}
  catch(error){
   if(version!==scanVersion)return;
   root.hidden=false;summary.textContent="Published destinations could not be loaded.";
   list.replaceChildren();const empty=document.createElement("p");empty.className="cms-il-empty";empty.textContent="Check the connection and select Rescan to retry.";list.append(empty);return;
  }
  if(version!==scanVersion||!editor.isConnected)return;
  suggestions=buildInternalLinkSuggestions({editor,records,currentId:getCurrentId?.(),currentType:getCurrentType?.()});
  root.hidden=false;
  summary.textContent=suggestions.length+" actionable suggestion"+(suggestions.length===1?"":"s")+" · maximum 25";
  list.replaceChildren();
  if(!suggestions.length){const empty=document.createElement("p");empty.className="cms-il-empty";empty.textContent="No eligible internal links found. Published destination pages with matching astrology terms are required.";list.append(empty);return;}
  suggestions.forEach((suggestion,index)=>{
   const card=document.createElement("article");card.className="cms-il-item";
   const details=document.createElement("div");details.className="cms-il-details";
   const name=document.createElement("strong");name.textContent=suggestion.entity.label;
   const meta=document.createElement("span");meta.textContent=suggestion.occurrences+" occurrence"+(suggestion.occurrences===1?"":"s")+" · "+(suggestion.item.contentType==="collection"?"Collection":"Blog")+" · "+suggestion.item.title;
   details.append(name,meta);
   const actions=document.createElement("div");actions.className="cms-il-actions";
   const copyButton=createCopyUrlButton(suggestion.url,"Copy URL");
   const button=document.createElement("button");button.type="button";button.className="btn secondary cms-il-insert";button.textContent="Insert link";
   button.addEventListener("click",()=>{
    const {first,url}=suggestion;
    if(!editor.isConnected||!first.node.isConnected||first.node.parentElement?.closest("a")){scan();return;}
    const textNode=first.node, start=first.start, end=start+first.length;
    if(start<0||end>textNode.nodeValue.length||!textNode.nodeValue.slice(start,end)){scan();return;}
    editor.focus();
    const after=textNode.splitText(end);
    const linkedText=textNode.splitText(start);
    const anchor=document.createElement("a");anchor.href=getAbsoluteInternalLinkUrl(url,window.location.origin);anchor.rel="noopener noreferrer";anchor.append(document.createTextNode(linkedText.nodeValue));
    linkedText.replaceWith(anchor);
    onChange?.();scan();
   });
   actions.append(copyButton,button);card.append(details,actions);list.append(card);
  });
 };
 const renderAllBlogs=records=>{
  const blogs=getAllPublishedBlogs(records);
  allList.replaceChildren();allSummary.textContent=blogs.length+" published blog"+(blogs.length===1?"":"s");
  if(!blogs.length){const empty=document.createElement("p");empty.className="cms-il-empty";empty.textContent="No published blogs found.";allList.append(empty);}
  blogs.forEach(blog=>{
   const row=document.createElement("article");row.className="cms-il-item cms-il-all-item";
   const details=document.createElement("div");details.className="cms-il-details";
   const title=document.createElement("strong");title.textContent=blog.title;title.title=blog.title;details.append(title);
   const url="/blogs/"+encodeURIComponent(blog.slug)+".html";
   const copyButton=createCopyUrlButton(url,"Copy URL");
   const openButton=document.createElement("a");openButton.className="btn secondary cms-il-open";openButton.href=getAbsoluteInternalLinkUrl(url,window.location.origin);openButton.target="_blank";openButton.rel="noopener noreferrer";openButton.setAttribute("aria-label","Open "+blog.title+" in a new tab");openButton.innerHTML='<span aria-hidden="true">↗</span><span>Open</span>';
   row.append(details,copyButton,openButton);allList.append(row);
  });
  allBlogsLoaded=true;
 };
 const loadAllBlogs=async({refresh=false}={})=>{
  if(allBlogsLoading||allBlogsRefreshing)return;
  if(refresh)allBlogsRefreshing=true;else allBlogsLoading=true;
  allToggle.disabled=true;allRefresh.disabled=true;
  if(refresh){allRefresh.textContent="Refreshing…";}else{allToggle.textContent="Loading published blogs…";allSummary.textContent="Loading…";allList.replaceChildren();}
  try{
   const records=await Promise.resolve(getRecords?.(refresh?{forceRefresh:true,strict:true}:undefined)||[]);
   renderAllBlogs(records);
   if(refresh)showCmsToast(records.length?"List refreshed successfully.":"No published blogs found.",{duration:2000});
  }catch(error){
   if(refresh){
    const offline=(typeof navigator!=="undefined"&&navigator.onLine===false)||error instanceof TypeError;
    showCmsToast(offline?"No internet connection. Please reconnect and try again.":"Failed to refresh the list. Please try again.",{kind:"error",duration:2000});
   }else{
    allSummary.textContent="Published blogs could not be loaded.";const retry=document.createElement("p");retry.className="cms-il-empty";retry.textContent="Check your connection and try again.";allList.append(retry);
   }
  }finally{
   allBlogsLoading=false;allBlogsRefreshing=false;allToggle.disabled=false;allRefresh.disabled=false;allRefresh.textContent="↻ Refresh list";allToggle.textContent="Hide published blogs";
  }
 };
 allToggle.addEventListener("click",()=>{
  if(!allPanel.hidden){allPanel.hidden=true;allToggle.textContent="Show all published blogs";allToggle.setAttribute("aria-expanded","false");return;}
  allPanel.hidden=false;allToggle.textContent="Hide published blogs";allToggle.setAttribute("aria-expanded","true");
  if(!allBlogsLoaded)loadAllBlogs();
 });
 allRefresh.addEventListener("click",()=>loadAllBlogs({refresh:true}));
 rescan?.addEventListener("click",scan);
 editor.addEventListener("input",()=>{if(!root.hidden)scan();});
 scan();
 return {scan};
}
