import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const root = process.cwd();
const publicDir = path.join(root, "public");
const srcDir = path.join(root, "src");
const testsDir = path.join(root, "tests");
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
walk(srcDir);
walk(testsDir);
walk(path.join(root, "scripts"));
const worker = path.join(root, "src/worker.js");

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
const cmsApiSource = fs.readFileSync(path.join(publicDir, "cms-studio-api.js"), "utf8");
const blogStudioHtmlSource = fs.readFileSync(path.join(publicDir, "blog-studio.html"), "utf8");
const blogStudioControllerSource = fs.readFileSync(path.join(publicDir, "blog-studio.js"), "utf8");
const blogStudioSource = blogStudioHtmlSource + "\n" + blogStudioControllerSource;
const publicBlogsSource = fs.readFileSync(path.join(publicDir, "blogs.html"), "utf8");
const publicCollectionsSource = fs.readFileSync(path.join(publicDir, "collections.html"), "utf8");
const workerSource = fs.readFileSync(worker, "utf8");
const homepageSource = fs.readFileSync(path.join(publicDir, "index.html"), "utf8");
const homepageH1Count = (homepageSource.match(/<h1(?:\\s|>)/gi) || []).length;
if (homepageH1Count !== 1 ||
    !homepageSource.includes("<h1>Ancient wisdom. Deeper insight. A clearer perspective.</h1>") ||
    !homepageSource.includes('<h2 id="latestBlogsHeading">Latest from Jupiter Astro</h2>') ||
    !homepageSource.includes('.brand-positioning h1{') ||
    homepageSource.includes('.brand-positioning h2{')) {
  errors.push("Homepage must retain one visible primary H1, the latest-articles H2, and matching page-local heading styles");
}
if (!homepageSource.includes('property="og:image" content="https://jupiterastro.in/welcome-background.webp"') ||
    !homepageSource.includes('name="twitter:card" content="summary_large_image"') ||
    !homepageSource.includes('name="twitter:image" content="https://jupiterastro.in/welcome-background.webp"') ||
    !homepageSource.includes('"@type": "Organization"') ||
    !homepageSource.includes('"@type": "WebSite"') ||
    !homepageSource.includes('"@type": "WebPage"') ||
    !homepageSource.includes('"@id": "https://jupiterastro.in/#website"')) {
  errors.push("Homepage SEO must retain its verified canonical social image, large-image Twitter card, and Organization/WebSite/WebPage JSON-LD");
}
const collectionSource = fs.readFileSync(path.join(srcDir, "collections.js"), "utf8");
if (/Sitemap: .*\\\\n/.test(workerSource)) errors.push("src/worker.js: robots.txt sitemap directive contains a literal escaped newline");
if (!workerSource.includes("Allow: /api/blogs$\\nAllow: /api/collections$") || !workerSource.includes("Disallow: /api/")) errors.push("src/worker.js: robots.txt must allow only the exact public Blog/Collection listing APIs while keeping other API paths disallowed");
if (!workerSource.includes("COALESCE(is_draft,0)=0 ORDER BY pinned DESC") || !workerSource.includes("WHERE slug=? AND status='published' AND COALESCE(is_draft,0)=0") || !workerSource.includes("FROM blog_articles WHERE status='published' AND COALESCE(is_draft,0)=0") || !workerSource.includes("FROM collection_entries WHERE status='published' AND COALESCE(is_draft,0)=0") || !collectionSource.includes("FROM collection_entries WHERE status='published' AND COALESCE(is_draft,0)=0 ORDER BY published_at DESC") || !collectionSource.includes("WHERE slug=? AND status='published' AND COALESCE(is_draft,0)=0")) errors.push("Public Blog/Collection listing, detail APIs and sitemap must exclude records flagged is_draft");
if (!workerSource.includes("path:url.pathname,")) errors.push("src/worker.js: visitor paths should not persist query strings");
if (!workerSource.includes("MAX_MEDIA_OBJECTS")) errors.push("src/worker.js: media library pagination guard is missing");
if (!workerSource.includes("signatureValid")) errors.push("src/worker.js: image signature validation is missing");
if (!workerSource.includes('crypto.subtle.digest("SHA-256",bytes)') ||
    !workerSource.includes('env.BLOG_MEDIA.head(key)') ||
    !workerSource.includes('reused:!!existing')) {
  errors.push("src/worker.js: identical optimized blog uploads must reuse the existing content-addressed R2 object");
}
if (!workerSource.includes('request.method==="DELETE"') ||
    !workerSource.includes('!BLOG_EDITORS.has(String(user.email||"").toLowerCase())') ||
    !workerSource.includes('Only authorised editors can delete shared media.') ||
    !workerSource.includes('featured_image_url IN (?,?) OR thumbnail_image_url IN (?,?)')) {
  errors.push("src/worker.js: media deletion must be editor-only and blocked while any article references the image");
}

if (!workerSource.includes("Only authorised editors")) errors.push("src/worker.js: CMS editor authorization guard is missing");

const blogApiStart = workerSource.indexOf("async function blogApi(");
const blogApiEnd = workerSource.indexOf("async function dashaOverviewApi", blogApiStart);
const blogApiSource = workerSource.slice(blogApiStart, blogApiEnd);
const collectionsApiStart = collectionSource.indexOf("export async function collectionsApi");

const collectionsApiSource = collectionSource.slice(collectionsApiStart);
const inventoryStart = workerSource.indexOf('if(url.pathname==="/api/admin/published-page-inventory"');
const inventoryEnd = workerSource.indexOf('if(url.pathname==="/api/admin/visitor-stats")', inventoryStart);
const inventorySource = workerSource.slice(inventoryStart, inventoryEnd);
if (inventoryStart < 0 || inventoryEnd < 0 ||
    inventorySource.includes("ensureBlogSchema") ||
    inventorySource.includes("ensureCollectionSchema")) {
  errors.push("published-page inventory GET must remain read-only and must not provision Blog or Collection schemas");
}
if (!blogApiSource.includes('SELECT created_by_email,status,is_draft FROM blog_articles WHERE id=?') ||
    !blogApiSource.includes('!["pending","draft"].includes(status)') ||
    !collectionSource.includes('SELECT created_by_email,status,is_draft FROM collection_entries WHERE id=?') ||
    !collectionSource.includes('!["pending","draft"].includes(status)')) {
  errors.push("Blog and Collection revision history must enforce the same contributor ownership and effective-status rules as record detail GET");
}
const blogRouteGate = blogApiSource.indexOf("const blogAllowedMethods=");
const blogSchemaInit = blogApiSource.indexOf('if(m!=="GET")await ensureBlogSchema(db);');
const collectionRouteGate = collectionsApiSource.indexOf("const allowedMethods=");
const collectionSchemaInit = collectionsApiSource.indexOf('if(m!=="GET")await ensureCollectionSchema(db);');
if (blogRouteGate < 0 || blogSchemaInit < 0 || blogRouteGate > blogSchemaInit ||
    !blogApiSource.includes('{"Allow":blogAllowedMethods.join(", ")}') ||
    collectionRouteGate < 0 || collectionSchemaInit < 0 || collectionRouteGate > collectionSchemaInit ||
    !collectionsApiSource.includes('{"Allow":allowedMethods.join(", ")}')) {
  errors.push("CMS routes must be matched before schema initialization and return explicit 405 responses with Allow headers");
}

