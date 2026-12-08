import { JA_RICH_PREFIX } from "../public/rich-content-spec.js";
import { sanitizeRichBody } from "./rich-content.js";

function decodeHtml(value) {
  return String(value ?? "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#(\\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/\\s+/g, " ")
    .trim();
}

function textMatch(html, expression) {
  const match = String(html).match(expression);
  return match ? decodeHtml(match[1].replace(/<[^>]*>/g, " ")) : "";
}

function metaContent(html, key) {
  const escaped = key.replace(/[.*+?^${}()|[\\]\\\\]/g, "\\$&");
  const match = String(html).match(new RegExp('<meta\\b(?=[^>]*(?:name|property)=["\\']' + escaped + '["\\'])[^>]*content=["\\']([^"\\']*)["\\'][^>]*>', "i"))
    || String(html).match(new RegExp('<meta\\b(?=[^>]*content=["\\']([^"\\']*)["\\'])[^>]*(?:name|property)=["\\']' + escaped + '["\\'][^>]*>', "i"));
  return match ? decodeHtml(match[1]) : "";
}

function parseDate(value) {
  if (!value) return "";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? "" : parsed.toISOString();
}

function bylineDate(html) {
  const block = (String(html).match(/<[^>]+class=["'][^"']*\\bbyline\\b[^"']*["'][^>]*>([\\s\\S]*?)<\\/[^>]+>/i) || [])[1] || "";
  const spans = [...block.matchAll(/<span\\b[^>]*>([\\s\\S]*?)<\\/span>/gi)].map(match => decodeHtml(match[1].replace(/<[^>]*>/g, " ")));
  for (const value of spans) {
    const parsed = parseDate(value);
    if (parsed) return parsed;
  }
  return "";
}

function internalBlogImage(html) {
  const candidate = metaContent(html, "og:image") || textMatch(html, /<img\\b[^>]*src=["']([^"']+)["']/i);
  if (/^\\/media\\/blogs\\/[A-Za-z0-9_-]{8,80}\\/featured\\.(?:webp|jpg)$/i.test(candidate)) return candidate;
  return "";
}

export function parseLegacyBlogHtml(html, slug, now = new Date().toISOString()) {
  const source = String(html ?? "");
  const title = textMatch(source, /<h1\\b[^>]*>([\\s\\S]*?)<\\/h1>/i);
  if (!title) throw new Error("Legacy article has no H1 title.");
  const excerpt = textMatch(source, /<p\\b[^>]*class=["'][^"']*\\bdek\\b[^"']*["'][^>]*>([\\s\\S]*?)<\\/p>/i)
    || metaContent(source, "description");
  const eyebrow = textMatch(source, /<p\\b[^>]*class=["'][^"']*\\beyebrow\\b[^"']*["'][^>]*>([\\s\\S]*?)<\\/p>/i);
  const category = eyebrow.includes("·") ? eyebrow.split("·").slice(1).join("·").trim() : "General";
  const author = textMatch(source, /<span\\b[^>]*class=["'][^"']*\\bauthor\\b[^"']*["'][^>]*>([\\s\\S]*?)<\\/span>/i) || "Author Name";

  const contentStart = source.search(/<div\\b[^>]*class=["'][^"']*\\barticle-content\\b[^"']*["'][^>]*>/i);
  if (contentStart < 0) throw new Error("Legacy article content container is missing.");
  const openTag = source.slice(contentStart).match(/^<div\\b[^>]*>/i)?.[0] || "";
  const bodyStart = contentStart + openTag.length;
  const bodyEnd = source.toLowerCase().lastIndexOf("</div></article>");
  if (bodyEnd < bodyStart) throw new Error("Legacy article content container is incomplete.");
  let bodyHtml = source.slice(bodyStart, bodyEnd)
    .replace(/<div\\b[^>]*class=["'][^"']*\\barticle-bottom\\b[^"']*["'][^>]*>[\\s\\S]*?<\\/div>/i, "")
    .trim();
  if (!bodyHtml) throw new Error("Legacy article body is empty.");
  if (bodyHtml.length > 100000 - JA_RICH_PREFIX.length) throw new Error("Legacy article body exceeds the CMS rich-content limit.");
  const body = sanitizeRichBody(JA_RICH_PREFIX + bodyHtml);
  if (!body.startsWith(JA_RICH_PREFIX) || body.length <= JA_RICH_PREFIX.length) throw new Error("Legacy article body could not be converted safely.");

  const publishedAt = parseDate(metaContent(source, "article:published_time"))
    || parseDate(metaContent(source, "datePublished"))
    || bylineDate(source)
    || now;
  const updatedAt = parseDate(metaContent(source, "article:modified_time"))
    || parseDate(metaContent(source, "dateModified"))
    || publishedAt;
  const rawTitle = (source.match(/<title\\b[^>]*>([\\s\\S]*?)<\\/title>/i) || [])[1] || title;
  const seoTitle = decodeHtml(rawTitle).replace(/\\s*\\|\\s*Jupiter Astro\\s*$/i, "").trim();
  const seoDescription = metaContent(source, "description") || excerpt;
  const seoKeywords = metaContent(source, "keywords");
  const image = internalBlogImage(source);
  const imageAlt = textMatch(source, /<img\\b[^>]*alt=["']([^"']*)["'][^>]*>/i);

  return {
    slug, title, excerpt, category: category || "General", author, body,
    created_at: publishedAt, updated_at: updatedAt, published_at: publishedAt,
    featured_image_url: image, thumbnail_image_url: "",
    image_alt: imageAlt, seo_title: seoTitle, seo_description: seoDescription,
    seo_keywords: seoKeywords
  };
}
