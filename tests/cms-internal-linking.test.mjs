import test from "node:test";
import assert from "node:assert/strict";
import { findAliasMatches, matchesEntityDestination, getPublishedInternalLinkDestinations, fetchPublishedInternalLinkRecords } from "../public/cms-internal-linking.js";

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