const sitemapStart = workerSource.indexOf('if(url.pathname==="/sitemap.xml")');
const sitemapEnd = workerSource.indexOf("\n return null;", sitemapStart);
const sitemapSource = workerSource.slice(sitemapStart, sitemapEnd);
if (!blogApiSource.includes('if(m!=="GET")await ensureBlogSchema(db);') ||
    blogApiSource.includes("await seedLegacyBlogs(") ||
    !collectionsApiSource.includes('if(m!=="GET")await ensureCollectionSchema(db);') ||
    collectionsApiSource.includes("await seedCollectionSamples(db)") ||
    sitemapSource.includes("ensureBlogSchema") ||
    sitemapSource.includes("ensureCollectionSchema") ||
    sitemapSource.includes("seedLegacyBlogs") ||
    sitemapSource.includes("seedCollectionSamples")) {
  errors.push("interactive CMS APIs and public sitemap must not perform schema provisioning or legacy/sample seeding");
}
const blogPageRouteSource = workerSource.slice(workerSource.indexOf("async function cmsPublishedPage"), workerSource.indexOf("async function processPublicationRetries"));
const collectionPageRouteSource = collectionSource.slice(collectionSource.indexOf("export async function collectionPageRoute"));
if (blogPageRouteSource.indexOf('SELECT * FROM blog_articles WHERE slug=? AND status=') < 0 ||
    blogPageRouteSource.indexOf('readGeneratedPage(request,env,"blogs",slug,a.updated_at)') < blogPageRouteSource.indexOf('SELECT * FROM blog_articles') ||
    collectionPageRouteSource.indexOf('SELECT * FROM collection_entries WHERE slug=? AND status=') < 0 ||
    collectionPageRouteSource.indexOf('readGeneratedPage(request,env,"collections",slug,entry.updated_at)') < collectionPageRouteSource.indexOf('SELECT * FROM collection_entries') ||
    !fs.readFileSync(path.join(srcDir, 'published-pages.js'), 'utf8').includes('publicationState: "published"')) {
  errors.push('Published HTML cold-cache reads must compare R2 metadata with the authoritative D1 updated_at version');
}

if (!workerSource.includes("idx_blog_articles_public_order_v2") ||
    !workerSource.includes("idx_blog_articles_editor_queue_order") ||
    !collectionSource.includes("idx_collection_entries_public_order_v2") ||
    !collectionSource.includes("idx_collection_entries_editor_queue_order")) {
  errors.push("Blog and Collection queue/list queries must have indexes matching their exact sort expressions");
}

if (!workerSource.includes("blog_legacy_migration_items") ||
    !workerSource.includes('previous.status!=="failed"') ||
    !workerSource.includes("parseLegacyBlogHtml") ||
    !workerSource.includes("/api/admin/published-page-inventory")) {
  errors.push("legacy blog migration must track each slug, retry failures, preserve rich HTML and expose the protected D1/R2 inventory");
}

const generatedPagesSource = fs.readFileSync(path.join(srcDir, "published-pages.js"), "utf8");

if (!cmsApiSource.includes("AbortController") ||
    !cmsApiSource.includes("DEFAULT_READ_TIMEOUT_MS=10000") ||
    cmsApiSource.includes("if(isRead&&attempt+1<attempts){await wait(350);continue;}") ||
    !cmsApiSource.includes("const attempts=isRead?2:1") ||
    !blogStudioSource.includes('cms-studio-api.js?v=2') ||
    blogStudioSource.includes('fetch("/api/session",{method:"GET"') ||
    !blogStudioSource.includes('id="studioConnectionRetry"') ||
    !blogStudioSource.includes("showStudioConnectionError") ||
    !publicBlogsSource.includes('signal:AbortSignal.timeout(10000)') ||
    !publicCollectionsSource.includes('signal:AbortSignal.timeout(10000)')) {
  errors.push("CMS and public listing requests must have bounded waits, retryable reads, and visible recovery controls");
}
if (!workerSource.includes("signal:AbortSignal.timeout(8000)") ||
    !workerSource.includes("expiresAt:Date.now()+300000") ||
    !workerSource.includes("cachedPublicPage(request,async()=>")) {
  errors.push("session authorization must have a bounded upstream wait and published Blog HTML must use the public edge cache");
}
if (!generatedPagesSource.includes("export async function cachedPublicPage") ||
    !generatedPagesSource.includes("Generated page edge-cache invalidation failed") ||
    !collectionSource.includes("cachedPublicPage(request,async()=>")) {
  errors.push("published Blog and Collection HTML must use short-lived edge caching with regeneration invalidation");
}

const publishedRendererSource = fs.readFileSync(path.join(srcDir, "published-page-renderer.js"), "utf8");
const publishedRelatedCssSource = fs.readFileSync(path.join(publicDir, "blogs/article.css"), "utf8");
const publishedTemplateSource = fs.readFileSync(path.join(srcDir, "published-pages.js"), "utf8");
const collectionEntryTemplateSource = fs.readFileSync(path.join(publicDir, "collection-entry.html"), "utf8");
const generatedTemplateVersion = publishedTemplateSource.match(/GENERATED_PAGE_TEMPLATE_VERSION = "([0-9]+)"/);
const collectionEntryCssVersion = collectionEntryTemplateSource.match(/blogs\/article\.css\?v=([0-9]+)/);
if (!publishedRendererSource.includes("async function loadRelatedRecords") ||
    !publishedRendererSource.includes("LIMIT 5") ||
    !publishedRendererSource.includes("renderRelatedSection(type,relatedRecords)") ||
    !publishedRendererSource.includes('class="related-content-track"') ||
    !publishedRendererSource.includes('class="related-card related-card-all blog-card"') ||
    publishedRendererSource.includes('if (!cards) return ""') ||
    publishedRendererSource.includes("article-bottom") ||
    !generatedTemplateVersion ||
    !collectionEntryCssVersion ||
    !publishedRendererSource.includes('document.addEventListener("wheel"') ||
    !publishedRendererSource.includes('closest(".related-content-track")') ||
    !publishedRendererSource.includes("event.composedPath()") ||
    !publishedRelatedCssSource.includes(".related-content-track{display:flex") ||
    !publishedRelatedCssSource.includes("scroll-snap-type:x mandatory") ||
    !publishedRelatedCssSource.includes("aspect-ratio:2.4/1")) {
  errors.push("published Blog and Collection pages must retain the six-card horizontal related-content carousel, independent Explore All card, working delegated wheel handler, current card proportions, and versioned generated HTML");
}

