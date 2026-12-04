/* Jupiter Astro — verified loader for the split Planetary Transit correction v4 dataset.
 * Reconstructs the original UTF-8 JSON in numeric chunk order, verifies the Git blob SHA,
 * and memoizes the parsed database. The engines retain their own IndexedDB object caches.
 */
(function(root){
 'use strict';
 const DEFAULT_MANIFEST='/research/data/transit/correction-v4/manifest.json';
 const VERSION='1.0.0';
 const pending=new Map();
 const parsed=new Map();
 const fail=(message,code)=>Object.assign(new Error(message),{code});
 async function fetchText(url){
  const response=await root.fetch(url,{method:'GET',credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json, text/plain'}});
  if(!response.ok)throw fail('Correction dataset request failed ('+response.status+'): '+url,'CHUNK_FETCH_FAILED');
  return response.text();
 }
 function resolveChunkDirectory(manifestUrl,manifest){
  const declared=String(manifest.chunk_directory||'');
  if(!declared.startsWith('/research/data/transit/correction-v4/'))throw fail('Manifest chunk_directory is outside the approved correction-v4 directory','INVALID_MANIFEST');
  return declared.endsWith('/')?declared:declared+'/';
 }
 async function sha1GitBlob(text){
  if(!root.crypto||!root.crypto.subtle||typeof root.TextEncoder!=='function')throw fail('Web Crypto SHA-1 verification is unavailable in this browser context','HASH_UNAVAILABLE');
  const bytes=new TextEncoder().encode(text);
  const prefix=new TextEncoder().encode('blob '+bytes.byteLength+'\\0');
  const payload=new Uint8Array(prefix.byteLength+bytes.byteLength);
  payload.set(prefix,0);payload.set(bytes,prefix.byteLength);
  const digest=await root.crypto.subtle.digest('SHA-1',payload);
  return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
 }
 async function reconstruct(options){
  options=options||{};
  if(typeof root.fetch!=='function')throw fail('fetch() is unavailable','FETCH_UNAVAILABLE');
  const manifestUrl=options.manifestUrl||DEFAULT_MANIFEST;
  let manifest;
  try{manifest=JSON.parse(await fetchText(manifestUrl));}
  catch(error){if(error&&error.code)throw error;throw fail('Correction dataset manifest is invalid JSON: '+error.message,'INVALID_MANIFEST_JSON');}
  const count=Number(manifest.chunk_count),pattern=String(manifest.chunk_pattern||'');
  if(manifest.encoding!=='UTF-8'||!Number.isInteger(count)||count<1||count>100||pattern!=='part-{NN}.txt')throw fail('Unsupported or incomplete correction dataset manifest','INVALID_MANIFEST');
  const directory=resolveChunkDirectory(manifestUrl,manifest);
  const chunks=new Array(count);
  let next=0;
  const worker=async()=>{while(true){const index=next++;if(index>=count)return;const number=String(index+1).padStart(2,'0');chunks[index]=await fetchText(directory+'part-'+number+'.txt');if(!chunks[index].length)throw fail('Correction dataset chunk '+number+' is empty','EMPTY_CHUNK');}};
  await Promise.all(Array.from({length:Math.min(4,count)},worker));
  const source=chunks.join('');
  if(Number.isFinite(Number(manifest.source_characters))&&source.length!==Number(manifest.source_characters))throw fail('Reconstructed correction dataset length mismatch: expected '+manifest.source_characters+' characters, received '+source.length,'LENGTH_MISMATCH');
  if(manifest.source_blob_sha){
   const actual=await sha1GitBlob(source);
   if(actual.toLowerCase()!==String(manifest.source_blob_sha).toLowerCase())throw fail('Reconstructed correction dataset SHA-1 does not match the source Git blob','SOURCE_HASH_MISMATCH');
  }
  let database;
  try{database=JSON.parse(source);}
  catch(error){throw fail('Reconstructed correction dataset is not valid JSON: '+error.message,'INVALID_RECONSTRUCTED_JSON');}
  if(!database||typeof database!=='object'||!database.metadata||!database.data)throw fail('Reconstructed correction dataset is missing metadata or data','INVALID_DATABASE');
  return{database,manifest,diagnostics:{loaderVersion:VERSION,chunkCount:count,characterCount:source.length,sourceBlobSha:manifest.source_blob_sha||null,verified:!!manifest.source_blob_sha}};
 }
 function load(options){
  options=options||{};
  const key=options.manifestUrl||DEFAULT_MANIFEST;
  if(options.forceReload){pending.delete(key);parsed.delete(key);}
  if(parsed.has(key))return Promise.resolve(parsed.get(key));
  if(pending.has(key))return pending.get(key);
  const task=reconstruct(options).then(result=>{parsed.set(key,result);return result;}).catch(error=>{pending.delete(key);throw error;});
  pending.set(key,task);
  return task;
 }
 function clear(options){const key=options&&options.manifestUrl||DEFAULT_MANIFEST;pending.delete(key);parsed.delete(key);}
 root.JupiterAstroCorrectionV4=Object.freeze({version:VERSION,load,clear,reconstruct});
})(typeof window!=='undefined'?window:globalThis);
