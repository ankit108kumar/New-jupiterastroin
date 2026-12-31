import test from "node:test";
import assert from "node:assert/strict";
import core from "../public/panchang-lite.js";

const NEW_DELHI = { latitude: 28.6139, longitude: 77.2090, timezoneOffsetHours: 5.5 };

test("legacy analytical longitude model returns finite sidereal longitudes and Lahiri ayanamsa", () => {
  const value = core.longitudesAt(Date.UTC(2026, 11, 31, 6, 0));
  for (const key of ["sun", "moon", "ayanamsa"]) assert.ok(Number.isFinite(value[key]), key);
  assert.ok(value.sun >= 0 && value.sun < 360);
  assert.ok(value.moon >= 0 && value.moon < 360);
  assert.ok(value.ayanamsa > 20 && value.ayanamsa < 30);
});

test("Panchang limbs remain within valid index ranges", () => {
  const limbs = core.limbIndices(Date.UTC(2026, 11, 31, 6, 0));
  assert.ok(limbs.tithi.index >= 0 && limbs.tithi.index <= 29);
  assert.ok(limbs.nakshatra.index >= 0 && limbs.nakshatra.index <= 26);
  assert.ok(limbs.nakshatra.pada >= 1 && limbs.nakshatra.pada <= 4);
  assert.ok(limbs.yoga.index >= 0 && limbs.yoga.index <= 26);
  assert.ok(limbs.karana.index >= 0 && limbs.karana.index <= 59);
});

test("New Delhi calculation returns ordered sunrise, sunset and next sunrise", () => {
  const result = core.calculate({ ...NEW_DELHI, timestampMs: Date.UTC(2026, 11, 31, 6, 0) });
  assert.ok(result.sunrise < result.sunset);
  assert.ok(result.sunset < result.nextSunrise);
  assert.equal(result.timezoneOffsetHours, 5.5);
  assert.ok(result.sunrise > Date.UTC(2026, 11, 30));
  assert.ok(result.sunrise < Date.UTC(2026, 11, 31));
});

test("pre-sunrise instant is assigned to the previous sunrise-based Vedic day", () => {
  const beforeDawn = Date.UTC(2026, 11, 31, 0, 0);
  const result = core.calculate({ ...NEW_DELHI, timestampMs: beforeDawn });
  assert.ok(result.sunrise < beforeDawn);
  assert.ok(beforeDawn < result.sunset);
  assert.equal(new Date(result.sunrise + 5.5 * 3600000).getUTCDate(), 30);
});

test("daytime kaal periods are each one eighth of the daylight interval", () => {
  const result = core.calculate({ ...NEW_DELHI, timestampMs: Date.UTC(2026, 11, 31, 6, 0) });
  const duration = (result.sunset - result.sunrise) / 8;
  for (const key of ["rahuKaal", "gulikaKaal", "yamaghanta"]) {
    const slot = result.daytimePeriods[key];
    assert.ok(Math.abs((slot.end - slot.start) - duration) < 1);
    assert.ok(slot.start >= result.sunrise && slot.end <= result.sunset);
  }
});

test("Gandanta covers exactly the six traditional 3°20′ junction zones", () => {
  const zones = [
    [0, "Ashwini"], [116 + 2 / 3, "Ashlesha"], [120, "Magha"],
    [236 + 2 / 3, "Jyeshtha"], [240, "Mula"], [356 + 2 / 3, "Revati"]
  ];
  for (const [start, nakshatra] of zones) {
    const midpoint = start + (10 / 3) / 2;
    const result = core.gandantaForLongitude(midpoint);
    assert.equal(result.active, true);
    assert.equal(result.nakshatra, nakshatra);
    assert.ok(Math.abs((result.end - result.start) - (10 / 3)) < 1e-10);
  }
  assert.equal(core.gandantaForLongitude(20).active, false);
  assert.equal(core.gandantaForLongitude(119.999).nakshatra, "Ashlesha");
  assert.equal(core.gandantaForLongitude(120).nakshatra, "Magha");
  assert.equal(core.constants.NAKSHATRAS.length, 27);
});

test("invalid geographic input and unavailable sunrise fail explicitly", () => {
  assert.throws(() => core.calculate({ timestampMs: Date.UTC(2026, 0, 1), latitude: 91, longitude: 0 }), RangeError);
  assert.throws(() => core.calculate({ timestampMs: Date.UTC(2026, 0, 1), latitude: 91, longitude: 0, timezoneOffsetHours: 0 }), RangeError);
});