if (!workerSource.includes('readGeneratedPage(request,env,"blogs",slug,a.updated_at)') ||
    !workerSource.includes('storeGeneratedPage(env,"blogs",slug,html,{updatedAt:published.updated_at})') ||
    !workerSource.includes('deleteGeneratedPage(env,"blogs",a.slug)') ||
    !generatedPagesSource.includes('generated-pages/') ||
    !generatedPagesSource.includes('X-JA-Page-Source') ||
    !generatedPagesSource.includes('If-None-Match')) {
  errors.push("published blogs: HTML must be generated into R2 at publication/update, served from R2, and safely invalidated");
}
if (!workerSource.includes("processPublicationRetries(env)") || !workerSource.includes("enqueuePublicationRetry(db,\"blog\"") || !collectionSource.includes("enqueuePublicationRetry(db,\"collection\"") || !generatedPagesSource.includes("cms_publication_jobs")) errors.push("publication failures must enter a D1 retry queue and be retried by the scheduled Worker");

if (!collectionSource.includes("richTextLength(rawBody)>JA_RICH_BODY_MAX_CHARS") || !collectionSource.includes("Collection text exceeds the 300,000-character limit")) errors.push("src/collections.js: collection API must reject oversized bodies before sanitisation can truncate them");
if (!collectionSource.includes('readGeneratedPage(request,env,"collections",slug,entry.updated_at)') ||
    !collectionSource.includes('storeGeneratedPage(env,"collections",slug,rendered.html') ||
    !collectionSource.includes('deleteGeneratedPage(env,"collections",entry.slug)') ||
    !publishedRendererSource.includes('data-ssr-rendered="true"')) {
  errors.push("published collections: HTML must be generated into R2 at publication/update, served from R2, and safely invalidated");
}
const collectionStudioSource = fs.readFileSync(path.join(publicDir, "collections-studio.js"), "utf8");
if (!collectionStudioSource.includes("editingId,expectedUpdatedAt,featuredImageUrl,thumbnailImageUrl,featuredPosition") || !collectionStudioSource.includes("const loaded=await loadEntry(id)" ) || !collectionStudioSource.includes("expectedUpdatedAt=d.expectedUpdatedAt")) errors.push("public/collections-studio.js: collection recovery must retain record identity, concurrency token and image metadata");
const tableActionsSource = fs.readFileSync(path.join(publicDir, "rich-content-actions.js"), "utf8");
if (!tableActionsSource.includes("buildLogicalTableGrid(rows)") || !tableActionsSource.includes("Array.from(table.rows)") || !tableActionsSource.includes("document.createTextNode(\" \")")) errors.push("public/rich-content-actions.js: table operations must use logical grid positions and preserve merged-cell text separation");
const studioHtmlSource = fs.readFileSync(path.join(publicDir, "blog-studio.html"), "utf8");
const studioControllerSource = fs.readFileSync(path.join(publicDir, "blog-studio.js"), "utf8");
if (!studioHtmlSource.includes('id="seoSearchChecklist"') ||
    !studioHtmlSource.includes('id="seoContentChecklist"') ||
    !studioHtmlSource.includes('id="seoImageChecklist"') ||
    !studioHtmlSource.includes('id="generateKeywordsBtn"') ||
    !studioControllerSource.includes("function generateBlogKeywordSuggestions") ||
    !studioControllerSource.includes("function updateSocialPreview") ||
    !studioHtmlSource.includes('blog-studio.js?v=11')) {
  errors.push("Blog Studio must provide the three-group advisory SEO checklist and content-derived keyword suggestions");
}
const studioSource = studioHtmlSource + "\n" + studioControllerSource;
const collectionsStudioSource = fs.readFileSync(path.join(publicDir, "collections-studio.js"), "utf8");
const cmsStudioSeoSource = fs.readFileSync(path.join(publicDir, "cms-studio-seo.js"), "utf8");
if (!blogStudioControllerSource.includes('cms-studio-seo.js?v=1') ||
    !collectionsStudioSource.includes('cms-studio-seo.js?v=1') ||
    !cmsStudioSeoSource.includes("export function renderCmsSeoChecklistItems") ||
    !cmsStudioSeoSource.includes("export function updateCmsSeoCharacterCounts") ||
    !cmsStudioSeoSource.includes("export function updateCmsSocialPreview") ||
    !studioHtmlSource.includes('id="collectionSeoAssistant"') ||
    !studioHtmlSource.includes('id="collectionSocialPreview"') ||
    !collectionsStudioSource.includes("function updateCollectionSeo()") ||
    !collectionsStudioSource.includes("structuredFromForm()")) {
  errors.push("Blog and Collection SEO UI must use shared checklist, counter and social-preview helpers, with Collection-aware structured-section validation");
}

if (!tableActionsSource.includes("toggleRichEditorQuote") ||
    !tableActionsSource.includes('button[aria-label="Quote"]') ||
    !tableActionsSource.includes("Insert non-breaking space (Ctrl+Shift+Space)") ||
    !tableActionsSource.includes("installNonBreakingSpaceShortcut") ||
    !blogStudioControllerSource.includes('installNonBreakingSpaceShortcut($("articleForm"))') ||
    !collectionsStudioSource.includes('installNonBreakingSpaceShortcut($("collectionForm"))')) {
  errors.push("Blog and Collection rich editors must share the Quote/Unquote toggle and form-wide NBSP shortcut");
}

