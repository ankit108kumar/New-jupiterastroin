/* Reader Engagement UI. Inert until backend and explicit feature flag are deployed. */
(() => {
 "use strict";
 const root=document.querySelector("[data-reader-engagement]");
 if(!root||window.JA_READER_ENGAGEMENT_ENABLED!==true)return;
 const slug=root.dataset.articleSlug;if(!slug)return;
 const status=root.querySelector("[data-engagement-status]"),content=root.querySelector("[data-engagement-content]");
 const like=root.querySelector("[data-engagement-like]"),form=root.querySelector("[data-engagement-form]");
 const api="/api/reader/blogs/"+encodeURIComponent(slug)+"/engagement";
 const say=value=>{if(status)status.textContent=value;};
 async function load(){
  try{
   const response=await fetch(api,{credentials:"same-origin",headers:{Accept:"application/json"},signal:AbortSignal.timeout(8000)});
   if(!response.ok)throw new Error("Engagement service is unavailable.");
   const data=await response.json();
   if(!data||!Array.isArray(data.comments))throw new Error("Invalid engagement response.");
   like.disabled=!data.reader?.authenticated;form.querySelector("button[type=submit]").disabled=!data.reader?.authenticated;like.setAttribute("aria-pressed",data.liked?"true":"false");
   like.textContent="♥ "+(Number(data.likeCount)||0)+(data.liked?" · Liked":" · Like");content.replaceChildren();
   if(!data.comments.length){const empty=document.createElement("div");empty.className="reader-engagement-empty";empty.textContent="No approved comments yet. Start the conversation.";content.append(empty);}
   data.comments.forEach(item=>{const card=document.createElement("article");card.className="reader-engagement-comment";const meta=document.createElement("div");meta.className="reader-engagement-comment-meta";meta.textContent=String(item.displayName||"Reader")+(item.createdAt?" · "+String(item.createdAt):"");const body=document.createElement("p");body.textContent=String(item.body||"");card.append(meta,body);content.append(card);});
   say(data.reader?.authenticated?"Signed in with Google":"Sign in with Google to like or comment.");
  }catch(error){say(error.message||"Reader engagement is temporarily unavailable.");like.disabled=true;form.querySelector("button[type=submit]").disabled=true;}
 }
 like.addEventListener("click",async()=>{like.disabled=true;try{const r=await fetch(api+"/like",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:"{}",signal:AbortSignal.timeout(8000)});if(!r.ok)throw new Error("Your like could not be saved.");await load();}catch(e){say(e.message);like.disabled=false;}});
 form.addEventListener("submit",async event=>{event.preventDefault();const field=form.querySelector("textarea"),body=field.value.trim();if(!body)return;const submit=form.querySelector("button[type=submit]");submit.disabled=true;try{const r=await fetch(api+"/comments",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({body}),signal:AbortSignal.timeout(8000)});if(!r.ok)throw new Error("Your comment could not be submitted.");field.value="";say("Comment submitted for review.");await load();}catch(e){say(e.message);}finally{submit.disabled=false;}});
 load();
})();