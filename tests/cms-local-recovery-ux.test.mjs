import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const [blog, collections, styles] = await Promise.all([
  readFile(new URL("../public/blog-studio.js", import.meta.url), "utf8"),
  readFile(new URL("../public/collections-studio.js", import.meta.url), "utf8"),
  readFile(new URL("../public/cms-studio-shared.css", import.meta.url), "utf8")
]);

const blogRestore = blog.slice(blog.indexOf("async function restoreBlogRecovery"), blog.indexOf('$("articleForm").addEventListener("input",scheduleBlogRecovery)'));
const collectionRestore = collections.slice(collections.indexOf("async function restoreCollectionRecovery"), collections.indexOf("function counts()"));
assert.ok(blogRestore.includes("No local data recovered."));
assert.ok(collectionRestore.includes("No local data recovered."));
assert.ok(blogRestore.includes("Locally recovered blog draft restored."));
assert.ok(collectionRestore.includes("Locally recovered collection draft restored."));
assert.ok(!blogRestore.includes("confirm("), "Blog recovery must never use a blocking confirmation dialog");
assert.ok(!collectionRestore.includes("confirm("), "Collection recovery must never use a blocking confirmation dialog");
assert.ok(blog.includes('requestAnimationFrame(()=>setTimeout(async()=>{if(document.visibilityState==="visible")await restoreBlogRecovery();},250))'));
assert.ok(collections.includes('requestAnimationFrame(()=>setTimeout(async()=>{if(document.visibilityState==="visible"&&activeMode==="collection")await restoreCollectionRecovery();},250))'));
assert.ok(blog.includes('clearBlogRecovery();clearForm();msg("Form cleared. Local recovery data deleted.")'));
assert.ok(collections.includes('clearCollectionRecovery();clearForm();notice("Form cleared. Local recovery data deleted.")'));
assert.ok(styles.includes("#notice.status.show,#collectionNotice.status.show"), "Recovery feedback must use the shared non-blocking bottom toast");
console.log("Non-blocking local draft recovery safeguards passed.");
