# Research workspace migration — Phase 2

## Scope
Static foundation imported from `ankit108kumar/jupiter-astro` into the protected research workspace. The files are staged under `public/research/`; this phase does not activate the legacy application or change Worker routes/authentication.

## Theme policy
- The only supported application appearance is the legacy Default Light theme.
- `data-theme="light"` is retained.
- Alternate `data-palette` rules, palette chooser styling, dark selectors and palette-specific chart palette rules were excluded from `css/research-main.css`.
- The legacy palette picker/controller and saved `ja-palette` preference were not imported.
- Do not reintroduce theme selection or OS dark-mode detection.

## Imported CSS
- `css/research-main.css` (legacy main stylesheet, filtered to Default Light)
- `css/detailed-dasha-overview.css`
- `css/lal-kitab-popup.css`
- `css/panchang-details.css`
- `css/ja-info-toast.css`
- `css/lagna-analysis.css`
- `css/library-window.css`
- `css/library-preview.css`
- `css/library-drive.css`
- `css/transit-timeline.css`

## Imported JavaScript
- `js/detailed-dasha-overview.js`
- `js/panchang-details.js`
- `js/planetary-longitude-reconstruction.js`
- `js/planetary-reference-reconciliation.js`
- `js/planetary-reference-transit-adapter.js`
- `js/nakshatra-pada-navamsa.js`
- `js/ja-info-toast.js`
- `js/quill-fonts.js`
- `windows/lagna-analysis.js`
- `windows/lal-kitab-analysis.js`
- `windows/lal-kitab-reverse-search.js`
- `windows/library-window.js`
- `windows/library-preview.js`
- `windows/library-drive.js`
- `windows/library-dropbox.js`
- `windows/saved-records-panel.js`
- `windows/transit-timeline.js`

These scripts are staged and are not loaded by `24641.html` yet. Preserve legacy classic-script/global execution semantics until Phase 3 dependency analysis is complete.

## Imported reference data
Data is grouped into `data/lal-kitab/`, `data/planetary/`, `data/transit/`, `data/panchang/` and `data/nakshatra/`. Relevant fetch references in Panchang, Lal Kitab and Transit Timeline scripts were rewritten to the new `/research/data/...` paths.

## Deliberately excluded
- `Planetary Transit correction v4.json` (~9.1 MB): not copied in Phase 2; import/hosting and fetch strategy require separate validation. Three imported planetary reconstruction/reconciliation scripts still reference this dataset and must not be activated until it is added at `/research/data/transit/Planetary%20Transit%20correction%20v4.json`.
- Swiss Ephemeris binaries under `public/ephe/`: not copied; binary assets require a deliberate hosting/worker decision.
- `Firebase.js`, `Account.js`, `Email Verification.js`: excluded to preserve the new Cloudflare session authentication.
- Vercel/Node API handlers and server libraries: excluded; they require Cloudflare Worker adaptation.
- Legacy full HTML entry page and its inline scripts: not copied into the new page.

## Integration notes / known risks
1. Main research CSS is staged but not linked into `24641.html` yet. Its legacy global selectors need isolation/integration review before activation so they do not override the Phase 1 header/footer.
2. Some feature CSS/JS may expect Quill, jsPDF, html2canvas, DOM nodes, globals or other scripts from the legacy HTML. Their dependency order is not asserted by this import.
3. The library connectors and saved-record modules may call legacy API routes; do not activate them until those routes are ported and protected by the Cloudflare Worker session.
4. Imported scripts retain classic-script semantics; do not blindly convert them to ES modules.
5. The large correction JSON and ephemeris binaries remain external migration dependencies.

## Phase 2 status
Static CSS, selected JavaScript and reference JSON have been imported. No Worker, D1, authentication, welcome page or CMS files were changed. No live deployment or browser test is claimed.

## Phase 2.1 — Cloudflare workspace compatibility corrections

