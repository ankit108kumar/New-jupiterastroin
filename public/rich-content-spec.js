// Canonical Jupiter Astro rich-content contract.
export const JA_RICH_PREFIX = "JA-RICH-1:";
export const JA_RICH_BODY_MAX_CHARS = 300000;
export const JA_RICH_TAGS = Object.freeze(["p","div","span","h1","h2","h3","strong","b","em","i","u","s","sup","sub","ul","ol","li","blockquote","br","a","hr","pre","code","details","summary","figure","figcaption","img","table","thead","tbody","tfoot","tr","th","td"]);
export const JA_RICH_TAG_SET = new Set(JA_RICH_TAGS);
export const JA_RICH_BLOCK_TAGS = Object.freeze(["p","div","h1","h2","h3","li","blockquote","pre" ,"details"]);
export const JA_RICH_STYLE_TAGS = Object.freeze(["span","p","div","h1","h2","h3","blockquote","li","td","th"]);
export const JA_RICH_LANGUAGES = Object.freeze(["en","hi","sa"]);
export const JA_RICH_ALIGNMENTS = Object.freeze(["left","center","right","justify"]);
export const JA_RICH_CELL_SPAN_MAX = 20;
