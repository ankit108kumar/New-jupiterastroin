import { sanitizeRichBody as sanitizeCollectionRichBody, renderMarkdownBody } from "./rich-content.js";
import { readGeneratedPage, storeGeneratedPage, deleteGeneratedPage } from "./published-pages.js";
const TYPES = new Set(["mantra","story","scripture","wisdom","aarti","chalisa","stotram","ashtakam","puja-vidhi","other"]);
const SCHEMA = "CREATE TABLE IF NOT EXISTS collection_entries (id INTEGER PRIMARY KEY AUTOINCREMENT,slug TEXT NOT NULL UNIQUE,title TEXT NOT NULL,collection_type TEXT NOT NULL DEFAULT 'wisdom',summary TEXT NOT NULL DEFAULT '',body TEXT NOT NULL,structured_data TEXT NOT NULL DEFAULT '{}',author TEXT NOT NULL DEFAULT '',status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','published','rejected')),created_by_email TEXT NOT NULL,created_at TEXT NOT NULL,updated_at TEXT NOT NULL,published_at TEXT,featured_image_url TEXT NOT NULL DEFAULT '',thumbnail_image_url TEXT NOT NULL DEFAULT '',featured_image_position TEXT NOT NULL DEFAULT '{\"x\":50,\"y\":50,\"zoom\":1}',image_alt TEXT NOT NULL DEFAULT '',seo_title TEXT NOT NULL DEFAULT '',seo_description TEXT NOT NULL DEFAULT '',seo_keywords TEXT NOT NULL DEFAULT '')";
let ready = null;
let seedSamplesReady = null;
export async function ensureCollectionSchema(db) {
  if (!ready) ready = (async()=>{
    await db.prepare(SCHEMA).run();
    for(const [name,type] of [["is_draft","INTEGER NOT NULL DEFAULT 0"],["thumbnail_image_url","TEXT NOT NULL DEFAULT ''"]]){
      try{await db.prepare("ALTER TABLE collection_entries ADD COLUMN "+name+" "+type).run();}
      catch(error){if(!String(error).toLowerCase().includes("duplicate column"))throw error;}
    }
    await db.prepare("CREATE TABLE IF NOT EXISTS collection_seed_state (seed_key TEXT PRIMARY KEY, seeded_at TEXT NOT NULL)").run();
    await db.prepare("CREATE TABLE IF NOT EXISTS collection_entry_revisions (id INTEGER PRIMARY KEY AUTOINCREMENT,entry_id INTEGER NOT NULL,title TEXT NOT NULL,summary TEXT NOT NULL,body TEXT NOT NULL,structured_data TEXT NOT NULL,author TEXT NOT NULL,seo_title TEXT NOT NULL,seo_description TEXT NOT NULL,seo_keywords TEXT NOT NULL,actor_email TEXT NOT NULL,created_at TEXT NOT NULL)").run();
    await db.prepare("CREATE TABLE IF NOT EXISTS cms_audit_log (id INTEGER PRIMARY KEY AUTOINCREMENT,entity_type TEXT NOT NULL,entity_id INTEGER NOT NULL,action TEXT NOT NULL,actor_email TEXT NOT NULL,previous_status TEXT,current_status TEXT,created_at TEXT NOT NULL,summary TEXT NOT NULL DEFAULT '')").run();
  })().catch(error => { ready = null; throw error; });
  await ready;
}
const clean = (v,n) => String(v ?? "").trim().slice(0,n);
function safeCollectionThumbnailUrl(featuredUrl,thumbnailUrl){const featured=String(featuredUrl||"").split("/"),thumbnail=String(thumbnailUrl||"").split("/");return featured.length===5&&thumbnail.length===5&&featured[1]==="media"&&thumbnail[1]==="media"&&featured[2]==="blogs"&&thumbnail[2]==="blogs"&&/^[A-Za-z0-9_-]{8,80}$/.test(featured[3])&&featured[3]===thumbnail[3]&&/^featured\.(?:webp|jpg)$/.test(featured[4])&&thumbnail[4]==="thumbnail.webp"?String(thumbnailUrl):"";}
const slugify = v => String(v || "entry").normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,90) || "entry";
const reply = (data,status=200,extraHeaders={}) => new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store",...extraHeaders}});
const PUBLIC_REVALIDATION = "public, max-age=0, must-revalidate";
async function withPublicEtag(request,response){
  if(request.method!=="GET"||response.status!==200||!response.headers.get("Cache-Control")?.startsWith("public"))return response;
  const body=await response.clone().arrayBuffer();
  const digest=await crypto.subtle.digest("SHA-256",body);
  const etag='"'+Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("")+'"';
  const headers=new Headers(response.headers);
  headers.set("Cache-Control",PUBLIC_REVALIDATION);
  headers.set("ETag",etag);
  const supplied=(request.headers.get("If-None-Match")||"").split(",").map(value=>value.trim());
  if(supplied.includes("*")||supplied.some(value=>value===etag||(value.startsWith("W/")?value.slice(2):value)===etag)){
    headers.delete("Content-Length");
    return new Response(null,{status:304,headers});
  }
  return new Response(body,{status:response.status,statusText:response.statusText,headers});
}
function structured(value) {
  const input=value&&typeof value==="object"&&!Array.isArray(value)?value:{}, limits={source:240,tradition:180,sanskrit:12000,transliteration:6000,translation:6000,word_meaning:10000,characters:2000,lesson:4000,scripture:240,chapter:120,verse:120,image_prompt:2000},out={};
  for(const [key,max] of Object.entries(limits)){const v=clean(input[key],max);if(v)out[key]=v;}
  return out;
}
const samples = [
 {slug:"gayatri-mantra",title:"Gayatri Mantra",type:"mantra",summary:"A Vedic prayer contemplating the illuminating radiance of Savitṛ and seeking clarity of understanding.",data:{source:"Rigveda 3.62.10",tradition:"Vedic tradition",sanskrit:"ॐ भूर्भुवः स्वः ।\nतत्सवितुर्वरेण्यं भर्गो देवस्य धीमहि ।\nधियो यो नः प्रचोदयात् ॥",transliteration:"Om bhūr bhuvaḥ svaḥ; tat savitur vareṇyaṃ bhargo devasya dhīmahi; dhiyo yo naḥ pracodayāt.",translation:"We contemplate the most worthy divine radiance of Savitṛ; may that light inspire and guide our understanding."},body:"# Meaning and contemplation\n\nThe mantra is a prayer for illumination of the intellect. Its central image is the light of Savitṛ, invoked as a source of clarity and discernment.\n\n## A note on recitation\n\nPronunciation, metre and the tradition in which the mantra is received are important. Learners may study the Sanskrit text alongside a reliable Vedic recitation tradition."},
 {slug:"maha-mrityunjaya-mantra",title:"Maha Mrityunjaya Mantra",type:"mantra",summary:"A celebrated Vedic prayer associated with Rudra, healing, protection and release from fear.",data:{source:"Rigveda 7.59.12",tradition:"Vedic tradition · Rudra",sanskrit:"ॐ त्र्यम्बकं यजामहे सुगन्धिं पुष्टिवर्धनम् ।\nउर्वारुकमिव बन्धनान्मृत्योर्मुक्षीय मामृतात् ॥",transliteration:"Om tryambakaṃ yajāmahe sugandhiṃ puṣṭivardhanam; urvārukam iva bandhanān mṛtyor mukṣīya mā’mṛtāt.",translation:"We worship the three-eyed One, fragrant and nourishing. May we be released from the bondage of death, like a ripe fruit from its stem, but not separated from immortality."},body:"# Meaning and contemplation\n\nThe verse addresses Tryambaka, the three-eyed form of Rudra. The image of a ripe fruit naturally released from its stalk expresses freedom from bondage.\n\n## Traditional context\n\nThe mantra occurs in the Rudra-related hymn of the Rigveda. Its recitation and interpretation vary across traditions; the source and pronunciation should be studied with care."},
 {slug:"story-of-dhruva",title:"The Story of Dhruva",type:"story",summary:"The account of a young seeker whose resolve, devotion and discipline become a lasting example in the Purāṇic tradition.",data:{source:"Bhāgavata Purāṇa · Canto 4",tradition:"Purāṇic narrative",characters:"Dhruva, Sunīti, Suruci, King Uttānapāda, Nārada and Viṣṇu",lesson:"The story explores perseverance, devotion, the transformation of hurt into spiritual resolve, and the limits of worldly recognition."},body:"# A young seeker\n\nDhruva, a young prince, is deeply hurt after being denied the place he seeks beside his father. His mother Sunīti guides him toward a higher purpose rather than resentment.\n\n## Guidance and practice\n\nIn the forest, the sage Nārada tests and then guides Dhruva. The child undertakes focused austerity and devotion to Viṣṇu.\n\n## The blessing\n\nViṣṇu appears before Dhruva and grants him an enduring place in the cosmic order. The narrative remembers Dhruva as a symbol of steadfastness. This is a concise retelling; consult the cited Purāṇic chapters for the full account."},
 {slug:"nachiketa-and-yama",title:"Nachiketa and Yama",type:"story",summary:"A young student's fearless questions lead to a teaching on the Self, discernment and the difference between the lasting and the transient.",data:{source:"Kaṭha Upaniṣad · Chapters 1–2",tradition:"Upaniṣadic teaching",characters:"Nachiketa, Vājaśravasa and Yama",lesson:"The dialogue contrasts śreyas (the truly beneficial) with preyas (the immediately pleasant), and invites inquiry into the nature of the Self."},body:"# The question that remained\n\nNachiketa observes the ritual gifts made by his father and asks what will become of him. His questioning leads him to the abode of Yama, the teacher of the mystery of death.\n\n## The three boons\n\nYama offers Nachiketa three boons. For the final boon, Nachiketa asks what happens after death. Yama first tests his resolve by offering worldly rewards, but the student remains committed to knowledge.\n\n## The teaching\n\nYama explains the distinction between what is merely pleasant and what is truly beneficial, and teaches Nachiketa about the Self. This summary follows the broad narrative of the Kaṭha Upaniṣad; the original dialogue is the primary source."},
 {slug:"bhagavad-gita-2-47",title:"Bhagavad Gita · Chapter 2, Verse 47",type:"scripture",summary:"A foundational verse on action, responsibility and freedom from attachment to the fruits of work.",data:{source:"Bhagavad Gita 2.47",tradition:"Mahābhārata · Bhīṣma Parva",scripture:"Bhagavad Gita",chapter:"2 · Sāṅkhya Yoga",verse:"47",sanskrit:"कर्मण्येवाधिकारस्ते मा फलेषु कदाचन ।\nमा कर्मफलहेतुर्भूर्मा ते सङ्गोऽस्त्वकर्मणि ॥",transliteration:"karmaṇy evādhikāras te mā phaleṣu kadācana; mā karma-phala-hetur bhūr mā te saṅgo ’stv akarmaṇi.",translation:"Your sphere of choice is action, not a claim over its results. Do not make the fruits of action your sole motive, and do not become attached to inaction.",word_meaning:"karmaṇi — in action; eva — indeed; adhikāraḥ — scope or right; te — your; mā — do not; phaleṣu — in the fruits; kadācana — at any time."},body:"# Context\n\nKṛṣṇa speaks to Arjuna as he struggles with the demands of action and responsibility. The verse forms part of a wider teaching on disciplined action.\n\n## Understanding the teaching\n\nThe verse does not ask a person to abandon outcomes or responsibility. It redirects attention to the integrity of action while loosening possessiveness toward results. It also cautions against using non-action as an escape.\n\n## Study note\n\nRead this verse with the surrounding verses of Chapter 2. Its meaning is best understood within the Gītā’s wider discussion of duty, discernment and yoga."}
];
export async function seedCollectionSamples(db) {
  if (!seedSamplesReady) {
    seedSamplesReady = (async () => {
      const seeded=await db.prepare("SELECT seed_key FROM collection_seed_state WHERE seed_key=?").bind("initial-samples-v1").first();
      if(seeded)return;
      const stamp="2026-12-05T00:00:00.000Z";
      for(const row of samples) await db.prepare("INSERT OR IGNORE INTO collection_entries(slug,title,collection_type,summary,body,structured_data,author,status,created_by_email,created_at,updated_at,published_at) VALUES(?,?,?,?,?,?,?,'published','samples@jupiterastro.in',?,?,?)").bind(row.slug,row.title,row.type,row.summary,row.body,JSON.stringify(row.data),"",stamp,stamp,stamp).run();
      await db.prepare("INSERT OR IGNORE INTO collection_seed_state(seed_key,seeded_at) VALUES(?,?)").bind("initial-samples-v1",new Date().toISOString()).run();
    })().catch(error => { seedSamplesReady=null; throw error; });
  }
  await seedSamplesReady;
}
export async function collectionsApi(request,env,url,auth,cleanupMedia) {
  const db=env.VISITOR_DB;if(!db)return reply({ok:false,error:"Collections database is unavailable."},503);
  await ensureCollectionSchema(db);await seedCollectionSamples(db);
  const p=url.pathname,m=request.method;
  if(p==="/api/collections"&&m==="GET"){const r=await db.prepare("SELECT id,slug,title,collection_type,summary,structured_data,author,status,created_at,updated_at,published_at,featured_image_url,thumbnail_image_url,featured_image_position,image_alt FROM collection_entries WHERE status='published' ORDER BY published_at DESC,created_at DESC").all();return withPublicEtag(request,reply({ok:true,entries:r.results||[]},200,{"Cache-Control":PUBLIC_REVALIDATION}));}
  if(p.startsWith("/api/collections/")&&m==="GET"){const slug=decodeURIComponent(p.slice("/api/collections/".length));const a=await db.prepare("SELECT * FROM collection_entries WHERE slug=? AND status='published'").bind(slug).first();return a?withPublicEtag(request,reply({ok:true,entry:{...a,body:sanitizeCollectionRichBody(a.body)}},200,{"Cache-Control":PUBLIC_REVALIDATION})):reply({ok:false,error:"Collection entry not found."},404);}
  if(!p.startsWith("/api/cms/collections"))return reply({ok:false,error:"Not found."},404);
  let user;try{user=await auth.protectedResearchIdentity(request,env);}catch(e){console.error("Collections session validation failed",e);return reply({ok:false,error:"Unable to validate your Jupiter Astro session."},503);}
  if(!user)return reply({ok:false,error:"Your Jupiter Astro session has expired. Please sign in again."},401);
  const editor=auth.BLOG_EDITORS.has(user.email);
  if(p==="/api/cms/collections"&&m==="GET"){const r=editor?await db.prepare("SELECT * FROM collection_entries ORDER BY CASE status WHEN 'pending' THEN 0 WHEN 'published' THEN 1 ELSE 2 END,updated_at DESC").all():await db.prepare("SELECT * FROM collection_entries WHERE created_by_email=? ORDER BY updated_at DESC").bind(user.email).all();const entries=(r.results||[]).map(entry=>({...entry,status:Number(entry.is_draft)?"draft":entry.status,body:sanitizeCollectionRichBody(entry.body)}));return reply({ok:true,role:editor?"editor":"contributor",email:user.email,entries});}
  if(p==="/api/cms/collections"&&m==="POST"){
    const d=await request.json().catch(()=>null);if(!d)return reply({ok:false,error:"Invalid request."},400);
    const rawBody=String(d.body??"");if(rawBody.length>100000)return reply({ok:false,error:"Collection content exceeds the 100,000-character limit. Shorten the entry before saving."},413);
    const title=clean(d.title,180),body=sanitizeCollectionRichBody(rawBody,100000),type=TYPES.has(d.collection_type)?d.collection_type:"wisdom",summary=clean(d.summary,420),data=structured(d.structured_data),author=clean(d.author,120),image=clean(d.featured_image_url,500),thumbnail=safeCollectionThumbnailUrl(image,clean(d.thumbnail_image_url,500)),position=JSON.stringify(d.featured_image_position||{x:50,y:50,zoom:1}),alt=clean(d.image_alt,240),seoTitle=clean(d.seo_title,180),seoDescription=clean(d.seo_description,320),seoKeywords=clean(d.seo_keywords,500);
    if(!title||!body)return reply({ok:false,error:"Title and content are required."},400);
    let slug=slugify(d.slug||title),base=slug,n=1;while(await db.prepare("SELECT id FROM collection_entries WHERE slug=?").bind(slug).first())slug=base+"-"+(++n);
    const now=new Date().toISOString(),isDraft=d.save_draft===true||d.status==="draft",status=!isDraft&&editor&&d.publish===true?"published":"pending";
    const inserted=await db.prepare("INSERT INTO collection_entries(slug,title,collection_type,summary,body,structured_data,author,status,is_draft,created_by_email,created_at,updated_at,published_at,featured_image_url,thumbnail_image_url,featured_image_position,image_alt,seo_title,seo_description,seo_keywords) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)").bind(slug,title,type,summary,body,JSON.stringify(data),author,status,isDraft?1:0,user.email,now,now,status==="published"?now:null,image,thumbnail,position,alt,seoTitle,seoDescription,seoKeywords).run();await db.prepare("INSERT INTO cms_audit_log(entity_type,entity_id,action,actor_email,previous_status,current_status,created_at,summary) VALUES(?,?,?,?,?,?,?,?)").bind("collection",Number(inserted.meta?.last_row_id||0),isDraft?"save_draft":status==="published"?"publish":"submit",user.email,null,isDraft?"draft":status,now,editor?clean(d.review_note,1000)||title:title).run();
    if(status==="published"){try{const published=await db.prepare("SELECT * FROM collection_entries WHERE id=?").bind(Number(inserted.meta?.last_row_id||0)).first();if(published){const rendered=await buildCollectionPageHtml(published,env,url,request.headers);if(rendered)await storeGeneratedPage(env,"collections",slug,rendered.html,{updatedAt:published.updated_at});}}catch(error){console.error("Published collection HTML generation failed",slug,error);}}
    return reply({ok:true,slug,status:isDraft?"draft":status,message:isDraft?"Draft saved.":status==="published"?"Collection entry published.":"Collection entry submitted for approval."},201);
  }
  const revisionMatch=p.match(/^\/api\/cms\/collections\/(\d+)\/revisions$/);if(revisionMatch&&m==="GET"){const revisionId=Number(revisionMatch[1]),entry=await db.prepare("SELECT created_by_email FROM collection_entries WHERE id=?").bind(revisionId).first();if(!entry)return reply({ok:false,error:"Collection entry not found."},404);if(!editor&&String(entry.created_by_email||"").toLowerCase()!==String(user.email||"").toLowerCase())return reply({ok:false,error:"Not authorised."},403);const revisions=await db.prepare("SELECT id,title,summary,body,structured_data,author,seo_title,seo_description,seo_keywords,actor_email,created_at FROM collection_entry_revisions WHERE entry_id=? ORDER BY id DESC LIMIT 50").bind(revisionId).all();const audit=await db.prepare("SELECT action,actor_email,previous_status,current_status,created_at,summary FROM cms_audit_log WHERE entity_type=? AND entity_id=? ORDER BY id DESC LIMIT 50").bind("collection",revisionId).all();return reply({ok:true,revisions:revisions.results||[],audit:audit.results||[]});}
  const match=p.match(/^\/api\/cms\/collections\/(\d+)$/);
  if(match&&m==="PUT"){
    const id=Number(match[1]),d=await request.json().catch(()=>null),entry=await db.prepare("SELECT * FROM collection_entries WHERE id=?").bind(id).first();if(!d||!entry)return reply({ok:false,error:"Collection entry not found."},404);const owner=String(entry.created_by_email||"").toLowerCase()===String(user.email||"").toLowerCase();if(!editor&&(!owner||!["pending","draft"].includes(Number(entry.is_draft)?"draft":entry.status)))return reply({ok:false,error:"Contributors may edit only their own pending submissions or drafts."},403);if(!d.expected_updated_at||d.expected_updated_at!==entry.updated_at)return reply({ok:false,error:"This collection changed after you opened it. Reload before saving."},409);
    const rawBody=String(d.body??"");if(rawBody.length>100000)return reply({ok:false,error:"Collection content exceeds the 100,000-character limit. Shorten the entry before saving."},413);
    const title=clean(d.title,180),body=sanitizeCollectionRichBody(rawBody,100000),type=TYPES.has(d.collection_type)?d.collection_type:entry.collection_type,summary=clean(d.summary,420),data=structured(d.structured_data),author=clean(d.author,120),image=clean(d.featured_image_url,500),thumbnail=safeCollectionThumbnailUrl(image,clean(d.thumbnail_image_url,500)),position=JSON.stringify(d.featured_image_position||entry.featured_image_position),alt=clean(d.image_alt,240),seoTitle=clean(d.seo_title,180),seoDescription=clean(d.seo_description,320),seoKeywords=clean(d.seo_keywords,500),isDraft=d.save_draft===true||d.status==="draft",status=isDraft?(entry.status==="published"?"pending":entry.status):(editor&&["pending","published","rejected"].includes(d.status)?d.status:entry.status),slug=slugify(d.slug||entry.slug),now=new Date().toISOString();
    if(!title||!body)return reply({ok:false,error:"Title and content are required."},400);
    if(await db.prepare("SELECT id FROM collection_entries WHERE slug=? AND id<>?").bind(slug,id).first())return reply({ok:false,error:"Collection URL already exists."},409);
    if(entry.status==="published"||slug!==entry.slug){try{await deleteGeneratedPage(env,"collections",entry.slug);if(slug!==entry.slug)await deleteGeneratedPage(env,"collections",slug);}catch(error){console.error("Unable to invalidate published collection HTML",entry.slug,error);return reply({ok:false,error:"The existing published page could not be safely refreshed. Please retry."},503);}}
    await db.prepare("INSERT INTO collection_entry_revisions(entry_id,title,summary,body,structured_data,author,seo_title,seo_description,seo_keywords,actor_email,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)").bind(id,entry.title,entry.summary,entry.body,entry.structured_data,entry.author,entry.seo_title,entry.seo_description,entry.seo_keywords,user.email,now).run();await db.prepare("UPDATE collection_entries SET slug=?,title=?,collection_type=?,summary=?,body=?,structured_data=?,author=?,status=?,is_draft=?,updated_at=?,published_at=?,featured_image_url=?,thumbnail_image_url=?,featured_image_position=?,image_alt=?,seo_title=?,seo_description=?,seo_keywords=? WHERE id=?").bind(slug,title,type,summary,body,JSON.stringify(data),author,status,isDraft?1:0,now,status==="published"?(entry.published_at||now):null,image,thumbnail,position,alt,seoTitle,seoDescription,seoKeywords,id).run();await db.prepare("INSERT INTO cms_audit_log(entity_type,entity_id,action,actor_email,previous_status,current_status,created_at,summary) VALUES(?,?,?,?,?,?,?,?)").bind("collection",id,isDraft?"save_draft":status==="published"?"publish":status==="rejected"?"reject":"update",user.email,Number(entry.is_draft)?"draft":entry.status,isDraft?"draft":status,now,editor?clean(d.review_note,1000)||title:title).run();
    if(status==="published"){try{const published=await db.prepare("SELECT * FROM collection_entries WHERE id=?").bind(id).first();if(published){const rendered=await buildCollectionPageHtml(published,env,url,request.headers);if(rendered)await storeGeneratedPage(env,"collections",slug,rendered.html,{updatedAt:published.updated_at});}}catch(error){console.error("Published collection HTML regeneration failed",slug,error);}}
    await cleanupMedia([entry.featured_image_url,entry.thumbnail_image_url]);return reply({ok:true,status:isDraft?"draft":status,updated_at:now,message:"Collection entry updated."});
  }
  if(match&&m==="DELETE"){
    if(!editor)return reply({ok:false,error:"Only authorised editors can delete collection entries."},403);
    const id=Number(match[1]),entry=await db.prepare("SELECT slug,title,status,featured_image_url,thumbnail_image_url FROM collection_entries WHERE id=?").bind(id).first();if(entry){try{await deleteGeneratedPage(env,"collections",entry.slug);}catch(error){console.error("Unable to remove generated collection HTML",entry.slug,error);return reply({ok:false,error:"The published page could not be safely removed. Please retry."},503);}}if(entry)await db.prepare("INSERT INTO cms_audit_log(entity_type,entity_id,action,actor_email,previous_status,current_status,created_at,summary) VALUES(?,?,?,?,?,?,?,?)").bind("collection",id,"delete",user.email,entry.status,null,new Date().toISOString(),entry.title).run();await db.prepare("DELETE FROM collection_entries WHERE id=?").bind(id).run();if(entry)await cleanupMedia([entry.featured_image_url,entry.thumbnail_image_url]);return reply({ok:true});
  }
  return reply({ok:false,error:"Not found."},404);
}

