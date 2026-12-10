/* One authenticated fetch contract shared by both CMS workspaces. */
const DEFAULT_READ_TIMEOUT_MS=12000;
const DEFAULT_WRITE_TIMEOUT_MS=30000;
const RETRYABLE_STATUS=new Set([502,503,504]);
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
export function createCmsStudioApi({onUnauthorized}={}){
 return async function api(path,options={}){
  const {timeoutMs,...fetchOptions}=options;
  const method=String(fetchOptions.method||"GET").toUpperCase();
  const isRead=method==="GET"||method==="HEAD";
  const headers={...(fetchOptions.body instanceof FormData?{}:{"Content-Type":"application/json"}),...(fetchOptions.headers||{})};
  const attempts=isRead?2:1;
  let lastError;
  for(let attempt=0;attempt<attempts;attempt++){
   const controller=new AbortController(),externalSignal=fetchOptions.signal;
   let timedOut=false;
   const timeout=setTimeout(()=>{timedOut=true;controller.abort();},Math.max(1000,Number(timeoutMs)||(isRead?DEFAULT_READ_TIMEOUT_MS:DEFAULT_WRITE_TIMEOUT_MS)));
   const abortExternal=()=>controller.abort(externalSignal.reason);
   if(externalSignal){if(externalSignal.aborted)abortExternal();else externalSignal.addEventListener("abort",abortExternal,{once:true});}
   try{
    const response=await fetch(path,{...fetchOptions,credentials:"same-origin",cache:"no-store",headers,signal:controller.signal});
    const data=await response.json().catch(()=>({error:"Unexpected server response."}));
    if(response.status===401){onUnauthorized?.();const error=new Error(data.error||"Your Jupiter Astro session has expired. Please sign in again.");error.status=401;throw error;}
    if(!response.ok){
     const error=new Error(data.error||"Request failed ("+response.status+").");error.status=response.status;
     if(isRead&&attempt+1<attempts&&RETRYABLE_STATUS.has(response.status)){lastError=error;await wait(350);continue;}
     throw error;
    }
    return data;
   }catch(error){
    lastError=error;
    if(Number.isInteger(error?.status))throw error;
    if(error?.name==="AbortError"||timedOut){
     if(externalSignal?.aborted)throw error;
     if(isRead&&attempt+1<attempts){await wait(350);continue;}
     const timeoutError=new Error(timedOut?"The request timed out. Check your connection and retry.":"The request was cancelled.");
     timeoutError.name=timedOut?"TimeoutError":"AbortError";throw timeoutError;
    }
    if(isRead&&attempt+1<attempts&&!externalSignal?.aborted){await wait(350);continue;}
    throw error;
   }finally{
    clearTimeout(timeout);
    externalSignal?.removeEventListener("abort",abortExternal);
   }
  }
  throw lastError||new Error("The request could not be completed.");
 };
}
