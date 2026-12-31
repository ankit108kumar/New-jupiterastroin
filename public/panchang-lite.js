/* Jupiter Astro lightweight Panchang calculation core.
 * Extracted from the legacy jupiter-astro public Kundali engine:
 * - analytical Sun/Moon longitude model and Lahiri ayanamsa;
 * - NOAA sunrise/sunset calculation;
 * - Panchang limb and daytime kaal formulas.
 *
 * Deliberately excludes chart generation, other planetary calculations,
 * correction-v4 reconciliation, UI, authentication and external data.
 * Accuracy is limited by the underlying low-precision analytical ephemeris
 * and NOAA solar approximation; this is not a Swiss Ephemeris replacement.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.JupiterAstroPanchangCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const DAY = 86400000;
  const RAD = Math.PI / 180;
  const TITHI_NAMES = ["Pratipada","Dwitiya","Tritiya","Chaturthi","Panchami","Shashthi","Saptami","Ashtami","Navami","Dashami","Ekadashi","Dwadashi","Trayodashi","Chaturdashi","Purnima"];
  const YOGA_NAMES = ["Vishkambha","Priti","Ayushman","Saubhagya","Shobhana","Atiganda","Sukarma","Dhriti","Shula","Ganda","Vriddhi","Dhruva","Vyaghata","Harshana","Vajra","Siddhi","Vyatipata","Variyana","Parigha","Shiva","Siddha","Sadhya","Shubha","Shukla","Brahma","Indra","Vaidhriti"];
  const KARANA_NAMES = ["Kimstughna","Bava","Balava","Kaulava","Taitila","Garaja","Vanija","Vishti","Bava","Balava","Kaulava","Taitila","Garaja","Vanija","Vishti","Bava","Balava","Kaulava","Taitila","Garaja","Vanija","Vishti","Bava","Balava","Kaulava","Taitila","Garaja","Vanija","Vishti","Bava","Balava","Kaulava","Taitila","Garaja","Vanija","Vishti","Bava","Balava","Kaulava","Taitila","Garaja","Vanija","Vishti","Bava","Balava","Kaulava","Taitila","Garaja","Vanija","Vishti","Bava","Balava","Kaulava","Taitila","Garaja","Vanija","Vishti","Shakuni","Chatushpada","Naga"];
  const NAKSHATRAS = ["Ashwini","Bharani","Krittika","Rohini","Mrigashira","Ardra","Punarvasu","Pushya","Ashlesha","Magha","Purva Phalguni","Uttara Phalguni","Hasta","Chitra","Swati","Vishakha","Anuradha","Jyeshtha","Mula","Purva Ashadha","Uttara Ashadha","Shravana","Dhanishta","Shatabhisha","Purva Bhadrapada","Uttara Bhadrapada","Revati"];
  const rev = x => ((x % 360) + 360) % 360;
  const sind = x => Math.sin(x * RAD);
  const cosd = x => Math.cos(x * RAD);
  const atan2d = (y, x) => Math.atan2(y, x) / RAD;

  function kepler(M, e) {
    let E = M + e / RAD * sind(M) * (1 + e * cosd(M));
    for (let k = 0; k < 30; k++) {
      const dE = (E - e / RAD * sind(E) - M) / (1 - e * cosd(E));
      E -= dE;
      if (Math.abs(dE) < 1e-7) break;
    }
    return E;
  }

  function sunPos(d) {
    const w = 282.9404 + 4.70935e-5 * d;
    const e = 0.016709 - 1.151e-9 * d;
    const M = rev(356.0470 + 0.9856002585 * d);
    const E = kepler(M, e);
    const xv = cosd(E) - e, yv = Math.sqrt(1 - e * e) * sind(E);
    const v = atan2d(yv, xv), r = Math.hypot(xv, yv), lon = rev(v + w);
    return { lon, M, w, x: r * cosd(lon), y: r * sind(lon) };
  }

  function moonLon(d, sun) {
    const N = 125.1228 - 0.0529538083 * d, i = 5.1454;
    const w = 318.0634 + 0.1643573223 * d, e = 0.054900;
    const M = rev(115.3654 + 13.0649929509 * d);
    const E = kepler(M, e);
    const xv = 60.2666 * (cosd(E) - e), yv = 60.2666 * Math.sqrt(1 - e * e) * sind(E);
    const v = atan2d(yv, xv), r = Math.hypot(xv, yv);
    const xh = r * (cosd(N) * cosd(v + w) - sind(N) * sind(v + w) * cosd(i));
    const yh = r * (sind(N) * cosd(v + w) + cosd(N) * sind(v + w) * cosd(i));
    let lon = atan2d(yh, xh);
    const Ms = sun.M, Ls = Ms + sun.w, Lm = M + w + N, D = Lm - Ls, F = Lm - N;
    lon += -1.274 * sind(M - 2 * D) + 0.658 * sind(2 * D) - 0.186 * sind(Ms)
      - 0.059 * sind(2 * M - 2 * D) - 0.057 * sind(M - 2 * D + Ms) + 0.053 * sind(M + 2 * D)
      + 0.046 * sind(2 * D - Ms) + 0.041 * sind(M - Ms) - 0.035 * sind(D)
      - 0.031 * sind(M + Ms) - 0.015 * sind(2 * F - 2 * D) + 0.011 * sind(M - 4 * D);
    return rev(lon);
  }

  function lahiri(jd) {
    const T = (jd - 2451545) / 36525;
    return 23.857092 + (5028.796195 * T + 1.1054348 * T * T) / 3600;
  }

  function longitudesAt(timestampMs) {
    if (!Number.isFinite(timestampMs)) throw new TypeError("timestampMs must be finite");
    const jd = timestampMs / DAY + 2440587.5;
    const d = jd - 2451543.5;
    const sun = sunPos(d);
    const tropicalSun = sun.lon;
    const tropicalMoon = moonLon(d, sun);
    const ayanamsa = lahiri(jd);
    return { jd, ayanamsa, sun: rev(tropicalSun - ayanamsa), moon: rev(tropicalMoon - ayanamsa) };
  }

  function calculateSunEventUTC(dayStartMs, latitude, longitude, isSunrise) {
    if (![dayStartMs, latitude, longitude].every(Number.isFinite) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
    const date = new Date(dayStartMs);
    const year = date.getUTCFullYear(), month = date.getUTCMonth(), day = date.getUTCDate();
    const startOfYear = Date.UTC(year, 0, 1);
    const dayOfYear = Math.floor((Date.UTC(year, month, day) - startOfYear) / DAY) + 1;
    const gamma = 2 * Math.PI / 365 * (dayOfYear - 1);
    const eqTime = 229.18 * (0.000075 + 0.001868 * Math.cos(gamma) - 0.032077 * Math.sin(gamma) - 0.014615 * Math.cos(2 * gamma) - 0.040849 * Math.sin(2 * gamma));
    const decl = 0.006918 - 0.399912 * Math.cos(gamma) + 0.070257 * Math.sin(gamma) - 0.006758 * Math.cos(2 * gamma) + 0.000907 * Math.sin(2 * gamma) - 0.002697 * Math.cos(3 * gamma) + 0.001480 * Math.sin(3 * gamma);
    const latRad = latitude * RAD, zenith = 90.833 * RAD;
    const denominator = Math.cos(latRad) * Math.cos(decl);
    if (Math.abs(denominator) < 1e-12) return null;
    const cosHourAngle = (Math.cos(zenith) - Math.sin(latRad) * Math.sin(decl)) / denominator;
    if (cosHourAngle < -1 || cosHourAngle > 1) return null;
    const hourAngle = Math.acos(cosHourAngle) / RAD;
    const solarNoonUTCMinutes = 720 - 4 * longitude - eqTime;
    const eventUTCMinutes = isSunrise ? solarNoonUTCMinutes - 4 * hourAngle : solarNoonUTCMinutes + 4 * hourAngle;
    return dayStartMs + eventUTCMinutes * 60000;
  }

  function localMidnight(timestampMs, timezoneOffsetHours) {
    const shifted = new Date(timestampMs + timezoneOffsetHours * 3600000);
    return Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate());
  }

  function limbIndices(timestampMs) {
    const p = longitudesAt(timestampMs);
    const diff = rev(p.moon - p.sun), sum = rev(p.sun + p.moon);
    const tithiIndex = Math.min(29, Math.floor(diff / 12));
    const nakshatraIndex = Math.min(26, Math.floor(p.moon / (360 / 27)));
    const yogaIndex = Math.floor(sum / (360 / 27)) % 27;
    const karanaIndex = Math.min(59, Math.floor(diff / 6));
    return {
      tithi: { index: tithiIndex, paksha: tithiIndex < 15 ? "Shukla" : "Krishna", name: tithiIndex === 14 ? "Purnima" : tithiIndex === 29 ? "Amavasya" : TITHI_NAMES[tithiIndex % 15] },
      nakshatra: { index: nakshatraIndex, name: NAKSHATRAS[nakshatraIndex], pada: Math.floor((p.moon % (360 / 27)) / (360 / 108)) + 1 },
      yoga: { index: yogaIndex, name: YOGA_NAMES[yogaIndex] },
      karana: { index: karanaIndex, name: KARANA_NAMES[karanaIndex] }
    };
  }

  function gandantaForLongitude(moon) {
    const span = 10 / 3;
    const zones = [
      { start: 0, end: span, junction: "Pisces–Aries", nakshatra: "Ashwini", edge: "beginning" },
      { start: 116 + 2 / 3, end: 120, junction: "Cancer–Leo", nakshatra: "Ashlesha", edge: "end" },
      { start: 120, end: 123 + 1 / 3, junction: "Cancer–Leo", nakshatra: "Magha", edge: "beginning" },
      { start: 236 + 2 / 3, end: 240, junction: "Scorpio–Sagittarius", nakshatra: "Jyeshtha", edge: "end" },
      { start: 240, end: 243 + 1 / 3, junction: "Scorpio–Sagittarius", nakshatra: "Mula", edge: "beginning" },
      { start: 356 + 2 / 3, end: 360, junction: "Pisces–Aries", nakshatra: "Revati", edge: "end" }
    ];
    const zone = zones.find(z => moon >= z.start && moon < z.end);
    return zone ? { active: true, ...zone, longitude: moon } : { active: false, longitude: moon };
  }

  function gandantaAt(timestampMs) {
    return gandantaForLongitude(longitudesAt(timestampMs).moon);
  }

  function daytimePeriods(sunrise, sunset, weekday) {
    const dayEighth = (sunset - sunrise) / 8;
    const rahu = [8, 2, 7, 5, 6, 4, 3][weekday];
    const gulika = [6, 5, 4, 3, 2, 1, 0][weekday];
    const yama = [4, 3, 2, 1, 0, 6, 5][weekday];
    const period = slot => ({ start: sunrise + (slot - 1) * dayEighth, end: sunrise + slot * dayEighth });
    const muhurta = (sunset - sunrise) / 15;
    return {
      rahuKaal: period(rahu),
      gulikaKaal: { start: sunrise + gulika * dayEighth, end: sunrise + (gulika + 1) * dayEighth },
      yamaghanta: { start: sunrise + yama * dayEighth, end: sunrise + (yama + 1) * dayEighth },
      abhijitMuhurta: weekday === 3 ? null : { start: sunrise + 7 * muhurta, end: sunrise + 8 * muhurta }
    };
  }

  function horaAndChaughadiyaPeriods(sunrise, sunset, nextSunrise, weekday) {
    if (![sunrise, sunset, nextSunrise, weekday].every(Number.isFinite) ||
        !(sunrise < sunset && sunset < nextSunrise) || !Number.isInteger(weekday) || weekday < 0 || weekday > 6) {
      throw new RangeError("Valid sunrise, sunset, next sunrise and weekday are required");
    }
    const cycle = ["Udveg", "Chal", "Labh", "Amrit", "Kaal", "Shubh", "Rog"];
    const chaughadiyaDayStart = [0, 3, 6, 2, 5, 1, 4];
    const weekdayHoraStart = [0, 3, 6, 2, 5, 1, 4];
    const planets = ["Sun", "Venus", "Mercury", "Moon", "Saturn", "Jupiter", "Mars"];
    const horaTraits = {
      Sun: "Vigorous", Moon: "Gentle", Mars: "Aggressive", Mercury: "Quick",
      Jupiter: "Fruitful", Venus: "Beneficial", Saturn: "Sluggish"
    };
    const chaughadiya = [];
    const hora = [];
    function appendSegment(start, end, isDay) {
      const duration = end - start;
      const base = chaughadiyaDayStart[weekday];
      const chStart = isDay ? base : (base + 5) % 7;
      for (let i = 0; i < 8; i++) {
        const index = (chStart + i * (isDay ? 1 : 5)) % 7;
        chaughadiya.push({
          start: start + i * duration / 8,
          end: start + (i + 1) * duration / 8,
          name: cycle[index],
          segment: isDay ? "day" : "night",
          period: i + 1
        });
      }
      const horaStart = weekdayHoraStart[weekday];
      const horaDuration = duration / 12;
      const firstPlanet = isDay ? horaStart : (horaStart + 12) % 7;
      for (let i = 0; i < 12; i++) {
        const planet = planets[(firstPlanet + i) % 7];
        hora.push({
          start: start + i * horaDuration,
          end: start + (i + 1) * horaDuration,
          planet,
          trait: horaTraits[planet],
          segment: isDay ? "day" : "night",
          period: i + 1
        });
      }
    }
    appendSegment(sunrise, sunset, true);
    appendSegment(sunset, nextSunrise, false);
    return { chaughadiya, hora };
  }

  function calculate(input) {
    const timestampMs = input && input.timestampMs;
    const latitude = input && input.latitude;
    const longitude = input && input.longitude;
    const timezoneOffsetHours = input && input.timezoneOffsetHours !== undefined ? input.timezoneOffsetHours : 5.5;
    if (![timestampMs, latitude, longitude, timezoneOffsetHours].every(Number.isFinite)) throw new TypeError("timestampMs, latitude, longitude and timezoneOffsetHours must be finite numbers");
    if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180 || Math.abs(timezoneOffsetHours) > 14) throw new RangeError("Location or timezone is outside supported bounds");

    let dayStart = localMidnight(timestampMs, timezoneOffsetHours);
    let sunrise = calculateSunEventUTC(dayStart, latitude, longitude, true);
    if (!Number.isFinite(sunrise)) throw new RangeError("Sunrise is unavailable for this date and location");
    if (timestampMs < sunrise) {
      dayStart -= DAY;
      sunrise = calculateSunEventUTC(dayStart, latitude, longitude, true);
    }
    const sunset = calculateSunEventUTC(dayStart, latitude, longitude, false);
    const nextSunrise = calculateSunEventUTC(dayStart + DAY, latitude, longitude, true);
    if (![sunrise, sunset, nextSunrise].every(Number.isFinite) || !(sunrise < sunset && sunset < nextSunrise)) throw new RangeError("Valid sunrise/sunset boundaries are unavailable");

    const localDate = new Date(sunrise + timezoneOffsetHours * 3600000);
    const weekday = localDate.getUTCDay();
    const limbs = limbIndices(timestampMs);
    const p = longitudesAt(timestampMs);
    return {
      timestampMs, latitude, longitude, timezoneOffsetHours,
      sunrise, sunset, nextSunrise, weekday,
      sunLongitude: p.sun, moonLongitude: p.moon, ayanamsa: p.ayanamsa,
      ...limbs,
      gandanta: gandantaAt(timestampMs),
      daytimePeriods: daytimePeriods(sunrise, sunset, weekday),
      ...horaAndChaughadiyaPeriods(sunrise, sunset, nextSunrise, weekday),
      calculation: { ephemeris: "legacy-jupiter-astro-analytical-sun-moon", ayanamsa: "Lahiri", sunriseSunset: "NOAA-approximation", timeScale: "UTC epoch milliseconds; display in supplied fixed UTC offset" }
    };
  }

  return Object.freeze({ calculate, longitudesAt, limbIndices, gandantaAt, gandantaForLongitude, calculateSunEventUTC, daytimePeriods, horaAndChaughadiyaPeriods, constants: Object.freeze({ NAKSHATRAS, TITHI_NAMES, YOGA_NAMES, KARANA_NAMES }) });
});
