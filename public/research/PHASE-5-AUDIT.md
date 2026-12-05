# Phase 5 — Research workspace asset, dependency and runtime integration audit

**Repository:** `ankit108kumar/New-jupiterastroin`  
**Branch:** `main`  
**Audit date:** 2026-12-05  
**Scope:** `public/24641.html`, all `public/research/js/**`, `public/research/windows/**`, `public/research/css/**`, research data references, `src/worker.js`, and `wrangler.jsonc`.

## Executive finding

The migration is **not yet ready for feature activation**. The destination contains the research shell, imported feature modules/styles/data, and a verified correction-v4 calculation-data loader. However, the current `24641.html` page mounts only an empty research root/status message. It does not yet import the legacy chart application/calculation bootstrap, mount feature tabs, or load most feature scripts and styles.

This phase is an audit and dependency map. No feature scripts, stylesheets, legacy inline application code, or new API handlers were activated as part of this audit.

## 1. Asset and path audit

### Present and correctly located

- `public/24641.html` exists and is the research entry point.
- All 20 imported research JavaScript files are present under `public/research/js/` and `public/research/windows/`.
- All 11 research CSS files are present under `public/research/css/`.
- The research data directory contains the imported Lal Kitab, planetary, Panchang, Nakshatra, transit, geography and audit data.
- The correction-v4 manifest and all 20 numbered chunks are present. Phase 4's Chromium integrity workflow reconstructed the data and matched its source Git blob SHA-1.
- The statically identified data URLs in the Panchang, Lal Kitab, Transit Timeline and correction loader modules correspond to files present in the destination tree.
- `wrangler.jsonc` points the Worker at `src/worker.js`, serves `./public` through the `ASSETS` binding, and enables `run_worker_first`.

### Current entry-point references

The entry page currently loads only:
1. `research-shell.js`
2. `planetary-correction-v4-loader.js`
3. `planetary-reference-reconciliation.js`
4. `planetary-reference-transit-adapter.js`
5. `planetary-longitude-reconstruction.js`
6. `app-init.js`

It links only `footer.css` and `research-shell.css` from the workspace styles. Thus only 6 of 20 research JS files and 1 of 11 research CSS files are currently referenced by the page.

### Missing source application bootstrap

The source entry page contains a roughly 345 KB inline application script that provides the main chart/application bootstrap and calculation environment. The source also loads the Quill editor and supporting export libraries. That legacy chart bootstrap is not present in the destination tree or loaded by `24641.html`. The source's separate `1a811i6bvX4980QzT12s.js` is an AI assistant widget script, not a substitute for the missing chart engine.

The current `app-init.js` only establishes the Cloudflare session bridge, logout handler and `researchAppRoot` mount point. It does not render the chart interface or mount the feature modules. Consequently, the research page currently renders a shell/status state rather than the complete research application.

## 2. Dependency map and activation blockers

| Feature/module | Required dependencies | Current finding |
|---|---|---|
| Main Kundali/chart workspace | Legacy chart bootstrap, calculation functions, chart state, chart DOM and event wiring | **Missing from destination integration.** This is the primary blocker. |
| Detailed Dasha Overview | Main chart state; `getVargaItems`, `houseFrom`, D1/D9 data; `JupiterAstroSession`; Worker `POST /api/dasha-overview`; DDO CSS | JS and CSS are staged, not loaded. The chart helpers are not supplied by the current shell. Worker endpoint exists, but calculation output still needs comparison against legacy fixtures. |
| Panchang details | Main application `window.state.last.input`, chart/calculation context, date/time/location controls, Panchang reference JSON, session bridge and Panchang CSS | JS and CSS are staged, not loaded. Required application state and DOM are absent from the shell. |
| Transit Timeline | Main chart/transit context, `JupiterTransitTimelineContext`, `JupiterTransitTimelineCharts`, chart registry callbacks, transit datasets, session bridge, PDF/export support and Timeline CSS | JS and CSS are staged, not loaded. The chart context/registry is not created by current bootstrap. |
| Lagna Analysis | `JupiterTransitTimelineCharts` registry and chart/transit context, Lagna CSS | JS and CSS are staged, not loaded; chart registry dependency is not currently supplied. |
| Lal Kitab Analysis / Reverse Search | Birth-chart/Varshphal context, Lal Kitab JSON, popup/controller markup, reverse-search presets and CSS | JS and CSS are staged, not loaded. The current entry page does not provide the required application context or popup markup. |
| Reference Library | Library window, Drive/Dropbox clients, preview engine, session bridge, provider OAuth/API, library CSS | Client modules are staged. Worker `/api/drive` and `/api/dropbox` deliberately return HTTP 501 `CONNECTOR_NOT_CONFIGURED`; provider OAuth and Cloudflare handlers remain unimplemented. |
| Library Preview | PDF.js, SheetJS, JSZip and format-specific preview loaders | Some dependencies are dynamically loaded from external CDNs by the preview module. CDN availability, version pinning, CSP and actual file-format rendering have not been tested in the destination workspace. |
| Saved Records | `JupiterAstroSession`, `fetchSavedProfiles`, persistence/cache provider and panel markup | Module is staged, but `fetchSavedProfiles` is not defined by the current research bootstrap and no corresponding Saved Records API/provider exists in the Worker. Do not activate yet. |
| Quill editing | Quill 2 runtime, Quill Snow stylesheet, `quill-fonts.js`, editor DOM and save workflow | Source entry included Quill runtime and stylesheet; destination entry does not. The font helper alone does not provide Quill. |
| PDF/image export | jsPDF, jsPDF-AutoTable, html2canvas and feature-specific export functions | Source entry included these CDN scripts. Destination entry does not. Export controls must remain inactive until dependencies are supplied and tested. |
| Correction v4 engine | Manifest loader, 20 text chunks, SHA-1 verification, reconciliation/adapter/reconstruction modules | **Phase 4 verified.** The modules are loaded in dependency order, but actual chart/transit consumer integration remains to be regression-tested once the chart bootstrap is restored. |