const cmsQueueDrawerSource = fs.readFileSync(path.join(publicDir, "cms-studio-queue-drawer.js"), "utf8");
const cmsStudioSharedCss = fs.readFileSync(path.join(publicDir, "cms-studio-shared.css"), "utf8");
const cmsInternalLinkingSource = fs.readFileSync(path.join(publicDir, "cms-internal-linking.js"), "utf8");
if (!cmsInternalLinkingSource.includes('import { showCmsToast } from "./cms-image-processing.js"') ||
    !cmsInternalLinkingSource.includes('duration:2000') ||
    cmsInternalLinkingSource.includes('cms-il-all-status') ||
    cmsStudioSharedCss.includes('.cms-il-all-status')) {
  throw new Error("Published-blog catalogue must use the shared two-second CMS toast and must not retain inline status UI.");
}
if (!cmsStudioSharedCss.includes("#excerpt") || !cmsStudioSharedCss.includes("#seoDescription") || !cmsStudioSharedCss.includes("#imagePrompt") || !cmsStudioSharedCss.includes("#collectionSummary") || !cmsStudioSharedCss.includes("#collectionSeoDescription") || !cmsStudioSharedCss.includes("#collectionImagePrompt") || !cmsStudioSharedCss.includes("resize: none !important")) {
  errors.push("public/cms-studio-shared.css: the six short Blog/Collection metadata textareas must remain fixed-size without native resize handles");
}
if (!studioHtmlSource.includes('cms-studio-shared.css?v=12') ||
    !studioHtmlSource.includes('blog-studio.js?v=11') ||
    !studioHtmlSource.includes('class="two cms-title-slug-grid"') ||
    !studioHtmlSource.includes('id="category" list="blogCategoryOptions"') ||
    studioHtmlSource.includes('id="roleTag"') ||
    studioHtmlSource.includes('id="collectionRoleTag"') ||
    studioControllerSource.includes('roleTag') ||
    collectionsStudioSource.includes('collectionRoleTag') ||
    !studioControllerSource.includes('cms-studio-queue-drawer.js?v=2') ||
    !collectionsStudioSource.includes('cms-studio-queue-drawer.js?v=2') ||
    !cmsQueueDrawerSource.includes('window.innerHeight*0.75') ||
    !cmsQueueDrawerSource.includes('header.getBoundingClientRect().bottom') ||
    !cmsQueueDrawerSource.includes('window.addEventListener("scroll"') ||
    !cmsStudioSharedCss.includes('.cms-title-slug-grid')) {
  errors.push("CMS Studio must keep the queue below the sticky header within 75% of the viewport, use responsive title/slug fields and editable categories, and omit redundant role labels");
}
const cmsPublicationSource = fs.readFileSync(path.join(publicDir, "cms-studio-publication.js"), "utf8");
if (!studioControllerSource.includes('import { isCmsPublicationComplete, finalizeCmsPublication } from "./cms-studio-publication.js";') ||
    !collectionsStudioSource.includes('import { isCmsPublicationComplete, finalizeCmsPublication } from "./cms-studio-publication.js";') ||
    !studioControllerSource.includes('if(isCmsPublicationComplete({role,status:result.status}))') ||
    !collectionsStudioSource.includes('const published=isCmsPublicationComplete({role,status:result.status})') ||
    !studioControllerSource.includes('clearTimeout(blogRecoveryTimer);blogRecoveryTimer=null;') ||
    !collectionsStudioSource.includes('clearTimeout(collectionRecoveryTimer);collectionRecoveryTimer=null;') ||
    !cmsPublicationSource.includes('role==="editor"&&status==="published"') ||
    !cmsPublicationSource.includes('storage?.removeItem(recoveryKey)')) {
  errors.push("Blog and Collection publication must cancel pending recovery, remove stale recovery data, and reset only after a confirmed editor publication");
}
const blogClearStart = studioControllerSource.indexOf("function clearForm(){");
const blogClearEnd = studioControllerSource.indexOf("const BLOG_RECOVERY_KEY", blogClearStart);
const blogClearSource = studioControllerSource.slice(blogClearStart, blogClearEnd);
if (blogClearStart < 0 || blogClearEnd < 0 ||
    blogClearSource.indexOf('fields.forEach(x=>$(x).value="")') > blogClearSource.indexOf("updateSocialPreview();updateImageDisplayPreviews();")) {
  errors.push("Blog Studio reset must clear form values before refreshing social and image previews");
}
const richActionsSource = fs.readFileSync(path.join(publicDir, "rich-content-actions.js"), "utf8");
const adminVisitorsSource = fs.readFileSync(path.join(publicDir, "admin-visitors.html"), "utf8");
if (adminVisitorsSource.includes("JASkeletonController") || adminVisitorsSource.includes("statsLoaded") || fs.existsSync(path.join(publicDir, "blog-studio.css")) || fs.existsSync(path.join(publicDir, "skeleton"))) {
  errors.push("obsolete Blog Studio shim and disabled skeleton engine must remain removed");
}
const studioStylesSource = ["cms-studio-layout.css", "cms-studio-rich-content.css", "cms-studio-toolbar.css"]
  .map(file => fs.readFileSync(path.join(publicDir, file), "utf8"))
  .join("\n");
if (studioSource.includes("applyEditorFontSize()") ||
    !studioSource.includes('installRichEditorHistory($("bodyEditor"),()=>{syncEditor();syncBlogTypographyControls();});') ||
    !studioSource.includes('function resetBlogTypography(){const editor=$("bodyEditor");editor.removeAttribute("style");editor.removeAttribute("lang");$("blogFontFamily").value="Inter";}') ||
    !studioSource.includes('syncBlogTypographyControls();resetRichEditorHistory($("bodyEditor"));') ||
    !richActionsSource.includes('style:editor.getAttribute("style"),lang:editor.getAttribute("lang")') ||
    !richActionsSource.includes('byTitle("Text colour")?.closest(".editor-color-palette")') ||
    !richActionsSource.includes('byTitle("Highlight colour")?.closest(".editor-color-palette")') ||
    !richActionsSource.includes('sameEditorState(next,history.current)') ||
    !richActionsSource.includes('whitespace:editor.classList.contains("ja-show-whitespace")') ||
    !richActionsSource.includes('editor.classList.toggle("ja-show-whitespace",!!state.whitespace)') ||
    richActionsSource.includes('editor.addEventListener("input",()=>recordRichEditorChange(editor));') ||
    !richActionsSource.includes('editor.setAttribute("style",state.style)') ||
    !fs.readFileSync(path.join(publicDir, "rich-content-core.js"), "utf8").includes('editor.removeAttribute("style");editor.removeAttribute("lang");') ||
    !studioSource.includes("Original files up to 25 MB are automatically resized and compressed to a featured image under 4.8 MB and a thumbnail under 512 KB.") ||
    !studioHtmlSource.includes('href="/cms-studio-layout.css?v=3"') ||
    !studioHtmlSource.includes('href="/cms-studio-rich-content.css?v=6"') ||
    !studioHtmlSource.includes('href="/cms-studio-toolbar.css?v=13"') ||
    !studioControllerSource.includes('import("./collections-studio.js?v=26")') ||
    !collectionsStudioSource.includes('rich-content-actions.js?v=26') ||
    !collectionsStudioSource.includes("function invalidateCollectionImageUpload()") ||
    !collectionsStudioSource.includes('cms-studio-api.js?v=2') ||
    !collectionsStudioSource.includes('invalidateCollectionImageUpload();$("collectionImageFile").value="";') ||
    !studioSource.includes("function startBlogImageUpload(file=pendingImageFile)") ||
    !studioSource.includes("activeBlogImageFile===file") ||
    !studioSource.includes("await startBlogImageUpload(pendingImageFile)") ||
    !collectionsStudioSource.includes('installRichEditorHistory($("collectionBodyEditor"),()=>{syncCollectionEditor();syncCollectionTypographyControls();});') ||
    !collectionsStudioSource.includes("installCmsRichEditorTools(") ||
    !studioControllerSource.includes("installCmsRichEditorTools(") ||
    !fs.readFileSync(path.join(publicDir, "cms-studio-editor-tools.js"), "utf8").includes("applyRichEditorInlineStyle(editor,property,selectedColor,onChange)") ||
    (collectionsStudioSource.match(/resetRichEditorHistory\(\$\("collectionBodyEditor"\)\);/g)||[]).length < 3) {
  errors.push("Blog and Collection Studios must install shared undo/redo without duplicate input recording, reset typography/history between content records, describe optimized image limits, and refresh shared editor assets");
}

