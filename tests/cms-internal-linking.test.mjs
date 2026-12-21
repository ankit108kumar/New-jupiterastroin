import test from "node:test";
import assert from "node:assert/strict";
import { findAliasMatches, matchesEntityDestination } from "../public/cms-internal-linking.js";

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
