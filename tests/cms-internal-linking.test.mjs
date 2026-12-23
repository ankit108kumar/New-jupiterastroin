import test from "node:test";
import assert from "node:assert/strict";
import { findAliasMatches, matchesEntityDestination, getPublishedInternalLinkDestinations, fetchPublishedInternalLinkRecords, getAllPublishedBlogs, getAbsoluteInternalLinkUrl } from "../public/cms-internal-linking.js";

test("destination matching requires complete words rather than substrings", () => {
  assert.equal(matchesEntityDestination({ title: "Sunrise meditation", slug: "sunrise-meditation" }, ["Sun"]), false);
  assert.equal(matchesEntityDestination({ title: "The Sun in Vedic Astrology", slug: "sun-in-vedic-astrology" }, ["Sun"]), true);
  assert.equal(matchesEntityDestination({ title: "Ashwini Nakshatra", slug: "ashwini-nakshatra" }, ["Ashwini Nakshatra"]), true);
});

test("destination matching accepts punctuation and slug separators as boundaries", () => {
  assert.equal(matchesEntityDestination({ title: "Jupiter: Guru and Wisdom", slug: "jupiter-guru-wisdom" }, ["Jupiter"]), true);
  assert.equal(matchesEntityDestination({ title: "The Jupiterian", slug: "the-jupiterian" }, ["Jupiter"]), false);
});

test("overlapping aliases count a phrase only once and prefer the longer phrase", () => {
  const matches = findAliasMatches("Ashwini Nakshatra is important; Ashwini is the first nakshatra.", ["Ashwini", "Ashwini Nakshatra"]);
  assert.equal(matches.length, 2);
  assert.deepEqual(matches.map(match => match.phrase), ["Ashwini Nakshatra", "Ashwini"]);
});

test("repeated non-overlapping occurrences are counted independently", () => {
  const matches = findAliasMatches("Sun, Moon and Sun.", ["Sun", "Surya"]);
  assert.equal(matches.length, 2);
  assert.deepEqual(matches.map(match => match.start), [0, 14]);
});

test("Hindi aliases retain Unicode word boundaries", () => {
  assert.equal(matchesEntityDestination({ title: "सूर्य ग्रह का प्रभाव", slug: "surya-grah-prabhav" }, ["सूर्य"]), true);
  assert.equal(findAliasMatches("सूर्य और चंद्र", ["सूर्य"]).length, 1);
});


test("published Blog and Collection destinations are both eligible and retain their own routes", () => {
  const records = [
    { id: 1, status: "published", slug: "sun-vedic-blog", title: "Sun in Vedic Astrology", contentType: "blog" },
    { id: 2, status: "published", slug: "sun-collection", title: "Sun: A collection", contentType: "collection" },
    { id: 3, status: "draft", slug: "sun-draft", title: "Sun draft", contentType: "blog" },
    { id: 4, status: "published", slug: "moon-blog", title: "Moon", contentType: "blog" }
  ];
  const destinations = getPublishedInternalLinkDestinations(records, 99, "blog");
  const sun = destinations.filter(item => item.entity.label === "Sun");
  assert.deepEqual(sun.map(item => item.url).sort(), [
    "/blogs/sun-vedic-blog.html",
    "/collections/sun-collection.html"
  ]);
  assert.equal(destinations.some(item => item.item.id === 3), false);
});

test("current record is excluded only from its own content type", () => {
  const records = [
    { id: 8, status: "published", slug: "sun-blog", title: "Sun", contentType: "blog" },
    { id: 8, status: "published", slug: "sun-collection", title: "Sun", contentType: "collection" }
  ];
  const destinations = getPublishedInternalLinkDestinations(records, 8, "blog");
  assert.equal(destinations.some(item => item.item.contentType === "blog"), false);
  assert.equal(destinations.some(item => item.item.contentType === "collection"), true);
});

test("published destination loader combines public Blog and Collection listings", async () => {
  const calls = [];
  const records = await fetchPublishedInternalLinkRecords(async path => {
    calls.push(path);
    return {
      ok: true,
      json: async () => path === "/api/blogs"
        ? { articles: [{ id: 1, slug: "sun-blog", title: "Sun", status: "published" }] }
        : { entries: [{ id: 2, slug: "moon-collection", title: "Moon", status: "published" }] }
    };
  });
  assert.deepEqual(calls.sort(), ["/api/blogs", "/api/collections"]);
  assert.deepEqual(records.map(item => item.contentType).sort(), ["blog", "collection"]);
});

test("all published blogs list excludes collections, drafts and incomplete records", () => {
 const records=[
  {id:1,contentType:"blog",status:"published",slug:"older-blog",title:"Older Blog",publishedAt:"2026-01-01"},
  {id:2,contentType:"blog",status:"published",slug:"newer-blog",title:"Newer Blog",publishedAt:"2026-12-01"},
  {id:3,contentType:"collection",status:"published",slug:"collection",title:"Collection"},
  {id:4,contentType:"blog",status:"draft",slug:"draft",title:"Draft"},
  {id:5,contentType:"blog",status:"published",title:"Missing slug"}
 ];
 assert.deepEqual(getAllPublishedBlogs(records).map(item=>item.slug),["newer-blog","older-blog"]);
});


test("forced refresh bypasses the 30-second published-record cache", async () => {
 let calls=0;
 const fetcher=async path=>{
  calls++;
  return {ok:true,json:async()=>path==="/api/blogs"?{articles:[{id:calls,slug:"fresh-blog",title:"Fresh",status:"published"}]}:{entries:[]}};
 };
 await fetchPublishedInternalLinkRecords(fetcher,{forceRefresh:true,strict:true});
 assert.equal(calls,2);
 await fetchPublishedInternalLinkRecords(fetcher);
 assert.equal(calls,2);
 await fetchPublishedInternalLinkRecords(fetcher,{forceRefresh:true,strict:true});
 assert.equal(calls,4);
});

test("strict refresh fails when either published listing endpoint fails", async () => {
 const fetcher=async path=>path==="/api/blogs"
  ? {ok:true,json:async()=>({articles:[]})}
  : {ok:false,json:async()=>({})};
 await assert.rejects(fetchPublishedInternalLinkRecords(fetcher,{forceRefresh:true,strict:true}),/Could not load published collection destinations/);
});

test("internal link destinations are inserted as fully-qualified same-site URLs", () => {
  assert.equal(getAbsoluteInternalLinkUrl("/blogs/ashlesha-nakshatra-story.html", "https://jupiterastro.in"), "https://jupiterastro.in/blogs/ashlesha-nakshatra-story.html");
  assert.equal(getAbsoluteInternalLinkUrl("/collections/sun-collection.html", "https://jupiterastro.in"), "https://jupiterastro.in/collections/sun-collection.html");
  assert.throws(() => getAbsoluteInternalLinkUrl("https://example.com/elsewhere", "https://jupiterastro.in"), /current site/);
});