### Completed
- Added a browser-side `JupiterAstroSession` bridge backed exclusively by `GET /api/session`. It exposes session status/identity, same-origin request handling, a ready promise, and the existing `ja-auth-state-changed` event contract for migrated feature modules.
- Updated Detailed Dasha to use the Cloudflare cookie session rather than Firebase ID-token checks.
- Added a session-protected `POST /api/dasha-overview` Worker endpoint. It validates the Cloudflare session and builds the MD/AD/PD period rows from the supplied Mahadasha list and chart-detail payload.
- Updated Library Drive, Dropbox and preview client requests to use same-origin Cloudflare session cookies rather than legacy Firebase bearer tokens.
- Updated Library window, Transit Timeline, Panchang and Saved Records authentication checks to use the Cloudflare session bridge.
- Removed legacy Library/Transit/Panchang appearance switching and the remaining Library wooden-palette selectors. The workspace remains Default Light only.
- Updated the planetary correction-dataset URL references to the planned `/research/data/transit/` location.
- Replaced the Transit Timeline legacy login-page fallback with the current welcome gateway.

### Cloudflare backend dependencies still outstanding
- `/api/drive` and `/api/dropbox` now return an authenticated HTTP 501 response with an explicit connector-not-configured message. Their client code uses the correct Cloudflare session contract, but provider OAuth/token storage and the actual Cloudflare handlers have not been implemented. Do not consider Drive or Dropbox operational yet.
- Saved Records still depends on the legacy `fetchSavedProfiles` provider/cache. It now checks the Cloudflare session, but the saved-profile data provider/API has not yet been ported. Keep this feature inactive until its Cloudflare data source is implemented.
- The planetary correction JSON is still not imported. Its three consumers point to the new expected path but must remain inactive until the dataset is deployed there.
- The main research stylesheet remains staged and unlinked. Its global selectors still require isolation under the research app root before activation.
- The feature scripts remain staged; this pass does not add them to the page's script loading sequence.

### Validation status
- Static source review confirms migrated authentication checks no longer depend on `firebaseAuth`, `jaAuthUser`, `jaAuthReady`, or Firebase bearer tokens in the reviewed feature files.
- All 16 imported reference JSON files were previously parsed successfully.
- No live Worker deployment, browser runtime test, OAuth round-trip, or end-to-end feature test is claimed.


## Phase 3 — Split correction dataset loader and engine integration

### Implemented in `main`
- Added `js/planetary-correction-v4-loader.js`. It reads the correction-v4 manifest, fetches all chunks with bounded concurrency, concatenates them in numeric order without separators, validates the reconstructed character count, verifies the original Git blob SHA-1 using the Git blob header, and parses/validates the JSON structure.
- Added in-memory promise/result caching in the loader. Existing planetary engines retain IndexedDB persistence and now use split-dataset cache keys to avoid accidentally reusing the former single-file cache.
- Updated `planetary-reference-reconciliation.js`, `planetary-reference-transit-adapter.js` and `planetary-longitude-reconstruction.js` to use the manifest-backed loader instead of the removed single-file path.
- Added the loader and the three planetary engine scripts to `24641.html` in dependency order. They expose their existing APIs without changing the welcome page or account UI.
- Removed Firebase SDK initialization/sign-out from the research workspace bootstrap. The existing Cloudflare Worker session endpoint remains the sole research-workspace session authority; logout still revokes `/api/session` and redirects to the welcome page.
- Audited all 20 JavaScript files under `public/research/`; no stale reference to the former single-file correction JSON was found. Other direct research-data references point into the new `/research/data/` hierarchy.

