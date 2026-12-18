import { sanitizeRichBody, renderMarkdownBody } from "./rich-content.js";
import { buildPublishedFontLinks } from "../public/rich-content-fonts.js";

const SITE_ORIGIN = "https://jupiterastro.in";
const DEFAULT_IMAGE = "/images/jupiter-astro-blog-default.svg";
const TYPE_LABELS = {
  mantra:"Mantras", story:"Ancient Stories", scripture:"Scriptures",
  wisdom:"Traditional Wisdom", aarti:"Aarti", chalisa:"Chalisa",
  stotram:"Stotram", ashtakam:"Ashtakam", "puja-vidhi":"Puja Vidhi", other:"Other"
};
const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, c => ({
  "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
}[c]));
const safeJson = value => JSON.stringify(value).replace(/</g,"\\u003c").replace(/\u2028/g,"\\u2028").replace(/\u2029/g,"\\u2029");
function imagePosition(value) {
  try {
    const p = typeof value === "string" ? JSON.parse(value) : value;
    const n = (v,d,min,max) => Math.max(min,Math.min(max,Number.isFinite(Number(v))?Number(v):d));
    return {x:n(p?.x,50,0,100),y:n(p?.y,50,0,100),zoom:n(p?.zoom,1,1,3)};
  } catch { return {x:50,y:50,zoom:1}; }
}
function formattedDate(value) {
  const date = new Date(value || Date.now());
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone:"Asia/Kolkata", day:"2-digit", month:"short", year:"numeric",
    hour:"2-digit", minute:"2-digit", hourCycle:"h23"
  }).formatToParts(date);
  const p = Object.fromEntries(parts.map(x=>[x.type,x.value]));
  return p.day+"-"+p.month+"-"+p.year+" · "+p.hour+":"+p.minute;
}
function renderHero(record, type) {
  const image = record.featured_image_url || (type === "blogs" ? record.thumbnail_image_url : "") || DEFAULT_IMAGE;
  const alt = record.image_alt || (type === "blogs" ? "Jupiter Astro Blog" : "Jupiter Astro collection image");
  const pos = imagePosition(record.featured_image_position);
  return '<figure class="article-hero"><img src="'+escapeHtml(image)+'" alt="'+escapeHtml(alt)+'" style="object-position:'+pos.x+'% '+pos.y+'%;transform:scale('+pos.zoom+');transform-origin:'+pos.x+'% '+pos.y+'%" loading="eager" fetchpriority="high" decoding="async" onerror="this.onerror=null;this.src=\''+DEFAULT_IMAGE+'\'"></figure>';
}
function renderCollectionDetails(record) {
  let data = {};
  try { data = JSON.parse(record.structured_data || "{}"); } catch {}
  const detail = (label,value,extra="") => value
    ? '<section class="collection-detail"><h2>'+escapeHtml(label)+'</h2><p class="'+extra+'">'+escapeHtml(value).replace(/\n/g,"<br>")+'</p></section>'
    : "";
  const fields = [
    ["Source",data.source],["Tradition",data.tradition],["Scripture",data.scripture],
    ["Chapter",data.chapter],["Verse",data.verse],["Characters",data.characters],
    ["Central teaching",data.lesson],["Transliteration",data.transliteration],
    ["Translation",data.translation],["Word-by-word meaning",data.word_meaning]
  ];
  return detail("Original text",data.sanskrit,"collection-script") +
    fields.map(([label,value])=>detail(label,value)).join("");
}
function renderContent(type, record) {
  const isBlog = type === "blogs";
  const title = record.title || (isBlog ? "Article" : "Collection");
  const description = isBlog ? (record.excerpt || "") : (record.summary || "");
  const category = isBlog ? (record.category || "General") : (TYPE_LABELS[record.collection_type] || "Collections");
  const author = record.author ? " · "+escapeHtml(record.author) : "";
  const dateValue = record.published_at || record.created_at || new Date().toISOString();
  const updated = !!(record.published_at && record.updated_at && record.updated_at > record.published_at);
  const eyebrow = isBlog ? "Jupiter Astro Journal · " : "Jupiter Astro · ";
  const content = (isBlog ? "" : renderCollectionDetails(record)) + renderMarkdownBody(sanitizeRichBody(record.body || ""));
  return '<header class="article-head"><div class="article-meta-row"><p class="eyebrow">'+eyebrow+escapeHtml(category)+author+'</p><p class="date-label">'+(updated?"Last updated":"Published on")+' : '+escapeHtml(formattedDate(dateValue))+'</p></div><h1>'+escapeHtml(title)+'</h1><p class="dek">'+escapeHtml(description)+'</p></header>'+
    renderHero(record,type)+
    '<div class="article-content"><div class="reader-content">'+content+'</div></div>';
}
function renderReaderEngagement(record) {
  return '<section class="reader-engagement" data-reader-engagement data-article-slug="'+escapeHtml(record.slug)+'" aria-labelledby="readerEngagementTitle"><div class="reader-engagement-head"><div><h2 id="readerEngagementTitle">Join the conversation</h2><p class="reader-engagement-intro">Like this article or share a considered comment.</p></div><div class="reader-engagement-actions"><button class="reader-engagement-button" type="button" data-engagement-like disabled>♥ Like</button></div></div><p class="reader-engagement-status" data-engagement-status role="status">Reader engagement is not available yet.</p><div class="reader-engagement-content" data-engagement-content></div><form class="reader-engagement-form" data-engagement-form><label for="readerEngagementComment">Your comment</label><textarea id="readerEngagementComment" maxlength="5000" placeholder="Write a thoughtful comment…" required></textarea><button class="reader-engagement-button primary" type="submit" disabled>Submit comment</button></form></section>';
}

