import test from "node:test";
import assert from "node:assert/strict";
import { createCmsStudioApi } from "../public/cms-studio-api.js";

const json = (value, status=200) => new Response(JSON.stringify(value), {
  status, headers: { "Content-Type": "application/json" }
});

test("CMS GET retries one transient server failure", async () => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => (++calls === 1 ? json({error:"Temporary"},503) : json({ok:true}));
  try {
    const api = createCmsStudioApi();
    assert.deepEqual(await api("/api/cms/blogs"), {ok:true});
    assert.equal(calls, 2);
  } finally { globalThis.fetch = original; }
});

test("CMS GET does not retry authentication or validation failures", async () => {
  const original = globalThis.fetch;
  let calls = 0, unauthorized = 0;
  globalThis.fetch = async () => { calls++; return json({error:"Expired"},401); };
  try {
    const api = createCmsStudioApi({onUnauthorized(){unauthorized++;}});
    await assert.rejects(() => api("/api/cms/blogs"), /Expired/);
    assert.equal(calls, 1);
    assert.equal(unauthorized, 1);
  } finally { globalThis.fetch = original; }
});

test("CMS mutations are never automatically replayed", async () => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls++; return json({error:"Invalid"},400); };
  try {
    const api = createCmsStudioApi();
    await assert.rejects(() => api("/api/cms/blogs", {method:"POST",body:"{}"}), /Invalid/);
    assert.equal(calls, 1);
  } finally { globalThis.fetch = original; }
});

test("CMS reads are not replayed after a request timeout", async () => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (_url, options) => new Promise((_resolve, reject) => {
    calls++;
    options.signal.addEventListener("abort", () => {
      const error = new Error("Aborted"); error.name = "AbortError"; reject(error);
    }, {once:true});
  });
  try {
    const api = createCmsStudioApi();
    await assert.rejects(() => api("/api/cms/blogs", {timeoutMs:10}), /timed out/i);
    assert.equal(calls, 1);
  } finally { globalThis.fetch = original; }
});
