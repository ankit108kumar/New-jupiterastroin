# Phase 1 — Worker Architecture Audit
**Audit date:** 19/12/2026  
**Repository:** `ankit108kumar/New-jupiterastroin`  
**Branch:** `main`  
**Scope:** Read-only source audit of `src/worker.js`, its direct imports, route dispatch, D1/R2/Assets interactions, external dependencies and scheduled execution.

## 1. Executive summary

`src/worker.js` is the single Cloudflare Worker entry point. The source inspected during this audit was 876 lines. It contains HTTP dispatch and several application responsibilities inline, including session/authentication, Blog CMS, Blog media, SEO/public-page handling and scheduled maintenance. Other responsibilities are already delegated to modules.

This is a structural concentration observation, not evidence of a production defect. No code or configuration was changed during this audit.

## 2. Direct imports and module boundaries

| Module | Imported responsibility |
|---|---|
| `src/collections.js` | Collection schema, sample seeding, API and public page route |
| `src/visitor-analytics.js` | Visitor event logging and analytics API |
| `src/rich-content.js` | Rich-content sanitisation and Markdown rendering |
| `public/rich-content-spec.js` | Shared rich-content character limit |
| `src/published-pages.js` | Generated-page storage, publication retries and caching |
| `src/published-page-renderer.js` | Shared Blog/Collection page rendering |
| `src/legacy-blog-migration.js` | Legacy Blog HTML parsing |

### Dependency overview

```text
src/worker.js
├── Authentication and sessions
│   ├── Firebase ID-token verification
│   ├── Google Apps Script allowlist
│   └── D1 auth_sessions
├── Blog CMS (inline)
│   ├── Blog schema and legacy migration
│   ├── Blog CRUD and revisions
│   ├── Blog rendering
│   └── Blog media/R2 management
├── Collections ── src/collections.js
│   ├── rich-content.js
│   ├── published-pages.js
│   └── published-page-renderer.js
├── Visitor analytics ── src/visitor-analytics.js
├── Generated pages ── src/published-pages.js
├── Legacy migration ── src/legacy-blog-migration.js
└── HTTP and scheduled event dispatch
```

Collection handling is a separate module but receives shared Worker dependencies: `protectedResearchIdentity`, `BLOG_EDITORS` and a media-deletion callback. Media and publication are cross-domain dependencies.

## 3. Function inventory by responsibility

### Authentication and authorization
- `parseAuthorizationResult` — parses allowlist response.
- `isResearchEmailAuthorized` — checks/caches email authorization through the external Apps Script endpoint.
- `decode64`, `derPart`, `certSpki` — certificate/token parsing helpers.
- `firebaseIdentity` — verifies Firebase ID-token signature and claims using Google certificates and Web Crypto.
- `protectedResearchIdentity` — validates the D1-backed application session and periodically rechecks authorization.
- `sessionEndpoint` — creates, checks and revokes sessions.

### Session utilities
- `ensureSessionSchema` — provisions `auth_sessions`.
- `readSessionToken` — reads `ja_session`.
- `hashSessionToken` — SHA-256 token hash.
- `newSessionToken` — generates random token.
- `sessionCookie`, `clearSessionCookie` — set/clear secure cookie.
- `revokeSession` — revokes session in D1.

### Common request and visitor functions
- `json`, `withPublicEtag` — response and ETag helpers.
- `hasCookie`, `visitorId`, `navigation`, `record`, `log` — visitor/request context and event logging.
- `admin` — protected visitor administration endpoints.

### Blog formatting, data and rendering
- `cleanBlog`, `blogRichTextLength`, `safeBlogThumbnailUrl`, `slugBlog`, `escBlog`, `inlineBlog`, `renderBlogMarkdown`, `parseImagePosition`, `renderBlogPage`.

### Blog schema and migration
- `ensureBlogSchema` — Blog schema/index provisioning.
- `seedLegacyBlogs` — imports legacy static Blog pages into D1 and tracks per-item migration state.
- Imported `parseLegacyBlogHtml` — parses legacy article HTML.

### Blog media/R2
- `inspectUploadedImageDimensions` — JPEG/WebP dimension inspection.
- `blogImageApi` — media listing, upload, thumbnail, delete and media retrieval routes.
- `deleteUnreferencedBlogMedia` — checks references and schedules unused media deletion.
- `processPendingBlogMediaDeletions` — processes delayed deletion queue.
- `queueOrphanedBlogMedia` — finds old unreferenced objects and queues them.

