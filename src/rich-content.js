import { JA_RICH_PREFIX } from "../public/rich-content-spec.js";
import { sanitizeRichBody } from "../public/rich-content-sanitize.js";
import { renderMarkdownSource } from "../public/rich-content.js";
export { sanitizeRichBody };
export function renderMarkdownBody(value){
 const source=String(value??"");
 if(source.startsWith(JA_RICH_PREFIX))return sanitizeRichBody(source).slice(JA_RICH_PREFIX.length);
 return renderMarkdownSource(source);
}
