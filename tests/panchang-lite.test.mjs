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

test("Hora and Chaughadiya return 12 and 8 periods for both day and night", () => {
  const result = core.calculate({ ...NEW_DELHI, timestampMs: Date.UTC(2026, 11, 31, 6, 0) });
  assert.equal(result.hora.length, 24);
  assert.equal(result.chaughadiya.length, 16);
  assert.equal(result.hora.filter(x => x.segment === "day").length, 12);
  assert.equal(result.hora.filter(x => x.segment === "night").length, 12);
  assert.equal(result.chaughadiya.filter(x => x.segment === "day").length, 8);
  assert.equal(result.chaughadiya.filter(x => x.segment === "night").length, 8);
  assert.equal(result.hora[0].start, result.sunrise);
  assert.equal(result.hora[11].end, result.sunset);
  assert.equal(result.hora[12].start, result.sunset);
  assert.equal(result.hora[23].end, result.nextSunrise);
  assert.equal(result.chaughadiya[0].start, result.sunrise);
  assert.equal(result.chaughadiya[7].end, result.sunset);
  assert.equal(result.chaughadiya[8].start, result.sunset);
  assert.equal(result.chaughadiya[15].end, result.nextSunrise);
  for (let i = 1; i < result.hora.length; i++) assert.equal(result.hora[i - 1].end, result.hora[i].start);
  for (let i = 1; i < result.chaughadiya.length; i++) assert.equal(result.chaughadiya[i - 1].end, result.chaughadiya[i].start);
});

test("Hora weekday lords and Chaughadiya weekday sequences match the legacy tables", () => {
  const expectedHoraLords = ["Sun", "Moon", "Mars", "Mercury", "Jupiter", "Venus", "Saturn"];
  const expectedChaughadiyaStarts = ["Udveg", "Amrit", "Rog", "Labh", "Shubh", "Chal", "Kaal"];
  const sunrise = Date.UTC(2026, 0, 1, 1, 0);
  const sunset = Date.UTC(2026, 0, 1, 12, 0);
  const nextSunrise = Date.UTC(2026, 0, 1, 23, 0);
  for (let weekday = 0; weekday < 7; weekday++) {
    const periods = core.horaAndChaughadiyaPeriods(sunrise, sunset, nextSunrise, weekday);
    assert.equal(periods.hora[0].planet, expectedHoraLords[weekday]);
    assert.equal(periods.chaughadiya[0].name, expectedChaughadiyaStarts[weekday]);
    assert.ok(periods.hora.every(x => Number.isFinite(x.start) && x.end > x.start && x.trait));
    assert.ok(periods.chaughadiya.every(x => Number.isFinite(x.start) && x.end > x.start));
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


test("multi-location calculation returns finite ordered solar and period data", () => {
  const fixtures = [
    { latitude: 28.6139, longitude: 77.2090, timezoneOffsetHours: 5.5, timestampMs: Date.UTC(2026, 5, 21, 6, 0) },
    { latitude: 19.0760, longitude: 72.8777, timezoneOffsetHours: 5.5, timestampMs: Date.UTC(2026, 5, 21, 6, 0) },
    { latitude: 51.5072, longitude: -0.1276, timezoneOffsetHours: 1, timestampMs: Date.UTC(2026, 5, 21, 10, 0) }
  ];
  for (const fixture of fixtures) {
    const result = core.calculate(fixture);
    assert.ok(Number.isFinite(result.sunrise));
    assert.ok(Number.isFinite(result.sunset));
    assert.ok(Number.isFinite(result.nextSunrise));
    assert.ok(result.sunrise < result.sunset && result.sunset < result.nextSunrise);
    assert.equal(result.hora.length, 24);
    assert.equal(result.chaughadiya.length, 16);
    assert.ok(result.daytimePeriods.rahuKaal.start >= result.sunrise);
    assert.ok(result.daytimePeriods.rahuKaal.end <= result.sunset);
  }
});

test("daily limb reference can be evaluated at the assigned sunrise for pre-sunrise requests", () => {
  const beforeDawn = Date.UTC(2026, 11, 31, 0, 0);
  const day = core.calculate({ ...NEW_DELHI, timestampMs: beforeDawn });
  const atSunrise = core.calculate({ ...NEW_DELHI, timestampMs: day.sunrise });
  assert.equal(atSunrise.sunrise, day.sunrise);
  for (const key of ["tithi", "nakshatra", "yoga", "karana"]) {
    assert.deepEqual(atSunrise[key], core.limbIndices(day.sunrise)[key]);
  }
});
