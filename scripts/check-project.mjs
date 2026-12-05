import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const root = process.cwd();
const publicDir = path.join(root, "public");
const errors = [];
const checked = [];
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(file);
    else if (/\.(?:js|mjs|html)$/i.test(entry.name)) checked.push(file);
  }
}
walk(publicDir);
const worker = path.join(root, "src/worker.js");
checked.push(worker);

function check(source, label) {
  const result = spawnSync(process.execPath, ["--input-type=module", "--check"], {
    input: source, encoding: "utf8"
  });
  if (result.status !== 0) errors.push(label + ": " + (result.stderr || result.stdout).trim());
}
for (const file of checked) {
  const source = fs.readFileSync(file, "utf8");
  if (file.endsWith(".html")) {
    const scripts = [...source.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
    for (let i = 0; i < scripts.length; i++) {
      const attrs = scripts[i][1];
      if (/\bsrc\s*=/.test(attrs) || /application\/ld\+json/i.test(attrs)) continue;
      check(scripts[i][2], path.relative(root, file) + " inline script " + (i + 1));
    }
  } else {
    check(source, path.relative(root, file));
  }
}
const workerSource = fs.readFileSync(worker, "utf8");
if (/Sitemap: .*\\\\n/.test(workerSource)) errors.push("src/worker.js: robots.txt sitemap directive contains a literal escaped newline");
if (!workerSource.includes("path:url.pathname,")) errors.push("src/worker.js: visitor paths should not persist query strings");
if (!workerSource.includes("MAX_MEDIA_OBJECTS")) errors.push("src/worker.js: media library pagination guard is missing");
if (!workerSource.includes("signatureValid")) errors.push("src/worker.js: image signature validation is missing");
if (!workerSource.includes("Only authorised editors")) errors.push("src/worker.js: CMS editor authorization guard is missing");
const studioSource = fs.readFileSync(path.join(publicDir, "blog-studio.html"), "utf8");
if (!workerSource.includes("featuredPosition=JSON.stringify(parseImagePosition(d.featured_image_position??a.featured_image_position))") ||
    !workerSource.includes("thumbnailPosition=JSON.stringify(parseImagePosition(d.thumbnail_image_position??a.thumbnail_image_position))")) {
  errors.push("src/worker.js: PUT must validate and persist both image-position settings");
}
if (!workerSource.includes("featuredPosition,thumbnailPosition")) {
  errors.push("src/worker.js: article updates must bind both validated image positions");
}
const imageUploadStart = studioSource.indexOf("async function uploadCroppedImage()");
const imageUploadEnd = studioSource.indexOf('$("blogImageFile").addEventListener("change"', imageUploadStart);
const imageUploadHandler = studioSource.slice(imageUploadStart, imageUploadEnd);
if (imageUploadStart < 0 || imageUploadEnd < 0 ||
    !imageUploadHandler.includes("if(pendingImageFile){") ||
    !imageUploadHandler.includes('form.append("featured",original,"featured.webp")')) {
  errors.push("public/blog-studio.html: replacing an existing image must upload the newly selected full-frame image");
}
if (!studioSource.includes('function loadArticle(id){const a=articles.find(x=>x.id===id);if(!a)return;pendingImageFile=null;$("blogImageFile").value="";')) {
  errors.push("public/blog-studio.html: loading an article must clear any pending image from the previous article");
}
const blogsSource = fs.readFileSync(path.join(publicDir, "blogs.html"), "utf8");
if (!blogsSource.includes("pinned.featured_image_position") ||
    !blogsSource.includes("transform:scale('+fp.zoom+')") ||
    !blogsSource.includes("object-position:'+fp.x+'% '+fp.y+'%")) {
  errors.push("public/blogs.html: pinned featured card must apply its saved banner position and zoom");
}

if (!studioSource.includes("let cropCanvas=null") ||
    !studioSource.includes("cropCanvas=$(\"cropCanvas\");cropCtx=cropCanvas.getContext(\"2d\")") ||
    !studioSource.includes("cropRectHeight=cropCanvas.height/4.1")) {
  errors.push("public/blog-studio.html: crop canvas and geometry must be initialized inside the lazy editor initializer");
}

const previewUpdateStart = studioSource.indexOf("function updateImageDisplayPreviews(){");
const previewUpdateEnd = studioSource.indexOf("function updateSocialPreview()", previewUpdateStart);
const previewUpdateSource = studioSource.slice(previewUpdateStart, previewUpdateEnd);
if (!studioSource.includes('class="image-display-previews hidden"') ||
    !studioSource.includes('id="removeBlogImage" type="button">Remove image</button>') ||
    !previewUpdateSource.includes('classList.toggle("hidden",!hasImage)') ||
    !previewUpdateSource.includes('pendingImageFile||featuredImageUrl||thumbnailImageUrl') ||
    !previewUpdateSource.includes('pendingImageFile?$("blogImagePreview").src:""') ||
    !studioSource.includes('status.textContent="Image selected. Click Edit banner position or Position square thumbnail to adjust it and upload.";updateSocialPreview();updateImageDisplayPreviews();')) {
  errors.push("public/blog-studio.html: crop previews and remove action must appear only when an existing or pending image is available, including local pending-image previews");
}

if (!studioSource.includes("function initializeCropEditor()") ||
    !studioSource.includes("initializeCropEditor();") ||
    !studioSource.includes("let cropCanvas=null")) {
  errors.push("public/blog-studio.html: image editor must initialize lazily when opened");
}
const uploadChangeStart = studioSource.indexOf('$("blogImageFile").addEventListener("change"');
const positionerStart = studioSource.indexOf("async function openPositioner", uploadChangeStart);
const uploadChangeHandler = studioSource.slice(uploadChangeStart, positionerStart);
if (uploadChangeStart < 0 || positionerStart < 0 || uploadChangeHandler.includes("createImageBitmap")) {
  errors.push("public/blog-studio.html: selecting an image must not decode it before an explicit position-editor click");
}
if (!studioSource.includes("if(pendingImageFile){openCropEditor(await createImageBitmap(pendingImageFile)")) {
  errors.push("public/blog-studio.html: pending image should decode only after opening the position editor");
}
if (!workerSource.includes("const BLOG_SCHEMA=`") ||
    !workerSource.includes(`DEFAULT '{"x":50,"y":50,"zoom":1}'`)) {
  errors.push("src/worker.js: BLOG_SCHEMA must use a valid template literal and preserve image-position defaults");
}
const wranglerConfig = JSON.parse(fs.readFileSync(path.join(root, "wrangler.jsonc"), "utf8"));
if (!Object.prototype.hasOwnProperty.call(wranglerConfig, "previews")) {
  errors.push("wrangler.jsonc: Cloudflare preview configuration is missing");
}

console.log("Checked " + checked.length + " source files.");
if (errors.length) {
  for (const error of errors) console.error("FAIL " + error);
  process.exit(1);
}
console.log("Project syntax and source invariants passed.");
