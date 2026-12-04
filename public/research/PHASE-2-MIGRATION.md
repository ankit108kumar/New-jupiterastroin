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