if (studioSource.includes('id="blogLanguage"') || studioSource.includes('id="collectionLanguage"') || collectionsStudioSource.includes('collectionLanguage') || !collectionsStudioSource.includes("function resetCollectionTypography()") || !collectionsStudioSource.includes("syncCollectionTypographyControls()")) errors.push("Blog and Collection Studios must use font-based script rendering without language selectors and must reset/synchronize Collection typography on record changes");

const articleToolbarStart = studioSource.indexOf('aria-label="Article formatting"');
const collectionToolbarStart = studioSource.indexOf('aria-label="Collection entry formatting"');
const articleToolbarEnd = studioSource.indexOf('</div><div class="content-count" aria-live="polite"><span id="wordCount">', articleToolbarStart);
const collectionToolbarEnd = studioSource.indexOf('</div><div class="content-count" aria-live="polite"><span id="collectionWordCount">', collectionToolbarStart);
const articleToolbarMarkup = studioSource.slice(articleToolbarStart, articleToolbarEnd);
const collectionToolbarMarkup = studioSource.slice(collectionToolbarStart, collectionToolbarEnd);
const toolbarLabels = markup => [...markup.matchAll(/<button[^>]*aria-label="([^"]+)"[^>]*>/g)].map(match => match[1]);
if (articleToolbarStart < 0 || collectionToolbarStart < 0 ||
    JSON.stringify(toolbarLabels(articleToolbarMarkup)) !== JSON.stringify(toolbarLabels(collectionToolbarMarkup)) ||
    !studioStylesSource.includes('.editor-toolbar-row .ribbon-line{display:contents!important}') ||
    !studioStylesSource.includes('flex-wrap:wrap!important') ||
    !studioStylesSource.includes('width:36px!important') ||
    !studioStylesSource.includes('width:20px!important') ||
    !studioStylesSource.includes('border:1px solid rgba(107,126,153,.25)!important') ||
    !studioStylesSource.includes('border-color:rgba(69,112,183,.62)') ||
    !richActionsSource.includes('.editor-toolbar-row .ribbon-toolbar') ||
    collectionsStudioSource.includes('installCollectionToolbar();')) {
  errors.push("Blog Studio and Collections Studio must share the same continuous-flow ribbon controls with interactive button borders and no duplicate academic toolbar");
}

if (!studioSource.includes('data-media-delete=') ||
    !studioSource.includes('method:"DELETE"') ||
    !studioSource.includes('featuredImageUrl:im.featuredImageUrl') ||
    !studioSource.includes('confirm("Delete this image')) {
  errors.push("public/blog-studio.html: shared media deletion controls must require explicit confirmation and call the protected Worker endpoint");
}

