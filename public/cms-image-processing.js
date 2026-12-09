const MAX_SOURCE_BYTES=25*1024*1024;
const MAX_FEATURED_BYTES=4.8*1024*1024;
const MAX_THUMBNAIL_BYTES=512*1024;
const MAX_IMAGE_PIXELS=24000000;
const MAX_IMAGE_SIDE=8000;
const ACCEPTED_IMAGE_TYPES=new Set(["image/jpeg","image/png","image/webp","image/avif"]);

function canvasBlob(canvas,type,quality){
  return new Promise((resolve,reject)=>{
    canvas.toBlob(blob=>blob?resolve(blob):reject(new Error("This browser could not encode the image.")),type,quality);
  });
}

function scaledDimensions(width,height,maxSide=MAX_IMAGE_SIDE,maxPixels=MAX_IMAGE_PIXELS){
  const scale=Math.min(1,maxSide/Math.max(width,height),Math.sqrt(maxPixels/(width*height)));
  return {width:Math.max(1,Math.round(width*scale)),height:Math.max(1,Math.round(height*scale))};
}

async function encodeWithinLimit(canvas,type,qualities,maxBytes){
  for(const quality of qualities){
    try{const blob=await canvasBlob(canvas,type,quality);if(blob.type===type&&blob.size<=maxBytes)return blob;}catch{}
  }
  return null;
}

export async function createCmsThumbnail(bitmap){
  const maxSides=[960,800,640,480,360];
  for(const maxSide of maxSides){
    const size=scaledDimensions(bitmap.width,bitmap.height,maxSide,2000000);
    const canvas=document.createElement("canvas");
    canvas.width=size.width;canvas.height=size.height;
    try{
      const context=canvas.getContext("2d",{alpha:false});
      if(!context)throw new Error("Could not prepare the image thumbnail.");
      context.drawImage(bitmap,0,0,size.width,size.height);
      const blob=await encodeWithinLimit(canvas,"image/webp",[.78,.68,.58,.48,.38,.28],MAX_THUMBNAIL_BYTES);
      if(blob)return blob;
    }finally{canvas.width=0;canvas.height=0;}
  }
  throw new Error("Could not create a WebP thumbnail within the 512 KB limit. Try a smaller source image.");
}

export async function processCmsImage(file){
  if(!(file instanceof Blob))throw new Error("Choose an image file.");
  if(file.size>MAX_SOURCE_BYTES)throw new Error("Original image exceeds the 25 MB processing limit. Please choose a smaller source image.");
  if(!ACCEPTED_IMAGE_TYPES.has(file.type))throw new Error("Use JPEG, PNG, WebP or AVIF.");
  let bitmap;
  try{
    bitmap=await createImageBitmap(file);
    if(!bitmap.width||!bitmap.height||bitmap.width*bitmap.height>40000000)throw new Error("Image dimensions are too large to process safely (maximum 40 megapixels).");
    const attempts=[{side:8000,pixels:24000000},{side:7000,pixels:20000000},{side:6000,pixels:16000000},{side:5200,pixels:12000000},{side:4400,pixels:9000000},{side:3600,pixels:6500000},{side:3000,pixels:4500000},{side:2400,pixels:3000000},{side:1800,pixels:2000000}];
    for(const attempt of attempts){
      const size=scaledDimensions(bitmap.width,bitmap.height,attempt.side,attempt.pixels),canvas=document.createElement("canvas");
      canvas.width=size.width;canvas.height=size.height;
      try{
        const context=canvas.getContext("2d",{alpha:true});
        if(!context)throw new Error("Could not prepare the image.");
        context.drawImage(bitmap,0,0,size.width,size.height);
        const featuredBlob=await encodeWithinLimit(canvas,"image/webp",[.86,.78,.70,.62,.54,.46,.38,.30],MAX_FEATURED_BYTES);
        if(featuredBlob){
          const thumbnailBlob=await createCmsThumbnail(bitmap);
          return {featuredBlob,thumbnailBlob,featuredName:"featured.webp",width:size.width,height:size.height,wasResized:size.width!==bitmap.width||size.height!==bitmap.height,wasCompressed:file.size>featuredBlob.size};
        }
        if(file.type==="image/jpeg"){
          const jpegBlob=await encodeWithinLimit(canvas,"image/jpeg",[.88,.80,.72,.64,.56,.48,.40],MAX_FEATURED_BYTES);
          if(jpegBlob){
            const thumbnailBlob=await createCmsThumbnail(bitmap);
            return {featuredBlob:jpegBlob,thumbnailBlob,featuredName:"featured.jpg",width:size.width,height:size.height,wasResized:size.width!==bitmap.width||size.height!==bitmap.height,wasCompressed:file.size>jpegBlob.size};
          }
        }
      }finally{canvas.width=0;canvas.height=0;}
    }
    throw new Error("Could not reduce this image below 4.8 MB. Try a smaller or less detailed image.");
  }catch(error){if(error instanceof Error)throw error;throw new Error("The image could not be decoded or optimised by this browser.");}
  finally{bitmap?.close?.();}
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