### CMS and public content
- `blogApi` — Blog API dispatcher and CRUD/revision/public listing.
- Imported `collectionsApi`, `collectionPageRoute`, `ensureCollectionSchema`, `seedCollectionSamples`.
- `dashaOverviewApi` — Dasha overview endpoint.
- `blogSeoEndpoint` — robots and sitemap handling.
- `cmsPublishedPage` — resolves generated public Blog pages and fallback rendering.
- `processPublicationRetries` — processes queued Blog/Collection publication jobs.

### Event handlers
- `fetch(request, env, ctx)` — HTTP routing, access gates, visitor tracking, dynamic routes and static fallback.
- `scheduled(event, env, ctx)` — cron-triggered maintenance and publication work.

The inventory is grouped by responsibility. Some small helpers and inline callbacks are intentionally described within their owning group rather than treated as independent architectural modules.

## 4. HTTP route inventory

| Route | Methods | Handler / responsibility | Access |
|---|---|---|---|
| `/api/session` | GET, POST, DELETE | `sessionEndpoint` | Firebase identity for session establishment; app session for validation |
| `/api/health` | GET | Inline health response | Public |
| `/api/dasha-overview` | POST | `dashaOverviewApi` | Protected session |
| `/api/cms/images` | GET, POST, DELETE | `blogImageApi` | Protected; editor policy applies |
| `/api/cms/images/thumbnail` | POST | `blogImageApi` | Protected editor |
| `/media/blogs/*` | GET | R2 media retrieval | Public |
| `/api/blogs` | GET | `blogApi` | Public |
| `/api/blogs/:slug` | GET | `blogApi` | Public |
| `/api/cms/blogs` | GET, POST | `blogApi` | Protected |
| `/api/cms/blogs/:id` | GET, PUT, DELETE | `blogApi` | Protected; ownership/editor rules |
| `/api/cms/blogs/:id/revisions` | GET | `blogApi` | Protected; ownership/editor rules |
| `/api/collections` | GET | `collectionsApi` | Public |
| `/api/cms/collections` | GET, POST | `collectionsApi` | Protected |
| `/api/cms/collections/:id` | GET, PUT, DELETE | `collectionsApi` | Protected; ownership/editor rules |
| `/api/cms/collections/:id/revisions` | GET | `collectionsApi` | Protected; ownership/editor rules |
| `/api/admin/published-page-inventory` | GET | `admin` | Protected editor |
| `/api/admin/visitor-stats` | GET | `admin` | Protected editor |
| `/api/admin/visitors` | GET | `admin` | Protected editor |
| `/api/admin/visitors.csv` | GET | `admin` | Protected editor |
| `/robots.txt`, `/sitemap.xml` | GET | `blogSeoEndpoint` | Public |
| `/blogs/:slug.html` | GET | `cmsPublishedPage` | Public |
| `/collections/:slug.html` | GET | `collectionPageRoute` | Public |
| `/`, `/index.html` | GET | Welcome/session gateway | Public gateway |
| `/24641`, `/24641.html` | GET | Research workspace access gate then Assets | Protected session |
| `/admin-visitors`, `/admin-visitors.html` | GET | Visitor dashboard gate then Assets | Protected editor |
| Other static paths | fallback | `env.ASSETS.fetch()` | Path-dependent |

This is the route inventory identified in the inspected dispatcher and imported handlers. It is not a claim of exhaustive runtime testing of every method/path combination.

## 5. D1 database interaction map

The Worker uses the `VISITOR_DB` D1 binding.

| Table | Main owning functions/modules | Purpose |
|---|---|---|
| `auth_sessions` | Session helpers and endpoints | Application sessions |
| `blog_articles` | Blog schema, migration and API | Blog records |
| `blog_article_revisions` | Blog API | Blog revision history |
| `blog_slug_tombstones` | Blog API and migration | Retired slug protection |
| `blog_migration_state` | `seedLegacyBlogs` | Migration completion |
| `blog_legacy_migration_items` | `seedLegacyBlogs` | Per-article migration state |
| `blog_media_deletion_queue` | Media cleanup helpers | Delayed media deletion |
| `collection_entries` | Collection module and shared media/publication logic | Collection records |
| `collection_entry_revisions` | Collection module | Collection revision history |
| `collection_seed_state` | Collection module | Sample-seed tracking |
| `cms_audit_log` | Blog, Collection and publication logic | CMS audit history |
| `cms_publication_jobs` | Publication module and retry processor | Publication retry queue |
| `visitor_events` | Visitor analytics and admin | Visitor event records |
| `visitor_event_classification` | Visitor analytics module | Traffic classification |

