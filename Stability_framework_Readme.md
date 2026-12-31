# Jupiter Astro — Stability Framework & Repository Operating Guide

**File:** `Stability_framework_Readme.md`  
**Repository:** `ankit108kumar/New-jupiterastroin`  
**Branch audited:** `main`  
**Audited baseline:** `e890a4e57a59acf1d928dcc0bccd8c5b703b4caf` (main, 31 December 2026)  
**Audit date:** 31 December 2026  
**Purpose:** Prevent regressions, protect shared architecture, and make every future change verifiable before it reaches production.

> This document describes the repository as inspected at the audited baseline commit above. The README update itself is a documentation-only change on a separate branch; update the baseline after any subsequent application-code merge. It is an operating contract and risk map, not a claim that every feature is production-verified. Re-audit whenever architecture, bindings, entry points, or deployment model changes.

---

## 1. Non-negotiable operating principles

1. **Preserve working behaviour.** A requested change is not permission to redesign adjacent systems.
2. **Make the smallest safe change.** Prefer a narrowly scoped patch over broad refactoring, file replacement, or wholesale CSS/Worker edits.
3. **Trace dependencies before editing.** Identify callers, imports, shared styles, route handlers, data consumers, cache keys, generated output, and tests.
4. **Separate unrelated work.** Do not combine CMS, authentication, research calculations, static routing, and visual redesign in one change unless the dependency is demonstrated and documented.
5. **Do not weaken a test to make a build green.** If an invariant changes intentionally, update the architecture contract and add a behavioural test proving the new behaviour.
6. **No silent failure.** Loading, timeout, authorization, save, upload, publication, and retry failures must produce a bounded and visible outcome.
7. **No production deployment based only on syntax checks.** CI, integration tests, route checks, and post-deployment smoke tests are separate requirements.
8. **Do not infer deployment success from a Git commit.** Verify the deployed Worker/version and test the live routes.
9. **Do not remove a shared file because one page appears not to use it.** Search all HTML, JS imports, CSS references, dynamic imports, generated templates, and Worker routes first.
10. **Do not activate staged research modules merely because their files exist.** Their dependency and integration status must be established first.

### Explicit protected constraints

These are project-level constraints and must be treated as architectural invariants unless the owner explicitly approves a migration:

