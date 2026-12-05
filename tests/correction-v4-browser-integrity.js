'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const MANIFEST_PATH = '/research/data/transit/correction-v4/manifest.json';
const LOADER_PATH = '/research/js/planetary-correction-v4-loader.js';
const MANIFEST = JSON.parse(fs.readFileSync(path.join(ROOT, 'public', MANIFEST_PATH), 'utf8'));
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.css': 'text/css; charset=utf-8' };

function startServer() {
  const server = http.createServer((req, res) => {
    const pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
    const file = path.resolve(ROOT, 'public', '.' + pathname);
    if (!file.startsWith(path.resolve(ROOT, 'public') + path.sep)) { res.writeHead(403).end(); return; }
    fs.readFile(file, (error, bytes) => {
      if (error) { res.writeHead(404).end('not found'); return; }
      res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
      res.end(bytes);
    });
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve({ server, base: 'http://127.0.0.1:' + server.address().port })));
}

async function loadOriginalSource() {
  const url = 'https://api.github.com/repos/' + MANIFEST.source_repository + '/git/blobs/' + MANIFEST.source_blob_sha;
  const headers = { accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28' };
  if (process.env.GITHUB_TOKEN) headers.authorization = 'Bearer ' + process.env.GITHUB_TOKEN;
  const response = await fetch(url, { headers });
  assert.equal(response.status, 200, 'Could not retrieve the original source Git blob: HTTP ' + response.status);
  const blob = await response.json();
  assert.equal(blob.sha, MANIFEST.source_blob_sha, 'GitHub returned a different source blob');
  return Buffer.from(blob.content, 'base64').toString('utf8');
}

async function openLoader(browser, base) {
  const page = await browser.newPage();
  await page.goto(base + '/');
  await page.addScriptTag({ url: base + LOADER_PATH });
  return page;
}

async function main() {
  assert.equal(MANIFEST.chunk_count, 20, 'Expected exactly 20 correction-v4 chunks');
  const originalText = await loadOriginalSource();
  assert.equal(originalText.length, MANIFEST.source_characters, 'Original source character count differs from manifest');
  const original = JSON.parse(originalText);
  const { server, base } = await startServer();
  const browser = await chromium.launch({ headless: true });
  const report = { sourceBlobSha: MANIFEST.source_blob_sha, originalCharacters: originalText.length, tests: [] };
  try {
    // Full browser reconstruction: 1 manifest request plus all 20 real chunk requests.
    const page = await openLoader(browser, base);
    const requested = [];
    page.on('request', request => {
      const match = request.url().match(/part-(\d{2})\.txt(?:\?|$)/);
      if (match) requested.push(match[1]);
    });
    const loaded = await page.evaluate(async () => {
      const result = await window.JupiterAstroCorrectionV4.load();
      const counts = {};
      const samples = {};
      for (const [planet, divisions] of Object.entries(result.database.data)) {
        counts[planet] = {};
        for (const [division, rows] of Object.entries(divisions)) counts[planet][division] = Array.isArray(rows) ? rows.length : null;
        samples[planet] = {};
        for (const division of ['Sign', 'Nakshatra', 'Navamsa']) {
          const rows = divisions[division];
          samples[planet][division] = Array.isArray(rows) && rows.length ? { first: rows[0], last: rows[rows.length - 1] } : { count: Array.isArray(rows) ? rows.length : null };
        }
      }
      return { diagnostics: result.diagnostics, metadata: result.database.metadata, counts, samples, planets: Object.keys(result.database.data) };
    });
    requested.sort();
    assert.deepEqual(requested, Array.from({ length: 20 }, (_, i) => String(i + 1).padStart(2, '0')), 'Browser did not request each of the 20 chunks exactly once');
    assert.equal(loaded.diagnostics.verified, true, 'Browser loader did not verify source Git blob SHA-1');
    assert.equal(loaded.diagnostics.sourceBlobSha, MANIFEST.source_blob_sha);
    assert.equal(loaded.diagnostics.characterCount, MANIFEST.source_characters);
    assert.deepEqual(loaded.metadata, original.metadata, 'Metadata differs from original source');
    assert.deepEqual(loaded.planets, Object.keys(original.data), 'Planet keys/order differ from original source');
    for (const [planet, divisions] of Object.entries(original.data)) {
      for (const [division, rows] of Object.entries(divisions)) {
        assert.equal(loaded.counts[planet][division], Array.isArray(rows) ? rows.length : null, planet + '.' + division + ' record count differs');
        if (Array.isArray(rows) && rows.length) {
          assert.deepEqual(loaded.samples[planet][division].first, rows[0], planet + '.' + division + ' first record differs');
          assert.deepEqual(loaded.samples[planet][division].last, rows[rows.length - 1], planet + '.' + division + ' last record differs');
        }
      }
    }
    const countBeforeCacheHit = requested.length;
    const second = await page.evaluate(async () => (await window.JupiterAstroCorrectionV4.load()).diagnostics.verified);
    assert.equal(second, true);
    assert.equal(requested.length, countBeforeCacheHit, 'Parsed in-memory cache made additional network requests');
    report.tests.push({ name: 'browser reconstruction, Git SHA-1, source comparison and parsed cache', status: 'passed', chunkRequests: requested.length, planetCount: loaded.planets.length, recordCounts: loaded.counts });
    await page.close();

    // Missing chunk must fail closed; removing the fault must allow a clean retry.
    const missingPage = await openLoader(browser, base);
    await missingPage.route('**/part-07.txt', route => route.fulfill({ status: 404, body: 'missing test fixture' }));
    const missing = await missingPage.evaluate(async () => {
      try { await window.JupiterAstroCorrectionV4.load(); return null; }
      catch (error) { return error.code; }
    });
    assert.equal(missing, 'CHUNK_FETCH_FAILED');
    await missingPage.unroute('**/part-07.txt');
    const retried = await missingPage.evaluate(async () => (await window.JupiterAstroCorrectionV4.load()).diagnostics.verified);
    assert.equal(retried, true, 'Loader did not retry successfully after a missing chunk was restored');
    report.tests.push({ name: 'missing chunk rejection and retry', status: 'passed', expectedError: missing });
    await missingPage.close();

    // Empty/incomplete chunk must be rejected explicitly and must not poison retry state.
    const incompletePage = await openLoader(browser, base);
    await incompletePage.route('**/part-09.txt', route => route.fulfill({ status: 200, contentType: 'text/plain', body: '' }));
    const incomplete = await incompletePage.evaluate(async () => {
      try { await window.JupiterAstroCorrectionV4.load(); return null; }
      catch (error) { return error.code; }
    });
    assert.equal(incomplete, 'EMPTY_CHUNK');
    await incompletePage.unroute('**/part-09.txt');
    assert.equal(await incompletePage.evaluate(async () => (await window.JupiterAstroCorrectionV4.load()).diagnostics.verified), true);
    report.tests.push({ name: 'incomplete chunk rejection and retry', status: 'passed', expectedError: incomplete });
    await incompletePage.close();

    // Non-empty corruption must be caught by length or source SHA-1 verification.
    const corruptPage = await openLoader(browser, base);
    await corruptPage.route('**/part-12.txt', async route => {
      const response = await route.fetch();
      const body = await response.text();
      await route.fulfill({ response, body: body.slice(0, -1) + (body.endsWith(' ') ? 'X' : ' ') });
    });
    const corrupt = await corruptPage.evaluate(async () => {
      try { await window.JupiterAstroCorrectionV4.load(); return null; }
      catch (error) { return error.code; }
    });
    assert.ok(['LENGTH_MISMATCH', 'SOURCE_HASH_MISMATCH', 'INVALID_RECONSTRUCTED_JSON'].includes(corrupt), 'Corruption was not detected: ' + corrupt);
    await corruptPage.unroute('**/part-12.txt');
    assert.equal(await corruptPage.evaluate(async () => (await window.JupiterAstroCorrectionV4.load()).diagnostics.verified), true);
    report.tests.push({ name: 'corrupted chunk rejection and retry', status: 'passed', expectedError: corrupt });
    await corruptPage.close();

    // Concurrent callers share one in-flight reconstruction; explicit clear invalidates cache.
    const cachePage = await openLoader(browser, base);
    let cacheRequests = 0;
    cachePage.on('request', request => { if (/part-\d{2}\.txt/.test(request.url())) cacheRequests++; });
    const concurrent = await cachePage.evaluate(async () => {
      const results = await Promise.all([window.JupiterAstroCorrectionV4.load(), window.JupiterAstroCorrectionV4.load(), window.JupiterAstroCorrectionV4.load()]);
      return results.every(x => x.diagnostics.verified);
    });
    assert.equal(concurrent, true);
    assert.equal(cacheRequests, 20, 'Concurrent callers did not share a single set of chunk requests');
    await cachePage.evaluate(() => window.JupiterAstroCorrectionV4.clear());
    await cachePage.evaluate(() => window.JupiterAstroCorrectionV4.load());
    assert.equal(cacheRequests, 40, 'clear() did not invalidate the parsed cache');
    report.tests.push({ name: 'concurrent request coalescing and explicit cache clear', status: 'passed', firstLoadChunkRequests: 20, afterClearChunkRequests: cacheRequests });
    await cachePage.close();

    console.log(JSON.stringify(report, null, 2));
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
