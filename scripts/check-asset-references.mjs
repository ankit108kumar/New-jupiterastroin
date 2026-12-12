import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ASSET_EXTENSIONS = new Set([".css",".js",".mjs",".cjs",".svg",".png",".jpg",".jpeg",".webp",".avif",".gif",".ico",".woff",".woff2",".ttf",".otf",".json",".map"]);
function walk(dir,files=[]){
  for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
    const file=path.join(dir,entry.name);
    if(entry.isDirectory())walk(file,files);
    else files.push(file);
  }
  return files;
}
function cleanReference(raw){
  let value=String(raw||"").trim().replace(/^['"]|['"]$/g,"");
  if(!value||/^(?:https?:|data:|blob:|javascript:|mailto:|tel:|#|\/\/)/i.test(value))return null;
  if(value.includes("${")||value.includes("{{")||value.includes("}}"))return null;
  value=value.split("#",1)[0].split("?",1)[0];
  try{return decodeURIComponent(value);}catch{return value;}
}
export function findMissingAssetReferences(root=process.cwd()){
  const publicDir=path.join(root,"public");
  const srcDir=path.join(root,"src");
  const scanFiles=[...walk(publicDir),...(fs.existsSync(srcDir)?walk(srcDir):[])]
    .filter(file=>/\.(?:html|css|js|mjs)$/i.test(file));
  const missing=new Map();
  function checkReference(fromFile,raw){
    const value=cleanReference(raw);
    if(!value||!path.extname(value))return;
    const ext=path.extname(value).toLowerCase();
    if(!ASSET_EXTENSIONS.has(ext))return;
    if(value.startsWith("/media/blogs/"))return; // Cloudflare R2-backed objects, not repository files.
    const target=value.startsWith("/")
      ?path.resolve(publicDir,"."+value)
      :path.resolve(path.dirname(fromFile),value);
    const publicRoot=path.resolve(publicDir)+path.sep;
    const repoRoot=path.resolve(root)+path.sep;
    if(!target.startsWith(publicRoot)&&!target.startsWith(repoRoot))return;
    if(!fs.existsSync(target)||!fs.statSync(target).isFile()){
      const key=path.relative(root,fromFile)+": "+raw;
      missing.set(key,{source:path.relative(root,fromFile),reference:raw,resolved:path.relative(root,target)});
    }
  }
  for(const file of scanFiles){
    const source=fs.readFileSync(file,"utf8");
    const ext=path.extname(file).toLowerCase();
    if(ext===".html"){
      for(const match of source.matchAll(/\b(?:src|href|poster|data-src)\s*=\s*["']([^"']+)["']/gi))checkReference(file,match[1]);
      for(const match of source.matchAll(/\bsrcset\s*=\s*["']([^"']+)["']/gi)){
        for(const item of match[1].split(","))checkReference(file,item.trim().split(/\s+/)[0]);
      }
    }
    if(ext===".css"){
      for(const match of source.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/gi))checkReference(file,match[1]);
      for(const match of source.matchAll(/@import\s+(?:url\()?\s*["']([^"']+)["']/gi))checkReference(file,match[1]);
    }
    if(ext===".js"||ext===".mjs"){
      for(const match of source.matchAll(/(?:\bfrom\s*|\bimport\s*)["'](\.{1,2}\/[^"']+)["']/g))checkReference(file,match[1]);
      for(const match of source.matchAll(/new\s+URL\(\s*["'](\.{1,2}\/[^"']+)["']\s*,\s*import\.meta\.url\s*\)/g))checkReference(file,match[1]);
      // Literal root-relative asset URLs only; API paths and dynamic templates are ignored.
      for(const match of source.matchAll(/["'](\/[A-Za-z0-9_./@-]+\.(?:css|mjs|js|svg|png|jpe?g|webp|avif|gif|ico|woff2?|ttf|otf|json|map)(?:\?[^"']*)?)["']/gi)){
        // A leading slash after string concatenation is a path fragment (for example an R2 key suffix), not a root URL.
        if(source.slice(0,match.index).trimEnd().endsWith("+"))continue;
        checkReference(file,match[1]);
      }
    }
  }
  return [...missing.values()].sort((a,b)=>(a.source+a.reference).localeCompare(b.source+b.reference));
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const missing=findMissingAssetReferences();
  if(missing.length){
    for(const item of missing)console.error("MISSING ASSET "+item.source+" -> "+item.reference+" (resolved "+item.resolved+")");
    process.exitCode=1;
  }else console.log("Static asset reference check passed.");
}