- Cloudflare Workers remains the application runtime and routing layer.
- Cloudflare-managed `ja_session` remains the application-session authority.
- Do not introduce Firebase-managed application sessions or restore Firebase as the authorization/session authority.
- Do not change the existing sign-in/session contract as an incidental part of another task. The current code still verifies a Firebase ID token during session establishment; see [Authentication](#7-authentication-and-authorization).
- Keep `public/24641.html` as the research workspace entry point.
- Default Light appearance only. Do not reintroduce dark mode, theme switching, palette switching, or OS-theme detection.
- Do not add Swiss Ephemeris binaries.
- Do not change CMS authorization/session rules while working on unrelated CMS presentation or performance.
- Do not reintroduce Vercel hosting or Vercel-specific runtime assumptions.
- Do not restore Google Drive, Dropbox, or OneDrive integrations without a separately approved provider/API/security implementation.
- Preserve research calculation logic and correction data unless the task explicitly concerns those calculations and has reference fixtures.

---

## 2. Repository baseline and structure

The current `main` snapshot audited at commit `70b4897d396c3eee51a5ee843a37f4469eab49e5` on 15 December 2026 contains **300 tracked files** (393 recursive Git tree entries including directories). The repository contains **22 test files**. Treat these as a dated inventory, not permanent constants; refresh them from the Git tree after material repository changes. The principal application structure is:

| Path | Responsibility |
|---|---|
| `.github/workflows/` | GitHub Actions checks |
| `migrations/` | SQL migration history |
| `public/` | Cloudflare static assets, public pages, CMS front ends, research workspace |
| `public/research/` | Research shell, staged feature modules, styles, reference data |
| `src/` | Cloudflare Worker, API modules, rendering, publication/cache utilities |
| `tests/` | Node regression tests and browser integrity test |
| `scripts/check-project.mjs` | Syntax and repository source-invariant checks |
| `wrangler.jsonc` | Worker entry, static assets, routing exclusions, D1/R2 bindings, cron triggers |

### Worker-side modules

- `src/worker.js` — primary Worker entry point, route dispatch, authentication/session, Blog APIs, media APIs, maintenance and scheduled work.
- `src/collections.js` — Collection schema, queue/detail APIs, writes, publication and public collection-page route.
- `src/published-pages.js` — generated-page storage, cache helpers, ETags, publication retry queue.
- `src/published-page-renderer.js` — shared Blog/Collection HTML renderer.
- `src/rich-content.js` — server-side rich-content sanitization/rendering.
- `src/legacy-blog-migration.js` — parsing/import support for legacy static blog pages.
- `src/visitor-analytics.js` — visitor analytics API/data operations.

### Test files present

Current inventory (22 files):
- `tests/asset-reference-check.test.mjs`
- `tests/browser-smoke.test.mjs`
- `tests/cms-local-recovery-ux.test.mjs`
- `tests/cms-studio-api.test.mjs`
- `tests/cms-studio-publication.test.mjs`
- `tests/cms-studio-seo.test.mjs`
- `tests/cms-upload-race.test.mjs`
- `tests/cms-worker-routes.test.mjs`
- `tests/correction-v4-browser-integrity.js`
- `tests/legacy-blog-migration.test.mjs`
- `tests/publication-lifecycle.integration.test.mjs`
- `tests/publication-queue.test.mjs`
- `tests/publication-retry-worker.test.mjs`
- `tests/published-page-renderer.test.mjs`
- `tests/published-pages.test.mjs`
- `tests/rich-content-font-library.test.mjs`
- `tests/rich-content-selection-regression.test.mjs`
- `tests/rich-content-table-grid.test.mjs`
- `tests/rich-content-typography.test.mjs`
- `tests/rich-content-word-paste.test.mjs`
- `tests/rich-content.test.mjs`
- `tests/static-assets-routing.test.mjs`

The project source-check script runs the Node regression suite and browser smoke test as separate commands. The correction-v4 browser integrity test is run by its dedicated workflow.

### Public-page and CMS files

The public application includes `index.html`, `blogs.html`, `collections.html`, `collection-entry.html`, `blog-studio.html`, `blog-studio.js`, `collections-studio.js`, `admin-visitors.html`, and the shared site/CMS styles and rich-content modules. The public article template files under `public/blogs/` are legacy/static source content and must not be confused with the current D1/R2 generated publication path.

### Research files

Research code is grouped under:

- `public/research/js/` — application/session bridge, correction loader, calculation adapters, feature modules.
- `public/research/windows/` — popup/window feature modules.
- `public/research/css/` — design tokens, foundation, components, window framework, shell and feature styles.
- `public/research/data/` — geography, Lal Kitab, Nakshatra, Panchang, planetary and transit reference data.
- `public/research/data/transit/correction-v4/` — manifest and 20 text chunks for the split correction dataset.

---

## 3. System architecture and request flow

### 3.1 High-level architecture

```text
Browser
  |
  | HTTPS request
  v
Cloudflare edge
  |
  +--> Static Assets (public/) for configured bypass/exclusion paths
  |
  +--> Cloudflare Worker (src/worker.js)
          |
          +--> Public HTML / aliases / redirects
          |
          +--> /api/session ------------------> D1 auth_sessions
          |                                      |
          |                                      +--> allowlist verification service
          |
          +--> /api/blogs --------------------> D1 blog_articles
          |
          +--> /api/collections --------------> D1 collection_entries
          |
          +--> /api/cms/* --------------------> session + role/ownership checks
          |                                      |
          |                                      +--> D1 CMS records/revisions/audit
          |
          +--> /api/cms/images ---------------> R2 BLOG_MEDIA
          |
          +--> /media/blogs/* ----------------> R2 BLOG_MEDIA
          |
          +--> /blogs/<slug>.html ------------> R2 generated HTML, D1 fallback
          |
          +--> /collections/<slug>.html ------> R2 generated HTML, D1 fallback
          |
          +--> /api/admin/* ------------------> protected admin/analytics operations
          |
          +--> scheduled maintenance ---------> D1 schema/migration/queues + R2
  |
  +--> D1 binding: VISITOR_DB
  +--> R2 binding: BLOG_MEDIA
```

This is a logical map. It does not imply that every request always reaches D1 or R2: edge cache hits and static-asset bypasses are deliberate parts of the design.

### 3.2 Cloudflare configuration

Current `wrangler.jsonc` facts:

- Worker name: `new-jupiterastroin`
- Entry point: `src/worker.js`
- Compatibility date: `2026-12-02`
- Static assets directory: `./public`
- Static asset binding: `ASSETS`
- Worker-first routing: broad `/*` rule with explicit exclusions
- D1 binding: `VISITOR_DB`, database `jupiter-astro-visitors`
- R2 binding: `BLOG_MEDIA`, bucket `jupiterastro-blog-media`
- Cron triggers: every 15 minutes and daily at 02:00 UTC

**Routing exclusions currently present:**

- `/welcome-background.webp`
- `/images/*.webp`
- root-level CSS, JS, MJS, SVG, WOFF, WOFF2, TTF, JSON and MAP files
- `/research/css/*`
- `/research/js/*`
- `/research/data/*`

The current configuration deliberately keeps `/media/blogs/*` on the Worker so the Worker can retrieve R2 objects. Do not add a broad media exclusion or a broad raster-image exclusion that changes this behaviour.

### 3.3 Static Assets versus Worker routes — critical boundary

There are two distinct asset classes:

| Asset class | Example | Correct delivery path |
|---|---|---|
| Public static asset | `/welcome-background.webp` | Cloudflare Assets directly |
| Public static research data | `/research/data/...json` | Cloudflare Assets directly |
| Public static CSS/JS | `/site-base.css`, `/research/js/...` | Cloudflare Assets directly |
| R2-backed editorial image | `/media/blogs/<hash>/featured.webp` | Worker → `BLOG_MEDIA.get()` |
| R2-generated article HTML | `generated-pages/blogs/<slug>.html` | Worker → R2 generated-page helper |
| R2-generated collection HTML | `generated-pages/collections/<slug>.html` | Worker → R2 generated-page helper |

**Never “simplify” routing by treating all images as static files.** An image under `/media/blogs/` is not the same as a file under `/images/`.

When changing `run_worker_first`:

1. Read the complete `wrangler.jsonc` rule list.
2. Inspect the Worker route that handles the affected path.
3. Confirm the target object exists in the correct origin (Assets or R2).
4. Test both the positive and negative routing cases.
5. Update the routing regression test and this document only if the intended architecture changes.
6. Test the deployed URL, not only local Wrangler behaviour.

A static background can regress even if its CSS declaration remains correct: the request path, preload, cache headers, file path and actual response must all be checked.

### 3.4 Worker route order is security-sensitive

The Worker currently performs important checks before serving protected content, including:

- session endpoint dispatch;
- protected visitor-dashboard handling;
- public homepage delivery for both authenticated and unauthenticated visitors;
- protected `/24641.html` workspace gate;
- API dispatch;
- public dynamic Blog and Collection page handling;
- visitor logging and static-asset fallback.

Do not move a route above its authentication/authorization guard merely to improve response time. Do not make a protected page cacheable as a public page. Do not allow a catch-all static fallback to bypass the protected workspace check.

---

## 4. Data architecture: D1, R2 and generated pages

### 4.1 D1

The current D1 binding is `VISITOR_DB`. Despite its historical name, it is used by more than visitor analytics. The Worker/CMS uses it for application sessions and editorial data as well.

Observed schema families include:

- `auth_sessions` — hashed Cloudflare session token, identity, expiry, authorization recheck and revocation state.
- `visitor_events` — visitor analytics.
- `blog_articles` and related Blog revision/audit/migration tables.
- `collection_entries` and related Collection revision/seed/audit tables.
- `cms_publication_jobs` — retryable publication jobs.
- media deletion queue/state tables.
- migration and seed-state tables.

The exact schema is defined across SQL migrations and runtime schema helpers. Before changing a table, inspect both `migrations/` and the relevant `ensure...Schema()` function. Do not assume the SQL migration directory alone describes every current table or index.

### 4.2 Schema provisioning and public GET requests

A key performance invariant is that public listing and editor queue GET requests must not perform schema provisioning, sample seeding, or legacy import work.

Current intended pattern:

- public Blog listing GET reads published metadata and can use the public listing cache;
- public Collection listing GET reads published metadata and can use the public listing cache;
- CMS queue GET reads metadata only;
- full record details are loaded through a separate permission-checked individual-entry endpoint;
- schema upgrades, seed work and legacy migration belong in controlled maintenance/write paths, not in an interactive public GET.

Do not reintroduce `ensureBlogSchema`, `ensureCollectionSchema`, `seedLegacyBlogs` or `seedCollectionSamples` into public listing/sitemap GET execution.

### 4.3 R2 editorial media

The `BLOG_MEDIA` bucket stores content-addressed media and generated HTML.

Observed editorial media layout:

```text
blogs/
  <sha256>/
    featured.webp   (or featured.jpg)
    thumbnail.webp
generated-pages/
  blogs/
    <slug>.html
  collections/
    <slug>.html
```

Important safeguards already present in the Worker:

- upload type and file-signature validation;
- file-size and dimension checks;
- server-side SHA-256 content addressing;
- reuse of existing identical objects;
- separate featured image and thumbnail;
- protected media browsing/deletion;
- deletion protection when an image is still referenced;
- delayed/orphan cleanup rather than immediate unsafe deletion.

Do not change object-key conventions, cache metadata, URL shape, or media reference validation without reviewing both CMS clients, Worker endpoints, generated templates and old published records.

### 4.4 Generated Blog/Collection HTML

The shared generated-page layer is in `src/published-pages.js`; rendering is in `src/published-page-renderer.js`.

Current design:

1. An editor changes a D1 record. The D1 `updated_at` value is the authoritative content version.
2. The Worker sanitizes and renders the saved record using the shared renderer.
3. The generated HTML is written to R2 under `generated-pages/<type>/<slug>.html`. R2 metadata records type, slug, SHA-256, generated timestamp, D1 `updated_at`, template version and publication state.
4. A public HTML cache hit is served from the short-lived Cloudflare edge cache. On a cold cache miss, the route first reads the current published D1 record, then accepts the R2 object only when its `updatedAt` metadata exactly matches that record's `updated_at`. A stale/missing artifact is rendered from the current D1 row and backfilled to R2. This deliberately spends one D1 read on a cold cache miss to prevent an old R2 object from being accepted as current; repeat requests within a colo continue to use the HTML edge cache.
5. Publication retry jobs are bound to `expected_updated_at`. Claims, failures, completions and version-specific removals are fenced to the same job/version so an older worker cannot clear or fail a newer retry. Existing installations add the column compatibly when the retry queue is initialized; legacy jobs with an empty version are bound to the current row before rendering.
6. The retry worker rejects missing, rejected, draft or superseded records. It checks the D1 version before and after R2 storage, then finalizes publication with a conditional D1 update. If the record changes during the operation, it enqueues the latest version for reconciliation.
7. Draft/rejected/unpublished transitions and record deletion cancel outstanding retry jobs. Successful immediate publication removes only the retry for the exact saved version. Both Blog and Collection write paths follow the same lifecycle.
8. Cache invalidation is attempted when a generated page is stored or deleted, and public listing caches are invalidated after CMS record mutations.

**Consistency boundary:** D1 and R2 do not share a transaction, and R2 does not provide a compare-and-swap write for the mutable public slug key. The Worker therefore retains D1 version checks, post-write reconciliation and D1 validation on cold public cache misses. Cloudflare Cache API invalidation is local to a data-centre/colo and is not a global purge. The system must not claim immediate cross-colo freshness based only on `cache.delete()`. The bounded TTL is the fallback freshness guarantee for ordinary non-conditional cache hits.

**Cache-key contract (12 December 2026):**
- Public cache keys are normalized to the canonical HTTPS host `jupiterastro.in`, regardless of a same-zone hostname alias used by the incoming request.
- Public listing endpoints `/api/blogs` and `/api/collections` are query-independent today; their Worker cache keys intentionally omit query strings and fragments. If either endpoint later gains query-dependent output, change this contract and its tests before adding query parameters to the API.
- Generated public HTML cache keys omit query strings/fragments because tracking parameters do not change rendered article content.
- Store, delete and listing invalidation use the same key builder as cache reads. Do not hand-construct a different hostname or query variant.

**Conditional page revalidation:** A request carrying `If-None-Match` or `If-Modified-Since` bypasses the local HTML cache lookup and rebuilds/validates against the current D1/R2 publication path before returning a body or 304. This prevents a stale local-colo ETag from incorrectly validating a browser's conditional request. A request without conditional headers may still receive a cached page until the local TTL expires; this is intentional and bounded.

Current generated template version: **17** (source of truth: `GENERATED_PAGE_TEMPLATE_VERSION` in `src/published-pages.js`). Increment it only when the generated Blog/Collection HTML contract changes and existing artifacts must be regenerated. A version increment alone does not regenerate every page automatically; confirm the inventory/backfill strategy before changing it.


### 4.5 Cache policy currently visible in source

| Resource | Current source-level policy |
|---|---|
| Public Blog listing JSON | 30-second Worker cache helper |
| Public Collection listing JSON | 30-second Worker cache helper |
| Published Blog/Collection HTML | 60-second Worker edge cache helper default |
| Public HTML/JSON revalidation | ETag / conditional request handling where implemented; conditional HTML requests validate against current publication data |
| R2 content-addressed editorial images | 1 year, immutable |
| Self-hosted fonts | 1 year, immutable; bump the URL version whenever an asset is replaced |
| Versioned CSS/JS | Browser cache identity follows the versioned URL; bump every changed asset reference consistently |
| Authenticated CMS/API responses | Do not place in public shared cache |
| Session and authorization endpoints | No-store / private behaviour |
| Research correction dataset | Manifest/source-hash-keyed IndexedDB cache with source verification |

These are source-level defaults and headers, not a guarantee that every Cloudflare colo or browser will have a cache hit. Confirm actual response headers and `X-JA-*` diagnostic headers in production.

**Cache invalidation is part of the write transaction's observable behaviour.** After create/update/publish/unpublish/delete, verify the listing, generated page, relevant edge cache and sitemap/metadata as applicable. Cache invalidation is best-effort acceleration; correctness also depends on canonical cache keys, current-version validation on conditional requests, and bounded TTLs. Never “fix” stale content by globally disabling useful caching.

### 4.6 Cache change acceptance and regression rules

- Keep public cache entries anonymous and GET-only. Do not cache CMS editor queues, record detail, media-management, session, authorization or other protected responses.
- Keep listing TTL at 30 seconds and generated HTML TTL at 60 seconds unless a measured production requirement justifies a separately tested change.
- Keep conditional HTML requests off the local edge-cache hit path so a cached old ETag cannot produce a false 304 after an update.
- Test canonical host aliases, query-string variants, cache hit/miss behaviour, invalidation, conditional revalidation, R2 stale metadata and publication retry races.
- Do not interpret successful local-colo deletion as a global purge. If immediate global invalidation becomes a strict requirement, add a separately reviewed Cloudflare-wide purge mechanism with scoped credentials/permissions and failure handling; do not add secrets or new bindings casually.
- Do not change static asset routing, content-addressed media URL conventions, font versioning, research IndexedDB identity, editor draft recovery, session handling or publication queue semantics as part of a cache-key change.
- Required validation: the complete Node regression suite, `node scripts/check-project.mjs`, browser smoke tests for Blog/Collection listings, and deployed response-header checks. Production multi-colo behaviour must be reported separately from source-level CI.

---

## 5. Blog Studio and Collection Studio

### 5.1 Shared application model

Blog Studio and Collection Studio are separate editing experiences built on a shared CMS foundation. Their shared dependencies include:

- `public/cms-studio-api.js` — authenticated fetch contract, bounded requests and safe read retry policy.
- `public/cms-studio-seo.js` — shared SEO checklist, character counts and social preview.
- `public/cms-studio-publication.js` — shared publication-completion/finalization helpers.
- `public/cms-studio-queue-drawer.js` — shared queue drawer and queue presentation.
- `public/cms-upload-guard.js` — upload generation/abort guard against stale asynchronous responses.
- `public/cms-image-processing.js` — browser image processing and thumbnail preparation.
- `public/rich-content-actions.js` — shared rich-editor commands, history/undo-redo, Quote/Unquote toggle and NBSP insertion.
- `public/rich-content-core.js` — editor serialization/deserialization and core content operations.
- `public/rich-content-paste.js` — Microsoft Office clipboard HTML normalization before serialization.
- `public/rich-content-fonts.js` / `public/rich-content-fonts.css` — self-hosted font catalogue, loading and font-face declarations.
- `public/rich-content-typography.css` — shared editor and published-reader typography rules.
- `public/rich-content-sanitize.js` — client-side sanitization helpers.
- `public/rich-content-spec.js` — shared rich-content format contract and 300,000-character body maximum.
- `public/rich-content-table-grid.js` — logical table-grid operations.
- `public/rich-content.js` — shared rich-content integration.
- `public/cms-studio-layout.css`
- `public/cms-studio-rich-content.css`
- `public/cms-studio-toolbar.css`
- `public/cms-studio-shared.css`

The Blog Studio HTML is the common Studio shell. The Collection Studio controller is dynamically imported by `public/blog-studio.js` when the Collections tab is first opened. Do not add a second eager script include for `collections-studio.js`; doing so defeats lazy loading and can create duplicate initialization.

### 5.2 Queue metadata versus individual record detail

The queue is intentionally metadata-only. The full body is fetched only when a record is opened, through a permission-checked endpoint.

This is a performance and access-control boundary:

- queue response should not carry every large rich-text body;
- individual GET must verify role/ownership and record identity;
- client must not trust queue metadata as permission to edit;
- save/update must preserve concurrency tokens such as `expectedUpdatedAt`;
- recovery must restore the correct record identity and must not silently overwrite a newer server version.

Do not collapse the queue and detail endpoint into one large query for convenience.

### 5.3 Shared editor and upload rules

- Blog and Collection toolbars should remain functionally aligned.
- Both controllers explicitly distinguish **Enter** (new paragraph via `insertParagraph`) from **Shift + Enter** (line break via `insertLineBreak`). Preserve this distinction in both editors.
- The shared Quote action is a toggle: apply a blockquote on first activation and unwrap it on the next; do not create redundant nested blockquotes.
- The shared NBSP action inserts U+00A0 at the current selection. The toolbar exposes an NBSP control and `Ctrl + Shift + Space` is supported in applicable text inputs, textareas and rich editors across both Studio forms.
- Toolbar actions must preserve the editor selection/caret and dispatch the input/change flow expected by synchronization and local recovery.
- Shared editor history must not record duplicate input changes.
- Loading a different record or resetting a form must reset editor state, typography and pending image state.
- Image upload tokens/controllers must be invalidated when a new record loads or the form resets.
- An old asynchronous upload response must never overwrite the new record's image state.
- Save must retry a pending selected image upload or show a clear retry action; never silently discard the selected image.
- The client-side optimized image and thumbnail formats/sizes must match the Worker validation contract.
- Preserve the current upload safeguards: source image processing, featured image and thumbnail generation, server-side validation, and R2 content-addressed storage.
- Never automatically replay non-idempotent writes after a timeout. The user must be told that the outcome may need reconciliation before retrying.
- Preserve optimistic-concurrency checks and recovery drafts.

### 5.4 CMS text and content limits

Current shared rich-content source defines a **300,000 visible-character** maximum for the main Blog and Collection body. Field-specific metadata and structured Collection limits are documented in Section 37. The client and server limits must agree. Rich HTML visible-text length and sanitizer transport-size limits are separate contracts; do not conflate them or silently truncate content.

### 5.5 Studio CSS ownership

The three principal Studio stylesheets have separate responsibilities:

| File | Responsibility | Caution |
|---|---|---|
| `cms-studio-layout.css` | Studio shell, columns, panels and responsive layout | Layout changes affect both editors |
| `cms-studio-rich-content.css` | Editor canvas, rich-content typography and content rendering | Can change saved-content appearance and editor geometry |
| `cms-studio-toolbar.css` | Ribbon/toolbars and advanced controls | Preserve all button states, menus, colour controls and keyboard affordances |
| `cms-studio-shared.css` | Shared Studio rules | Check load order and duplicate selectors before changing |

Do not move selectors between files without checking cascade order, both Studio modes, narrow screens, popovers, dialogs and editor focus states.

---

## 6. Shared files and blast-radius register

A change to any file below can affect multiple pages or subsystems. These are not ordinary isolated files.

### 6.1 Critical runtime and routing

| File | Shared impact | Required checks before/after editing |
|---|---|---|
| `wrangler.jsonc` | Worker entry, Assets routing, D1/R2 bindings, cron | Static/Worker path matrix; bindings; scheduled events; deployed asset delivery |
| `src/worker.js` | Global route dispatch, auth/session, CMS, media, SEO, maintenance | Route-order review; auth tests; API tests; static fallback; R2 media; protected path tests |
| `src/collections.js` | Collection APIs, schema, publication, public HTML route | Collection queue/detail/write/publish; D1 schema; R2 page; cache invalidation |
| `src/published-pages.js` | Shared Blog/Collection cache, generated artifacts, ETags, retry queue | Both content types; conditional requests; template metadata; retry tests |
| `src/published-page-renderer.js` | Shared public Blog and Collection HTML | Both templates; SEO; images; related content; header/footer; SSR content |
| `src/rich-content.js` | Server-side content rendering/sanitization | Blog and Collection saved content; XSS/security fixtures; tables and merged cells |
| `src/visitor-analytics.js` | Visitor/admin analytics data API | Session/role checks; analytics endpoints; retention and query performance |

### 6.2 Shared public-site design and navigation

| File | Shared impact | Required checks |
|---|---|---|
| `public/site-tokens.css` | Public-site design tokens | All public pages, CMS, mobile layout |
| `public/site-base.css` | Global base styles and shared page background | Welcome, listings, article templates, legal pages |
| `public/header.css` | Shared public header | Homepage, listings, published pages, responsive navigation |
| `public/footer.css` | Shared footer | Homepage, legal pages, listings, published pages, CMS |
| `public/content-listing.css` | Blog and Collection listing cards/layout | Both listings, banner ratio, cards, filters, pagination |
| `public/blogs/article.css` | Published article content and related-content presentation | Blog article and Collection article template |
| `public/collection-entry.html` | Shared published Collection HTML template; references shared article styling | Collection SSR, header/footer, SEO, image, content, related cards |

### 6.3 Shared CMS/editor files

| File | Shared impact |
|---|---|
| `public/cms-studio-api.js` | Both Studio request timeout/retry/auth/error behaviour |
| `public/cms-studio-seo.js` | Both Studio SEO checklist, counts and social-preview helpers |
| `public/cms-studio-publication.js` | Both Studio publication completion/finalization flow |
| `public/cms-studio-queue-drawer.js` | Shared queue drawer |
| `public/cms-upload-guard.js` | Both Studio upload generation/abort and stale-response protection |
| `public/cms-image-processing.js` | Both Studio image processing and generated thumbnail contract |
| `public/cms-studio-layout.css` | Both Studio layouts |
| `public/cms-studio-rich-content.css` | Both rich-text editors |
| `public/cms-studio-toolbar.css` | Both editor toolbars |
| `public/cms-studio-shared.css` | Shared Studio components |
| `public/rich-content-actions.js` | Both editors' commands, undo/redo, Quote/Unquote toggle, NBSP and formatting |
| `public/rich-content-core.js` | Shared serialization and editor state |
| `public/rich-content-paste.js` | Both editors' Microsoft Office paste normalization |
| `public/rich-content-fonts.js` / `public/rich-content-fonts.css` | Shared self-hosted font catalogue and loading |
| `public/rich-content-typography.css` | Editor and published-reader typography |
| `public/rich-content-sanitize.js` | Shared client sanitization |
| `public/rich-content-spec.js` | Shared stored-format contract and body-size maximum |
| `public/rich-content-table-grid.js` | Table editing and merged-cell operations |
| `public/rich-content.js` | Shared rich-content integration |
| `public/blog-studio.html` | Common Studio shell and Blog markup; dynamic Collections activation |
| `public/blog-studio.js` | Blog controller and Collection lazy-load trigger |
| `public/collections-studio.js` | Collection editor; depends on common Studio contracts |

### 6.4 Authentication and research entry

| File | Shared impact |
|---|---|
| `public/index.html` | Welcome/login gateway |
| `public/firebase-auth.js` | Current browser sign-in/identity bootstrap |
| `src/worker.js` session functions | Token verification, session creation, validation, revocation and allowlist recheck |
| `public/research/js/app-init.js` | Research browser session bridge and mount point |
| `public/research/js/research-shell.js` | Research header/menu controls |
| `public/24641.html` | Protected research entry point, CSS and script load order |

### 6.5 Research design-system files

| File | Shared impact |
|---|---|
| `public/research/css/design-tokens.css` | Research colours, typography, spacing, radii, shadows and z-index tokens |
| `public/research/css/base.css` | Research base/focus/reduced-motion rules |
| `public/research/css/components.css` | Shared research controls, cards, tabs, tables and badges |
| `public/research/css/components/controls.css` | Shared controls |
| `public/research/css/components/menus.css` | Shared menus |
| `public/research/css/components/data-display.css` | Shared data display |
| `public/research/css/components/feedback.css` | Shared feedback |
| `public/research/css/window-framework.css` | Shared popup/window framework |
| `public/research/css/research-shell.css` | Research shell and header |

Feature CSS such as `transit-timeline.css`, `panchang-details.css`, `lal-kitab-popup.css`, `lagna-analysis.css` and `detailed-dasha-overview.css` is still high-risk when activated because it can contain broad selectors and global side effects.

### 6.6 Data and calculation dependencies

Treat all files under `public/research/data/` as calculation/reference data, not ordinary static content. Any modification requires:

- schema/shape validation;
- record-count and key checks;
- source/version/hash verification where available;
- a known-good comparison fixture;
- consumer compatibility checks;
- browser reconstruction tests for split datasets.

The correction-v4 loader and manifest are especially sensitive. Do not reorder chunks, change the chunk pattern, alter encoding, insert separators, or change the source hash without regenerating and validating the complete dataset.

---

## 7. Authentication and authorization

### 7.1 Current observed contract

The current implementation has two distinct steps:

1. The browser sign-in flow supplies a Firebase ID token.
2. The Worker verifies the token and, after allowlist approval, issues a Cloudflare-managed `ja_session` cookie.

The application then validates the Cloudflare session against D1. The cookie is Secure, HttpOnly and SameSite=Lax. The session lifetime in source is seven days; the allowlist is rechecked after 72 hours. The Google Apps Script allowlist request has an eight-second timeout and a five-minute in-memory authorization cache.

### 7.1.1 Public homepage and workspace navigation

- `/` and `/index.html` are public homepage routes for both authenticated and unauthenticated visitors. A valid `ja_session` must not trigger an automatic redirect from either route.
- The homepage's **Astrologer's Space** control uses the existing session synchronisation result: an established Cloudflare application session navigates to `/24641`; otherwise it opens the existing sign-in interface.
- The control is held disabled while an existing Firebase identity is being reconciled with the Worker session. If initialization or validation fails, it falls back to the sign-in interface; a failed or unavailable session check must never be treated as authenticated.
- Explicit, allowlisted `returnTo` navigation remains supported. Removing the homepage's implicit `/24641` fallback must not remove or broaden the return-target allowlist.
- The Worker remains the authority for workspace access. Client-side button state is navigation UX only; direct requests to `/24641` and `/24641.html` must continue to pass the existing `protectedResearchIdentity()` guard.
- Authentication regression coverage must include authenticated homepage GETs for both aliases, authenticated Astrologer's Space navigation, logged-out sign-in access, explicit return targets, and direct protected-workspace access with missing/invalid sessions.

**Important:** This is the current repository implementation, not an instruction to expand Firebase usage. Do not introduce Firebase session persistence, Firebase bearer-token checks across feature APIs, or a second application-session authority. Do not remove the current ID-token exchange without an explicit sign-in migration that is tested end to end.

### 7.2 Authorization requirements

- Protected Worker APIs must call the shared session-validation path.
- Role checks must be performed server-side; client-side hiding is not authorization.
- Editor and contributor access must remain distinct.
- Contributor record access must be ownership- and status-checked.
- Media-library and media-delete operations must remain editor-protected.
- Media deletion must check all Blog and Collection references before scheduling deletion.
- Session validation or allowlist errors must fail closed. A network failure must never be interpreted as authorization.
- Never cache authenticated API responses in the public shared cache.
- Never log raw session tokens, Firebase bearer tokens, passwords or secrets.

### 7.3 Authentication regression matrix

Test all of these after any auth/session change:

- no session cookie;
- valid session;
- expired session;
- revoked session;
- malformed cookie;
- allowlist denial;
- allowlist service timeout;
- allowlist service rate limit;
- valid Firebase token exchange;
- invalid/expired Firebase token;
- unverified email;
- contributor accessing own pending/draft record;
- contributor accessing another user's record;
- contributor accessing published/rejected record;
- editor accessing permitted records;
- logout revocation and cookie clearing;
- protected workspace alias/case/trailing-slash variants.

---

## 8. Research workspace: current integration boundary

### 8.1 Entry-point invariant

`public/24641.html` is the protected research entry point. Keep its path stable. The Worker protects both `/24641.html` and its `/24641` alias.

The current entry point loads the research shell, correction-v4 loader, planetary reconciliation/adapter/reconstruction scripts and `app-init.js`. It loads the research shell/design-system CSS bundle.

### 8.2 Important current status: staged code is not an active feature

The Phase 5 audit and current entry-point references show that the research migration is not equivalent to a fully restored legacy research application. The current page establishes a shell, session bridge and mount point. The legacy chart/application bootstrap and several feature dependencies are not yet integrated.

The following modules/styles are present in the repository but must not be assumed to be operational merely because they exist:

- Detailed Dasha Overview;
- Panchang details;
- Transit Timeline;
- Lagna Analysis;
- Lal Kitab analysis/reverse search;
- Reference Library/preview;
- Saved Records;
- Quill editing and export dependencies.

Before activating any such module, verify its actual globals, DOM nodes, event contracts, script order, CSS scope, API implementation, data dependencies and browser behaviour.

### 8.3 Known activation blockers recorded by the repository audit

The Phase 5 audit records these unresolved integration dependencies:

- main chart/bootstrap/calculation environment is absent from the current destination entry;
- feature modules depend on chart state, helper functions, DOM structure or chart registries not created by the current shell;
- Drive/Dropbox Worker APIs are deliberately not configured and return an explicit not-configured response;
- Saved Records lacks its complete data provider/API;
- Quill runtime and export libraries are not supplied by the current entry point;
- some preview modules dynamically load external CDN libraries; version pinning, CSP and format rendering require validation;
- staged feature CSS contains global selectors/theme remnants and needs isolation before activation.

Do not describe these features as completed or restore them through blind script inclusion.

### 8.4 Correction-v4 dataset

The manifest at `public/research/data/transit/correction-v4/manifest.json` describes:

- source dataset: `Planetary Transit correction v4.json`;
- source repository: `ankit108kumar/jupiter-astro`;
- source size: 9,133,017 characters;
- source Git blob SHA-1 recorded in the manifest;
- UTF-8 encoding;
- 20 chunks named `part-01.txt` through `part-20.txt`;
- reconstruction by concatenating chunks in numeric order without separators.

The loader uses bounded fetches, up to four concurrent chunk requests, SHA-1 Git-blob verification, JSON validation, in-memory deduplication and IndexedDB persistence.

Never edit one chunk manually. Rebuild the dataset and manifest together, then run `tests/correction-v4-browser-integrity.js` and the dedicated GitHub Actions workflow.

---

## 9. Loading, timeout, retry and caching standards

### 9.1 Bounded requests

Every network request that can block a page or workflow must have a bounded timeout and a visible recovery path.

Current examples:

- CMS reads: 10-second default timeout.
- CMS writes: 30-second default timeout.
- CMS GET may retry one transient 502/503/504 or eligible network failure.
- CMS writes are not automatically replayed.
- Research session refresh: eight-second timeout.
- Correction-v4 chunk fetch: 20-second timeout.
- Worker allowlist fetch: eight-second timeout.

Do not introduce unbounded `fetch()` calls in a critical startup path.

### 9.2 Retry policy

Retry only operations whose semantics make replay safe.

| Operation | Automatic retry policy |
|---|---|
| Public GET | Safe within cache/timeout policy |
| CMS metadata/detail GET | One bounded retry for eligible transient failures |
| Session GET | Bounded request; explicit recovery on failure |
| CMS POST/PUT/DELETE | Do not blindly replay |
| Image upload | Token/controller-aware retry; verify selected file and record identity |
| Publish operation | Use durable publication job/reconciliation; do not duplicate blindly |
| R2 generated-page write | Retry through durable publication queue where applicable |

A timeout does not prove that a write failed. Before retrying a write, reconcile the current server record/state.

### 9.3 Loading state requirements

Every listing/editor/workspace request must resolve into one of:

- success;
- empty state;
- visible error with a retry action;
- authorization-required state;
- explicit unavailable/not-configured state.

No endless skeleton, spinner or “loading” state is acceptable after a terminal error. A retry must retry the failed operation, not force a full-page reload unless a reload is explicitly required.

### 9.4 Performance changes

When optimising a page, measure the request lifecycle instead of changing cache settings speculatively:

- HTML request and Worker/static path;
- CSS/JS request waterfall;
- API request count and response timing;
- D1 query count and latency;
- R2 access and generated-page hit rate;
- image preload/priority/lazy-load behaviour;
- cache status and invalidation;
- main-thread work and DOM rendering.

Do not add duplicate preloads, duplicate background declarations, redundant session requests, or parallel initialisation paths.

---

## 10. Regression and release workflow

### 10.1 Before changing code

For every task:

1. Confirm the current branch and base commit.
2. Read the target file in full, not only the matching snippet.
3. Search all imports, selectors, references, route callers and dynamic imports.
4. Identify shared files and blast radius using Section 6.
5. Identify invariants and tests already covering the behaviour.
6. Write down what must not change.
7. Keep the patch limited to the requested scope.

### 10.2 During implementation

- Change one logical concern at a time.
- Do not replace entire files when a small patch is sufficient.
- Preserve existing IDs, API contracts, data attributes, storage keys, query semantics and event names unless explicitly changing them.
- Preserve HTML script execution mode and dependency order.
- Preserve cache-busting versions when editing static CSS/JS references.
- When moving/deleting a file, update every reference and add a missing-reference check.
- When changing generated HTML, review template versioning and old R2 artifacts.
- When changing a route, test both the intended route and neighbouring routes.
- When changing shared CSS, test both Blog and Collection and every page importing that shared stylesheet.

### 10.3 Required local checks

Run from repository root:

```bash
node scripts/check-project.mjs
```

This script currently:

- scans JavaScript, MJS and HTML inline scripts under `public/`, `src/`, `tests/` and `scripts/`;
- performs Node syntax checks;
- checks a large set of architectural source invariants;
- runs the selected Node regression suites;
- checks key Worker/static routing rules;
- checks research startup and correction-loader expectations;
- checks Blog/Collection loading and retry patterns.

The script is valuable but contains source-text assertions. It can fail because an expected string/file has become obsolete, even when the intended behaviour is correct. Conversely, a string assertion can pass while runtime behaviour is broken. Treat a failure as a required investigation, not an instruction to weaken the check.

The project source-check workflow runs the current 20-file Node regression suite through `scripts/check-project.mjs`, including:

```bash
node --experimental-default-type=module --test \
  tests/asset-reference-check.test.mjs \
  tests/cms-local-recovery-ux.test.mjs \
  tests/cms-studio-api.test.mjs \
  tests/cms-studio-publication.test.mjs \
  tests/cms-studio-seo.test.mjs \
  tests/cms-upload-race.test.mjs \
  tests/cms-worker-routes.test.mjs \
  tests/legacy-blog-migration.test.mjs \
  tests/publication-lifecycle.integration.test.mjs \
  tests/publication-queue.test.mjs \
  tests/publication-retry-worker.test.mjs \
  tests/published-page-renderer.test.mjs \
  tests/published-pages.test.mjs \
  tests/rich-content-font-library.test.mjs \
  tests/rich-content-selection-regression.test.mjs \
  tests/rich-content-table-grid.test.mjs \
  tests/rich-content-typography.test.mjs \
  tests/rich-content-word-paste.test.mjs \
  tests/rich-content.test.mjs \
  tests/static-assets-routing.test.mjs
```

The same workflow installs Playwright/Chromium and runs:

```bash
node --test tests/browser-smoke.test.mjs
```

The dedicated correction-v4 browser workflow installs Playwright/Chromium and runs:

```bash
node tests/correction-v4-browser-integrity.js
```

### 10.4 Current GitHub Actions workflows

| Workflow | Trigger | Purpose |
|---|---|---|
| `.github/workflows/project-source-checks.yml` | Push to main/fix/cleanup branches, pull request to main, manual dispatch | Node 22 source/syntax/invariant checks |
| `.github/workflows/correction-v4-integrity.yml` | Correction-v4 data/loader/test changes, manual dispatch | Browser reconstruction and integrity/fault tests |
| `.github/workflows/production-performance.yml` | Weekly schedule, manual dispatch | Read-only production TTFB/LCP/cache baseline for homepage and public listings; artifact report |

The repository currently contains no checked-in Cloudflare deployment workflow. Do not assume the source-check workflow deploys the Worker. Deployment may be managed separately through Cloudflare's Git integration or dashboard; verify the configured deployment mechanism and deployed commit independently.

### 10.5 Mandatory pre-deployment gate

A change is not ready for production unless all applicable checks pass:

- [ ] Scope and shared dependencies reviewed.
- [ ] No unrelated file modifications.
- [ ] JavaScript and inline scripts parse.
- [ ] `scripts/check-project.mjs` passes.
- [ ] Relevant Node tests pass.
- [ ] Browser tests pass for affected user journeys.
- [ ] Static asset references resolve.
- [ ] Worker routing and authorization are verified.
- [ ] D1/R2 effects and cache invalidation are verified.
- [ ] Both Blog and Collection are checked for shared CMS/rendering changes.
- [ ] Research workspace is checked for research/shared-shell changes.
- [ ] GitHub Actions are green on the exact candidate commit.
- [ ] Deployment target and rollback candidate are known.

### 10.6 Post-deployment smoke tests

After deployment, verify the live domain and exact deployed commit:

**Public pages**
- `/`
- `/blogs.html`
- `/collections.html`
- one published Blog URL
- one published Collection URL
- legal/contact pages as affected

**Critical assets**
- `/welcome-background.webp`
- one `/images/*.webp` asset
- a shared CSS file
- a shared JS file
- one research data JSON file
- one R2-backed `/media/blogs/*` image

**APIs**
- `/api/health`
- `/api/blogs`
- `/api/collections`
- `/api/session` (authenticated and unauthenticated)
- affected CMS API endpoints
- affected admin endpoints

**Authenticated workflows**
- login and redirect;
- Blog Studio queue and detail;
- Collection Studio lazy-load, queue and detail;
- save/recovery;
- image upload and replacement;
- publish/update/unpublish;
- logout and protected-route denial.

**Research**
- `/24641.html` remains protected;
- session bridge reaches a bounded ready/error state;
- correction-v4 manifest/chunks load and verify;
- no unrelated research modules are accidentally activated.

---

## 11. Specific lessons from the 10 December 2026 regressions

The 10 December history exposed several preventable failure modes.

### 11.1 Static asset routing changed repeatedly

The welcome background and public raster assets were affected by changes to the Worker-first/static bypass rules. The intended boundary is now explicit:

- static welcome/background and approved static image paths bypass Worker execution;
- R2-backed `/media/blogs/*` remains Worker-first.

**Prevention:** keep a route matrix test and require both positive and negative assertions. A test must verify that static files bypass the Worker and R2 media does not.

### 11.2 The source checker referenced a removed file

A cleanup removed an obsolete Studio stylesheet, but `scripts/check-project.mjs` still attempted to read it. CI failed with an `ENOENT` error.

**Prevention:** when deleting a file, search the entire repository for references and update tests in the same patch. Add a generic missing-local-asset/reference check rather than hard-coding obsolete assumptions.

### 11.3 The routing invariant became stale

After the intended routing design changed, the source checker still rejected the new static exclusions. This produced a false failure even though the architecture was being corrected.

**Prevention:** test observable routing behaviour and keep the test's expected architecture in sync with the documented contract. Never remove a meaningful assertion simply to get a green build.

### 11.4 Multiple concerns were being changed in a short sequence

Routing, image loading, page layout and cleanup changes landed close together. This made it harder to isolate the source of a regression.

**Prevention:** separate changes into small commits, each with one purpose and its own verification. Avoid combining routing, CSS consolidation, CMS API changes and research modifications in one release.

### 11.5 A passing source check is not a production proof

The current source checker is a useful guardrail, but it does not exercise every Worker route, browser page, Cloudflare cache state, D1 binding or R2 object.

**Prevention:** add behavioural tests incrementally and keep production smoke testing mandatory.

---

## 12. Required test matrix by change type

| Change category | Minimum affected tests |
|---|---|
| `wrangler.jsonc` / route change | Static bypass + Worker route matrix; R2 media; protected routes; health/API checks |
| `src/worker.js` | Session/auth, Blog API, media, SEO, public page routes, admin, scheduled work |
| `src/collections.js` | Collection metadata queue, detail permissions, save, publish, generated page, cache invalidation |
| `src/published-pages.js` | Blog + Collection generated HTML, ETag, cache hit/miss, invalidation, publication retry |
| `src/published-page-renderer.js` | Blog and Collection rendered HTML, content sanitization, image, SEO, related section, shared header/footer |
| Rich-content files | Both editors, save/reopen round trip, formatting, tables, merged cells, sanitizer/security tests |
| CMS shared CSS | Blog Studio + Collection Studio, toolbar, dialogs, popovers, editor, mobile/responsive |
| Blog/Collection controller | Queue/detail, role/ownership, upload cancellation, stale response, recovery, save and publish |
| Authentication/session | All cases in Section 7.3; protected route; CMS authorization |
| Shared public CSS | Homepage, listings, article/collection template, legal pages and mobile |
| Research shell/entry | `24641.html`, session bridge, script order, protected access, shared shell styles |
| Research calculation/data | Reference fixtures, data schema/hash, affected consumers, browser calculation test |
| Correction-v4 dataset/loader | Dedicated Playwright integrity workflow, corruption/missing-chunk/timeout/cache tests |
| SEO/publication | Sitemap, canonical URLs, generated HTML freshness, publish/unpublish/delete and cache purge |

---

## 13. Incident response and rollback

When a regression appears:

1. **Stop unrelated edits.** Do not stack additional optimisations on an unstable release.
2. **Capture the failure.** Record URL, time, browser/device, expected behaviour, actual behaviour, console/network error and response headers.
3. **Identify the deployed commit.** Do not assume `main` equals production.
4. **Compare with the last known-good commit/deployment.**
5. **Classify the layer:** browser/UI, static Assets, Worker routing, auth/session, D1, R2, cache, generated HTML, external provider or calculation data.
6. **Reproduce the smallest failing path.**
7. **Fix the cause, not the symptom.** Do not disable caching globally, bypass authorization, add duplicate scripts, or restore obsolete code as a shortcut.
8. **Add a regression test** that would have caught the incident.
9. **Deploy the smallest corrective patch.**
10. **Run the post-deployment smoke tests** and verify the deployed commit.

### Rollback cautions

- A code rollback does not necessarily roll back D1 schema changes or data writes.
- A Worker rollback does not necessarily restore an older R2 generated page or media object.
- A stale generated HTML artifact may need regeneration/invalidation after a template rollback.
- Never delete R2 media or D1 records as a rollback shortcut.
- Never roll back authentication/schema/data changes without understanding compatibility with the currently deployed code.
- Keep the last known-good Worker deployment/version and commit reference available.

---

## 14. Documentation and change-control requirements

Every non-trivial pull request/commit description should state:

- **Purpose:** what user-visible or technical problem is being solved.
- **Files changed:** exact paths.
- **Shared impact:** which other pages/modules consume those files.
- **Invariants preserved:** authentication, routing, data, UI, theme and entry-point constraints.
- **Tests run:** exact commands/workflows and results.
- **Runtime verification:** routes/pages tested and environment.
- **Cache/data effects:** invalidation, migration, generated-page refresh or R2/D1 effects.
- **Rollback:** safe rollback path and any irreversible data/schema implications.

Update this document when any of the following changes:

- Worker route ownership or static bypass list;
- D1/R2 binding or storage-key layout;
- session/authentication contract;
- CMS queue/detail/save/publish model;
- shared renderer or generated-page metadata/versioning;
- shared CSS/JS ownership;
- research entry point or script dependency order;
- correction dataset format/loader;
- CI/deployment workflow.

Do not update the architecture documentation merely to rationalize an accidental implementation change. First decide whether the architecture itself should change.

---

## 15. Current audit status and open verification work

This audit snapshot was reconciled against `main` at commit `b1b8ca3a25baf155881247c971fe08afa53a81f0` on 23 December 2026 for the scoped CMS published-blog catalogue refresh enhancement. This is not a full re-audit of every subsystem. The following items require ongoing verification; they are not represented as completed by this README:

- [x] Add behavioural Worker route tests for static bypass versus R2-backed media (`tests/static-assets-routing.test.mjs`); deployed Cloudflare edge behaviour still requires live verification.
- [x] Add a generic check for missing local CSS/JS/image references (`scripts/check-asset-references.mjs`); dynamic references and all cache-busting/version mismatches are not exhaustively detectable by static scanning.
- [x] Add Worker integration tests for session, role/ownership, public APIs and CMS route/method ordering (`tests/cms-worker-routes.test.mjs`).
- [x] Public Blog/Collection listing browser smoke tests are implemented (`tests/browser-smoke.test.mjs`). Authenticated end-to-end browser journeys for Blog Studio and Collection Studio remain outstanding.
- [ ] Shared upload generation/abort guard and unit tests are implemented for both editors (`public/cms-upload-guard.js`, `tests/cms-upload-race.test.mjs`). Full editor-level browser race tests and save-retry/reconciliation tests remain outstanding.
- [ ] SQLite-backed Worker publication lifecycle coverage now exercises Blog/Collection publish, edit/update, unpublish/delete, generated R2 HTML and public detail/listing reads (`tests/publication-lifecycle.integration.test.mjs`). Slug changes, ETag revalidation, cache invalidation under production conditions and live Cloudflare D1/R2 remain unverified.
- [ ] Weekly/manual read-only TTFB/LCP/cache baseline workflow is configured (`.github/workflows/production-performance.yml`). The first baseline has not yet been run; API latency baselines and alert thresholds remain outstanding.
- [ ] Verify Cloudflare deployment automation, environment bindings, and rollback procedure outside this repository.
- [ ] Reconcile the research Phase 5 integration audit with any subsequent work before activating additional modules.
- [ ] Keep the correction-v4 integrity workflow green whenever its data or loader changes.

### Current source-level facts, not production guarantees

- The GitHub Actions project-source-check workflow for audited main commit `70b4897d396c3eee51a5ee843a37f4469eab49e5` completed successfully (run `49538642947`). This confirms the checked-in source/Node/browser-smoke gates, not a production deployment.
- The source checker covers syntax and selected source invariants plus selected Node test suites.
- The correction-v4 workflow is separate and runs on relevant dataset/loader/test changes or manual dispatch.
- The production performance workflow is configured for weekly/manual read-only sampling; no baseline artifact has yet been produced.
- No deployment workflow is present in the inspected repository tree.
- A green CI result does not establish that Cloudflare production is serving that exact commit.
- The research entry point currently has a shell/session integration boundary; do not assume all staged research modules are active.

---

## 16. Final rule

**Stability takes priority over the speed of making a change.**

A change is complete only when:

1. the requested behaviour works;
2. existing dependent behaviour still works;
3. shared files and routes have been regression-tested;
4. data, authorization and cache behaviour remain correct;
5. CI passes on the exact candidate commit; and
6. production behaviour is verified after deployment.

When uncertain, preserve the working implementation, stop, inspect dependencies and test the smallest possible change.

---

## 17. Incident record — published Blog cold-cache fallback URL regression (11 December 2026)

### 17.1 User-visible failure

A published Blog URL could return HTTP 503 with:

```text
Article page is temporarily unavailable while its published version is being rebuilt.
```

The message was emitted by the outer `cmsPublishedPage()` route catch after the cold-cache fallback threw an exception. It was not evidence that the article itself was missing or unpublished.

### 17.2 Root cause

The Blog route in `src/worker.js` calls:

```js
async function renderBlogPage(a,env,url){
  const rendered=await renderPublishedPage("blogs",a,env,url);
  return rendered.html;
}
```

The shared renderer in `src/published-page-renderer.js` requires the request URL. It uses that URL to construct an absolute request for the shared `/collection-entry.html` template:

```js
const templateUrl = new URL("/collection-entry.html", requestUrl);
```

In `cmsPublishedPage(request,env,url)`, the cold-cache fallback originally called `renderBlogPage(a,env)` without forwarding the route's `url`. Consequently, `requestUrl` was undefined and URL construction threw. The catch around the R2 read did not protect this subsequent render call, so the exception escaped to the route-level catch and became the generic 503 response.

The affected path is specifically the fallback after the generated R2 page is absent, stale, or cannot be read:

1. Read the published Blog record from D1.
2. Attempt to read the matching generated R2 page for the D1 `updated_at` version.
3. If no acceptable R2 page is returned, render the current D1 record.
4. Store/backfill the generated HTML in R2 (best effort).
5. Return the rendered HTML.

A valid R2 hit does not execute the defective renderer call. This explains why the failure could be intermittent and dependent on cache/R2 state.

### 17.3 Regression introduction and correction

The missing URL argument entered `main` in commit `28990c493386e3d240e71c48924717ab81a11a93` (`Repair version-checked blog page fallback`, 11 December 2026). That change introduced the fallback render call but omitted its third argument.

The correction was committed in `90652e82d8395cd3e3f96aeba459d49f46854484` (`Fix published blog cold-cache rendering URL`), changing the call to:

```js
const html=await renderBlogPage(a,env,url);
```

The correction is a one-line, narrowly scoped change. It preserves D1 authority, R2-first generated-page reads, version matching, best-effort R2 backfill, response headers and cache behaviour. No authentication, CMS permission, Collection, or research-workspace logic was changed.

**Deployment status must be verified independently.** A Git commit is not proof that Cloudflare production is serving that commit. Confirm the deployed Worker version/commit and test the live route before closing the incident.

### 17.4 Mandatory regression coverage

Add and retain a behavioural test for the actual Worker route, not only a source-text assertion. The test must arrange a published D1 Blog row and force the generated R2 read to miss or reject, then verify:

- [ ] The fallback calls the Blog renderer with the original absolute request URL.
- [ ] The shared renderer successfully constructs and fetches `/collection-entry.html` through `env.ASSETS`.
- [ ] The route returns the rendered article with HTTP 200, rather than the generic 503.
- [ ] The rendered article reflects the current D1 record, not stale R2 HTML.
- [ ] A successful R2 backfill stores the generated HTML with the matching D1 `updated_at` metadata.
- [ ] If R2 backfill fails, the already-rendered article is still returned successfully; backfill is best-effort on this request.
- [ ] A valid version-matched R2 hit continues to bypass rendering.
- [ ] A stale-version R2 object is not served as current content and triggers the D1 fallback.
- [ ] A D1 record that is absent, unpublished, or draft is not exposed by this route.
- [ ] The Collection published-page path remains unaffected and its own cold-cache behaviour is covered.

The test should assert the observable HTTP response and the template request URL. A source assertion that merely searches for the text `renderBlogPage(a,env,url)` is insufficient: it can catch this exact omission but cannot prove that the Worker fallback, Assets binding, D1 record and R2 behaviour work together.

### 17.5 Prevention rules for all renderer call sites

Whenever calling `renderPublishedPage()` or a wrapper such as `renderBlogPage()`:

1. Pass the actual request URL when rendering a public request. Do not omit it or substitute an unrelated URL.
2. For background publication/retry work that has no incoming request, pass an explicitly constructed canonical site URL, as the scheduled publication path currently does.
3. Search every call site after changing a renderer signature. Check both immediate publish/update paths and cold-cache/background retry paths.
4. Test both the R2-hit path and the R2-miss/stale fallback path. Warm-cache testing alone cannot validate a cold-cache renderer.
5. Treat R2 read failure, stale metadata and missing objects as distinct test cases.
6. Keep the R2 backfill failure isolated from the successful HTML response when the D1 render itself has succeeded.
7. Do not weaken version checks or serve stale generated HTML to hide a rendering exception.
8. Require a post-deployment cold-cache smoke test for at least one published Blog URL.

**Incident closure checklist**

- [ ] Corrected commit is present on the production branch.
- [ ] Worker source/invariant checks pass on that exact commit.
- [ ] Behavioural cold-cache tests above pass.
- [ ] Cloudflare deployment is confirmed to contain the corrected commit.
- [ ] A live published Blog URL is tested with a cold/missing generated R2 artifact, and returns the current article.
- [ ] A subsequent request confirms the generated R2 artifact can be read at the current D1 version.


---

## 18. CMS Studio publication-reset lifecycle correction (11 December 2026)

### 18.1 Scope

A narrowly scoped Phase 1 correction was made to the Blog Studio and Collection Studio successful-publication lifecycle. It does not change CMS API routes, authorization, session handling, D1/R2 publication, generated-page rendering, cache policy, image upload contracts, or the research workspace.

### 18.2 Required behaviour

- A form is reset only after the server confirms a successful publication response for an authorised editor (`role === "editor"` and `status === "published"`).
- Reset applies to both newly created and previously existing Blog/Collection records.
- A failed request, validation failure, pending submission, draft save, or non-publication editorial update must not be treated as a completed publication.
- Before resetting after publication, cancel the pending local recovery timer and remove the corresponding recovery record. This ordering prevents a delayed 700 ms autosave callback from recreating stale recovery data after publication.
- Blog reset must clear all form values and image/SEO state before refreshing social and image previews. Preview refresh before field clearing can leave the previous article visible.
- Recovery cleanup itself cancels the pending timer before deleting local storage. This also protects existing successful-save cleanup paths.
- The reset clears record identity/concurrency state, hides revision history and edit-only controls, resets editor history/typography, and returns the form to its create-new state.
- Keep the successful publication URL notice after the reset; do not allow the reset to erase it.

### 18.3 Implementation and verification

- Shared DOM-independent lifecycle helper: `public/cms-studio-publication.js`.
- Blog integration: `public/blog-studio.js`.
- Collection integration: `public/collections-studio.js`.
- Regression tests: `tests/cms-studio-publication.test.mjs`.
- The repository source checker verifies both controller integrations, recovery-timer cancellation, and Blog preview reset ordering, and runs the lifecycle tests.
- Required verification command remains `node scripts/check-project.mjs`, plus `node --experimental-default-type=module --test tests/cms-studio-publication.test.mjs`.

This source change is not evidence of a Cloudflare deployment. Verify the exact candidate commit in CI, then verify the deployed Worker and exercise both Studio publication flows before marking production verification complete.

---

## 19. Phase 2 CMS API authorization and route-boundary correction (11 December 2026)

### 19.1 Scope and protected architecture

This correction is limited to the four approved Phase 2 items: revision-history authorization, read-only published-page inventory, explicit CMS route/method matching, and behavioural Worker-route tests.

It preserves the existing Cloudflare \`ja_session\` validation, editor allowlist, contributor ownership model, metadata-only queues, individual-record detail endpoints, D1/R2 publication lifecycle, public cache policy, and research workspace. It does not change sign-in, session issuance, session lifetime, Firebase ID-token exchange, schema definitions, publication retries, media storage, or deployment configuration.

### 19.2 Revision-history authorization

Both revision endpoints now load the record owner, status and draft flag before returning revision or audit history.

For contributors, access requires both:
- the record belongs to the authenticated contributor; and
- its effective status is \`pending\` or \`draft\`, where \`is_draft = 1\` takes precedence and is treated as \`draft\`.

Published and rejected records are not available to contributors through the revision endpoint, even if the contributor originally created them. Authorised editors retain their existing access to revisions for any existing record. Missing records continue to return 404.

The same rule is used by the individual-record detail endpoint; revision history no longer has a broader contributor access boundary.

### 19.3 Published-page inventory is read-only

The protected \`/api/admin/published-page-inventory\` GET no longer invokes \`ensureBlogSchema()\` or \`ensureCollectionSchema()\`. It only reads the already-provisioned Blog/Collection rows and lists the corresponding R2 generated-page keys.

The shared \`ja_session\` validation path is intentionally unchanged. This correction removes editorial schema provisioning from the inventory operation; it does not redesign the authentication/session lifecycle. If required editorial tables are absent, the existing bounded inventory error response is returned rather than attempting an implicit migration.

### 19.4 CMS route and method matching

Blog and Collection CMS handlers now identify the exact supported route and allowed methods before session lookup, schema initialization, or mutation handling.

| Endpoint | Allowed methods |
|---|---|
| \`/api/cms/blogs\` | GET, POST |
| \`/api/cms/blogs/:id\` | GET, PUT, DELETE |
| \`/api/cms/blogs/:id/revisions\` | GET |
| \`/api/cms/collections\` | GET, POST |
| \`/api/cms/collections/:id\` | GET, PUT, DELETE |
| \`/api/cms/collections/:id/revisions\` | GET |

A known route with an unsupported method returns JSON HTTP 405 and an \`Allow\` header. An unknown CMS route returns JSON HTTP 404. Neither response triggers Blog or Collection schema provisioning. Existing supported GET/POST/PUT/DELETE behaviour is retained.

### 19.5 Behavioural Worker regression tests

\`tests/cms-worker-routes.test.mjs\` invokes the actual exported Worker \`fetch()\` handler with controlled D1 and R2 test doubles. It does not replace the Worker route with a test-only implementation.

Coverage includes:
- missing session and D1 session-validation failure (fail closed);
- contributor ownership and effective pending/draft status for Blog and Collection record-detail and revision-history endpoints;
- editor access to published records' revision history;
- public Blog/Collection listing GET versus authenticated metadata-only CMS queue GET;
- absence of Blog/Collection schema provisioning on public listing, CMS queue and inventory GET;
- supported-route method matrices, HTTP 405 and \`Allow\` headers;
- unknown-route HTTP 404 without database work;
- JSON content type and no-store behaviour for CMS authorization errors.

Required verification:
\`\`\`bash
node scripts/check-project.mjs
node --experimental-default-type=module --test tests/cms-worker-routes.test.mjs
\`\`\`

These tests exercise Worker routing and authorization with deterministic test doubles. They do not prove production D1 schema state, live Google Sheet allowlist availability, Cloudflare R2 permissions, or deployed Worker behaviour. Those remain separate deployment/smoke-test requirements under Section 10.



---

## 20. Phase 3 CMS publication consistency correction (11 December 2026)

### 20.1 Confirmed defect

A public Blog or Collection listing could be cached while a newly submitted item was still pending because its immediate R2 page generation had failed. The scheduled retry worker could later:

1. claim the version-bound retry job;
2. validate the current D1 row and `expected_updated_at`;
3. render the saved D1 version;
4. store the generated HTML in R2;
5. re-check D1 and conditionally transition the row to `published`;
6. remove the exact processing job and write the success audit entry.

However, the successful scheduled retry did not invalidate the corresponding public listing cache. The listing could therefore continue omitting the now-published item until its existing 120-second cache lifetime elapsed.

### 20.2 Narrow correction

Immediately after the conditional D1 publication update reports a successful row change, `processPublicationRetries()` calls:

- `invalidatePublicListingCache(env, "blogs")` for a Blog retry;
- `invalidatePublicListingCache(env, "collections")` for a Collection retry.

This deliberately precedes retry-job cleanup and audit insertion. A cleanup or audit failure after D1 has committed must not leave a listing cached in its earlier pending state. The invalidation is not performed for a failed render/store, a stale version, a deleted/draft/rejected record, or a retry whose conditional D1 finalization changed zero rows. The existing cache TTL and cache implementation are unchanged.

### 20.3 Identity-bound stale R2 artifact handling

`storeGeneratedPage()` now returns the actual R2 object ETag from the successful `BLOG_MEDIA.put()` result as `r2Etag`, separately from the content SHA-256 ETag used for HTTP conditional responses. The retry worker passes that exact write identity to a read-only verification helper. The helper reports whether the current key still contains the object written by that retry, matching both its R2 ETag and D1 `updatedAt`.

This is intentionally verification-only. Section 4.4 records that R2 does not provide compare-and-swap mutation for the mutable public slug key. Therefore the Worker must not claim that a read followed by delete/overwrite is race-safe, and it must not attempt to mark or delete the object based on a non-atomic check. If the object is still the stale retry's write, it is left in R2 for the next successful retry to replace. If a different object has replaced it, that object is left untouched. The same no-mutation rule applies if the D1 row becomes draft, rejected or deleted while the write is in flight; D1 visibility/tombstone checks prevent serving the orphan, and cleanup must be handled separately with a reference-aware process. In either case, public reads continue to reject stale content because `readGeneratedPage()` requires exact agreement between R2 `updatedAt` and the authoritative D1 `updated_at`; the latest D1 version remains queued for retry.

### 20.4 Regression coverage

- `processPublicationRetries()` is exported for direct deterministic testing; the scheduled Worker continues to call the same implementation.
- `tests/publication-retry-worker.test.mjs` exercises successful and failed Blog/Collection retry paths with D1/R2 test doubles and a controlled Cloudflare cache surface.
- Retry tests verify exact D1 `updated_at` metadata, conditional D1 publication, success audit, cache invalidation immediately after D1 finalization and before cleanup/audit, no invalidation on R2 failure, a D1 version change after R2 storage, exact R2 ETag identity capture, a concurrently replaced newer object left untouched, draft-state transitions without unsafe key deletion, missing object identity failing closed, and a conditional finalization that affects zero rows. The cache-ordering assertions inspect the exact `/api/blogs` or `/api/collections` cache key and prove it is invalidated after D1 finalization but before retry cleanup and audit.
- Actual exported Worker `fetch()` tests cover Blog and Collection cold-cache rendering from D1, shared-template URL resolution, R2 backfill, best-effort Blog backfill failure, stale R2 rejection for both content types, and public Blog ETag revalidation.
- `scripts/check-project.mjs` runs the new test and enforces the retry invalidation call in the source.
- The existing publication queue, renderer, generated-page freshness and CMS Worker route suites remain in the project regression command.

### 20.5 Preserved invariants

This correction does not change:

- Cloudflare `ja_session` validation or authorization;
- Blog/Collection ownership and role rules;
- D1 as the authoritative content/version store;
- `expected_updated_at` retry fencing or conditional D1 finalization;
- retry attempt limits, backoff, lease recovery or job identity;
- R2 object keys, metadata contract or generated template version;
- the shared renderer, public URL structure or 120-second listing-cache policy;
- static asset routing, research calculations, correction data or `public/24641.html`.

### 20.6 Verification boundary and remaining work

The new tests are deterministic Worker-module integration coverage for the scheduled retry function and generated-page helper, not a live Cloudflare deployment test. They verify that the exact R2 ETag returned by the stale retry's own put is captured and that a concurrently replaced object is left untouched. They do not prove production R2 consistency or deployed Worker behaviour. It does not prove cross-colo cache purge behaviour, production D1/R2 bindings, or the deployed Worker version.

The broader D1/R2 publication lifecycle still requires full Worker-fetch coverage for editor publish/update, cold-cache Blog and Collection HTML reads, stale/missing R2 objects, best-effort backfill failure, slug changes, unpublish/delete, ETag revalidation and concurrent version changes. These remain explicit test targets; do not mark production verification complete from source tests or a Git commit alone.

Required local/CI verification:

```bash
node scripts/check-project.mjs
node --experimental-default-type=module --test tests/publication-retry-worker.test.mjs
```

After CI, verify the exact deployed Worker version and exercise at least one Blog and one Collection publication retry plus their public listing and page URLs in production.


---

## 21. CMS editorial queue drawer (12 December 2026)

### 21.1 Scope and interaction contract

The Blog and Collection editorial queues are on-demand right-side drawers; the editor uses the full available workspace width while a queue is closed.

- Both editor headers expose a compact Editorial Queue button with the current item count and a `Q` keyboard hint.
- The matching queue opens from its button or the `Q` key.
- The drawer closes only from its explicit close control or `Escape`.
- **Outside mouse clicks, taps and other workspace interactions do not dismiss the drawer.** There is no backdrop click handler or document-level pointer dismissal.
- The `Q` shortcut is ignored while focus is in an input, textarea, select, contenteditable surface or textbox, and when modifier keys are held.
- Selecting an existing queue action closes the drawer before the existing permission-checked detail-loading flow continues.
- Search filters already-loaded metadata in the browser; status filtering introduces no additional API calls.

### 21.2 Architecture and preserved behaviour

- Shared drawer, keyboard and filtering behaviour: `public/cms-studio-queue-drawer.js`.
- Existing Blog queue data and detail flow remain in `public/blog-studio.js`.
- Existing Collection queue data and detail flow remain in `public/collections-studio.js`.
- Shared presentation: `public/cms-studio-shared.css`.
- Existing queue DOM nodes are reused; no duplicate queue, API, D1 query, schema provisioning or full-record prefetch is added.
- The existing Collection queue node is portaled to `document.body` so its fixed drawer is not constrained by the Studio panel backdrop-filter; the active workspace still gates its keyboard shortcut. It is closed when switching between Blog Articles and Collections.
- Existing Refresh, Review/Edit, ownership checks, revision access and editor permissions are unchanged.

### 21.3 Verification and manual acceptance

Run `node scripts/check-project.mjs` and existing CMS Studio/API regression tests. Inspect both Studio modes in a browser at desktop and mobile widths.

- [ ] Queue is closed on initial load and the editor occupies the full workspace width.
- [ ] Clicking/tapping the Editorial Queue button opens the correct queue.
- [ ] Clicking/tapping outside or inside the drawer (except its explicit close control or a record action) does not dismiss it.
- [ ] `Q` opens/closes the active queue when focus is not in an editable control.
- [ ] `Escape` closes the open queue.
- [ ] Search matches title and visible metadata without an API request per keystroke.
- [ ] Status filter isolates Published, Pending, Draft and Rejected.
- [ ] Refresh and Review/Edit still work for Blog and Collection records.
- [ ] Switching between Blog Articles and Collections does not leave the wrong queue visible.
- [ ] No change to `ja_session`, D1/R2 publication, CMS authorization, retry/cache policy or research workspace.


---

## 22. CMS Studio layout and viewport correction (12 December 2026)

### 22.1 Scope

This follow-up refines the merged queue drawer without changing the CMS publication, authorization, API, retry or cache architecture.

- The queue drawer is positioned below the sticky `.ja-site-header`, using its measured viewport bottom edge rather than a hard-coded header height.
- Drawer height is capped at 75% of the viewport and further constrained to the available space below the header. Its width is capped to the viewport with horizontal gutters.
- The queue content remains internally scrollable; the drawer does not use outside-click dismissal. Explicit close and Escape remain the only dismissal actions, apart from selecting a queue item.
- Resize, page scroll and visual viewport resize recalculate the drawer geometry.
- Blog Article Title and Article URL fields share one two-column row at laptop/desktop widths and stack on narrow mobile screens.
- Redundant in-form Authorised Editor/Contributor role tags are removed. The approved-editor identity pill in the workspace header remains the visible identity indicator. All role and ownership checks remain in JavaScript/API logic.
- Blog category is now a free-entry text field with a datalist of existing standard categories. The existing Worker already sanitizes category as a bounded string (60 characters) and stores it in the existing category column; no D1 schema or API contract change is required. Existing saved custom category values therefore reopen without a migration.

### 22.2 Files and cache versions

- `public/blog-studio.html`: responsive title/slug row, free-entry category control, role-tag removal, CSS and entry-module cache version bumps.
- `public/blog-studio.js`: remove only the obsolete role-tag DOM update; bump the lazy Collection Studio module URL and shared drawer module URL.
- `public/collections-studio.js`: remove only the obsolete role-tag DOM update and bump shared drawer module URL.
- `public/cms-studio-queue-drawer.js`: header-relative geometry and viewport recalculation.
- `public/cms-studio-shared.css`: drawer bounds and responsive title/slug grid.
- `scripts/check-project.mjs`: update the expected lazy Collection Studio module version.
- No Worker, D1, R2, auth/session, queue endpoint, media, publication, research workspace or Wrangler configuration changes.

### 22.3 Required verification

Run:

```bash
node scripts/check-project.mjs
node --experimental-default-type=module --test tests/cms-worker-routes.test.mjs
node --experimental-default-type=module --test tests/cms-studio-publication.test.mjs
```

Browser acceptance at laptop, desktop and mobile sizes:

- [ ] Drawer top is below the actual sticky header, never above or overlapping it.
- [ ] Drawer height never exceeds 75% of viewport height and remains entirely inside viewport bounds.
- [ ] Queue body scrolls internally; header controls remain visible.
- [ ] Outside mouse clicks/taps do not dismiss the drawer.
- [ ] Escape and explicit close continue to dismiss it.
- [ ] Article Title and URL are side by side on laptop and stack on narrow mobile.
- [ ] Approved Editor identity pill remains visible; redundant role labels are absent.
- [ ] Standard categories remain suggested; a custom category can be entered, saved and reopened.
- [ ] Blog and Collection queue operations and existing role/ownership checks remain unchanged.


---

## 23. Blog Studio advisory SEO checklist and keyword suggestions (12 December 2026)

### 23.1 User-facing behaviour

- The SEO quality check is organised into three groups: Search optimisation; Content quality; Images and presentation.
- All checklist results are advisory indicators only. They do not disable, delay or reject Save Draft, Submit for Approval, editor Save or Publish actions.
- Character ranges (SEO title approximately 30–60 and meta description approximately 120–160) are recommendations, not hard validation rules.
- Content-length indicators are heuristic and do not assert that a specific word count guarantees quality.
- Originality, search intent and factual/technical accuracy are explicitly left for human editorial review; the client does not claim to verify them automatically.

### 23.2 Content-derived keyword suggestions

- The Generate keyword suggestions control analyses the current article locally in the browser: title, short introduction, headings and body text.
- It proposes up to eight single words or two-/three-word phrases, weighted toward title/headings and repeated phrases, with a small common-word stop list.
- Suggestions are displayed as individually selectable chips. Selecting a chip appends it to the existing optional SEO keywords field; it never rewrites article content or silently changes metadata.
- The generator makes no network/API request and stores no additional data. Existing SEO keywords persistence remains unchanged.
- Suggestions are heuristic candidates, not search-volume, competition or ranking data. Authors should select only phrases that accurately represent the article and reader intent.
- Existing SEO metadata, social preview, autosave/recovery and CMS publication flows remain intact.

### 23.3 Stability and acceptance checks

- [ ] All three SEO groups render and refresh as article fields/content change.
- [ ] The SEO panel is clearly labelled advisory and does not alter any publication button state or validation.
- [ ] SEO title/meta-description ranges are presented as recommendations.
- [ ] Generate keyword suggestions works from title, introduction, headings and body.
- [ ] Suggested chips append to the existing keywords field without overwriting prior keywords or article content.
- [ ] Generator works offline/client-side and does not make API calls.
- [ ] Existing keywords load, save, recover and reopen unchanged.
- [ ] Existing Blog Studio save, submit, preview, image and publication flows remain unchanged.
- [ ] Run `node scripts/check-project.mjs` and the existing CMS Studio/publication regression tests.


---

## 24. CMS short metadata textareas remain fixed-size (12 December 2026)

### 24.1 Scope and behaviour

The following short metadata fields no longer expose the browser's manual textarea resize handle:

- Blog: Short Introduction, Meta Description, Image Prompt / Source Notes.
- Collection: Short Introduction, Meta Description, Image Prompt / Source Notes.

Their existing initial dimensions, labels, placeholders, character limits, values, autosave/recovery and save payloads are unchanged. When entered text exceeds the visible area, the field scrolls internally; it does not expand or become manually resizable.

### 24.2 Implementation boundary

A targeted rule in `public/cms-studio-shared.css` sets `resize: none` and retains vertical overflow scrolling for only the six named fields. No JavaScript expansion logic, form serialization, API, D1/R2, authentication, publication or other textarea behaviour is changed.

### 24.3 Acceptance checks

- [ ] The six named Blog/Collection metadata fields show no resize/expand handle.
- [ ] Each field retains its existing initial height and character limit.
- [ ] Long text remains accessible through internal vertical scrolling.
- [ ] Other textareas, including the main article/collection content editors and structured Collection text fields, retain their existing behaviour.
- [ ] Existing autosave, recovery, save, edit and reopen flows remain unchanged.


---

## 25. Public SEO crawling, robots.txt and sitemap (12 December 2026)

### 25.1 Public discovery architecture

- `/robots.txt` and `/sitemap.xml` are generated by `blogSeoEndpoint()` in `src/worker.js`; they are not standalone files under `public/`.
- The sitemap contains the homepage, Blog listing, Collection listing, and published, non-draft Blog/Collection canonical page URLs read from D1. Public listing and detail APIs use the same `COALESCE(is_draft,0)=0` eligibility rule.
- Sitemap GET is read-only. It must not provision schemas, seed samples or run legacy migration/import work.
- `public/blogs.html` obtains its public listing from `GET /api/blogs`; `public/collections.html` obtains its listing from `GET /api/collections`.
- These two exact public listing endpoints must be crawlable so Google can render the listing-page links. Other API paths remain disallowed by the robots policy. Robots rules are crawl guidance, never an authorization boundary; Worker/API authorization remains mandatory.

### 25.2 Robots rule precision

The public API exceptions use Google-compatible end anchors:

```text
User-agent: *
Allow: /
Disallow: /api/
Allow: /api/blogs$
Allow: /api/collections$
Disallow: /blog-studio
Sitemap: https://jupiterastro.in/sitemap.xml
```

The `$` anchor limits each exception to the exact listing endpoint instead of allowing every URL whose path begins with `/api/blogs` or `/api/collections`. Do not remove the general `/api/` disallow rule. Do not rely on robots.txt to protect private endpoints or data.

### 25.3 Regression coverage

- `tests/cms-worker-routes.test.mjs` verifies the live Worker `/robots.txt` response, non-draft filters in public listing and detail APIs, and non-draft filtering in the sitemap.
- `scripts/check-project.mjs` enforces the exact API allow-rule pattern and the non-draft filter on public Blog/Collection listing, detail and sitemap queries so future crawl/privacy regressions fail CI.
- Run `node scripts/check-project.mjs` after changes to SEO routing or robots rules.

### 25.4 Search Console verification boundary

On 12 December 2026, the owner supplied Google Search Console results showing:
- `/sitemap.xml` processed successfully, with 25 discovered pages;
- the Blog listing Live Test returned HTTP 200, was available to Google, and reported all page resources loaded;
- the Collection listing Live Test returned HTTP 200, was available to Google, and reported all page resources loaded, including `/api/collections`.

These are observed Search Console test results, not a guarantee that every discovered URL is indexed. Sitemap discovery, crawlability and indexing are separate states. Continue to monitor Page Indexing and inspect rendered HTML/internal links when debugging discovery; do not require manual URL submission for every newly published article when the sitemap and crawlable internal links are working.


### 25.5 Preserved boundaries

This SEO correction does not change authentication, `ja_session`, CMS permissions, D1/R2 publication, generated HTML, canonical page templates, Worker routing exclusions, research workspace, or the sitemap's D1 source. Public listing APIs must remain safe for unauthenticated read-only access and must never expose CMS record-detail or administrative data. Records with `is_draft=1` must not leak into public API responses or the sitemap, even if their status field says `published`.


### 25.6 Server-rendered initial Blog listing (21 December 2026)

- The Worker serves `/blogs.html` through the existing public HTML cache and inserts the first 10 published, non-draft Blog cards into the initial HTML using the same eligibility and ordering contract as `GET /api/blogs`.
- The initial HTML contains real article anchor links, so link discovery does not depend on JavaScript. The browser listing script enhances the existing cards after the public API returns the full listing; it does not clear the server-rendered cards while loading. If the API is unavailable, the initial ten links remain visible.
- The listing HTML uses the existing 30-second public page cache. Blog listing invalidation now clears both the existing `/api/blogs` cache key and the `/blogs.html` HTML cache key. Invalidation is local to the Cloudflare cache location; the existing bounded cache TTL remains the cross-location freshness fallback.
- Collections, sitemap/robots rules, article reader rendering, D1 schema, CMS authorization and session behaviour are unchanged.
- `tests/cms-worker-routes.test.mjs` verifies that the Worker response contains ten real published article links and excludes later records. Existing browser smoke coverage continues to protect Blog and Collection search, filters and pagination.
- Verify the deployed page source and performance separately; source tests do not prove production deployment or global cache propagation.



---

## 26. Production-quality regression and observability suite (12 December 2026)

### 26.1 D1/R2 publication lifecycle

- `tests/publication-lifecycle.integration.test.mjs` uses Node's SQLite-backed D1 adapter and the actual Worker publication retry processor.
- It provisions the real Blog/Collection schemas, inserts pending records, enqueues publication jobs, and verifies D1 publication state, generated R2 HTML and version metadata.
- It edits both records, queues their new `updated_at` versions, verifies that R2 contains the latest HTML, then unpublishes and deletes generated pages and confirms public detail/listing routes no longer expose the records.
- This is a Worker + SQLite/R2-adapter integration test, not a live Cloudflare D1/R2 deployment test. Production credentials and production writes are never used by CI.

### 26.2 Static asset reference integrity

- `scripts/check-asset-references.mjs` scans repository HTML, CSS and JS/MJS references for local CSS, JS, image, font, JSON and map assets.
- It resolves root-relative paths against `public/` and relative imports/URLs against the referencing file; external/data/blob URLs and R2-backed `/media/blogs/*` objects are excluded.
- `tests/asset-reference-check.test.mjs` verifies valid references, ignored runtime endpoints and useful missing-file diagnostics.
- Run the checker through `node scripts/check-asset-references.mjs`; it is also part of `scripts/check-project.mjs` and therefore CI.

### 26.3 Browser smoke tests

- `tests/browser-smoke.test.mjs` launches Chromium against a local static server and stubs only the public Blog/Collection listing APIs.
- It verifies successful initial rendering, the ten-card page size, first-visible-card featured treatment, synchronized top/bottom pagination, page changes from either location, search and absence of uncaught page exceptions.
- This validates public listing DOM behaviour; it does not replace authenticated end-to-end CMS tests or a production browser crawl.

### 26.4 Static Assets and R2 routing

- `tests/static-assets-routing.test.mjs` parses `wrangler.jsonc` and verifies the welcome backdrop, public image and static code/style/data bypass rules.
- It verifies that `/media/blogs/*` is not excluded from Worker-first routing and that the Worker serves R2 media with immutable cache headers and a clean 404 for missing objects.
- Cloudflare's actual edge routing is still a platform-level behaviour; this test validates the checked-in routing contract and Worker route handler, not a deployed edge trace.

### 26.5 Upload races and stale responses

- `public/cms-upload-guard.js` provides one shared generation-token/AbortController guard used by both Blog Studio and Collection Studio.
- Selecting a newer image, removing an image or resetting a form invalidates the old token and aborts the prior request. Stale completions cannot clear or overwrite a newer upload state.
- `tests/cms-upload-race.test.mjs` verifies supersession, abort, invalidation, stale-finalizer fencing and adoption by both editors.

### 26.6 Production performance baseline

- `.github/workflows/production-performance.yml` runs manually or weekly; it does not run against production for every pull request.
- `scripts/production-performance-baseline.mjs` samples the homepage, Blog listing and Collection listing in Chromium, recording response status, navigation TTFB, LCP, DOMContentLoaded, cache headers and repeated samples.
- The JSON report is uploaded as a 30-day Actions artifact. Measurements are observational baselines, not a brittle CI pass/fail budget; compare medians and p75 values over time and investigate sustained regressions.
- This workflow performs read-only GET/navigation requests and never writes to production D1/R2 or CMS records.

### 26.7 CI acceptance

- `project-source-checks.yml` runs syntax/source invariants, the Node regression suite, asset-reference integrity and Chromium listing smoke tests on pull requests to `main`.
- The production performance workflow is separate and scheduled/manual to avoid turning transient live-site latency into a pull-request blocker.
- The existing correction-v4 browser-integrity workflow remains separate and unchanged.


### 26.8 Verified CI result (12 December 2026)

The PR #73 source-check run for commit `9a847564aeaff4804621801a849be1dbe3134b87` completed successfully:

- 123/123 Node regression tests passed, including the SQLite-backed publication lifecycle, upload guard, asset scanner and static routing tests.
- 2/2 Chromium browser smoke tests passed for Blog and Collection listings.
- Static asset reference scan passed.
- Project syntax and source invariants passed across 75 scanned source files.
- The live production performance workflow is configured but its first measurement has not yet been executed; do not record TTFB/LCP values until its report artifact exists.


---

## 27. Shared Blog/Collection editor and published-reader typography (12 December 2026)

### 27.1 Scope and design boundary

- `public/rich-content-typography.css` is the canonical shared typography contract for the Blog and Collection editing surfaces and their published reader content.
- It centralizes common body font stack, base size, line-height, paragraph rhythm, heading hierarchy, list rhythm, blockquote treatment and link presentation.
- `public/blog-studio.html` loads the shared stylesheet after `cms-studio-rich-content.css`. The same Blog Studio workspace hosts the lazy-loaded Collection Studio editor, so the shared `.rich-editor` rules apply to both editing modes.
- `public/collection-entry.html` loads the shared stylesheet after `blogs/article.css` and `collection-content.css`. The shared `.reader-content` rules therefore apply to published Blog and Collection content through the common published-page template.
- The shared body typography baseline is 16px with 1.8 line-height; heading sizes are 29px / 24px / 20px for H1 / H2 / H3. Common paragraph spacing and list/blockquote rhythm are defined once.

### 27.2 Explicitly preserved features and separation of concerns

- This is a CSS-only presentation change. It does not alter `JA-RICH-1`, sanitization, serialization/deserialization, D1 records, R2 generated HTML, publication, API payloads or cache/version metadata.
- All toolbar controls and commands remain in place, including font family, font sizing, alignment, colour/highlight, history, tables, links, lists, superscript/subscript, callouts and whitespace tools.
- Existing language-specific font fallback rules remain in their original stylesheets. No language detection, language metadata, translation or editor-language behaviour is introduced or changed.
- Editor-only geometry and interaction (height, scrolling, resize, focus, selection and table editing layout) remain in `cms-studio-rich-content.css`.
- Published-only layout and reading controls (article width, hero, responsive table overflow, collection details and reader-size controls) remain in their existing public stylesheets. The shared stylesheet does not force editor table layout onto published pages or vice versa.
- Existing inline formatting emitted by the rich-content serializer remains authoritative over the shared defaults.

### 27.3 Regression protection

- `tests/rich-content-typography.test.mjs` verifies that both editor and published templates load the shared stylesheet after their local styles, common text hierarchy is defined centrally, editor/published layout differences remain present, and language fallbacks plus rich-content schema/history/size actions remain available.
- `scripts/check-project.mjs` runs the typography regression test and enforces the shared stylesheet references and key typography contract.
- Required checks: `node scripts/check-project.mjs` and the existing rich-content/CMS regression suite.
- Browser acceptance must compare the same representative content in Blog editor, Collection editor, published Blog and published Collection at desktop and mobile widths. Check headings, paragraphs, lists, blockquotes, links, tables, inline formatting and reader-size controls. Visual browser acceptance is separate from source-level test success.

### 27.4 Change-control rule

Do not reintroduce separate competing typography values in editor and reader stylesheets for the shared elements. Change the canonical shared contract first; retain local CSS only for genuinely different editor/published layout or interaction. Do not remove or simplify toolbar features as part of typography maintenance.
---

## 28. Rich editor font scaling, line spacing and selection persistence (12 December 2026)

### 28.1 Font-size adjustment

- Selected text is resized in place by splitting only the intersecting text-node ranges and wrapping the selected segments with an absolute pixel font size derived from each segment's computed size.
- Increase and decrease use reciprocal 1.1 scaling against the current computed size. They do not accumulate nested percentage wrappers, so a matching increase/decrease pair returns the selection to its prior size within sub-pixel rounding.
- Unselected editor font-size adjustment retains the existing editor-root scaling behaviour and bounds.
- Existing inline font sizes and mixed-size selections are evaluated per text segment; no whole-document normalization is performed.

### 28.2 Line spacing

- The line-spacing selector restores its saved selection bookmark before resolving affected paragraph/list/quote/preformatted blocks.
- Selected blocks receive the chosen line-height value as an inline important declaration so pre-existing conflicting line-height declarations cannot prevent a decrease from taking effect.
- The selection bookmark is restored before formatting, and editor focus is returned after the operation.

### 28.3 Selection and feature preservation

- Formatting remains limited to the selected text or intersecting block elements; no detached clone-and-replace is used for font-size adjustment.
- Selection is re-established around the formatted spans after font-size changes. Toolbar controls continue to prevent premature editor blur or use selection bookmarks for native selects/palettes.
- Blog Studio and Collection Studio both load the corrected shared action module with an updated cache version.
- Toolbar controls, font-family, colour/highlight, alignment, lists, links, tables, history, superscript/subscript, callouts, serialization and publication contracts remain in place.

### 28.4 Regression coverage and browser acceptance

- `tests/rich-content-selection-regression.test.mjs` checks absolute computed-pixel scaling, reciprocal adjustment, line-height priority, selection bookmark restoration and both editor integrations.
- The test is included in `scripts/check-project.mjs`.
- Browser acceptance must select text spanning one or more paragraphs, increase font size repeatedly, decrease by the same number of steps, and confirm the original appearance returns. Repeat with mixed existing font sizes.
- Test line spacing at 1.2×, then 2.2×, then back to 1.2× on one and multiple selected paragraphs. Confirm visible leading changes in both directions and survives save/reopen/publish.
- Confirm the formatted selection remains visibly selected after toolbar actions; clicking inside the editor or using an arrow key should then move/collapse the selection normally. Repeat in Blog Studio and Collection Studio at desktop and mobile widths.

---

## 29. Expanded free font library and signature font (12 December 2026)

### 29.1 Font library additions

- Blog Studio and Collection Studio retain all 58 existing font choices and add 52 additional free/open-source families in a separate `Additional free fonts (52)` group.
- Added families: Raleway, Rubik, DM Sans, Nunito Sans, Work Sans, Manrope, Karla, Mulish, Quicksand, Ubuntu, Cabin, Libre Baskerville, Lora, DM Serif Display, EB Garamond, Roboto Slab, Fira Code, JetBrains Mono, Inconsolata, IBM Plex Sans, IBM Plex Serif, IBM Plex Mono, Source Code Pro, Space Grotesk, Space Mono, Hind, Mukta, Khand, Rajdhani, Yantramanav, Tiro Devanagari Hindi, Hind Siliguri, Mukta Vaani, Arimo, Plus Jakarta Sans, Outfit, League Spartan, Kanit, Bebas Neue, Bricolage Grotesque, Urbanist, Figtree, Fraunces, Instrument Serif, Newsreader, Cinzel, Abril Fatface, Anton, Caveat and Great Vibes, Bodoni Moda and Italianno; Cormorant Garamond is retained from the original 58-font library, and Great Vibes remains the designated signature choice.
- All additions are sourced from the open-source Google Fonts catalog; commercial-only candidates such as Avenir Next, Proxima Nova, Gotham, Circular Std and Frutiger are intentionally excluded.
- The Google Fonts stylesheet is extended in Blog Studio and the shared published page template so selected families are available both while editing and when reading published Blog/Collection pages. Existing font files and language fallbacks remain unchanged.

### 29.2 Jupiter Astro signature font

- Great Vibes is designated as the optional signature/display font. Cormorant Garamond remains available from the original font list; Bodoni Moda and Italianno are included among the added families for comparison with the supplied signature-logo reference. It is a free open-source handwriting family and is labelled `Great Vibes — Signature` in both font menus.
- Signature is an optional styling choice for selected short text (brand signature, sign-off or decorative accent), not a new default for body copy or a change to the site's existing Inter typography.

### 29.3 Regression protection

- `tests/rich-content-font-library.test.mjs` verifies the exact 52 additions in both selectors, retention of existing fonts, availability in editor and published Google Fonts stylesheets, and the signature-font label.
- The test is included in `scripts/check-project.mjs`.
- Keep the existing font options and serialization behaviour. New fonts must be loaded in both the editing surface and published template before being offered in the selector. Do not add fonts that require unlicensed commercial distribution.


## 30. Complete self-hosted font library and browser caching (12 December 2026)

### 30.1 Local font assets

- The bundle contains 123 WOFF2 assets across 71 Google-hosted font families, including regional script subsets and 41 native italic faces. All are self-hosted under `public/assets/fonts/`; system fonts remain native local fallbacks and are not duplicated. System fonts remain native local fallbacks and are not duplicated.
- `public/rich-content-fonts.css` is the authoritative `@font-face` catalogue. It references only same-origin `/assets/fonts/` URLs and must not reference `fonts.googleapis.com` or `fonts.gstatic.com`.
- The local asset manifest in `public/rich-content-fonts.js` must cover every web font in both 110-option selectors. It includes Latin subsets and the relevant Devanagari, Bengali and Gujarati script subsets where supplied.
- Variable WOFF2 files expose the supported weight range from the catalogue. The library includes 41 native italic WOFF2 faces where supplied; Bricolage Grotesque and Inconsolata retain browser-synthesized italics. Static families use their supplied regular face and browser-synthesize unavailable bold weights. Do not claim a true native weight or italic file exists unless the corresponding asset is present.
- Great Vibes remains the designated signature font. Preserve the font names, selector options, labels and rich-content serialization.

### 30.2 Studio loading and browser cache

- Blog Studio and Collection Studio load the complete local font-face stylesheet.
- `preloadAllLocalFonts()` fetches the local font assets in small batches using same-origin requests and `cache: "force-cache"`. It must not call Google Fonts or another third-party font host.
- The preload is non-blocking and must not delay authentication, editor initialization, D1/R2 operations or the first usable Studio screen.
- Browser HTTP caching is enabled by the Worker for `/assets/fonts/*` with `Cache-Control: public, max-age=31536000, immutable`. Font URLs use a version query (currently `v=1`); increment it whenever a font file is replaced.
- Keep font loading separate from editor selection/bookmark logic. Selecting a family must not trigger an external network request.

### 30.3 Published Blog and Collection pages

- `public/collection-entry.html` loads the same self-hosted font-face stylesheet.
- `src/published-page-renderer.js` emits local font preloads only for families actually used in the sanitized rich-content body. The CSS catalogue itself is shared with Studio.
- Published pages must not request Google Fonts CSS or font files. Browser caching and Worker cache headers apply equally to Studio and public pages.
- Preserve the existing `JA-RICH-1` serializer, sanitizer, publication lifecycle, D1/R2 storage and public article URLs.

### 30.4 Licences, regression protection and acceptance

- Font assets are sourced from the Fontsource `font-files` repository, which repackages Google Fonts. Preserve the included SIL Open Font License 1.1 text and the attribution notice; original font copyright holders retain their notices.
- `tests/rich-content-font-library.test.mjs` verifies all 110 selector choices, local coverage of all 71 web-font families, local CSS URLs, Studio preloading and immutable Worker cache headers.
- `tests/published-page-renderer.test.mjs` verifies used fonts are preloaded from local assets and no Google Fonts URLs are emitted.
- Mandatory browser acceptance: open both Studio modes, verify a sample of variable and static fonts, verify Devanagari/Bengali/Gujarati glyphs where applicable, and confirm bold/italic fallback works for static families. Save and reopen styled content.
- Verify in DevTools that font requests are same-origin, responses carry the immutable cache header, and a repeat visit uses the browser cache. No change to Cloudflare authentication, visitor tracking, scheduled triggers or publishing APIs is permitted.
---

## 31. Microsoft Word clipboard normalization (12 December 2026)

### 31.1 Root cause

- Both public/blog-studio.js and public/collections-studio.js previously parsed clipboard HTML into a temporary DIV and passed every child node to serializeRichNode().
- public/rich-content-core.js recursively serialized children of unsupported elements. For an unsupported style element this could turn CSS text, including Word @font-face, MsoNormal and mso-* declarations, into visible editor text.
- The serializer and sanitizer also retained ordinary inline font-family, font-size and colour styles. This allowed source-document typography to override the shared editor/reader typography contract.
- The issue is an editor ingestion defect. The shared typography stylesheet and self-hosted font catalogue do not, by themselves, normalize clipboard HTML.

### 31.2 Corrective implementation

- public/rich-content-paste.js introduces a shared DOM-based Office clipboard normalizer used by both Blog and Collection editors before rich serialization.
- It detects common Microsoft Office markers, removes global style/script/metadata blocks and comments with their contents, strips Office classes/namespaces and presentation styles, unwraps Office-only namespace elements, and preserves semantic paragraph, heading, list, table and inline emphasis structure.
- The normalizer is limited to Office-marked clipboard HTML. Non-Office HTML paste retains its existing formatting path.
- public/rich-content-core.js now explicitly discards metadata/executable elements rather than recursively serializing their text content. This is defence in depth for other editor ingestion paths.
- The shared core import cache version is incremented in both Studio controllers. No rich-content schema, D1/R2 record, publication, authorization, Worker routing, cache policy or research calculation contract is changed.

### 31.3 Regression protection and acceptance

- tests/rich-content-word-paste.test.mjs checks that both editors use the shared normalizer, Office metadata cleanup remains present, and the core serializer does not unwrap metadata/style contents.
- scripts/check-project.mjs includes the new regression test in the mandatory project check.
- Run node scripts/check-project.mjs and the complete CI workflow.
- Browser acceptance is still required: paste the supplied Word sample into Blog and Collection editors; verify no @font-face, MsoNormal, mso-* or page-layout text appears; verify paragraph breaks, bold/italic, headings, lists, tables, hyperlinks and Hindi/Sanskrit survive; save, reopen and publish a test record.
- This code change prevents new Office paste contamination. It does not rewrite existing D1 records or R2 generated pages. Existing published content requires a separately backed-up, dry-run-first migration using the canonical D1 record and normal publication lifecycle. Do not bulk-edit R2 HTML directly.


---

## 32. Non-blocking local draft recovery in Blog and Collection Studio (12 December 2026)

### 32.1 User-facing behaviour

- Local recovery must never run a native `confirm()` dialog during initial Studio rendering. Browser-native confirmation dialogs are modal and block the entire page until dismissed.
- Blog Studio waits until the authenticated workspace has been shown and the browser has painted it before attempting local recovery. Collection recovery remains lazy and runs only after the Collection tab has been selected, its queue has loaded and the workspace has had an opportunity to paint.
- A matching local draft is restored automatically. The bottom status toast reports either `Locally recovered blog draft restored.` / `Locally recovered collection draft restored.`, or the corresponding recovered changes for an existing record.
- If no matching local recovery record exists, show the non-blocking bottom toast `No local data recovered.`.
- Recovery feedback uses the existing fixed-bottom shared status component; no modal, overlay, blocking prompt or additional page-level loading state is introduced. Toast visibility is extended so the message can be read comfortably.

### 32.2 Explicit clearing and data safety

- The Blog and Collection Clear Form actions explicitly cancel pending autosave timers, remove their respective localStorage recovery keys and reset the editor. They no longer open a second native confirmation dialog.
- Recovery of edits to an existing record retains the original record ID and optimistic-concurrency timestamp checks. If the source record is missing or has changed, do not silently turn the recovery into a new record or overwrite the latest version; show the existing protective error.
- Draft recovery remains scoped to the signed-in account email. No D1/R2 data, publication lifecycle, authorization/session, Worker routing, or research calculations are changed.

### 32.3 Regression protection and acceptance

- `tests/cms-local-recovery-ux.test.mjs` verifies both recovery paths avoid modal confirmation, defer recovery until after a paint opportunity, show the no-data and recovered-data feedback, clear local recovery through Clear Form, and use the existing bottom-toast styling.
- `scripts/check-project.mjs` runs this regression test as part of the Node suite.
- Browser acceptance: open Blog Studio with no recovery record and verify the editor renders before the bottom toast; repeat with a valid saved draft and verify automatic restoration. Repeat both cases in the lazily loaded Collection Studio. Confirm Clear Form resets all fields and prevents the old draft from returning after reload.
- Existing local drafts are retained unless explicitly cleared or removed by the existing successful publication lifecycle. The recovery code does not modify published content.

## 33. HTTP If-Modified-Since validation for generated pages

- Generated Blog and Collection HTML supports both ETag (If-None-Match) and date-based (If-Modified-Since) conditional requests.
- If-None-Match takes precedence whenever present. A non-matching ETag must return the current representation even if If-Modified-Since would otherwise qualify for 304.
- If-Modified-Since is evaluated only when If-None-Match is absent, using the R2 object's actual uploaded timestamp exposed as Last-Modified. HTTP-date comparisons use one-second precision.
- Invalid or unavailable dates do not produce a 304 response; the current representation is returned.
- Regression coverage verifies IMS-only 304, older-date 200, and ETag precedence. Run the complete project checks and CI before merging.
- cachedPublicPage() bypasses the local-colo cache for both conditional headers so validation is performed against the current D1/R2 publication. This does not change cache TTLs, publication writes, or the local-colo scope of Cache API invalidation.

---

## 34. Universal full-page navigation loader (paused)

- The site-wide navigation overlay was removed at the owner's request. The shared `public/page-loader.css` and `public/page-loader.js` assets are no longer part of the active page experience.
- Preserve the pre-existing homepage authentication/initialization loader in `public/index.html`; it is separate from the paused site-wide navigation loader and remains unchanged in behaviour.
- Do not reintroduce a universal navigation overlay without a new explicit request and a fresh design review.

## 35. Blog and Collection listing pagination placement

- The primary pagination navigation is positioned immediately before the filter/search toolbar on both `public/blogs.html` and `public/collections.html`.
- A synchronized secondary presentation of the same pagination is positioned after the card grid, within the same `.content-panel`.
- Each listing has exactly one primary `#listingPagination` and one secondary `#listingPaginationBottom`. These are presentation containers, not separate controllers.
- Preserve one `currentPage` state, one page-size constant per listing, one pagination renderer and one shared page-change handler. The renderer writes identical summary, controls, active/disabled states and page numbers into both containers.
- Clicks at either location update the same page state, URL query state and browser history. Search/category changes and browser back/forward update both presentations together.
- The bottom navigation remains hidden whenever the top navigation is hidden, including when the filtered result set fits on one page or listing data is unavailable.
- Page size is ten items for both Blogs and Collections. The first visible item on each page retains the featured-card treatment.
- Do not create a second pagination controller, duplicate data loading, alter API calls, change cache behaviour or modify publication logic.
- Regression check: verify exactly one top and one bottom pagination container per listing; confirm both render identical markup/state and clicks at either location stay synchronized. Run the standard project checks and browser smoke tests.

---

## 36. Listing pagination placement — hero/content boundary

- On both Blog and Collection listings, the primary `#listingPagination` node is a direct child of `.content-panel`, immediately before `.explore`. It therefore sits below the unchanged hero/intro section and above the muted divider and filter/search toolbar.
- The synchronized `#listingPaginationBottom` node is a direct child of `.content-panel` immediately after `.explore`, below the card grid and empty/status content.
- Keep both pagination rows compact. The top row retains the summary-left/controls-right layout and muted bottom divider; the bottom row uses a restrained top divider and spacing. Neither belongs inside the intro title/subtitle area.
- Preserve the existing top placement, element ID and URL-state behaviour. The bottom presentation is an additional view of the same controller, not an independent pagination system.
- The `.explore` top margin remains as previously established; no card/grid dimensions, card content, image ratios or content spacing are changed by the dual-pagination feature.
- Regression check: exactly one top and one bottom pagination container per listing; top must precede `.explore`, bottom must follow it, and both must be direct children of `.content-panel`. Confirm toolbar and grid remain inside `.explore`; test page changes from both locations, search/filter state and browser history.



## 37. Blog and Collection Studio content limits (13 December 2026)

### 26.1 Scope and limit policy

The Blog Studio and Collection Studio content-field limits have been expanded using the rule max(500, previous_limit × 3). The shared rich-content maximum is now **300,000 visible characters**. This is a field-capacity change only; it does not change editor dimensions, typography, default text colour, authentication, ownership, publication, URL routing, SEO rendering, D1 schema, R2 object layout or generated-page architecture.

### 26.2 Blog Studio limits

| Field | Maximum characters |
|---|---:|
| Title | 540 |
| Slug | 500 |
| Category | 500 |
| Author | 500 |
| Short introduction / excerpt | 1,260 |
| Main article content | 300,000 |
| Image alt text | 720 |
| Image prompt / source notes | 6,000 |
| SEO title | 540 |
| Meta description | 960 |
| SEO keywords | 1,500 |
| Editorial review note (API) | 3,000 |

### 26.3 Collection Studio limits

| Field | Maximum characters |
|---|---:|
| Title | 540 |
| Slug | 500 |
| Author | 500 |
| Short introduction / summary | 1,260 |
| Main entry content | 300,000 |
| Image alt text | 720 |
| Image prompt / source notes | 6,000 |
| SEO title | 540 |
| Meta description | 960 |
| SEO keywords | 1,500 |
| Editorial review note (API) | 3,000 |

Structured Collection fields:

| Field | Maximum characters |
|---|---:|
| Source | 720 |
| Tradition | 540 |
| Sanskrit | 36,000 |
| Transliteration | 18,000 |
| Translation | 18,000 |
| Word meaning | 30,000 |
| Characters | 6,000 |
| Lesson / subject / key idea | 12,000 |
| Scripture | 720 |
| Chapter | 500 |
| Verse / passage | 500 |
| Image prompt | 6,000 |

### 26.4 Implementation and safety boundaries

- public/rich-content-spec.js is the shared source of truth for the 300,000-character main-content maximum.
- Browser field maxlength values, Blog/Collection client-side validation, Worker field bounds and Collection structured-data bounds must remain aligned with the tables above.
- Both Blog API write paths and both Collection API write paths reject over-limit main content before sanitisation. Do not rely on client-side validation or truncation for this invariant.
- Rich HTML is measured by visible text, not markup bytes. The sanitizer transport-size guard remains separate from the visible-character maximum.
- Plain text exceeding the sanitizer maximum is rejected rather than silently truncated.
- Existing D1 rows, revision history, slug values and published URLs are not migrated or rewritten by this change.
- Do not increase the 500-character technical media URL/crop-position bounds: these are storage/transport fields, not editorial text fields.
- The six short metadata textareas retain their fixed initial dimensions and internal scrolling. A higher maximum must not add auto-expansion or resize handles.
- Blog Studio and lazy-loaded Collection Studio module cache versions are bumped so browsers do not retain stale field limits.

### 26.5 Required verification

- [ ] node scripts/check-project.mjs passes.
- [ ] Rich-content tests accept exactly 300,000 visible characters and reject 300,001.
- [ ] Blog and Collection create/update API tests reject oversized bodies before sanitisation.
- [ ] All frontend text fields have the matching maximums in the tables above.
- [ ] Hindi, Sanskrit, transliteration, formatted HTML, tables, footnotes and Word-pasted content survive sanitisation within the limit.
- [ ] Revision save/restore, autosave/recovery, edit/reopen and publication lifecycle remain intact.
- [ ] Existing published URLs and records remain unchanged.
- [ ] Run the existing CMS Worker, publication, rich-content, and browser smoke tests.
- [ ] Verify the deployed Worker and live Blog/Collection Studio in a browser; a Git commit alone is not deployment confirmation.

---

---

## 38. Shared rich-editor Quote toggle and non-breaking-space insertion (15 December 2026)

### 38.1 Shared implementation

- `public/rich-content-actions.js` is the shared implementation used by Blog Studio and the lazily loaded Collection Studio.
- The Quote toolbar action is intercepted by the shared editor enhancement and uses `toggleRichEditorQuote()`. The first activation wraps the selected paragraph/block in a `blockquote`; activating it again unwraps the quote instead of nesting another blockquote.
- Empty-editor selection is handled by creating an empty quote paragraph and keeping the caret inside it.
- Quote/unquote operations use selection bookmarks so toolbar focus does not discard the editor range. Preserve text and inline markup while wrapping/unwrapping.
- The NBSP toolbar control inserts U+00A0 (`\u00A0`) at the current selection. The shared form-level `installNonBreakingSpaceShortcut()` handles `Ctrl + Shift + Space` (and the platform Meta modifier) for applicable text inputs, textareas and contenteditable editors.
- The shortcut intentionally ignores disabled/read-only controls and non-text input types. It dispatches the normal bubbling `input` event so existing editor synchronization, character counts and local draft recovery can react.
- The shared NBSP toolbar control is part of the rich editor. The form-level shortcut is installed by both controllers on their respective forms, so it also works in applicable metadata fields such as Author.

### 38.2 Keyboard and editor behaviour contract

| User action | Required behaviour |
|---|---|
| Enter in either rich editor | Insert a new paragraph (`insertParagraph`) |
| Shift + Enter in either rich editor | Insert a line break (`insertLineBreak`) |
| First Quote activation | Wrap the selected block in a blockquote |
| Second Quote activation | Unwrap the selected block; do not retain an empty quote wrapper |
| Ctrl + Shift + Space in an applicable text field | Insert one U+00A0 at the caret/replacement selection |
| NBSP toolbar activation | Insert one U+00A0 at the rich-editor selection |

Do not change the Enter/Shift+Enter distinction, Quote toggle semantics, NBSP code point, supported field types, selection restoration or input-event propagation as an incidental toolbar redesign.

### 38.3 Regression coverage and acceptance

- `tests/browser-smoke.test.mjs` contains browser coverage for the shared Quote/Unquote action, including empty-editor insertion, and NBSP insertion/shortcut behaviour in form fields and the rich-editor toolbar.
- `tests/rich-content-selection-regression.test.mjs` protects selection-sensitive rich-editor operations and shared action-module expectations.
- `scripts/check-project.mjs` includes the rich-content selection regression test in the mandatory Node suite and enforces shared module/source invariants.
- The source-check GitHub Actions workflow runs `node scripts/check-project.mjs` and `node --test tests/browser-smoke.test.mjs`. The exact audited main commit passed that workflow; this is not a substitute for manual production browser acceptance.
- Manual acceptance must test both Blog and Collection: quote a selected paragraph, unquote it, quote an empty editor, verify Enter and Shift+Enter, insert NBSP in Author and other text fields, insert NBSP within rich text, then save/reopen and verify the character remains U+00A0.
- Do not duplicate Quote/NBSP implementation in either Studio controller. Changes belong in the shared action module unless a separately justified field-specific behaviour is required.
- This feature does not change the rich-content storage schema, server sanitization contract, D1/R2 publication lifecycle, authentication/session rules, Worker routing, research calculations or published-page template version.


---

## 39. Visitor Analytics record exploration (17 December 2026)

### 39.1 Record table and pagination

- `public/admin-visitors.html` renders 250 visitor records per page. The table viewport is capped at `75vh` and scrolls internally, with a sticky header and horizontal overflow for the complete event schema.
- Previous/Next controls remain outside the scroll container and operate on the same 250-row page size. Filters and view changes reset the offset to zero.
- The existing dashboard cards, traffic classification, public-page charts, landing/exit analysis, date-period controls, CSV export, and visual theme remain intact.

### 39.2 Geography filters

- Country and City filters are available above the visitor records. City choices are scoped to the selected country; changing country clears the selected city.
- `/api/admin/visitor-filter-options` returns distinct country and city values, respects the selected date period, and uses `Unknown` for missing geolocation.
- Record queries combine country, city, date range, IP substring, and traffic classification filters using parameterized SQL. Geography controls apply to the record table and do not silently change the dashboard's aggregate charts.

### 39.3 Event ordering and unique visitor views

- Newest first is the default event order; Oldest first sorts by timestamp and event ID for deterministic ties.
- Unique visitors returns one representative row per browser visitor cookie, using the latest event for that visitor. It additionally exposes total event count, first seen, and last seen.
- Most active visitors uses the same unique visitor grouping and orders by event count, then last-seen time. This is browser-cookie identity, not verified human identity.
- View and sort inputs are allowlisted server-side. The API bounds page size at 250 and continues to use SQL pagination; it does not fetch the full event table into the browser.

### 39.4 Traffic classification and identity boundaries

- `src/visitor-analytics.js` classifies page events into the existing `public`, `internal`, `automated` and `excluded` categories. Preserve this four-value schema so existing D1 records, filters, charts and CSV consumers remain compatible.
- Classification order is intentional: workspace/analytics paths and authenticated `ja_session` cookies are internal; static assets/API paths are excluded; recognised search-crawler User-Agents, known automation services, generic bot User-Agents and scanner probes are automated; remaining browser-like requests are `public` with reason `browser_navigation_unverified`.
- Known automation patterns include favicon hash services, social/link-preview fetchers, common uptime/monitoring clients, headless browser frameworks, scraping libraries and common search crawlers. Keep this list bounded and test each newly added family to avoid false positives.
- Explicit Cloudflare AI Search crawler identifiers (`Cloudflare-AI-Search` and the legacy `Cloudflare-AutoRAG`) are classified as automated by User-Agent. The named `business-page-check` and `JobPostReader` clients are also recognised as automated services. This is a bounded User-Agent rule, not IP verification; do not generalise it to all Cloudflare, Google Cloud, Tencent or other provider traffic. Historical reporting applies the same patterns through the query-time override and legacy fallback without rewriting raw `visitor_events` rows. Cloudflare AI Search records display the reason `cloudflare_ai_search_crawler`.
- Search crawler classification based on User-Agent is **not IP verification**. Do not describe it as verified Googlebot/Bingbot. User-Agent strings can be spoofed. ASN 15169 or another cloud/provider ASN alone must never cause a request to be classified as automated; ordinary people can browse through those networks. Authoritative crawler verification requires a separate, maintained IP-range or reverse/forward DNS verification design and must not add an unbounded network lookup to the request path.
- `public` means browser-like and unverified, not a confirmed human. `ja_vid` is a persistent browser cookie, not a person or device identity. Cookie deletion/blocking, shared devices and spoofed User-Agents limit unique-human claims.
- The legacy SQL fallback (`LEGACY_TYPE`) must mirror current category precedence and broad User-Agent/path families for rows without a classification record. It cannot recreate detailed historical reason codes; retain the explicit legacy reason label in the record API.
- Do not rewrite historical event rows, change the four-category CHECK constraint, alter the 365-day `ja_vid` lifetime, change 90-day retention, or change event capture/route/session contracts as part of classification improvements.

### 39.5 Regression coverage and operational boundaries

- `tests/visitor-analytics.test.mjs` covers classification precedence (internal, authenticated, excluded, search-crawler candidate, Cloudflare AI Search and named page-check User-Agents, known automated service, generic browser-like and scanner paths), plus historical query-time overrides, date-aware geography filters, combined record filters, 250-row defaults, deterministic oldest ordering, and unique/most-active visitor aggregation.
- `scripts/check-project.mjs` enforces the UI/API source invariants and includes the analytics regression suite in the standard project check.
- Existing Cloudflare session authorization, authorised-editor checks, cookie lifetime, D1 retention, data collection schema, event capture, and CSV export remain unchanged.
- Run `node scripts/check-project.mjs` and the repository CI workflow before deployment. A successful source commit does not itself confirm production deployment.


## 40. Blog and Collection listing phone layout (17 December 2026)

- The shared `public/content-listing.css` owns the responsive card grid for both `public/blogs.html` and `public/collections.html`.
- At viewport widths up to and including 560px, the listing grid must render exactly one full-width card per row. The phone rule is deliberately placed after the editorial card/grid declarations so the later three-column base rule cannot override it.
- Above 560px, preserve the existing grid behaviour exactly; this patch does not redesign or alter tablet/desktop column counts. Do not change the desktop/tablet card design, featured-card treatment, banner aspect ratio, typography, card metadata, pagination, search, filters, URL state, API calls, CMS, Worker, D1/R2 or publication lifecycle.
- The featured card remains full-width on every breakpoint. Existing image sizing and crop behaviour remain unchanged.
- Regression coverage in `tests/browser-smoke.test.mjs` checks Blogs and Collections at 375px, 390px, 430px and 560px, verifies one column/full-width cards/no horizontal document overflow, and confirms the existing three-column grid remains unchanged at 561px.
- Run `node scripts/check-project.mjs` and `node --test tests/browser-smoke.test.mjs`, then the repository CI workflow. Production deployment and live-device verification are separate from a successful source commit.

---

## Rich editor reversibility contract (18 December 2026)

The shared Blog/Collection editor action module owns contextual editing operations for inserted rich-content structures. Both Studio controllers must load the same versioned module; do not duplicate these operations in blog-studio.js or collections-studio.js.

### Behavioural contract

- Hyperlinks: edit the destination URL or unlink while preserving linked text and inline descendants. The edit action accepts validated HTTP/HTTPS destinations.
- Inline images: edit ALT text and caption, replace the image through the existing optimized upload endpoint, or remove the image. When removing a figure with a caption, retain the caption as a paragraph.
- Callouts and structured blocks: edit metadata/heading or unwrap the wrapper while retaining child content.
- Collapsible sections: edit the summary or unwrap the details element while retaining the summary as text and preserving its body.
- Code blocks: unwrap the PRE/CODE wrapper while retaining code text.
- Footnotes: remove a selected footnote together with its paired reference and renumber the remaining entries.
- Horizontal dividers: remove the selected divider and leave an editable paragraph.
- Tables: provide an explicit whole-table deletion action with confirmation; ordinary structural controls continue to use the existing logical table-grid implementation.

### Implementation boundaries

- public/rich-content-actions.js is the single implementation point for these contextual actions.
- public/blog-studio.js and public/collections-studio.js only initialize the shared module and must keep their cache-busting query versions synchronized.
- Keep the existing editor selection bookmark, undo/redo, input synchronization, serialization, paste normalization and sanitizer contracts intact.
- Context actions are shown only when the current selection/click target is compatible with the operation. Toolbar buttons must not steal the active editor selection.
- Removing formatting must preserve content by unwrapping the structural element; destructive deletion is a separately labelled action and requires confirmation where the whole table is removed.
- No Worker, D1, R2, authentication, publication, URL-routing or generated-page contract is changed by this editor-only feature.

### Regression verification

Run the focused source and rich-content tests:

```sh
node --test tests/rich-content-selection-regression.test.mjs tests/rich-content.test.mjs tests/rich-content-table-grid.test.mjs tests/rich-content-typography.test.mjs tests/rich-content-word-paste.test.mjs
```

Then run the repository's normal source checks and browser smoke test as described in the CI section. Browser verification must cover both Studio modes: select/edit/unlink a hyperlink; edit/replace/remove an inline image; unwrap a callout, collapsible section and code block; remove a footnote/divider; delete a table only after confirmation; save, reopen and verify serialized content remains intact.

This contract records the intended behaviour and test requirements. It is not a claim that a production deployment or live browser smoke test has completed.


## 41. Modern responsive rich-editor toolbar (18 December 2026)

- The shared public/cms-studio-toolbar.css controls the Blog Studio and Collection Studio toolbar appearance. Both modes must continue to use the same HTML toolbar, shared public/rich-content-actions.js enhancement and stylesheet.
- The toolbar is one continuous flex row with flex-wrap: wrap. It must wrap naturally to as many lines as the available width requires. Do not create fixed row counts, separate large toolbar rows, horizontal scrolling, or one full-width row per functional group.
- Keep the existing command order and functional grouping. The shared arrangeToolbar() function inserts subtle, non-interactive separators between semantic groups; separators are ordinary flex items and may naturally wrap with the controls. Do not force a group onto a dedicated row.
- Standard icon buttons use a consistent 36px desktop target and 34px compact/mobile target. SVG glyphs use a consistent 20px desktop / 19px mobile size, outline treatment and inherited currentColor.
- Dropdowns, font controls and colour controls share the same restrained rounded surface, height, border and focus treatment. Preserve their native inputs, labels, option values and event handlers.
- Hover, active/pressed, keyboard-focus, disabled and reduced-motion states must remain distinguishable and accessible. Do not remove aria-label, title, keyboard shortcuts or toolbar semantics.
- The word/character count remains outside the wrapping toolbar controls and must not become a flex item among formatting buttons.
- Cache-bust the shared stylesheet in public/blog-studio.html (v7) and the shared action module in both Studio controllers (v20). Keep scripts/check-project.mjs and regression tests synchronized whenever either version changes.
- Do not alter the editor command implementation, selection bookmarks, undo/redo, content serialization, sanitization, upload flow, CMS APIs, authentication, publication pipeline, D1/R2 or generated pages for a visual-only toolbar change.

### Verification

- [ ] node scripts/check-project.mjs passes, including shared toolbar markup parity and the 36px/20px sizing and wrap invariants.
- [ ] node --test tests/browser-smoke.test.mjs passes.
- [ ] Browser-check both Blog Studio and Collection Studio at desktop, tablet and narrow phone widths. Confirm the toolbar forms one continuous flow and wraps to additional lines without horizontal scrolling or clipping.
- [ ] Confirm every command still fires, dropdowns and colour popovers remain usable, focus indicators are visible, and the word/character counter remains below/outside the toolbar.
- [ ] A source commit or CI pass is not proof of production deployment; verify the deployed Worker/static asset and live editor separately.


## 42. Pastel semantic toolbar accents (18 December 2026)

- The shared editor toolbar uses a restrained pastel palette to distinguish functional groups without assigning a different arbitrary colour to every individual button.
- Semantic group colours: typography blue/lavender, inline formatting rose, paragraph/list mint, insertion peach, advanced tools aqua, table tools lavender, and history/utilities neutral slate.
- Group identity is applied by the shared arrangeToolbar() function through CSS classes on existing controls. Do not wrap controls in new DOM containers: the toolbar must remain a single naturally wrapping flex flow.
- Keep icon strokes legible and consistent. Icons inherit the group's dark foreground colour; pastel fills and borders remain subtle. Hover/active states increase contrast slightly while keyboard focus remains independently visible.
- Preserve all control labels, title/aria-label attributes, keyboard shortcuts, native select behaviour, colour popovers, selection bookmarks and event handlers.
- Shared action module cache version is v21 in both Studio controllers. Shared toolbar stylesheet version is v8 in Blog Studio HTML. Update scripts/check-project.mjs and tests/rich-content-selection-regression.test.mjs whenever these versions change.
- No editor command, content schema, sanitizer, upload, auth/session, CMS API, publication, D1/R2 or generated-page behaviour may change for this visual enhancement.

### Verification

- [ ] node scripts/check-project.mjs passes, including shared asset versions, continuous wrapping, control sizing and pastel semantic group assertions.
- [ ] node --test tests/browser-smoke.test.mjs passes.
- [ ] Browser-check Blog Studio and Collection Studio at desktop, tablet and phone widths; ensure all semantic accents remain visible and readable in both light theme and hover/active states.
- [ ] Confirm dropdowns, text/highlight colour palettes, font controls and all existing toolbar commands remain fully functional.
- [ ] Confirm no horizontal toolbar scrolling, clipped controls or fixed row count.


## 43. Context-aware formatting toolbar state (18 December 2026)

- The shared public/rich-content-actions.js module owns toolbar state synchronisation for both Blog Studio and Collection Studio. Do not duplicate the logic in either page controller.
- The toolbar reflects the live DOM formatting at the active caret or selected text range. Use Selection/Range inspection and computed styles from the actual content nodes; do not use document.execCommand queryCommandState/queryCommandValue as the state source.
- Synchronise inline emphasis (bold, italic, underline, superscript, subscript), paragraph alignment, list type, quote/link context, paragraph style, font family, font size, line spacing, and text/highlight colour where the relevant control exists.
- For a collapsed caret, reflect the formatting inherited at the caret position. For a non-collapsed selection, inspect all intersecting text nodes and relevant paragraph blocks.
- Uniform formatting uses aria-pressed true/false and a visible active treatment. Mixed selections use aria-pressed="mixed", a visible indeterminate treatment, and a clear mixed indication on applicable select/colour controls. Never report a single uniform state when the selected range contains different values.
- Refresh after selectionchange, keyup, mouseup, input, focus and toolbar control changes. Preserve the editor selection when toolbar controls receive focus; do not collapse or replace the user's range just to update visual state.
- Clear synchronised active/mixed indicators when the selection leaves the editor so the toolbar cannot retain stale formatting state. Do not clear native control values that are still meaningful user defaults.
- Do not alter editor content, selection bookmarks, undo/redo history, sanitisation, serialisation, uploads, CMS APIs, authentication, publication pipeline, D1/R2 or generated pages during state refresh.
- Shared action module cache version is v22 in both Studio controllers; shared toolbar stylesheet version is v9 in Blog Studio HTML. Keep scripts/check-project.mjs and regression tests in sync with asset versions.

### Verification

- [ ] node scripts/check-project.mjs passes, including JavaScript syntax and the Node regression suite.
- [ ] node --test tests/browser-smoke.test.mjs passes.
- [ ] Browser-test both Blog Studio and Collection Studio: caret inside bold/italic/underline/superscript/subscript text; caret inside headings, lists, quotes and links; alignment and line spacing; font family, exact font size, text colour and highlight.
- [ ] Select ranges with uniform and mixed formatting. Confirm mixed state is shown only for mixed values and selection changes update immediately.
- [ ] Move the caret out of the editor and confirm stale active/mixed indicators clear. Re-enter and confirm the correct state returns.
- [ ] Verify toolbar clicks, native dropdowns, colour popovers, keyboard shortcuts, undo/redo and selection bookmarks still work.
- [ ] Verify at desktop, tablet and phone widths; no clipping or horizontal scrolling.
- [ ] CI/browser checks are not proof of production deployment; verify the deployed Worker/static asset and live Studio pages separately.


## 45. Rich-text word and character counters (18 December 2026)

- Blog Studio and Collection Studio counters must measure the readable text rendered by their contenteditable editor, never the serialized JA-RICH-1 HTML stored in the hidden form field.
- Use the shared readableRichTextMetrics(root) helper from rich-content-core.js. It reads innerText (with textContent fallback), normalizes CRLF/CR to LF, removes zero-width formatting artifacts, counts words by Unicode whitespace, and counts Unicode code points with Array.from.
- Formatting markup, tag names, CSS declarations, attributes, editor selection bookmarks and other non-readable metadata must not inflate word or character counts. Actual visible spaces, punctuation, line breaks and emoji remain part of the readable character count.
- Both Studio counters and the 300,000-character content-field validation must use the same metrics helper, so the displayed count and enforced limit cannot disagree because of HTML serialization.
- Keep the serialized rich HTML unchanged for saving, recovery, preview and publication. This is a counting/validation correction only; do not strip or flatten formatting from the stored content.
- Both Studio controllers import the same versioned rich-content core module (rich-content-core.js?v=6).

### Verification

- [ ] node scripts/check-project.mjs passes.
- [ ] node --test tests/rich-content-selection-regression.test.mjs passes.
- [ ] Typing plain text updates words and characters correctly.
- [ ] Applying/removing bold, italic, underline, font size, font family, colour, highlight, alignment, lists, tables and links does not change the count.
- [ ] Unicode text, emoji, punctuation, NBSP and multiple paragraphs count as readable text; formatting tags and style attributes never count.
- [ ] The 300,000-character limit uses the same Unicode code-point metric shown by the counter in both studios.
- [ ] Saving and reopening retains the original rich formatting; only the counter source changes.


## 46. Shared rich-editor font scaling (18 December 2026)

- Blog Studio and Collection Studio must use one shared live-range font-size implementation for both stepper controls and the custom-size selector.
- Capture selected text nodes and their offsets before mutation. Split only at selection boundaries; preserve all surrounding text, block structure, semantic wrappers, links, colour, font family and other inline properties.
- When a selected text node is the sole child of an existing span with an inline font size, update that span's font-size property in place. Preserve other attributes and inline styles. Do not repeatedly nest dedicated font-size spans.
- Apply the same implementation to custom font sizes and increase/decrease controls. Selected text scales from its computed current size; repeated increase/decrease operations should return to the original size within rounding tolerance.
- Convert intersecting legacy inline pixel line-height values to their equivalent unitless ratio before selected-text resizing. Include the editor root when it has an inline pixel line-height. For whole-editor resizing, normalize all inline pixel line-height declarations in the editor. Preserve the original ratio and CSS priority; do not clamp the ratio or overwrite unrelated line-height declarations.
- Whole-editor font-size changes must also scale H1/H2/H3. Editor heading sizes therefore use em ratios matching the existing 29/24/20px baseline; public reader heading sizes remain unchanged.
- Whole-editor resizing must also scale existing inline absolute font sizes (px/pt/pc/in/cm/mm/q) by the same effective factor, while relative inline sizes continue inheriting from the editor base. This prevents previously resized text spans from remaining visually unchanged when the overall editor size changes.
- Keep line-height unitless and proportional. Do not set fixed pixel leading on every newly wrapped text span.
- Remove the obsolete clone-and-replace custom font-size implementation once the shared live-range helper is in use. Do not remove shared selection replacement helpers used by other editor operations.
- Preserve selection, undo/redo, count synchronization, save/reopen, sanitizer, preview, publication, authentication and D1/R2 contracts.
- Shared action module cache version is v23 in both Studio controllers; shared typography stylesheet cache version is v2 in Blog Studio HTML. Update any actual Collection Studio host page only if it loads that stylesheet; do not invent a second stylesheet import or change reader typography.

### Verification

- [ ] node scripts/check-project.mjs passes.
- [ ] node --test tests/rich-content-selection-regression.test.mjs passes.
- [ ] In both studios, select a word inside a paragraph and repeat increase/decrease cycles; text and line box return to baseline without accumulating nested size spans.
- [ ] Repeat for partial text within a styled span, bold/italic/underlined text, links, mixed-size selections and multi-paragraph selections.
- [ ] Use the custom size selector on a partial selection; surrounding text and inline styles remain unchanged.
- [ ] Use Ctrl+A or select all content and resize; paragraphs, H1/H2/H3, lists, quotes and tables scale consistently.
- [ ] Verify inline fixed-pixel line-height is converted without a visual jump; unitless line-height and custom spacing ratios remain unchanged.
- [ ] Save, reopen, preview and publish a test draft; verify serialized rich HTML and published rendering remain valid.
- [ ] Browser-check both studios at desktop and mobile widths. Do not merge or deploy based on source assertions alone.


## 47. Shared rich-editor placeholder contrast (18 December 2026)

- The empty-state data-placeholder hint in Blog Studio and the lazily loaded Collection Studio must use muted grey (#9298a3, opacity .88), not the editor's entered-text colour.
- Keep .rich-editor entered text black. Do not apply placeholder styling to actual content, toolbar controls, helper text, or published reader content.
- Bump the shared editor stylesheet query version in the Blog Studio workspace host when changing this shared CSS. Collection Studio reuses the same editor surface and stylesheet; do not add a duplicate stylesheet import.
- Regression coverage must assert both the muted empty-state hint and black entered text.


## 48. Shared rich-editor permanent clear action (18 December 2026)

- Blog Studio and Collection Studio share one red cross toolbar action labelled "Clear editor permanently". Keep it in the shared toolbar arrangement; do not duplicate it in the Studio controllers.
- Always require explicit confirmation before clearing. The confirmation must state that all editor content and formatting will be permanently removed and cannot be undone. Cancelling must leave editor DOM, root typography, selection and history unchanged.
- On confirmation, remove all editor descendants and root inline typography/language formatting, reset whitespace visualization and font-family controls, synchronize the serialized hidden body, readable word/character counters, SEO state and local recovery through the existing input/change callbacks.
- Clear the editor's custom undo and redo stacks by resetting its history baseline after the DOM is empty. Ctrl+Z, Ctrl+Y and toolbar Undo/Redo must not restore pre-clear content. Do not add a recoverable history snapshot for this destructive action.
- Do not clear other form fields, images, record identity, revision history, SEO metadata or publication state.
- Style the action distinctly as destructive red. Keep the existing wrapping toolbar layout; do not add a new fixed row or alter unrelated control styling.
- Update the shared toolbar stylesheet cache version in Blog Studio and its source invariant in scripts/check-project.mjs.

### Verification
- [ ] node scripts/check-project.mjs passes.
- [ ] node --test tests/rich-content-selection-regression.test.mjs passes.
- [ ] Browser-test both Blog and Collection editor configurations.
- [ ] Dismiss confirmation and verify no DOM, formatting or history changes.
- [ ] Accept confirmation and verify content, semantic formatting, inline styles, root typography and language are cleared.
- [ ] Verify serialized body, readable counters, SEO state and local recovery reflect the empty editor.
- [ ] Verify Ctrl+Z, Ctrl+Y and toolbar Undo do not restore cleared content.
- [ ] Verify title, author, images, SEO fields, record identity and publication state remain untouched.

- The destructive toolbar control uses a bold multiplication-cross glyph (✖), with a compact rounded red-tinted surface, stronger weight, hover and pressed feedback; keep its accessible label/title unchanged.


## 49. Consolidated website architecture reference (19 December 2026)

This section consolidates the website's current architecture into a practical reference. It supplements the detailed route, data, authentication, CMS and deployment contracts above; it does not replace them.

### 49.1 Runtime and delivery layers

| Layer | Current responsibility | Source of truth |
|---|---|---|
| Browser / frontend | Renders public pages, research workspace, CMS Studio and visitor dashboard; calls same-origin APIs | `public/` |
| Cloudflare edge | TLS, edge delivery and cache behaviour | Cloudflare zone and Worker configuration |
| Static Assets | Serves files from `public/` for configured bypass/exclusion paths | `wrangler.jsonc`, static asset routing tests |
| Cloudflare Worker | Application routing, session enforcement, APIs, public dynamic pages, media and scheduled maintenance | `src/worker.js` and imported Worker modules |
| D1 | Application sessions, visitor events, CMS records, revisions, audit and publication/migration queues | `VISITOR_DB`, SQL migrations and runtime schema helpers |
| R2 | Editorial media and generated Blog/Collection HTML | `BLOG_MEDIA`, `src/published-pages.js` |
| External identity/allowlist dependencies | Initial sign-in identity verification and authorization allowlist checks during session establishment/revalidation | Authentication implementation and configured external services |

The browser-facing application uses same-origin Worker APIs. The Worker is the application boundary; the browser must not directly access D1 or R2. Static Assets and Worker-routed R2 media are distinct origins within the same site and must retain their explicit routing split.

### 49.2 Frontend entry-point map

| Entry point | Purpose | Protection / data path |
|---|---|---|
| `/` and `index.html` | Welcome and sign-in gateway | Worker gateway and session flow |
| `24641.html` | Main research workspace | Protected by the Worker session gate |
| `blog-studio.html` | Shared Blog and Collection authoring shell | Protected CMS session and role/ownership checks |
| `admin-visitors.html` | Visitor analytics administration | Protected admin route |
| `blogs.html` | Public Blog listing | Public API/listing cache |
| `collections.html` | Public Collection listing | Public API/listing cache |
| `/blogs/<slug>.html` | Published Blog reader | Worker, D1 publication validation and R2 generated page |
| `collection-entry.html` / collection route | Published Collection reader | Worker, D1 publication validation and R2 generated page |
| `about.html`, `contact.html`, `disclaimer.html`, `privacy.html`, `terms.html` | Public information and policy pages | Static public pages |
| `public/blogs/*.html` | Legacy static Blog content/fallback | Retained migration compatibility; not the current CMS publication source |

### 49.3 Worker module responsibilities

- `src/worker.js`: central request dispatcher, session boundary, protected routes, API dispatch, media handling and scheduled task orchestration.
- `src/collections.js`: Collection-specific schema, API, revision and public page handling.
- `src/published-pages.js`: generated-page storage, metadata/version checks, cache and retry queue.
- `src/published-page-renderer.js`: shared Blog/Collection HTML rendering.
- `src/rich-content.js`: server-side rich-content validation/sanitisation/rendering.
- `src/visitor-analytics.js`: visitor analytics operations.
- `src/legacy-blog-migration.js`: controlled legacy Blog import/migration.

The Worker currently concentrates several domains in one entry module. This is a coupling/maintenance consideration, not by itself evidence of a runtime defect. Do not split or refactor it without route-level regression coverage and a narrowly defined migration plan.

### 49.4 Data ownership and lifecycle

- D1 is authoritative for current CMS record state and `updated_at`.
- R2 stores media and generated output; an R2 object must not be accepted as current merely because its key exists.
- Publication output must be version-checked against the authoritative D1 record. Retry jobs must remain bound to the exact record version.
- Public HTML cache freshness is bounded by the configured cache policy; local cache invalidation is not a global cross-colo purge.
- Session tokens are stored as hashes in D1; the Cloudflare `ja_session` is the application-session authority.
- Visitor analytics, CMS and session data currently share the `VISITOR_DB` D1 binding. A future database split would be an architecture migration, not a harmless rename.

### 49.5 Binding and scheduled-task register

The checked-in Worker configuration declares:
- `ASSETS`: static asset binding for `./public`.
- `VISITOR_DB`: D1 binding for `jupiter-astro-visitors`.
- `BLOG_MEDIA`: R2 binding for `jupiterastro-blog-media`.
- Cron `*/15 * * * *`: publication retry processing.
- Cron `0 2 * * *`: daily maintenance path.

This is a source-configuration inventory. It does not independently prove that production has matching bindings, bucket/database contents, secrets, routes or deployed Worker version. Verify those in the Cloudflare environment before operational changes.

### 49.6 Architecture change-control

Before changing a frontend entry point, route, binding, data family, generated-page path, cache key, scheduled task or external dependency:
1. Trace the complete caller-to-handler-to-data path.
2. Identify the affected public and protected routes.
3. Check static asset exclusions and Worker route ordering.
4. Check D1 schema helpers as well as SQL migrations.
5. Check R2 object keys, metadata, publication retry and cache behaviour.
6. Add or update route, lifecycle and browser regression tests.
7. Verify CI, then verify the deployed Worker and live route separately.

---

## 50. Website design system and page presentation reference (19 December 2026)

This section records the design actually represented by the current shared styles and page-level styles. It is a source-derived reference, not a proposal to redesign the site. Where page-specific styles differ from the shared tokens, preserve the existing page contract until a deliberate visual-unification task is approved.

### 50.1 Global appearance

- Default appearance is Light only. Do not add dark mode, automatic OS theme switching or a theme selector.
- The public-site foundation uses a full-viewport photographic backdrop at `/welcome-background.webp`, with a translucent warm overlay.
- Public surfaces use warm cream/ivory translucent panels, subtle white borders, restrained shadows and backdrop blur. Avoid replacing these with opaque generic cards without a visual requirement.
- The research workspace is a separate, scoped interface with its own neutral white/slate surfaces and orange accent tokens. Do not force the public site's warm glass palette onto research components.
- Shared page styles must remain scoped so a change to public pages does not reset or restyle the research workspace.

### 50.2 Public-site design tokens

Canonical public-site tokens are defined in `public/site-tokens.css`:

| Token | Current value / meaning |
|---|---|
| `--ja-ink` | `#34271e`, primary warm text |
| `--ja-ink-strong` | `#43240f`, stronger heading text |
| `--ja-muted` | `#78685a`, secondary text |
| `--ja-accent` | `#bd702e`, primary warm accent |
| `--ja-accent-dark` | `#8b4a19`, darker accent/hover |
| `--ja-gold` | `#b77722`, secondary gold |
| `--ja-paper` | `#fffaf4`, warm paper |
| `--ja-glass` | `rgba(255,250,243,.76)`, glass surface |
| `--ja-font-sans` | Inter with system sans-serif fallbacks |
| `--ja-font-serif` | Georgia / Times New Roman fallback |
| `--ja-font-brand` | Cormorant Garamond with Georgia fallback |
| `--ja-radius-sm/md/lg` | 9px / 16px / 22px |
| `--ja-glass-blur` | 18px blur with 135% saturation |
| `--ja-shadow-soft/panel` | Low-contrast warm shadows |

Do not silently change token values or introduce duplicate global token definitions. Check whether the component uses the public-site token family or the research token family before editing.

### 50.3 Research workspace design tokens

The research interface uses `public/research/css/design-tokens.css` and scoped foundations:

- Canvas: `#F8FAFC`; surface: `#FFFFFF`; muted surface: `#F1F5F9`.
- Text: `#0F172A`; muted text: `#64748B`; border: `#E2E8F0`.
- Accent: `#EA580C`; hover accent: `#C2410C`.
- Status colours: green success, amber warning, red danger and blue information.
- UI and reading typography: Inter; data typography: IBM Plex Mono.
- Spacing scale: 4, 8, 12, 16, 20, 24 and 32px.
- Radius scale: 6, 9, 12 and 16px, plus pill.
- Control heights: 30, 36 and 42px.
- Focus uses a visible orange outline/ring; reduced-motion preferences must be respected.

Legacy aliases in this file are compatibility bridges for existing research components. Do not remove them without tracing all consumers.

### 50.4 Shared public components and CSS ownership

| Concern | Primary stylesheet / source |
|---|---|
| Public-site design tokens | `public/site-tokens.css` |
| Public backdrop, global foundation and base focus behaviour | `public/site-base.css` |
| Sticky glass header and brand lockup | `public/header.css` |
| Full-width glass footer | `public/footer.css` |
| Blog/Collection listing layout and cards | `public/content-listing.css` |
| Blog reader article typography | `public/blogs/article.css` |
| Reader engagement actions/comments | `public/reader-engagement.css` |
| Collection-only content presentation | `public/collection-content.css` |
| CMS layout and page-level Studio geometry | `public/cms-studio-layout.css` |
| Shared Blog/Collection Studio layout, form/media primitives and queue drawer | `public/cms-studio-shared.css` |
| Shared editor toolbar appearance | `public/cms-studio-toolbar.css` |
| Rich editor content surface and typography | `public/cms-studio-rich-content.css`, `public/rich-content-typography.css`, and `public/rich-content-fonts.css` |
| Research tokens and reusable workspace components | `public/research/css/design-tokens.css`, `base.css`, `components.css` and feature styles |

Before adding CSS, identify the existing owner. Avoid duplicating a shared component in a page stylesheet or applying broad selectors that cross public, CMS and research scopes. Keep asset query versions and source-check assertions synchronized when shared CSS/JS changes.

### 50.5 Page-level visual and responsive contracts

**Welcome / sign-in gateway**
- Uses the existing public-site backdrop, light appearance and warm translucent surfaces; do not replace its theme as part of homepage layout work.
- The desktop welcome page keeps the brand introduction on the left and a content-first editorial column on the right. The editorial region must stretch across the full available right-column width and use the available desktop height, rather than remain visually narrow or leave large unused horizontal or vertical gaps. On wide desktop layouts, allocate approximately 60% of the content grid to the editorial column (about 30% wider than the previous 46% allocation), while retaining at least 420px for the brand column; preserve the existing responsive breakpoints. Its article grid expands to occupy the space between the section heading and the listing link. It displays up to ten published Blogs: one featured Blog first (prefer the explicitly pinned published article; if none is pinned, use the newest published article), followed by up to nine next-most-recent published Blogs. The featured card has a larger image and typography; the nine secondary cards use the established compact card treatment in a three-column desktop grid (three rows). All articles are sourced from the public `/api/blogs` endpoint, followed by the `/blogs` listing link. On narrow mobile layouts, retain the existing two-column card flow. Preserve responsive stacking on narrow viewports. Persistent top-right `Blogs` and `Collections` links navigate to `/blogs` and `/collections` respectively; retain the saffron-accented warm translucent treatment and do not introduce a new theme.
- When the authentication region is expanded, retain a clear 36px visual gap below the existing authentication card before the latest-article section.
- `Astrologer's Space` is a page-local expandable authentication region. It reveals the existing authentication card in normal flow using a max-height transition, pushes the editorial cards down with a 36px separation, and closes through the same toggle or Escape. The right content column scrolls independently on desktop; narrow layouts return to normal document flow.
- Keep the existing authentication form IDs, `firebase-auth.js` integration, account modes, session establishment and authorization behaviour unchanged. Authentication and session behaviour are not part of visual-only changes.

**Research workspace**
- Uses the separate light neutral/slate design system.
- Workspace styles are scoped under `#researchAppRoot` and `.ja-analysis-scope`.
- Reusable buttons, cards, tabs, data tables, fields and focus states are defined in research component styles.
- Preserve the `24641.html` entry point and existing window/feature boundaries.

**Blog and Collection listings**
- Use a centered page shell, translucent intro/content panels and editorial cards.
- Blog cards use a wide featured-image banner (currently 4.1:1), rounded corners and restrained warm shadows.
- Listing grids are responsive: three columns on wider screens, two on intermediate/mobile widths, and one at very narrow widths where the current media rules require it.
- Search and filter controls use compact rounded surfaces; pagination remains at the defined content boundary.

**Blog and Collection readers**
- Published reader content has its own typography and content styles; do not inherit editor-only typography or controls.
- Collection script/text content retains its dedicated readable script styling and black body text.
- Reader engagement is a separate translucent component with distinct primary and like-button treatments. Keep its selectors isolated from unrelated buttons.

**Blog and Collection Studio**
- Both Studio modes share the same editor and common presentation primitives; Collection Studio is loaded through the shared Studio shell.
- The editor is the primary workspace; the queue is an on-demand drawer rather than a permanently competing column.
- Shared controls, media library, crop previews, status feedback and editor toolbar must remain visually and behaviourally consistent across both modes.
- The rich editor toolbar is one continuous naturally wrapping flex flow. Do not impose fixed row counts or horizontal scrolling.
- Destructive editor clear action is distinctly red and confirmation-gated; it must not be visually confused with ordinary formatting actions.
- Do not change editor selection, undo/redo, serialization, sanitization, upload, publication or authorization behaviour for a visual-only change.

**Visitor Analytics**
- It is a protected admin surface. Preserve readable dense-data tables, pagination, filtering and record exploration.
- Do not expose private visitor identifiers or weaken the access boundary as part of a presentation change.

**Public information/legal pages**
- Use the shared public foundation, header/footer and legal-page styling where imported. Preserve accessible reading width and contrast.

### 50.6 Responsive and accessibility rules

- Use the breakpoints actually present in the owning stylesheet; do not introduce a competing global breakpoint system without need.
- Layouts must not create unintended horizontal overflow. Allow navigation, toolbars and action groups to wrap where their current contracts specify wrapping.
- Keep inputs and controls usable at narrow widths; stack CMS two-column fields and shared workspace regions at their defined breakpoints.
- Preserve visible keyboard focus, semantic labels, accessible names, disabled states and pressed/selected states.
- Respect `prefers-reduced-motion: reduce`; avoid making motion essential to understanding or operating a control.
- Preserve sufficient text/background contrast over translucent backdrops. If changing backdrop opacity or imagery, test the actual rendered page rather than judging the CSS value alone.

### 50.7 Visual change acceptance checklist

- [ ] Confirm the page and component CSS owner before editing.
- [ ] Check the change against the shared public or research token family actually used by the component.
- [ ] Verify desktop, tablet and narrow mobile widths.
- [ ] Check backdrop contrast, text readability, panel transparency, image crop and page overflow.
- [ ] Check hover, active, disabled, keyboard-focus and reduced-motion states.
- [ ] Confirm shared header/footer/editor components remain consistent on all pages that consume them.
- [ ] Run source and browser smoke checks; perform a real browser review for changes whose correctness is visual or interactive.
- [ ] Do not treat a source check or commit as proof that the production page has been deployed or visually verified.

### 50.8 Known design-system boundary

The current repository does not use one completely unified palette across every part of the website: public pages use warm cream/brown glass tokens, while the research workspace uses neutral slate surfaces with an orange accent. Some page-specific components also have their own deliberate semantic colours. This is a documented current-state distinction, not a recommendation to merge palettes. Any future unification must be a separately scoped design decision with page-by-page visual review.


---

## 16. Change record — 23 December 2026: published-blog catalogue refresh

**Application baseline reviewed:** `b1b8ca3a25baf155881247c971fe08afa53a81f0` (`main`).

### Scope

- `public/cms-internal-linking.js`: added an explicit forced-refresh option to the published-record loader while retaining the existing fetcher-first call contract; strict refresh mode treats either Blog or Collection endpoint failure as a refresh failure. Added catalogue refresh control, loading/disabled state, show/hide label synchronisation, and status feedback. A failed refresh retains the last successfully rendered catalogue.
- `public/cms-studio-shared.css`: added compact refresh-button, disabled, focus-visible and status-message styles.
- `tests/cms-internal-linking.test.mjs`: added regression coverage for bypassing the 30-second cache and strict endpoint failure.
- `public/blog-studio.html` and `scripts/check-project.mjs`: advanced the shared stylesheet cache token and corresponding source assertion to `v=11`.

### Invariants preserved

- No Worker routes, authentication/session behaviour, D1 schema, R2 storage, publication lifecycle, or generated-page logic changed.
- Existing scanner fetch behaviour remains non-strict and retains its partial-endpoint tolerance.
- Existing URL generation, Copy URL and Open-in-new-tab actions remain unchanged.
- Refresh is initiated only by the explicit user action and does not reload the editor or page.

### Verification

- Regression tests added for forced refresh and strict failure handling.
- GitHub Actions source-check workflow for the final application commit `b1b8ca3a25baf155881247c971fe08afa53a81f0`: passed. Node regression suite: 181/181 passed; public listing browser smoke suite: 6/6 passed; static asset reference check and project source invariants: passed.
- Authenticated browser journeys in Blog Studio and Collection Studio remain outside the current automated browser-smoke coverage.
- Live production deployment and browser verification remain separate requirements.

### Rollback

Revert the scoped catalogue changes in `cms-internal-linking.js`, the refresh styles in `cms-studio-shared.css`, and the associated test/cache-token updates. No data or schema rollback is required.


---

## 19. Change record — 23 December 2026: fully-qualified internal-link insertion

### Scope
- Internal Linking Assistant resolves generated Blog and Collection paths to absolute same-origin URLs before inserting editor anchors.
- The published Blog catalogue Open action uses the same resolver; Copy URL already resolves destinations to the current site origin.
- The resolver rejects cross-origin destinations.
- Blog Studio and Collection Studio import the updated module with cache version v=5.

### Verification
- Regression tests cover absolute Blog and Collection URL construction and reject cross-origin destinations.
- No API, Worker, database, authentication, publishing or unrelated editor behaviour changed.

### Rollback
- Restore the previous `cms-internal-linking.js` URL assignment and import cache version `v=4`.

---

## 18. Change record — 23 December 2026: viewport-pinned Studio notifications

### Scope
- Blog Studio and Collection Studio feedback notices are moved to `document.body` during controller initialization.
- This removes them from the workspace panel's `backdrop-filter` containing block, which could otherwise capture `position: fixed` descendants and make notifications scroll with the panel/document.
- Existing notification IDs, shared CSS, message text, error styling, display durations, dismissal timers and transitions are unchanged.
- The portal operation is idempotent and affects only the two existing Studio notification nodes.

### Verification
- Confirmed both notification nodes originate inside the workspace markup and the workspace ancestor uses `backdrop-filter`.
- Confirmed both controller paths move the nodes to `document.body` before normal notification calls.
- No Worker, API, database, authentication, publishing or editor behaviour changed.
- Browser verification should confirm notifications remain pinned to the viewport while scrolling in both Studio modes.

### Rollback
- Remove the small notification portal block from `public/blog-studio.js` and `public/collections-studio.js`. No other rollback is required.

---

## 17. Change record — 23 December 2026: shared CMS toast for catalogue refresh

**Application baseline reviewed:** `de44cd5fb56b6704ba3d9a00f6aacd2d4ac1019e` (`main`).

### Scope

- `public/cms-internal-linking.js`: uses the existing `showCmsToast` export from `cms-image-processing.js` for refresh success, empty-catalogue and failure feedback. Notifications use a 2,000 ms duration; failures use the existing error variant.
- `public/cms-studio-shared.css`: removed the now-unused `.cms-il-all-status` inline-message rules. Existing shared `.cms-toast` styles remain the sole presentation owner.
- `public/blog-studio.html`: incremented the shared stylesheet cache token to `v=12`.
- `scripts/check-project.mjs`: updated the stylesheet source invariant and added a source invariant requiring the shared toast import, two-second duration, and absence of stale inline status UI.

### Invariants preserved

- Existing shared toast implementation, appearance, animation, accessibility role and timer-reset behaviour are reused; no duplicate toast implementation was added.
- The catalogue refresh logic, forced-cache bypass, strict endpoint handling, show/hide state, Copy URL and Open actions are unchanged.
- No Worker, authentication/session, D1/R2, publication lifecycle, routing, or research calculation changes.

### Verification

- GitHub Actions source-check workflow for `de44cd5fb56b6704ba3d9a00f6aacd2d4ac1019e`: passed.
- The workflow completed the JavaScript/inline-script and Node regression suite, and public listing browser smoke tests successfully.
- Visual browser acceptance of the transient toast in both Blog Studio and Collection Studio remains a manual check; source/CI success does not prove live visual deployment.

### Stale code removed

- Removed the dynamically-created `.cms-il-all-status` element and its success/error text assignments.
- Removed the corresponding unused `.cms-il-all-status` CSS rules.
- No unrelated notification elements or collection/editor notices were removed.

### Rollback

Revert the shared-toast integration in `cms-internal-linking.js`, restore the prior stylesheet only if required, and revert the matching stylesheet token/source assertion. No data or schema rollback is required.



---

## Change record — 30 December 2026: welcome-page loading recovery and ten-article showcase

### Scope
- `public/index.html`: the full-page loading cover is now dismissed independently of authentication and blog initialisation, with a short fail-safe timeout. A missing authentication control or article grid can no longer prevent the other feature from initialising.
- `public/index.html`: the latest-article selection now renders up to ten published blogs: one featured article followed by the next nine articles.
- `public/index.html`: desktop layout uses three columns for the nine standard cards (three rows); narrow mobile layout retains two columns and natural vertical flow. Removed the fixed second-row placement that could not accommodate nine standard cards.

### Invariants preserved
- The pinned article remains preferred as the featured article; if none is pinned, the newest published article is featured.
- Blog data continues to come from the existing `/api/blogs` endpoint. Article links, image fallbacks, date display, top navigation, footer, theme, authentication flow and backend contracts are unchanged.
- No Worker, D1, R2, CMS publication or authentication/session authority changes.

### Verification status
- Source-level checks confirmed the overlay dismissal is independent, auth and blog initialisation are decoupled, and the selection limit is ten.
- Browser visual verification, automated CI results and live deployment have not been confirmed by this change record. Confirm desktop, tablet and mobile rendering and the deployed page separately.

### Rollback
- Revert the scoped `public/index.html` changes in the corresponding commit. No data or schema rollback is required.


---

## Change record — 30 December 2026: welcome-page navigation masking and button border

### Scope
- `public/index.html`: added a sticky, non-interactive background mask at the top of the independently scrolling editorial panel. Article content scrolling beneath the Blogs / Collections navigation is visually concealed by the mask and fades naturally below it.
- `public/index.html`: removed the border and shadow from the Astrologer's Space control while retaining its placement, text colour, hover/expanded treatment and interaction.

### Invariants preserved
- No change to the 40:60 page-column allocation, article selection/rendering, card layout, images, content, links, footer, authentication handlers, API calls or backend contracts.
- The navigation remains in its existing top-right position; the mask is scoped to the scrolling right-hand content panel.
- No changes to mobile breakpoints or responsive column rules.

### Verification status
- Source diff limited to the two requested visual changes.
- Browser visual verification, CI completion and live deployment are not confirmed by this record.


---

## Change record — 30 December 2026: welcome-page mask dimensions

### Scope
- `public/index.html`: reduced the navigation masking layer from 92px to 72px high.
- Changed the mask from a right-panel sticky element to a viewport-fixed layer spanning the full viewport width, so the top masking treatment is horizontally uniform.
- Kept the mask non-interactive and below the existing navigation and Astrologer's Space controls in the established stacking order.

### Invariants
- No changes to navigation position, column proportions, content, cards, authentication, API, footer, or responsive breakpoints.


---

## Change record — 31 December 2026: welcome-page loading smoothness (PR #118)

**Change branch:** `perf/homepage-smoothness`  
**Pull request:** https://github.com/ankit108kumar/New-jupiterastroin/pull/118  
**Scope:** `public/index.html` only for application code; this record documents the proposed change and does not imply that PR #118 has been merged or released to production.

### Scope
- Replaced the single latest-article loading message with a skeleton layout representing one featured card and nine standard cards, matching the ten-article homepage contract above.
- Added `aria-busy="true"` while the article request is pending and clears it after a successful response, an empty response, or a handled request/response failure.
- Set `fetchpriority="high"` on the featured article image. The featured image remains eager-loaded; subsequent article images remain lazy-loaded.
- Removed legacy homepage CSS declarations for account-card selectors that are no longer represented by the current authentication markup. This is deliberately scoped to `public/index.html`; shared stylesheets and authentication/session code were not changed.
- Preserved the existing Google Fonts stylesheet configuration. It already includes `display=swap` and preconnects to both Google Fonts origins; no duplicate preload or alternate font-loading mechanism was introduced. This is a verified existing configuration, not a newly implemented font optimisation.

### Invariants preserved
- Existing `/api/blogs` endpoint, published-article filtering, pinned-first/newest fallback selection, ten-article cap, article URLs, image fallback, date formatting, navigation and footer remain unchanged.
- Existing authentication form IDs, `firebase-auth.js` integration, account modes, Cloudflare session establishment and authorization behaviour remain unchanged.
- Existing public-site palette, typography, responsive page structure and reduced-motion handling remain in place.
- No Worker routes, D1/R2 schema or storage, CMS publication lifecycle, research workspace, or backend contracts changed.

### Verification status
- GitHub Actions **Project source checks** for the PR head completed successfully (workflow run `52921275288`; job `source-checks`).
- Cloudflare reported a successful **preview** deployment for commit `ca463c7`. Preview URLs: https://c1cc1e00.jupiterastro.in and https://c1cc1e00-new-jupiterastroin.consult-9cb.workers.dev. This is not a production deployment.
- Desktop/tablet/mobile visual review, real browser interaction checks (including Astrologer's Space authentication expand/collapse), and measured font/image network performance remain manual acceptance items. CI success does not substitute for these checks.
- PR #118 remains open and unmerged at the time of this record.

### Rollback
Revert the scoped `public/index.html` changes in PR #118. No data, schema, Worker, authentication or publication rollback is required.


---

## Change record — 31 December 2026: homepage social preview image

### Scope
- `public/og-image-optimized.png`: added the supplied 1200 × 630 PNG artwork for social link previews.
- `public/index.html`: added the absolute HTTPS Open Graph image URL, dimensions and descriptive ALT text.
- `public/index.html`: changed the Twitter card type to `summary_large_image` and added the same image URL and ALT text.
- Existing title, description, canonical URL, favicon and page content remain unchanged.

### Invariants preserved
- No Worker routes, authentication/session behaviour, CMS, research calculations, D1/R2 data or publication lifecycle changed.
- The existing favicon remains the browser/site icon; the new PNG is used for social preview metadata only.

### Verification status
- Confirmed the PNG asset exists in the repository at `public/og-image-optimized.png` and is 1200 × 630.
- Source metadata checks confirm the Open Graph and Twitter image tags reference the same absolute URL and Twitter uses `summary_large_image`.
- Public URL fetch, social-platform cache refresh, CI and production deployment are not yet verified.

### Rollback
- Remove the added Open Graph and Twitter image metadata from `public/index.html` and delete `public/og-image-optimized.png`. No data or schema rollback is required.

### 8.4 Lightweight Panchang calculation core — extracted, not yet activated

**Scope:** `public/panchang-lite.js` is a deliberately isolated extraction of the minimum astronomical and Panchang logic needed for a public-facing Panchang summary. It is not wired into the homepage or research entry point by this change.

**Source method recovered from the legacy `jupiter-astro` repository:**

- Sun longitude: the legacy low-precision analytical solar orbital model (`sunPos`).
- Moon longitude: the legacy analytical lunar model with its periodic longitude corrections (`moonLon`).
- Sidereal conversion: the legacy Lahiri ayanamsa function.
- Sunrise/sunset: the legacy NOAA-style solar-event approximation (zenith 90.833°).
- Panchang limbs: angular separation/sum methods for Tithi, Nakshatra, Yoga and Karana.
- Daytime periods: the legacy weekday-indexed Rahu Kaal, Gulika Kaal, Yamaganta and Abhijit Muhurta slot formulas.
- Hora: the legacy weekday-lord sequence across 12 unequal day-Hora periods and 12 unequal night-Hora periods, using the weekday lord and continuous Chaldean planetary order.
- Chaughadiya: the legacy weekday-dependent seven-name cycle split into eight equal daylight and eight equal nighttime periods, preserving the legacy night-cycle step order.
- Gandanta: the six traditional 3°20′ boundary zones, using sidereal Moon longitude: Ashlesha–Magha, Jyeshtha–Mula and Revati–Ashwini junctions.

**Intentionally excluded:** the legacy Kundali/chart bootstrap, other planetary longitude calculations, PCHIP/correction-v4 reconciliation, UI/popup modules, Firebase, session/auth code, reference-library loading and unrelated datasets. The existing research Panchang popup is not imported because it depends on host globals and workspace DOM state.

**Accuracy and presentation boundary:** this is a faithful extraction of the legacy low-precision analytical method, not a Swiss Ephemeris implementation. NOAA sunrise/sunset is an approximation. Do not claim arcsecond precision or present timings as independently verified. The calculation output records its method. Any future public presentation must disclose the method and be checked against an authoritative Panchang/ephemeris source for representative dates and locations before being treated as production-grade.

**Default location:** New Delhi, India (28.6139° N, 77.2090° E; fixed UTC offset +05:30). This is a UI/default configuration decision; the core accepts explicit coordinates and timezone offset and does not request browser geolocation.

**Regression coverage:** `tests/panchang-lite.test.mjs` covers finite sidereal longitudes, valid limb indices, New Delhi sunrise/sunset ordering, pre-sunrise Vedic-day assignment, daytime kaal durations, all 24 Hora and 16 Chaughadiya period boundaries, weekday-specific legacy sequences, Gandanta boundary zones and invalid input. Run with:

```sh
node --test tests/panchang-lite.test.mjs
```

**Activation gate:** before homepage integration, add independent comparison fixtures for New Delhi and at least two other latitudes, including date-boundary and daylight-saving timezone cases where applicable. Keep this module independent of authentication and do not load the research workspace or correction-v4 dataset on public homepage requests.
---

## Change record — 31 December 2026: homepage Panchang card, Phase 1 (UI-only)

### Scope
- `public/index.html`: added a compact Panchang section immediately before the existing Latest from Jupiter Astro article section.
- Added a centred top stripe containing the visitor-local calendar date, Vaar (weekday), and the current Phase 1 default location label (New Delhi).
- Added the four Panchang summary fields (Tithi, Nakshatra, Yoga and Karana) and four timing slots (Sunrise, Sunset, Rahu Kaal and Gulika Kaal) as presentation placeholders.
- `public/panchang-home.css`: added isolated `ja-panchang-` styles for the card, centred metadata stripe, responsive layout, focus-safe static content and reduced-motion preference.
- `public/panchang-home.js`: formats the browser's current local date and weekday only. It does not calculate Panchang values or request location.
- Loads the existing `public/panchang-lite.js` as a deferred script for the planned Phase 2 integration; this phase does not invoke its calculation API.

### Invariants preserved
- No changes to authentication, session handling, auth markup/IDs, Worker routes, APIs, D1/R2, blog loading, publication lifecycle, footer, or shared site stylesheets.
- No geolocation prompt, coordinate collection, network request, storage, or backend dependency was added.
- Panchang values and timings remain placeholders; the UI does not imply live or verified Panchang data.
- Existing Panchang-lite calculation core is retained without modification. Its documented low-precision analytical ephemeris and NOAA sunrise/sunset limitations remain applicable.

### Verification status
- Source-level checks: confirm the card is inserted before Latest from Jupiter Astro; scripts are deferred and ordered with the core before the homepage controller; CSS selectors are scoped; the auth and blog initialisation code is unchanged.
- Browser visual verification, mobile interaction review, CI, and production deployment are not confirmed by this change record.
- Phase 2 must connect the calculation API, implement the agreed visitor-location flow with a safe New Delhi fallback, and validate date/Vedic-day semantics before replacing placeholders.

### Rollback
Remove the Panchang section and the two deferred script tags from `public/index.html`; remove `public/panchang-home.css` and `public/panchang-home.js`. No data, schema, Worker, authentication or publication rollback is required.


---

## Change record — 31 December 2026: homepage location selector control

### Scope
- `public/index.html`: added a Location selector button immediately to the right of the existing Blogs and Collections navigation controls.
- `public/panchang-home.css`: added scoped selector, dropdown, selected-state, focus and responsive styles.
- `public/panchang-home.js`: added a working selector menu with New Delhi as the default and an explicit user-triggered browser geolocation option. A successful selection updates the Panchang location label and dispatches `ja-panchang-location-change` with coordinates and timezone offset for the subsequent calculation integration.
- Browser geolocation is requested only after the visitor selects Use my location. Permission denial or unsupported geolocation leaves New Delhi selected.

### Invariants
- No location coordinates are sent to a server or persisted.
- No authentication, Worker, API, D1/R2, blog loading or publication logic changed.
- Panchang calculations remain Phase 2; this selector only supplies a location selection event and updates the location label.
- The existing Panchang-lite engine remains unchanged.

### Verification status
- Source-level checks confirm the control follows Blogs and Collections, has accessible expanded/controls state, closes on outside click and Escape, and has responsive styles.
- CI and browser visual/permission-flow verification are pending; production deployment is not implied.

### Rollback
Remove the Location control markup from `public/index.html`, its scoped selector rules from `public/panchang-home.css`, and the selector event handlers from `public/panchang-home.js`. No data or backend rollback is required.


---

## Change record — 31 December 2026: homepage Panchang card width and visual alignment

### Scope
- Removed the separate Date / Vaar / Location stripe above the Panchang card.
- Expanded the Panchang section to the full available editorial-panel width, matching the featured Blog card width.
- Restyled the Panchang card to match the featured Blog card surface: cool light-grey background, white border, 15px radius and restrained shadow.
- Increased text contrast and aligned heading, field labels, values and supporting note with the homepage editorial typography palette.
- Kept the Location selector in the top navigation; removed only the redundant location label inside the Panchang card/stripe.

### Invariants
- No Panchang calculation, location-selection, geolocation, authentication, Worker, API, D1/R2, blog-loading or publishing behaviour changed.
- The location selector continues to dispatch the selected location event for the later calculation phase.

### Verification status
- Source-level markup and style changes are scoped to the Panchang section. Browser visual verification, CI completion and production deployment are not confirmed by this change record.

### Rollback
Revert the corresponding changes in `public/index.html`, `public/panchang-home.css`, `public/panchang-home.js` and this change record. No data or backend rollback is required.


---

## Change record — 31 December 2026: compact homepage location selector

### Scope
- Changed the top-navigation location control to a location-pin icon only; removed the visible "Location" label and chevron.
- Removed the dropdown heading, explanatory subtitles and feedback paragraph.
- Kept the two actionable choices: "Use my location" and "New Delhi (default)".
- Reduced option-row height and retained the selected check mark and accessible button name.

### Invariants
- Geolocation remains explicitly user-triggered. New Delhi remains the default and fallback.
- Location selection event payload and coordinates/timezone handling are unchanged.
- No Panchang calculation, authentication, Worker, API, D1/R2, blog or publishing behaviour changed.

### Verification status
- Source-level markup and JavaScript checks confirm the description elements and feedback dependencies are removed. Browser visual verification, CI completion and production deployment are not confirmed.

### Rollback
Revert the corresponding changes in `public/index.html`, `public/panchang-home.css`, `public/panchang-home.js` and this record. No data or backend rollback is required.


---

## Change record — 31 December 2026: expandable Panchang card UI

### Scope
- Replaced the placeholder card structure with a compact summary: date, Vaar and selected location in the header, followed by four equal-width summary fields (Tithi, Nakshatra, Yoga and Karana).
- Added a keyboard-accessible "See more / See less" control at the bottom right. It expands/collapses detailed sections inside the same card and pushes following content naturally.
- Added detailed UI groups for Sun timings, Muhurta periods, Hora, Chaughadiya and additional lunar/day-length details.
- The date and weekday are formatted locally in the browser. The selected location label follows the existing location selector.
- Kept the card width, surface colour and typography aligned with the Featured Blog card.

### Invariants
- This is a UI implementation only. No Panchang values are fabricated; calculation fields remain em-dash placeholders until connected to verified calculation outputs.
- Hora and Chaughadiya schedules are presentation placeholders and require calculation logic before live values can be displayed.
- Existing geolocation permission flow and location event payload are preserved.
- No auth, Worker, API, D1/R2, blog loading or publishing logic changed.

### Verification status
- Source-level markup and JavaScript checks verify four summary cells, expandable sections, accessible expanded state, and location/date labels.
- Browser visual testing, automated CI completion and production deployment are not confirmed.

### Rollback
Revert changes to `public/index.html`, `public/panchang-home.css`, `public/panchang-home.js` and this change record. No backend or data rollback is required.


---

## Change record — 31 December 2026: Panchang header metadata alignment and readability

### Scope
- Moved the location, weekday and date metadata from beneath the heading to the upper-right of the Panchang card header.
- Set the display order to "New Delhi, Thursday, 31 Dec 2026".
- Increased the metadata font size, weight and contrast; slightly increased summary labels/values and expanded-detail typography for readability.
- Kept responsive wrapping for narrow viewports.

### Invariants
- No calculation logic or location-selection payload changed.
- No authentication, Worker, API, D1/R2, blog loading or publishing logic changed.
- Panchang values remain placeholders pending verified calculation integration.

### Verification status
- Source-level markup confirms the metadata is a sibling of the heading copy and aligned to the right by the card header flex layout. Browser visual verification, CI completion and production deployment are not confirmed.

### Rollback
Revert the corresponding changes in `public/index.html`, `public/panchang-home.css` and this change record.


---

## Change record — 31 December 2026: Phase 2 homepage Panchang calculation integration

### Scope
- Connected `public/panchang-home.js` to the existing `JupiterAstroPanchangCore.calculate()` API. Initial render uses the New Delhi default without requesting geolocation.
- A user-selected device location recalculates the card locally; coordinates are not transmitted or persisted.
- Daily Tithi, Nakshatra, Yoga and Karana are evaluated at the calculated sunrise (the sunrise-based Vedic-day reference). Current Hora and Chaughadiya are selected using the current instant.
- Populated sunrise, sunset, next sunrise, day/night duration, Rahu Kaal, Gulika Kaal, Yamaghanta and Abhijit Muhurta.
- Populated all 24 Hora and 16 Chaughadiya periods in expandable timetable tables, including current and next period labels.
- Exposed supported core metadata (sidereal Sun/Moon longitude, Lahiri ayanamsa and Gandanta status) as additional details.
- Removed unsupported Moonrise/Moonset placeholders. No Tithi/Nakshatra transition time is claimed because the current core does not expose transition searches.
- Added an explicit approximation note for the analytical Sun/Moon model and NOAA-style solar-event calculation.

### Invariants
- No change to `public/panchang-lite.js`, authentication, Worker, API, D1/R2, blog loading or publication logic.
- All calculations run in the browser. Location coordinates are not sent to a server or persisted.
- The core's known low-precision limitations remain; this is not Swiss Ephemeris precision.

### Verification status
- Source-level integration and DOM bindings are recorded. Existing core tests cover basic calculations, weekday sequences, all Hora/Chaughadiya period counts and pre-sunrise day assignment. Cross-location astronomical comparison fixtures, browser interaction tests, CI completion and production deployment remain outstanding. Do not describe these values as independently validated.

### Rollback
Revert the Phase 2 changes to `public/index.html`, `public/panchang-home.js`, `public/panchang-home.css` and this change record. No backend or data rollback is required.


---

## Change record — 31 December 2026: Panchang expanded-detail and metadata refinement

### Scope
- Removed the long Hora and Chaughadiya HTML tables. Their complete calculated periods are now rendered as compact, wrapping period chips grouped into Daytime and Night-time; no table is displayed.
- Removed the visible analytical-model / NOAA approximation note from the card as requested. This is a presentation change only; the engine's precision limitations remain documented in the architecture and audit notes.
- Replaced the cramped inline date/location text with a thin rounded metadata pill at the upper-right, with breathing room and clearer contrast. Display order remains location, Vaar, date.
- Increased spacing around the header metadata and expanded-detail cards.

### Invariants
- Calculation inputs, outputs, sunrise-based Vaar, location selection and Hora/Chaughadiya period data are unchanged.
- No data is hidden from the expanded Hora/Chaughadiya schedules; only the presentation changes from table rows to compact chips.
- No authentication, Worker, API, D1/R2, blog loading or publishing behaviour changed.

### Verification status
- Source-level checks confirm no table creation remains in the schedule renderer, no visible approximation-note element remains, and the metadata pill is present. Browser visual verification, CI completion and deployment are not confirmed.

### Rollback
Revert changes to `public/index.html`, `public/panchang-home.css`, `public/panchang-home.js` and this record.


---

## Change record — 31 December 2026: remove full Hora and Chaughadiya schedules

### Scope
- Removed the complete Day & Night Hora Schedule and Day & Night Chaughadiya Schedule blocks from the expanded homepage Panchang card, including their headings, daytime/night-time groups and all period chips.
- Removed the now-unused schedule-rendering function and its invocation from `public/panchang-home.js`.
- Retained the concise Current Hora, Next Hora, Current Chaughadiya and Next Chaughadiya fields. Other expanded Panchang sections are unchanged.

### Invariants
- Panchang core calculations and current/next period selection are unchanged.
- No authentication, Worker, API, D1/R2, blog loading or publishing behaviour changed.

### Verification status
- Source-level checks confirm both schedule containers and all schedule-rendering references are removed. Browser visual verification, CI completion and production deployment are not confirmed.

### Rollback
Revert the corresponding changes to `public/index.html`, `public/panchang-home.js` and this change record.


---

## Change record — 31 December 2026: pastel celestial Panchang colour theme

### Scope
- Applied a soft lavender, peach and pink gradient to the Panchang card, with a light glass-like surface and restrained shadow.
- Colour-coded the four summary tiles using lavender, rose, sky-blue and peach.
- Applied peach, rose, sky-blue and mint pastel surfaces to the expanded Sun timings, Muhurta, Hora, Chaughadiya and Additional Details groups.
- Updated heading, metadata-pill, labels and expand-control colours to a coordinated dark plum/navy palette.
- Added subtle hover elevation on pointer devices while respecting reduced-motion preferences.

### Invariants
- Presentation-only CSS changes. Panchang calculation logic, current/next period selection, location handling and expanded/collapsed behaviour are unchanged.
- No schedule sections were reintroduced.
- No authentication, Worker, API, D1/R2, blog loading or publishing behaviour changed.

### Verification status
- CSS source was appended as a scoped Panchang-only theme override. Browser visual verification, CI completion and production deployment are not confirmed.

### Rollback
- Remove the final “Pastel celestial colour treatment” block from `public/panchang-home.css` and this change record.
