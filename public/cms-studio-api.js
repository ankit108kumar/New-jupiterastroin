/* One authenticated fetch contract shared by both CMS workspaces. */
export function createCmsStudioApi({onUnauthorized}={}){
 return async function api(path,options={}){
  const headers={...(options.body instanceof FormData?{}:{"Content-Type":"application/json"}),...(options.headers||{})};
  const response=await fetch(path,{...options,credentials:"same-origin",cache:"no-store",headers});
  const data=await response.json().catch(()=>({error:"Unexpected server response."}));
  if(response.status===401){onUnauthorized?.();throw new Error(data.error||"Your Jupiter Astro session has expired. Please sign in again.");}
  if(!response.ok)throw new Error(data.error||"Request failed.");
  return data;
 };
}
