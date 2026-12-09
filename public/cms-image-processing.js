const MAX_SOURCE_BYTES=5*1024*1024;
const MAX_FEATURED_BYTES=5*1024*1024;
const MAX_THUMBNAIL_BYTES=512*1024;
const ACCEPTED_IMAGE_TYPES=new Set(["image/jpeg","image/png","image/webp","image/avif"]);

function canvasBlob(canvas,type,quality){
  return new Promise((resolve,reject)=>{
    canvas.toBlob(blob=>blob?resolve(blob):reject(new Error("This browser could not encode the image.")),type,quality);
  });
}

export async function createCmsThumbnail(bitmap){
  const maxSide=960,scale=Math.min(1,maxSide/Math.max(bitmap.width,bitmap.height));
  const canvas=document.createElement("canvas");
  canvas.width=Math.max(1,Math.round(bitmap.width*scale));
  canvas.height=Math.max(1,Math.round(bitmap.height*scale));
  const context=canvas.getContext("2d",{alpha:false});
  if(!context)throw new Error("Could not prepare the image thumbnail.");
  context.drawImage(bitmap,0,0,canvas.width,canvas.height);
  for(const quality of [.78,.68,.58,.48]){
    try{const blob=await canvasBlob(canvas,"image/webp",quality);if(blob.type==="image/webp"&&blob.size<=MAX_THUMBNAIL_BYTES)return blob;}catch{}
  }
  throw new Error("Could not create a WebP thumbnail within the 512 KB limit.");
}

export async function processCmsImage(file){
  if(!(file instanceof Blob))throw new Error("Choose an image file.");
  if(file.size>MAX_SOURCE_BYTES)throw new Error("Original image exceeds the 5 MB upload limit.");
  if(!ACCEPTED_IMAGE_TYPES.has(file.type))throw new Error("Use JPEG, PNG, WebP or AVIF.");
  let bitmap;
  try{
    bitmap=await createImageBitmap(file);
    if(!bitmap.width||!bitmap.height||bitmap.width*bitmap.height>40000000)throw new Error("Image dimensions are too large to process safely (maximum 40 megapixels).");
    const canvas=document.createElement("canvas");
    canvas.width=bitmap.width;canvas.height=bitmap.height;
    const context=canvas.getContext("2d",{alpha:false});
    if(!context)throw new Error("Could not prepare the image.");
    context.drawImage(bitmap,0,0);
    let featuredBlob=null,featuredName="featured.webp";
    for(const quality of [.86,.78,.70,.62]){
      try{const candidate=await canvasBlob(canvas,"image/webp",quality);if(candidate.type==="image/webp"&&candidate.size<=MAX_FEATURED_BYTES){featuredBlob=candidate;break;}}catch{}
    }
    if(!featuredBlob){
      featuredName="featured.jpg";
      for(const quality of [.88,.80,.72]){
        try{const candidate=await canvasBlob(canvas,"image/jpeg",quality);if(candidate.type==="image/jpeg"&&candidate.size<=MAX_FEATURED_BYTES){featuredBlob=candidate;break;}}catch{}
      }
    }
    if(!featuredBlob)throw new Error("The optimized image is still larger than 5 MB. Please choose a smaller image.");
    const thumbnailBlob=await createCmsThumbnail(bitmap);
    return {featuredBlob,thumbnailBlob,featuredName,width:bitmap.width,height:bitmap.height};
  }finally{bitmap?.close?.();}
}

let cmsToastTimer=null,cmsToastRemoveTimer=null;
export function showCmsToast(message,{kind="success",duration=1000}={}){
  let toast=document.getElementById("cmsImageToast");
  if(!toast){toast=document.createElement("div");toast.id="cmsImageToast";toast.className="cms-toast";toast.setAttribute("role","status");toast.setAttribute("aria-live","polite");document.body.append(toast);}
  clearTimeout(cmsToastTimer);clearTimeout(cmsToastRemoveTimer);
  toast.className="cms-toast "+(kind==="error"?"is-error":"is-success");
  toast.textContent=message;
  requestAnimationFrame(()=>toast.classList.add("is-visible"));
  cmsToastTimer=setTimeout(()=>{toast.classList.remove("is-visible");cmsToastRemoveTimer=setTimeout(()=>toast.remove(),320);},duration);
}