async function loadRelatedRecords(type, record, env) {
  const db = env?.VISITOR_DB;
  if (!db) return [];
  try {
    if (type === "blogs") {
      const result = await db.prepare(
        "SELECT slug,title,excerpt,category,author,published_at,created_at,featured_image_url,thumbnail_image_url FROM blog_articles WHERE status='published' AND slug<>? ORDER BY CASE WHEN category=? THEN 0 ELSE 1 END,pinned DESC,COALESCE(published_at,created_at) DESC LIMIT 5"
      ).bind(record.slug, record.category || "General").all();
      return result.results || [];
    }
    const result = await db.prepare(
      "SELECT slug,title,summary,collection_type,author,published_at,created_at,featured_image_url,thumbnail_image_url FROM collection_entries WHERE status='published' AND slug<>? ORDER BY CASE WHEN collection_type=? THEN 0 ELSE 1 END,COALESCE(published_at,created_at) DESC LIMIT 5"
    ).bind(record.slug, record.collection_type || "wisdom").all();
    return result.results || [];
  } catch (error) {
    console.error("Related content lookup failed", type, record.slug, error);
    return [];
  }
}
function relatedCardDate(value) {
  if (!value) return "";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone:"Asia/Kolkata", weekday:"short", day:"2-digit", month:"short"
  }).format(date);
}
function renderRelatedSection(type, records) {
  const isBlog = type === "blogs";
  const cards = records.map(item => {
    const title = item.title || (isBlog ? "Read article" : "Explore collection");
    const image = item.thumbnail_image_url || item.featured_image_url || DEFAULT_IMAGE;
    const href = (isBlog ? "/blogs/" : "/collections/") + encodeURIComponent(item.slug) + ".html";
    const label = isBlog ? (item.category || "General") : (TYPE_LABELS[item.collection_type] || "Collections");
    const author = item.author || "Jupiter Astro";
    const date = relatedCardDate(item.published_at || item.created_at);
    const byline = escapeHtml(author) + (date ? ' <span class="byline-separator">·</span> <time>' + escapeHtml(date) + '</time>' : "");
    return '<a class="related-card blog-card" href="' + escapeHtml(href) + '">' +
      '<div class="related-card-image card-art has-image"><img src="' + escapeHtml(image) + '" alt="" loading="lazy" decoding="async"></div>' +
      '<div class="related-card-copy card-body"><p class="related-card-label card-category">' + escapeHtml(label) + '</p>' +
      '<h3>' + escapeHtml(title) + '</h3><p class="related-card-byline card-byline">' + byline + '</p></div></a>';
  }).join("");
  const allHref = isBlog ? "/blogs.html" : "/collections.html";
  const allTitle = isBlog ? "Explore all articles" : "Explore all collections";
  const allLabel = "Jupiter Astro";
  const allAction = isBlog ? "View all articles" : "View all collections";
  const allCard = '<a class="related-card related-card-all blog-card" href="' + allHref + '">' +
    '<div class="related-card-all-art card-art"><img class="related-card-all-logo" src="/favicon.svg" alt="Jupiter Astro lotus" loading="lazy" decoding="async"></div>' +
    '<div class="related-card-copy card-body"><p class="related-card-label card-category">' + allLabel + '</p>' +
    '<h3>' + allTitle + '</h3><p class="related-card-byline card-byline">' + allAction + ' <span aria-hidden="true">→</span></p></div></a>';
  return '<section class="related-content" aria-label="' + (isBlog ? "Related articles" : "Related collections") + '">' +
    '<div class="related-content-track" tabindex="0" aria-label="' + (isBlog ? "Related articles" : "Related collections") + '">' + cards + allCard + '</div></section>';
}
function metadata(type, record, url) {
  const isBlog = type === "blogs";
  const title = String(record.seo_title || record.title || (isBlog?"Article":"Collection"));
  const description = String(record.seo_description || (isBlog?record.excerpt:record.summary) || "");
  const keywords = String(record.seo_keywords || "");
  const canonical = SITE_ORIGIN + (isBlog?"/blogs/":"/collections/") + encodeURIComponent(record.slug) + ".html";
  const image = new URL(record.featured_image_url || (isBlog?record.thumbnail_image_url:"") || DEFAULT_IMAGE,SITE_ORIGIN).href;
  const schema = {
    "@context":"https://schema.org",
    "@type":isBlog?"BlogPosting":"Article",
    "headline":title,"description":description,"image":image,
    "author":record.author?{"@type":"Person","name":record.author}:undefined,
    "publisher":{"@type":"Organization","name":"Jupiter Astro","url":SITE_ORIGIN},
    "datePublished":record.published_at||record.created_at,
    "dateModified":record.updated_at||record.published_at||record.created_at,
    "mainEntityOfPage":canonical
  };
  if(isBlog) schema.articleSection=record.category||"General";
  return {title,description,keywords,canonical,image,schema};
}
export async function renderPublishedPage(type, record, env, requestUrl) {
  if(type!=="blogs" && type!=="collections") throw new TypeError("Unsupported published page type.");
  if(!record || !record.slug) throw new TypeError("A published record with a slug is required.");
  const templateUrl = new URL("/collection-entry.html", requestUrl);
  const asset = await env.ASSETS.fetch(new Request(templateUrl.toString(), {
    method:"GET", headers:{"Accept":"text/html"}
  }));
  if(!asset.ok) throw new Error("The shared published-page template could not be loaded.");
  let html = await asset.text();
  const relatedRecords = await loadRelatedRecords(type,record,env);
  const meta = metadata(type,record,requestUrl);
  const navHref = type==="blogs"?"/blogs.html":"/collections.html";
  const navLabel = type==="blogs"?"Back to Blogs":"Back to Collections";
  html = html.replace(/<title>[^<]*<\/title>/i,"<title>"+escapeHtml(meta.title)+" | Jupiter Astro</title>");
  html = html.replace(/<meta name="description" content="[^"]*">/i,'<meta name="description" content="'+escapeHtml(meta.description)+'">');
  const canonicalLink = '<link rel="canonical" href="'+escapeHtml(meta.canonical)+'">';
  if (/<link\\s+rel=["']canonical["']/i.test(html)) {
    html = html.replace(/<link\\s+rel=["']canonical["'][^>]*>/i, canonicalLink);
  } else {
    html = html.replace("</head>", canonicalLink+"</head>");
  }
  html = html.replace(/<header class="ja-site-header">([\s\S]*?)<\/header>/i, match =>
    match.replace(/<a href="[^"]*">Back to Collections<\/a>/i,'<a href="'+navHref+'">'+navLabel+'</a>')
  );
  let articleTemplateReplaced = false;
  let renderedArticleContent = "";
  html = html.replace(
    /<article\b(?=[^>]*\bid=["']collectionArticle["'])[^>]*>[\s\S]*?<\/article>/i,
    () => {
      articleTemplateReplaced = true;
      renderedArticleContent = renderContent(type,record);
      return '<article class="article-card" id="collectionArticle" data-ssr-rendered="true">'+renderedArticleContent+(type==="blogs"?renderReaderEngagement(record):"")+renderRelatedSection(type,relatedRecords)+'</article>';
    }
  );
  if (!articleTemplateReplaced) {
    throw new Error("The shared published-page template is missing its collectionArticle mount point.");
  }
  const social = '<meta name="keywords" content="'+escapeHtml(meta.keywords)+'">'+
    '<meta property="og:type" content="article"><meta property="og:site_name" content="Jupiter Astro">'+
    '<meta property="og:title" content="'+escapeHtml(meta.title)+'"><meta property="og:description" content="'+escapeHtml(meta.description)+'">'+
    '<meta property="og:url" content="'+escapeHtml(meta.canonical)+'"><meta property="og:image" content="'+escapeHtml(meta.image)+'">'+
    '<meta property="og:image:alt" content="'+escapeHtml(record.image_alt || "Jupiter Astro")+'">'+
    '<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="'+escapeHtml(meta.title)+'">'+
    '<meta name="twitter:description" content="'+escapeHtml(meta.description)+'"><meta name="twitter:image" content="'+escapeHtml(meta.image)+'">'+
    '<script type="application/ld+json">'+safeJson(meta.schema)+'</script>';
  const usedFontLinks = buildPublishedFontLinks(renderedArticleContent);
  html = html.replace("</head>",usedFontLinks+social+(type==="blogs"?'<link rel="stylesheet" href="/reader-engagement.css?v=1">' : "")+"</head>");
  // The record is fully server-rendered; remove the old Collection-only client renderer.
  html = html.replace(/<script type="module">[\s\S]*?<\/script>/i,"");
  const contextMenuScript = '<script>(function(){document.addEventListener("contextmenu",function(event){event.preventDefault();},true);function findTrack(event){var path=typeof event.composedPath==="function"?event.composedPath():[];for(var i=0;i<path.length;i++){var item=path[i];if(item&&item.nodeType===1&&item.matches&&item.matches(".related-content-track"))return item;}var target=event.target;return target&&target.nodeType===1&&target.closest?target.closest(".related-content-track"):null;}document.addEventListener("wheel",function(event){if(event.ctrlKey)return;var track=findTrack(event);if(!track)return;var max=track.scrollWidth-track.clientWidth;if(max<=1)return;var deltaX=event.deltaX||0,deltaY=event.deltaY||0;if(!deltaX&&!deltaY)return;var delta;if(event.shiftKey&&deltaY){delta=deltaY;}else if(Math.abs(deltaX)>Math.abs(deltaY)){delta=deltaX;}else{delta=deltaY;}if(event.deltaMode===1)delta*=16;else if(event.deltaMode===2)delta*=track.clientWidth;if(!delta)return;var current=track.scrollLeft;var next=Math.max(0,Math.min(max,current+delta));if(next===current)return;if(event.cancelable)event.preventDefault();track.scrollLeft=next;},{passive:false,capture:true});})();</script>';
  const engagementScript = type==="blogs" ? '<script src="/reader-engagement.js?v=1" defer></script>' : "";\n  html = html.includes("</body>") ? html.replace(/<\/body>/i,engagementScript+contextMenuScript+"</body>") : html+engagementScript+contextMenuScript;
  return {html,headers:asset.headers};
}