const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function renderCollectionBody(value){return renderMarkdownBody(value);}

function renderCollectionEntryMarkup(entry){
  const data=(()=>{try{return JSON.parse(entry.structured_data||"{}")}catch{return {}}})();
  const labels={mantra:"Mantras",story:"Ancient Stories",scripture:"Scriptures",wisdom:"Traditional Wisdom",aarti:"Aarti",chalisa:"Chalisa",stotram:"Stotram",ashtakam:"Ashtakam","puja-vidhi":"Puja Vidhi",other:"Other"};
  const type=labels[entry.collection_type]||"Collections",dateValue=entry.published_at||entry.created_at;
  let date="";
  if(dateValue){const parts=new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Kolkata",day:"2-digit",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date(dateValue));const values=Object.fromEntries(parts.map(part=>[part.type,part.value]));date=values.day+"-"+values.month+"-"+values.year+" · "+values.hour+":"+values.minute;}
  const updated=!!(entry.published_at&&entry.updated_at&&entry.updated_at>entry.published_at);
  const detail=(label,value,extra="")=>value?'<section class="collection-detail"><h2>'+label+'</h2><p class="'+extra+'">'+escapeHtml(value).replace(/\n/g,"<br>")+'</p></section>':"";
  const image=(()=>{let pos={x:50,y:50,zoom:1};try{pos=JSON.parse(entry.featured_image_position||"{}")}catch{}const num=(v,d,min,max)=>Math.max(min,Math.min(max,Number.isFinite(Number(v))?Number(v):d));const x=num(pos.x,50,0,100),y=num(pos.y,50,0,100),zoom=num(pos.zoom,1,1,3),imageUrl=entry.featured_image_url||"/images/jupiter-astro-blog-default.svg";return '<figure class="article-hero"><img src="'+escapeHtml(imageUrl)+'" alt="'+escapeHtml(entry.image_alt||"Jupiter Astro collection image")+'" style="object-position:'+x+'% '+y+'%;transform:scale('+zoom+');transform-origin:'+x+'% '+y+'%" loading="eager" fetchpriority="high" decoding="async" onerror="this.onerror=null;this.src=\'/images/jupiter-astro-blog-default.svg\'"></figure>';})();
  const fields=[["Source",data.source],["Tradition",data.tradition],["Scripture",data.scripture],["Chapter",data.chapter],["Verse",data.verse],["Characters",data.characters],["Central teaching",data.lesson],["Transliteration",data.transliteration],["Translation",data.translation],["Word-by-word meaning",data.word_meaning]];
  return '<header class="article-head"><div class="article-meta-row"><p class="eyebrow">Jupiter Astro · '+escapeHtml(type)+(entry.author?' · '+escapeHtml(entry.author):"")+'</p><p class="date-label">'+(updated?"Last updated":"Published on")+' : '+escapeHtml(date)+'</p></div><h1>'+escapeHtml(entry.title)+'</h1><p class="dek">'+escapeHtml(entry.summary)+'</p></header>'+image+'<div class="article-content"><div class="reader-content">'+detail("Original text",data.sanskrit,"collection-script")+fields.map(field=>detail(field[0],field[1])).join("")+renderCollectionBody(entry.body)+'</div><div class="article-bottom"><a href="/collections.html">← Back to Collections</a><a href="/collections.html">Explore more collections →</a></div></div>';
}

async function buildCollectionPageHtml(entry,env,url,requestHeaders=new Headers()) {
  const templateUrl=new URL("/collection-entry.html",url);
  const asset=await env.ASSETS.fetch(new Request(templateUrl.toString(),{method:"GET",headers:requestHeaders}));
  if(!asset.ok)return null;
  let html=await asset.text();
  const title=String(entry.seo_title||entry.title||"Collection").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const description=String(entry.seo_description||entry.summary||"Explore traditional knowledge at Jupiter Astro.").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const canonical="https://jupiterastro.in/collections/"+encodeURIComponent(entry.slug)+".html";
  const image=new URL(entry.featured_image_url||"/images/jupiter-astro-blog-default.svg","https://jupiterastro.in").href;
  const structured=JSON.stringify({"@context":"https://schema.org","@type":"Article","headline":entry.seo_title||entry.title,"description":entry.seo_description||entry.summary,"image":image||undefined,"author":entry.author?{"@type":"Person","name":entry.author}:undefined,"publisher":{"@type":"Organization","name":"Jupiter Astro","url":"https://jupiterastro.in"},"datePublished":entry.published_at||entry.created_at,"dateModified":entry.updated_at||entry.published_at||entry.created_at,"mainEntityOfPage":canonical}).replace(/</g,"\\u003c");
  const safeEntry={...entry,body:sanitizeCollectionRichBody(entry.body)};
  const payload=JSON.stringify(safeEntry).replace(/</g,"\\u003c").replace(/\\u2028/g,"\\\\u2028").replace(/\\u2029/g,"\\\\u2029");
  html=html.replace(/<title>[^<]*<\\/title>/i,"<title>"+title+" | Jupiter Astro</title>");
  html=html.replace('<article class="article-card" id="collectionArticle"><div class="collection-loading">Loading collection entry…</div></article>','<article class="article-card" id="collectionArticle" data-ssr-rendered="true">'+renderCollectionEntryMarkup(safeEntry)+'</article>');
  html=html.replace(/<meta name="description" content="[^"]*">/i,'<meta name="description" content="'+description+'">');
  html=html.replace("</head>",'<link rel="canonical" href="'+canonical+'"><meta property="og:type" content="article"><meta property="og:site_name" content="Jupiter Astro"><meta property="og:title" content="'+title+'"><meta property="og:description" content="'+description+'"><meta property="og:url" content="'+canonical+'">'+(image?'<meta property="og:image" content="'+image+'"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="'+image+'">':'<meta name="twitter:card" content="summary">')+'<meta name="twitter:title" content="'+title+'"><meta name="twitter:description" content="'+description+'"><script type="application/ld+json">'+structured+'</script><script id="collection-entry-data" type="application/json">'+payload+'</script></head>');
  html=html.replace("</head>",'<meta name="keywords" content="'+escapeHtml(entry.seo_keywords||"")+'></head>');
  const contextMenuScript='<script>(function(){document.addEventListener("contextmenu",function(event){event.preventDefault();},true);})();</script>';
  html=html.includes("</body>")?html.replace(/<\\/body>/i,contextMenuScript+"</body>"):html+contextMenuScript;
  return {html,headers:asset.headers};
}

export async function collectionPageRoute(request,env,url) {
  const slug=decodeURIComponent(url.pathname.slice("/collections/".length).replace(/\\.html$/,""));
  const generated=await readGeneratedPage(request,env,"collections",slug);
  if(generated)return generated;
  const db=env.VISITOR_DB;if(!db)return null;await ensureCollectionSchema(db);await seedCollectionSamples(db);
  const entry=await db.prepare("SELECT * FROM collection_entries WHERE slug=? AND status='published'").bind(slug).first();
  if(!entry)return new Response("Collection entry not found.",{status:404,headers:{"Content-Type":"text/plain; charset=utf-8","Cache-Control":"no-store"}});
  const rendered=await buildCollectionPageHtml(entry,env,url,request.headers);
  if(!rendered)return new Response("Collection page template is unavailable.",{status:503,headers:{"Content-Type":"text/plain; charset=utf-8","Cache-Control":"no-store"}});
  try{await storeGeneratedPage(env,"collections",slug,rendered.html,{updatedAt:entry.updated_at});}catch(error){console.error("Legacy collection HTML backfill failed",slug,error);}
  const headers=new Headers(rendered.headers);headers.set("Content-Type","text/html; charset=utf-8");headers.set("Cache-Control",PUBLIC_REVALIDATION);
  return withPublicEtag(request,new Response(rendered.html,{status:200,headers}));
}