if (!workerSource.includes("featuredPosition=JSON.stringify(parseImagePosition(d.featured_image_position??a.featured_image_position))") ||
    !workerSource.includes("thumbnailPosition=JSON.stringify(parseImagePosition(d.thumbnail_image_position??a.thumbnail_image_position))")) {
  errors.push("src/worker.js: PUT must validate and persist both image-position settings");
}
if (!workerSource.includes("featuredPosition,thumbnailPosition")) {
  errors.push("src/worker.js: article updates must bind both validated image positions");
}
const imageUploadStart = studioSource.indexOf("async function uploadSelectedBlogImage(");
const imageUploadEnd = studioSource.indexOf('$("blogImageFile").addEventListener("change"', imageUploadStart);
const imageUploadHandler = studioSource.slice(imageUploadStart, imageUploadEnd);
const imageChangeHandlers = [...studioSource.matchAll(/\$\("blogImageFile"\)\.addEventListener\("change"/g)];
if (imageUploadStart < 0 || imageUploadEnd < 0 ||
    !imageUploadHandler.includes("pendingImageFile=file") ||
    !imageUploadHandler.includes("const {featuredBlob,thumbnailBlob,featuredName}=await processCmsImage(file)") ||
    !imageUploadHandler.includes('form.append("featured",featuredBlob,featuredName)') ||
    !imageUploadHandler.includes('form.append("thumbnail",thumbnailBlob,"thumbnail.webp")') ||
    !imageUploadHandler.includes('fetch("/api/cms/images"') ||
    !imageUploadHandler.includes("featuredImageUrl=result.featuredImageUrl") ||
    !imageUploadHandler.includes("thumbnailImageUrl=result.thumbnailImageUrl") ||
    imageChangeHandlers.length !== 1 ||
    !studioSource.includes("const task=uploadSelectedBlogImage(file,uploadToken,controller)")) {
  errors.push("public/blog-studio.html: selected images must be optimized into one featured image and one thumbnail, uploaded once, and both returned URLs retained");
}
const loadArticleStart = studioSource.indexOf("async function loadArticle(id){");
const loadArticleEnd = studioSource.indexOf("\n}", loadArticleStart);
const loadArticleSource = studioSource.slice(loadArticleStart, loadArticleEnd < 0 ? undefined : loadArticleEnd);
if (loadArticleStart < 0 || !loadArticleSource.includes('invalidateBlogImageUpload();$("blogImageFile").value="";')) {
  errors.push("public/blog-studio.html: loading an article must clear any pending image from the previous article");
}
const blogDetailRouteDeclaration = blogApiSource.indexOf("const mt=p.match(/^\\/api\\/cms\\/blogs\\/(\\d+)$/)");
const blogDetailGetHandler = blogApiSource.indexOf('if(mt&&m==="GET")');
if (!workerSource.includes('const columns="id,slug,title,excerpt,category,author,status,is_draft,pinned,created_by_email,created_at,updated_at,published_at,featured_image_url,thumbnail_image_url,featured_image_position,thumbnail_image_position,image_alt,image_prompt,seo_title,seo_description,seo_keywords"') ||
    blogDetailRouteDeclaration < 0 || blogDetailGetHandler < 0 || blogDetailRouteDeclaration > blogDetailGetHandler ||
    !workerSource.includes('body:sanitizeJaRichBody(article.body)')) {
  errors.push("Blog Studio must declare the individual article route before its GET/PUT/DELETE handlers and load permission-checked full article details");
}
if (workerSource.includes("const readerControlsMarkup") || collectionSource.includes("function renderCollectionEntryMarkup") || collectionSource.includes("function renderCollectionBody")) {
  errors.push("obsolete duplicate published-page rendering helpers must remain removed");
}
if (!publicBlogsSource.includes('id="listingStatus"') ||
    !publicBlogsSource.includes("Retry loading articles") ||
    publicBlogsSource.includes("reading-a-birth-chart.html") ||
    publicBlogsSource.includes("shadbala-planetary-strength.html") ||
    !publicBlogsSource.includes('grid.setAttribute("aria-busy","true")')) {
  errors.push("public blog listing must use explicit loading/error/retry states without stale hard-coded fallback articles");
}
if (!blogStudioControllerSource.includes('api("/api/cms/blogs/"+encodeURIComponent(id))') ||
    !blogStudioControllerSource.includes('accountEmail=data.email||accountEmail') ||
    blogStudioControllerSource.includes('fetch("/api/session",{method:"GET"') ||
    !blogStudioControllerSource.includes('await restoreBlogRecovery()') ||
    !blogStudioHtmlSource.includes('id="welcome" class="workspace-status"')) {
  errors.push("Blog Studio must show initial session status and load full article content only when selected");
}

if (!collectionSource.includes('const metadataColumns="id,slug,title,collection_type,summary,author,status,is_draft,created_by_email,created_at,updated_at,published_at,featured_image_url,thumbnail_image_url,featured_image_position,image_alt,seo_title,seo_description,seo_keywords"') ||
    !collectionSource.includes('const detailMatch=p.match(') ||
    !collectionSource.includes('body:sanitizeCollectionRichBody(entry.body)') ||
    collectionSource.includes('SELECT * FROM collection_entries ORDER BY CASE status WHEN \'pending\' THEN 0 WHEN \'published\' THEN 1 ELSE 2 END,updated_at DESC') ||
    !collectionsStudioSource.includes('api("/api/cms/collections/"+encodeURIComponent(id))') ||
    !collectionsStudioSource.includes('async function loadEntry(id){') ||
    !collectionsStudioSource.includes('const loaded=await loadEntry(id)') ||
    !collectionsStudioSource.includes('await restoreCollectionRecovery()') ||
    !collectionsStudioSource.includes('expectedUpdatedAt=d.expectedUpdatedAt')) {
  errors.push("Collection Studio must use a metadata-only queue, permission-checked lazy entry details, and awaited identity/concurrency-safe recovery");
}
const sharedPublishedTemplateSource = fs.readFileSync(path.join(publicDir, "collection-entry.html"), "utf8");
const articleCssSource = fs.readFileSync(path.join(publicDir, "blogs/article.css"), "utf8");
if (!articleCssSource.includes('font-family:Inter,"Noto Serif Devanagari","Noto Sans Devanagari"')) errors.push("published reader typography must render Devanagari through font fallback without requiring language metadata");
const sharedTypographySource = fs.readFileSync(path.join(publicDir, "rich-content-typography.css"), "utf8");
if (!blogStudioHtmlSource.includes('href="/rich-content-typography.css?v=2"') ||
    !sharedPublishedTemplateSource.includes('href="/rich-content-typography.css?v=1"') ||
    !sharedTypographySource.includes(".rich-editor,.reader-content") ||
    !sharedTypographySource.includes(".rich-editor h2,.reader-content h2") ||
    !sharedTypographySource.includes(".rich-editor p,.reader-content p") ||
    !sharedTypographySource.includes("--ja-rich-body-leading:1.8")) {
  errors.push("Blog/Collection editors and published pages must load the canonical shared rich-content typography contract");
}
if (!sharedPublishedTemplateSource.includes('<link rel="stylesheet" href="/footer.css?v=1">') ||
    !sharedPublishedTemplateSource.includes('class="ja-site-footer"') ||
    !sharedPublishedTemplateSource.includes('class="ja-footer-copy"') ||
    !sharedPublishedTemplateSource.includes('class="ja-footer-links"')) {
  errors.push("shared published-page template must load and use the shared footer");
}
const sharedHeaderCssSource = fs.readFileSync(path.join(publicDir, "header.css"), "utf8");
if (!sharedPublishedTemplateSource.includes('<link rel="stylesheet" href="/header.css?v=4">') ||
    !sharedHeaderCssSource.includes(".ja-site-header{") ||
    !sharedHeaderCssSource.includes("position:sticky;top:0;z-index:100") ||
    !sharedHeaderCssSource.includes("background:var(--ja-glass)") ||
    !sharedHeaderCssSource.includes("backdrop-filter:blur(18px) saturate(135%)")) {
  errors.push("shared published-page template and public/header.css must use the canonical translucent sticky header");
}
if (!workerSource.includes("export async function processPublicationRetries") ||
    !workerSource.includes('invalidatePublicListingCache(env,isBlog?"blogs":"collections")')) {
  errors.push("scheduled publication retry must invalidate the matching public Blog/Collection listing only after successful version-fenced publication");
}
if (!publishedRendererSource.includes("export async function renderPublishedPage") ||
    !workerSource.includes('renderPublishedPage("blogs",a,env,url)') ||
    !collectionSource.includes('renderPublishedPage("collections",entry,env,url)')) {
  errors.push("Blog and Collection pages must use the same server-side HTML renderer");
}
if (!sharedHeaderCssSource.includes(".ja-brand{") ||
    !sharedHeaderCssSource.includes(".ja-header-nav{")) {
  errors.push("public/header.css: shared brand and navigation styling must remain available");
}
const siteBaseSource = fs.readFileSync(path.join(publicDir, "site-base.css"), "utf8");
if (!siteBaseSource.includes('background:url("/welcome-background.webp") center/cover no-repeat') ||
    !siteBaseSource.includes("isolation:isolate")) {
  errors.push("public/site-base.css: public content pages must preserve and correctly layer the shared background image");
}
const blogsSource = fs.readFileSync(path.join(publicDir, "blogs.html"), "utf8");
const contentListingCssSource = fs.readFileSync(path.join(publicDir, "content-listing.css"), "utf8");
const collectionsSource = fs.readFileSync(path.join(srcDir, "collections.js"), "utf8");
const collectionsListingSource = fs.readFileSync(path.join(publicDir, "collections.html"), "utf8");
if (!blogsSource.includes('content-listing.css?v=12') || !collectionsListingSource.includes('content-listing.css?v=12')) errors.push("public blog and collection listings must reference the current shared content-listing stylesheet version");
if (!contentListingCssSource.includes(".blog-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));align-items:stretch;gap:20px}") || !contentListingCssSource.includes(".blog-card .card-art{position:relative;width:100%;aspect-ratio:4.1/1")) errors.push("public listing CSS must retain the canonical responsive card grid and 4.1:1 banner geometry");
if (!collectionsSource.includes("thumbnail_image_url TEXT NOT NULL DEFAULT") ||
    !collectionsSource.includes("thumbnail_image_url,featured_image_position") ||
    !collectionsListingSource.includes("a.thumbnail_image_url||a.featured_image_url")) {
  errors.push("collection entries and public collection cards must persist and prefer a separate thumbnail URL");
}
if (!workerSource.includes('thumbnailKey="blogs/"+hash+"/thumbnail.webp"') ||
    !workerSource.includes('thumbnail_image_url IN (?,?,?)') ||
    !workerSource.includes('gracePeriodHours:24')) {
  errors.push("src/worker.js: R2 thumbnail objects must be included in reference-aware delayed deletion");
}

if (!blogsSource.includes('href="/welcome-background.webp" fetchpriority="high"') ||
    !collectionsListingSource.includes('href="/welcome-background.webp" fetchpriority="high"') ||
    !siteBaseSource.includes('background:url("/welcome-background.webp") center/cover no-repeat')) {
  errors.push("Blog and Collection listings must preload the shared welcome background and retain its CSS background layer");
}

if (!blogsSource.includes("a.featured_image_position") ||
    !blogsSource.includes("transform:scale('+fp.zoom+')") ||
    !blogsSource.includes("object-position:") ||
    !blogsSource.includes("aspect-ratio:4.1/1") ||
    !blogsSource.includes("a.thumbnail_image_url||a.featured_image_url") ||
    !blogsSource.includes("const PAGE_SIZE=10") ||
    !collectionsListingSource.includes("const PAGE_SIZE=10") ||
    !blogsSource.includes("const featured=i===0;") ||
    !collectionsListingSource.includes("const featured=i===0;") ||
    !blogsSource.includes("featured-card") ||
    !collectionsListingSource.includes("featured-card") ||
    blogsSource.includes("card-art:before") ||
    blogsSource.includes("card-art:after")) {
  errors.push("public listings: preserve compact 4.1:1 cards, feature the first article on every listing page, and paginate ten items per page");
}

if (!studioSource.includes("let cropCanvas=null") ||
    !studioSource.includes("cropCanvas=$(\"cropCanvas\");cropCtx=cropCanvas.getContext(\"2d\")") ||
    !studioSource.includes("cropRectHeight=cropCanvas.height/4.1")) {
  errors.push("public/blog-studio.html: crop canvas and geometry must be initialized inside the lazy editor initializer");
}

const previewUpdateStart = studioSource.indexOf("function updateImageDisplayPreviews(){");
const previewUpdateEnd = studioSource.indexOf("function updateSocialPreview()", previewUpdateStart);
const previewUpdateSource = studioSource.slice(previewUpdateStart, previewUpdateEnd);
if (!studioSource.includes('class="image-display-previews hidden"') ||
    !studioSource.includes('id="removeBlogImage" type="button">Remove image</button>') ||
    !previewUpdateSource.includes('classList.toggle("hidden",!hasImage)') ||
    !previewUpdateSource.includes('pendingImageFile||featuredImageUrl') ||
    !previewUpdateSource.includes('pendingImageFile?$("blogImagePreview").src:featuredImageUrl') ||
    studioSource.includes("editSquarePosition") ||
    studioSource.includes("thumbnailPosition") ||
    studioSource.includes("thumbnail-image-stage") ||
    !studioSource.includes("processCmsImage(file)") ||
    !studioSource.includes('form.append("thumbnail",thumbnailBlob,"thumbnail.webp")')) {
  errors.push("public/blog-studio.html: only a conditional single-banner preview and shared optimized featured-image/thumbnail upload workflow should remain");
}
if (!workerSource.includes('const form=await request.formData(),featured=form.get("featured"),thumbnail=form.get("thumbnail");') ||
    !workerSource.includes('key="blogs/"+hash+"/featured."+extension') ||
    !workerSource.includes('const thumbnailKey="blogs/"+hash+"/thumbnail.webp"') ||
    !workerSource.includes('env.BLOG_MEDIA.put(key,bytes') ||
    !workerSource.includes('env.BLOG_MEDIA.put(thumbnailKey,thumbnailBytes') ||
    !workerSource.includes('thumbnailImageUrl')) {
  errors.push("src/worker.js: new blog image uploads must store a separate validated R2 thumbnail object and return its URL");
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

const collectionsPageSource = fs.readFileSync(path.join(publicDir, "collections.html"), "utf8");

const collectionsModuleSource = fs.readFileSync(path.join(srcDir, "collections.js"), "utf8");
if (!workerSource.includes('PUBLIC_REVALIDATION = "public, max-age=0, must-revalidate"') ||
    !collectionsModuleSource.includes('PUBLIC_REVALIDATION = "public, max-age=0, must-revalidate"') ||
    !workerSource.includes('If-None-Match') || !collectionsModuleSource.includes('If-None-Match') ||
    !workerSource.includes('status:304') || !collectionsModuleSource.includes('status:304')) {
  errors.push("public content: published blog and collection responses must support ETag revalidation without serving stale copies");
}
if (collectionsPageSource.includes('fetch("/api/collections",{credentials:"same-origin",cache:"no-store"})')) {
  errors.push("public/collections.html: public collection listing must allow browser HTTP caching");
}
if (!publishedRendererSource.includes('data-ssr-rendered="true"') ||
    !collectionEntryTemplateSource.includes('id="collectionArticle"') || collectionEntryTemplateSource.includes('<script type="module">')) {
  errors.push("collection pages: article content must be server-rendered and must not be rebuilt on the client");
}
if (!collectionsModuleSource.includes('renderPublishedPage("collections",entry,env,url)')) {
  errors.push("src/collections.js: shared server-side published-page renderer is missing");
}
if (collectionEntryTemplateSource.includes('dateText(')) {
  errors.push("public/collection-entry.html: public collection fallback fetch must permit HTTP cache revalidation");
}

const wranglerConfig = JSON.parse(fs.readFileSync(path.join(root, "wrangler.jsonc"), "utf8"));
if (!Object.prototype.hasOwnProperty.call(wranglerConfig, "previews")) {
  errors.push("wrangler.jsonc: Cloudflare preview configuration is missing");
}

const visitorAnalyticsSource = fs.readFileSync(path.join(srcDir, "visitor-analytics.js"), "utf8");
const visitorAnalyticsPageSource = fs.readFileSync(path.join(publicDir, "admin-visitors.html"), "utf8");
if (!visitorAnalyticsSource.includes("Cloudflare-AI-Search") || !visitorAnalyticsSource.includes("Cloudflare-AutoRAG") || !visitorAnalyticsSource.includes("business-page-check") || !visitorAnalyticsSource.includes("JobPostReader") || !visitorAnalyticsSource.includes("cloudflare_ai_search_crawler")) {
  errors.push("Visitor Analytics must classify explicit Cloudflare AI Search and named page-check User-Agents in current and historical reporting");
}
if (!visitorAnalyticsPageSource.includes("const PAGE_SIZE=250") || !visitorAnalyticsPageSource.includes("max-height:75vh") || !visitorAnalyticsPageSource.includes("position:sticky") || !visitorAnalyticsPageSource.includes('id="countryFilter"') || !visitorAnalyticsPageSource.includes('id="cityFilter"') || !visitorAnalyticsPageSource.includes('id="viewSort"') || !visitorAnalyticsSource.includes("/api/admin/visitor-filter-options") || !visitorAnalyticsSource.includes("ROW_NUMBER() OVER(PARTITION BY visitor_id") || !visitorAnalyticsSource.includes("first_seen") || !visitorAnalyticsSource.includes("event_count DESC")) {
  errors.push("Visitor Analytics must retain 250-row pagination, a 75vh internally scrolling table, country/city filters and event/unique/active visitor views");
}

const regressionTests = spawnSync(process.execPath, ["--experimental-default-type=module", "--test", "tests/visitor-analytics.test.mjs", "tests/rich-content.test.mjs", "tests/rich-content-word-paste.test.mjs", "tests/cms-local-recovery-ux.test.mjs", "tests/rich-content-table-grid.test.mjs", "tests/rich-content-typography.test.mjs", "tests/rich-content-selection-regression.test.mjs", "tests/rich-content-font-library.test.mjs", "tests/published-pages.test.mjs", "tests/cms-studio-api.test.mjs", "tests/cms-studio-seo.test.mjs", "tests/cms-internal-linking.test.mjs", "tests/cms-worker-routes.test.mjs", "tests/cms-studio-publication.test.mjs", "tests/cms-upload-race.test.mjs", "tests/published-page-renderer.test.mjs", "tests/publication-queue.test.mjs", "tests/publication-retry-worker.test.mjs", "tests/publication-lifecycle.integration.test.mjs", "tests/static-assets-routing.test.mjs", "tests/asset-reference-check.test.mjs", "tests/legacy-blog-migration.test.mjs"], { encoding: "utf8" });
if (regressionTests.status !== 0) errors.push("regression tests: " + (regressionTests.stderr || regressionTests.stdout).trim());
else console.log(regressionTests.stdout.trim());
const assetReferenceCheck = spawnSync(process.execPath, ["scripts/check-asset-references.mjs"], { encoding: "utf8" });
if (assetReferenceCheck.status !== 0) errors.push("static asset reference check: " + (assetReferenceCheck.stderr || assetReferenceCheck.stdout).trim());
else console.log(assetReferenceCheck.stdout.trim());


const researchAppInitSource = fs.readFileSync(path.join(publicDir, "research/js/app-init.js"), "utf8");
const researchShellSource = fs.readFileSync(path.join(publicDir, "research/js/research-shell.js"), "utf8");
const researchLoaderSource = fs.readFileSync(path.join(publicDir, "research/js/planetary-correction-v4-loader.js"), "utf8");
const wranglerAssetsConfig = wranglerConfig.assets;
const workerFirstRules = wranglerAssetsConfig.run_worker_first;
if (!Array.isArray(workerFirstRules) ||
    !workerFirstRules.includes("/*") ||
    (!workerFirstRules.includes("!/welcome-background.webp") || !workerFirstRules.includes("!/images/*.webp") || workerFirstRules.some(rule => /^!\/media\/blogs\//i.test(rule))) ||
    !workerSource.includes('url.pathname.startsWith("/media/blogs/")') ||
    !workerSource.includes("env.BLOG_MEDIA.get(key)")) {
  errors.push("Cloudflare must bypass the known public raster assets while keeping R2-backed /media/blogs/* requests on the Worker");
}
if (!publicBlogsSource.includes('featured?\' loading="eager" fetchpriority="high"\':\' loading="lazy"\'') ||
    !publicCollectionsSource.includes('featured?\' loading="eager" fetchpriority="high"\':\' loading="lazy"\'')) {
  errors.push("The first visible Blog and Collection card image must be eager/high-priority while subsequent images remain lazy-loaded");
}
if (researchShellSource.includes('fetch("/api/session"') ||
    !researchAppInitSource.includes("AbortSignal.timeout(8000)") ||
    !researchLoaderSource.includes("indexedDB") ||
    !researchLoaderSource.includes("force-cache") ||
    !researchLoaderSource.includes("persistentCache:true") ||
    !researchLoaderSource.includes("toString(16)")) {
  errors.push("Research startup must avoid duplicate browser session requests and persist integrity-verified correction data with bounded waits");
}
if (blogStudioHtmlSource.includes('src="/collections-studio.js') ||
    !blogStudioControllerSource.includes('import("./collections-studio.js?v=26")')) {
  errors.push("Collection Studio controller must load only when its tab is first opened");
}
if (!collectionsPageSource.includes("Loading collections…") ||
    !collectionsPageSource.includes("async function loadCollections()") ||
    !collectionsPageSource.includes('retry.addEventListener("click",loadCollections)') ||
    collectionsPageSource.includes('retry.addEventListener("click",()=>location.reload())')) {
  errors.push("Collection listing must expose loading and retry failed requests without reloading the page");
}
if (!publicBlogsSource.includes('cache:"default"')) {
  errors.push("Public blog listing must use the short-lived browser/edge cache");
}

console.log("Checked " + checked.length + " source files.");
if (errors.length) {
  for (const error of errors) console.error("FAIL " + error);
  process.exit(1);
}
console.log("Project syntax and source invariants passed.");
