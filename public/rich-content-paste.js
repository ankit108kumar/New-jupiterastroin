/**
 * Normalize Microsoft Office clipboard HTML before it enters either rich editor.
 * Office's global style blocks must be removed with their contents (not unwrapped),
 * while semantic document structure is retained for the shared JA-RICH serializer.
 */
export function normalizeRichPasteHtml(source) {
  const template = document.createElement("template");
  template.innerHTML = String(source ?? "");
  const root = template.content;
  const officeMarkup = /(?:\bclass\s*=\s*["'][^"']*\bMso[A-Za-z0-9_-]*|\bmso-[a-z-]+\s*:|\bWordSection\d+|urn:schemas-microsoft-com:office)/i.test(String(source ?? ""));
  if (!officeMarkup) return String(source ?? "");

  root.querySelectorAll("style,script,meta,link,title,xml,head,base,iframe,object,embed").forEach(node => node.remove());
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_COMMENT);
  const comments = [];
  while (walker.nextNode()) comments.push(walker.currentNode);
  comments.forEach(node => node.remove());

  // Remove Office-only namespace elements but keep their readable children.
  root.querySelectorAll("*").forEach(node => {
    const tag = node.tagName.toLowerCase();
    if (tag.includes(":") || /^o:p$/i.test(tag)) {
      node.replaceWith(...node.childNodes);
      return;
    }
    for (const attr of [...node.attributes]) {
      const name = attr.name.toLowerCase();
      if (name === "class" || name === "style" || name.startsWith("mso-") ||
          name.startsWith("xmlns") || name.startsWith("o:") ||
          name.startsWith("w:") || name.startsWith("v:") ||
          name === "lang" && !/^(en|hi|sa)$/i.test(attr.value)) {
        node.removeAttribute(attr.name);
      }
    }
  });

  // Office span wrappers have no semantic value once their visual styles are removed.
  root.querySelectorAll("span").forEach(node => {
    if (!node.attributes.length) node.replaceWith(...node.childNodes);
  });
  return template.innerHTML;
}