### Verification performed
- Confirmed the manifest specifies 20 chunks and the destination Git tree contains all 20 numbered files.
- Confirmed chunk file sizes total 9,133,027 UTF-8 bytes; the manifest's 9,133,017 JavaScript-character count is consistent with a small number of multibyte UTF-8 characters.
- Parsed the manifest and confirmed its source blob SHA, expected character count, chunk pattern and target directory.
- Ran JavaScript syntax parsing on the loader, reconciliation engine, transit adapter and longitude reconstruction engine; all four passed.
- Confirmed `24641.html` loads the loader before its dependent classic scripts and the module bootstrap.
- No live browser reconstruction, source-to-reconstructed SHA comparison, Cloudflare deployment, or production runtime test is claimed by this repository audit. The loader performs the source Git blob SHA check at runtime before exposing the parsed dataset.

### Remaining validation
- Execute the loader in a browser served by the Cloudflare Worker and confirm its runtime diagnostics report `verified: true`.
- Exercise representative Saturn, Jupiter, Rahu and Ketu corrections through the actual transit workflow.
- Run the application-level regression checks for protected session access, logout, and the research workspace entry route.


## Phase 4 — Correction v4 dataset integrity

### Implemented in `main`
- Corrected the Git blob SHA-1 header in `planetary-correction-v4-loader.js`: the hash input now uses the required NUL byte after `blob <byte-length>`, rather than the two-character sequence backslash-zero. This is essential for matching Git's canonical blob object ID.
- Added `tests/correction-v4-browser-integrity.js`. It launches Chromium, serves the real `public/` files over localhost, loads the production browser loader, and exercises the actual manifest and all 20 chunk URLs.
- The browser test retrieves the original source blob from the source repository using the manifest's exact blob SHA. It compares reconstructed metadata, planet ordering, every planet/division record count, and first/last records for every non-empty series against the original parsed JSON.
- Added explicit browser fault-injection tests for a missing chunk (HTTP 404), an empty/incomplete chunk, and a non-empty corrupted chunk. Each case must fail closed; after removing the injected fault, a fresh load must succeed.
- Added tests for parsed-result caching, concurrent load coalescing, and explicit cache clearing.
- Added `.github/workflows/correction-v4-integrity.yml` to run the Chromium suite on relevant dataset/loader/test changes and by manual dispatch.

### Validation / execution status
- Confirmed all 20 chunk files exist in the repository in Phase 3; the new browser test independently requests each numbered chunk and asserts exactly one request per chunk during initial reconstruction.
- Confirmed the original source blob is retrievable by the manifest SHA through the GitHub Git Blobs API.
- Confirmed the loader now constructs the canonical Git blob header with a NUL separator.
- Browser test JavaScript syntax check passed.
- GitHub Actions run **47462558798** completed successfully. Chromium executed the browser suite; all five test groups passed.
- The browser requested all 20 chunks exactly once, reconstructed 9,133,017 characters, verified source Git blob SHA-1 **954e75102e99deb515b0bc438c2a49df6cc72579**, and matched the original source's metadata, planet ordering, every division record count, and first/last records for every non-empty series.
- Fault tests passed for missing (`CHUNK_FETCH_FAILED`), empty/incomplete (`EMPTY_CHUNK`) and corrupted (`SOURCE_HASH_MISMATCH`) chunks. All three recovered successfully after the injected fault was removed.
- Cache tests passed: repeat loads reused the parsed result, three concurrent callers shared one 20-request load, and `clear()` caused a fresh 20-request reconstruction.
- This verifies the browser loader against the local static asset server in Chromium. It does not claim a live production Cloudflare-domain test or prove the unrelated feature workflows are fully regression-tested.


## Phase 5 — Complete workspace integration audit

- Full static inventory and dependency audit completed; see [`PHASE-5-AUDIT.md`](./PHASE-5-AUDIT.md).
- No feature activation was performed. The audit identified the missing legacy chart bootstrap, absent feature mount sequence, staged CSS and third-party dependencies, incomplete Saved Records provider, and unconfigured Drive/Dropbox backends.
- The audit also identified that the Worker currently protects the research entry HTML route but does not session-gate direct `/research/**` static asset requests. Resolve the intended data-access policy before release.
- Phase 5 is complete as an audit. Feature integration remains pending and must follow the dependency order documented in the audit.