## 3. Stylesheet isolation and theme audit

- `research-main.css` is present but intentionally not linked. It contains global selectors such as `:root`, `*`, and `body`; it must be scoped or split before activation so it cannot restyle the welcome/account shell or other public pages.
- Several feature stylesheets also contain global side effects. Examples include `html,body,*` scrollbar rules in Panchang CSS, `body.*-open` scroll-lock rules, and global `html.ja-lib-app-mode` rules in Library CSS. These need review as a coordinated stylesheet bundle.
- The user's Default Light-only requirement is not fully reflected in the staged feature styles. The staged Library, Panchang and Transit Timeline CSS still contains theme-toggle styling and/or `color-scheme: light dark` declarations. `research-main.css` also retains a `.theme-toggle-btn` rule. Remove or neutralize those controls and dark-mode affordances before linking the feature CSS.
- No alternate theme stylesheet is linked from the current entry page. Keep the current shell's light theme unchanged while resolving the feature-level residuals.

## 4. Worker/API and authentication integration

### Existing Worker routes relevant to research

- `GET /api/session`: validates the HttpOnly Cloudflare session cookie.
- `POST /api/session`: exchanges a verified Firebase ID token for the Cloudflare session. Firebase remains the identity-verification provider at sign-in; the research workspace then uses the Cloudflare HttpOnly session as its application session.
- `DELETE /api/session`: revokes the Cloudflare session and clears its cookie.
- `POST /api/dasha-overview`: protected by the Cloudflare session.
- `/api/drive` and `/api/dropbox`: session-protected placeholders returning HTTP 501 until provider OAuth/API integration is implemented.

### Security finding — static research assets are not currently gated

The Worker protects the `/24641` and `/24641.html` navigation routes. It does not apply the same session check to direct requests for `/research/js/**`, `/research/css/**`, or `/research/data/**`; those paths fall through to the static Assets binding. Therefore, a visitor who knows a research asset URL can request that file without first passing the protected entry-page route.

If the imported research code or datasets are intended to be private to authorized accounts, this is a **release blocker**. Add a narrowly scoped Worker guard for the research asset prefixes (including encoded/case/trailing-slash variants) while preserving public welcome, blog, legal and favicon assets. If the datasets are intentionally public, record that as an explicit product/security decision rather than assuming the protected HTML page makes the underlying files private.

### Saved Records API gap

The Saved Records panel calls `window.fetchSavedProfiles(false)`. No implementation is supplied by the current bootstrap, and the Worker has no Saved Records endpoint. The panel must not be activated until its storage model, user scoping, CRUD API, validation and session protection are designed and tested.

## 5. Runtime verification boundary

Completed in this audit:
- Repository tree and entry-point inspection.
- Source-vs-destination entry script/style comparison.
- Static research asset and data-path inventory.
- Feature module dependency inspection.
- Worker route and Wrangler asset-binding inspection.
- CSS global-selector and residual theme-control inspection.
- Phase 4 browser integrity result retained as a separate verified milestone.

Not completed:
- Live production-domain or Cloudflare Worker browser session tests.
- Browser console/network audit of a fully mounted chart workspace (it is not yet mounted).
- Feature-by-feature UI or calculation regression tests.
- Detailed Dasha parity tests against legacy expected rows.
- Drive/Dropbox OAuth round-trips.
- Saved Records persistence tests.
- Quill, PDF export and document-preview end-to-end tests.
- Access-control tests for direct `/research/**` asset requests.

## 6. Recommended implementation order

1. **Resolve research asset access policy** and, if private, enforce the Cloudflare session on all `/research/**` static requests.
2. **Port and isolate the main chart/application bootstrap** from the source entry page. Preserve calculation functions and state contracts, but do not copy the old Firebase authentication/theme controller wholesale.
3. **Create a dependency contract** for chart state, chart helpers, registries, mount points, event lifecycle and teardown. Add smoke tests for those globals before feature scripts load.
4. **Scope the research-main and feature CSS**, retain Default Light only, remove residual theme toggles/dark-mode affordances, and verify the welcome/login styles remain unaffected.
5. **Integrate core features in dependency order**: chart workspace, correction engine consumer path, Dasha, Panchang, Transit Timeline, Lagna, Lal Kitab.
6. **Complete backend-dependent features**: Saved Records API/provider first; Drive and Dropbox OAuth/API handlers separately.
7. **Restore and pin third-party libraries** only where required (Quill, PDF export, PDF.js, SheetJS, JSZip); test CDN fallback and error states.
8. **Run a browser regression matrix** on the deployed Cloudflare Worker: session redirect/persistence/logout, direct asset access, chart creation, D1/D9, correction reconciliation, Dasha, Panchang, Transit, Lal Kitab, Library, Saved Records, exports and mobile layout.

## Phase 5 conclusion

The static asset inventory is substantially present and the correction v4 dataset is verified. However, the primary chart bootstrap, application mount sequence, feature CSS integration, several runtime globals, Saved Records provider and Drive/Dropbox backend are still incomplete. The research workspace should **not yet activate all remaining features**. Complete the security decision, chart bootstrap and shared dependency contract first, then integrate features incrementally with browser regression tests.
