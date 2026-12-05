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
const cropCanvasDeclaration = studioSource.indexOf('const cropCanvas=$("cropCanvas")');
const cropStateDeclaration = studioSource.indexOf("let cropBitmap=");
if (cropCanvasDeclaration < 0 || cropStateDeclaration < 0 || cropCanvasDeclaration > cropStateDeclaration) {
  errors.push("public/blog-studio.html: cropCanvas must be initialized before cropRectHeight reads its dimensions");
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