Principal operations:
- Sessions: create, select, update authorization timestamp and revoke.
- Blog/Collection: CRUD, revision writes, audit writes and slug checks.
- Publication: enqueue, claim/process, retry and remove jobs.
- Media: reference checks, thumbnail URL updates and deletion queue operations.
- Analytics: event writes, classification, aggregation, filtering and CSV export.
- SEO: read published content slugs for sitemap generation.

**Schema caveat:** schema is provisioned partly by runtime helpers. This source audit does not establish the live D1 schema or current production row state.

## 6. R2, Static Assets and external dependencies

| Dependency | Usage |
|---|---|
| `BLOG_MEDIA` R2 | Media `head`, `put`, `list`, `delete`; generated-page storage through publication helpers |
| `ASSETS` | Static fallback, legacy Blog HTML reads and public-page fallback |
| Google Apps Script | Research email allowlist verification |
| Google certificate endpoint | Firebase public signing certificates |
| Firebase ID token | Initial identity verification |
| Web Crypto | Token verification, SHA-256 hashes and image hashes |
| Cloudflare request metadata | Visitor IP/geography/network/device context |

Configured Worker bindings: `ASSETS`, `VISITOR_DB`, `BLOG_MEDIA`. The configuration declares two cron schedules.

## 7. Scheduled execution

- `*/15 * * * *`: publication retry processing.
- `0 2 * * *`: daily maintenance, including schema checks, legacy Blog migration, Collection sample seeding, media deletion processing, publication retry processing and visitor-event retention cleanup.

The Worker source defines a 90-day visitor-event retention period. Cron configuration and implementation should be checked together during any later refactor.

## 8. Structural observations and risks

1. Authentication/session functions are shared by most protected route groups. Their extraction has a high regression impact.
2. Collection API is modular, but receives authentication, editor policy and media-deletion dependencies from the Worker.
3. Media operations span Blog and Collection tables, so media extraction must preserve cross-domain reference checks.
4. Publication is distributed across immediate Blog/Collection write paths and shared retry/storage helpers.
5. Schema provisioning occurs through scheduled maintenance and selected operational paths; extraction must preserve those call boundaries.
6. The dispatcher controls route order, session gates, visitor tracking, dynamic page resolution and static fallback. Route parity is essential.
7. Visitor analytics, Collection API, rich-content processing and publication storage already have clearer module boundaries than inline Blog, media and authentication logic.

## 9. Recommended future extraction sequence

| Order | Candidate | Rationale | Relative risk |
|---:|---|---|---|
| 1 | Visitor administration handler | Distinct route group, existing analytics module | Low–medium |
| 2 | Blog media operations | Cohesive R2/media responsibility; cross-domain references require tests | Medium |
| 3 | Blog SEO and public-page resolution | Public content boundary | Low–medium |
| 4 | Blog CMS operations | Cohesive domain but extensive D1/publication coupling | High |
| 5 | Authentication/session services | Shared by almost every protected domain | Very high |
| 6 | Dispatcher cleanup | Do only after extraction and route parity are established | High |

**Refactor rule:** retain one Cloudflare Worker and `src/worker.js` as its entry point. Extract source modules incrementally. Do not combine structural moves with business-logic changes. Preserve route behaviour, authentication/session semantics, D1/R2 effects, cache behaviour, cron behaviour and public output.

## 10. Phase 1 completion and limitations

| Audit item | Status |
|---|---|
| Worker function inventory | Completed at responsibility level |
| Direct imports and module dependencies | Completed |
| HTTP route inventory | Completed from source |
| D1 table interaction map | Completed from source references |
| R2 and Static Assets dependencies | Completed |
| External authentication dependencies | Completed |
| Scheduled execution map | Completed from source/config |
| Individual function-to-function call graph | Partial; deeper tracing remains |
| Live D1 schema/binding verification | Not performed |
| Production runtime verification | Not performed |
| Regression-test coverage assessment | Not performed in this phase |

**Files changed during audit:** none.  
**Application code/configuration changed:** none.  
**Deployment performed:** no.

This document records a source-level Phase 1 audit and should be treated as a baseline for a later dependency/call-graph audit and regression-test assessment.
