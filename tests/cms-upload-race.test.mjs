import test from "node:test";
import assert from "node:assert/strict";
import { createUploadGuard } from "../public/cms-upload-guard.js";

test("a newer image selection aborts the older upload and owns the current token", () => {
  const guard=createUploadGuard();
  const first=guard.begin();
  assert.equal(guard.isCurrent(first.token),true);
  const second=guard.begin();
  assert.equal(first.controller.signal.aborted,true);
  assert.equal(guard.isCurrent(first.token),false);
  assert.equal(guard.isCurrent(second.token),true);
});

test("removing an image invalidates an in-flight response before it can commit", () => {
  const guard=createUploadGuard();
  const upload=guard.begin();
  guard.invalidate();
  assert.equal(upload.controller.signal.aborted,true);
  assert.equal(guard.isCurrent(upload.token),false);
  assert.equal(guard.finish(upload.token),false);
});

test("a stale completion cannot clear a newer upload generation", () => {
  const guard=createUploadGuard();
  const oldUpload=guard.begin();
  const newUpload=guard.begin();
  assert.equal(guard.finish(oldUpload.token),false);
  assert.equal(guard.isCurrent(newUpload.token),true);
  assert.equal(guard.finish(newUpload.token),true);
  assert.equal(guard.isCurrent(newUpload.token),false);
});

test("form reset aborts the current upload and makes its late response inert", () => {
  const guard=createUploadGuard();
  const upload=guard.begin();
  guard.invalidate();
  assert.equal(upload.controller.signal.aborted,true);
  assert.equal(guard.isCurrent(upload.token),false);
});

test("blog and collection editors both use the shared upload guard", async () => {
  const {readFile}=await import("node:fs/promises");
  const blog=await readFile(new URL("../public/blog-studio.js",import.meta.url),"utf8");
  const collections=await readFile(new URL("../public/collections-studio.js",import.meta.url),"utf8");
  for(const source of [blog,collections]){
    assert.match(source,/import \{ createUploadGuard \} from "\.\/cms-upload-guard\.js"/);
    assert.match(source,/createUploadGuard\(\)/);
    assert.match(source,/\.begin\(\)/);
    assert.match(source,/\.isCurrent\(uploadToken\)/);
    assert.match(source,/\.invalidate\(\)/);
  }
});
