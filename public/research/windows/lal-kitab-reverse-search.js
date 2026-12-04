/* Jupiter Astro — Lal Kitab Varshphal reverse search.
 * Uses the existing LK_VARSHPHAL_MATRIX and natal-house calculation supplied
 * by the popup. This module does not implement a second astrology calculator.
 */
(() => {
  "use strict";

  const STORAGE_PREFIX = "ja-lk-varshphal-reverse-cache-v1:";
  const RECENT_KEY = "ja-lk-reverse-search-recent-v1";
  const MAX_FILTERS = 3;
  const PLANETS = {
    sun: "Sun", su: "Sun", surya: "Sun",
    moon: "Moon", mo: "Moon", chandra: "Moon",
    mars: "Mars", ma: "Mars", mangal: "Mars",
    mercury: "Mercury", me: "Mercury", budh: "Mercury",
    jupiter: "Jupiter", ju: "Jupiter", guru: "Jupiter",
    venus: "Venus", ve: "Venus", shukra: "Venus",
    saturn: "Saturn", sa: "Saturn", shani: "Saturn",
    rahu: "Rahu", ra: "Rahu",
    ketu: "Ketu", ke: "Ketu"
  };
  const ABBR = {
    Sun: "Su", Moon: "Mo", Mars: "Ma", Mercury: "Me",
    Jupiter: "Ju", Venus: "Ve", Saturn: "Sa", Rahu: "Ra", Ketu: "Ke"
  };
  const states = new Map();
  let outsideListenerBound = false;

  function hash(value) {
    let h = 2166136261;
    const s = String(value);
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36);
  }

  function parseConditions(value) {
    const parts = String(value || "").split(/[,;]+/).map(x => x.trim()).filter(Boolean);
    if (!parts.length || parts.length > MAX_FILTERS) return { error: "Enter one to three placements, separated by commas." };
    const filters = [];
    for (const part of parts) {
      const match = part.match(/^([a-z]+)\s*([1-9]|1[0-2])\s*h?$/i);
      if (!match) return { error: 'Use a format such as "Sa 6H, Ra 2H, Mo 8H".' };
      const planet = PLANETS[match[1].toLowerCase()];
      const house = Number(match[2]);
      if (!planet) return { error: "Unrecognised planet: " + match[1] };
      if (filters.some(x => x.planet === planet)) return { error: "Use each planet only once." };
      filters.push({ planet, house });
    }
    return { filters };
  }

  function formatFilter(filter) {
    return ABBR[filter.planet] + " " + filter.house + "H";
  }

  function readRecent() {
    try {
      const list = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
      return Array.isArray(list) ? list.filter(x => typeof x === "string").slice(0, 8) : [];
    } catch (_) { return []; }
  }

  function saveRecent(value) {
    const clean = String(value || "").trim().replace(/\s+/g, " ");
    if (!clean) return;
    const next = [clean, ...readRecent().filter(x => x.toLowerCase() !== clean.toLowerCase())].slice(0, 8);
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(next)); } catch (_) {}
  }

  function loadCache(key) {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_PREFIX + key) || "null");
      if (!raw || raw.version !== 1 || !raw.years || typeof raw.years !== "object") return {};
      return raw.years;
    } catch (_) { return {}; }
  }

  function saveCache(state) {
    try {
      localStorage.setItem(STORAGE_PREFIX + state.profileKey, JSON.stringify({
        version: 1,
        updatedAt: Date.now(),
        years: state.cache
      }));
    } catch (_) {
      // Storage quota/private-mode failures must not interrupt chart navigation.
    }
  }

  function calculateYear(state, year) {
    if (state.cache[year]) return state.cache[year];
    const mapping = state.matrix && state.matrix[year];
    if (!Array.isArray(mapping) || mapping.length < 12) return null;
    const placements = {};
    state.planets.forEach(planet => {
      const natalHouse = Number(state.natalHouses[planet]);
      if (natalHouse >= 1 && natalHouse <= 12) placements[planet] = Number(mapping[natalHouse - 1]);
    });
    state.cache[year] = placements;
    state.scanned.add(year);
    return placements;
  }

  function isMatch(placements, filters) {
    return !!placements && filters.every(filter => Number(placements[filter.planet]) === filter.house);
  }

  function getMatches(state) {
    return Object.keys(state.cache).map(Number).filter(year =>
      isMatch(state.cache[year], state.filters)
    ).sort((a, b) => a - b);
  }

  function nearestYear(years, anchor) {
    if (!years.length) return null;
    const future = years.find(year => year >= anchor);
    return future == null ? years[years.length - 1] : future;
  }

  function persistAndPaint(state) {
    saveCache(state);
    state.matches = getMatches(state);
    if (state.filters.length) {
      if (!state.matches.includes(state.selectedYear)) {
        state.selectedYear = nearestYear(state.matches, state.selectedYear || state.runningYear);
      }
    }
    paint(state);
  }

  function scheduleFullScan(state) {
    if (state.scanning || state.complete || !state.filters.length) return;
    state.scanning = true;
    const scanBatch = () => {
      let count = 0;
      for (let year = 1; year <= 120 && count < 12; year++) {
        if (!state.cache[year]) {
          calculateYear(state, year);
          count++;
        }
      }
      state.complete = Object.keys(state.cache).length >= 120;
      persistAndPaint(state);
      if (state.complete) {
        state.scanning = false;
        return;
      }
      window.setTimeout(scanBatch, 0);
    };
    window.setTimeout(scanBatch, 0);
  }

  function warmNearby(state) {
    const start = Math.max(1, state.runningYear - 10);
    const end = Math.min(120, state.runningYear + 10);
    for (let year = start; year <= end; year++) calculateYear(state, year);
    state.complete = Object.keys(state.cache).length >= 120;
    persistAndPaint(state);
  }

  function makeOption(label, value, disabled) {
    const option = document.createElement("option");
    option.textContent = label;
    if (value != null) option.value = String(value);
    if (disabled) option.disabled = true;
    return option;
  }

  function renderChips(state) {
    const holder = state.search.querySelector("[data-ja-lk-reverse-search-chips]");
    if (!holder) return;
    holder.innerHTML = "";
    state.filters.forEach((filter, index) => {
      const chip = document.createElement("span");
      chip.className = "ja-lk-reverse-chip";
      const label = document.createElement("span");
      label.textContent = formatFilter(filter);
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "ja-lk-reverse-chip-remove";
      remove.setAttribute("aria-label", "Remove " + formatFilter(filter));
      remove.textContent = "×";
      remove.addEventListener("click", event => {
        event.preventDefault();
        event.stopPropagation();
        const wasSelected = state.matches.includes(state.selectedYear) ? state.selectedYear : null;
        state.filters.splice(index, 1);
        state.selectedYear = wasSelected;
        if (!state.filters.length) {
          state.matches = [];
          state.scanning = false;
          state.complete = false;
          paint(state);
        } else {
          persistAndPaint(state);
          scheduleFullScan(state);
        }
        renderChips(state);
      });
      chip.append(label, remove);
      holder.appendChild(chip);
    });
  }

  function closeMenu(state) {
    const menu = state.search.querySelector("[data-ja-lk-reverse-search-menu]");
    const input = state.search.querySelector("[data-ja-lk-reverse-search-input]");
    const caret = state.search.querySelector("[data-ja-lk-reverse-search-toggle]");
    if (menu) { menu.hidden = true; menu.innerHTML = ""; }
    if (input) input.setAttribute("aria-expanded", "false");
    if (caret) caret.setAttribute("aria-expanded", "false");
  }

  function openMenu(state, heading, rows) {
    const menu = state.search.querySelector("[data-ja-lk-reverse-search-menu]");
    const input = state.search.querySelector("[data-ja-lk-reverse-search-input]");
    const caret = state.search.querySelector("[data-ja-lk-reverse-search-toggle]");
    if (!menu || !rows.length) { closeMenu(state); return; }
    menu.innerHTML = "";
    const group = document.createElement("div");
    group.className = "chart-dd-group";
    group.textContent = heading;
    menu.appendChild(group);
    rows.forEach(row => menu.appendChild(row));
    menu.hidden = false;
    if (input) input.setAttribute("aria-expanded", "true");
    if (caret) caret.setAttribute("aria-expanded", "true");
  }

  function addMenuButton(label, action) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "chart-dd-option";
    button.setAttribute("role", "option");
    button.textContent = label;
    button.addEventListener("click", event => {
      event.preventDefault();
      action();
    });
    return button;
  }

  function showSuggestions(state, mode) {
    const input = state.search.querySelector("[data-ja-lk-reverse-search-input]");
    const query = input ? input.value.trim().toLowerCase() : "";
    let rows = [];
    let heading = "";
    if (!query && mode === "recent") {
      heading = "Recent searches";
      rows = readRecent().map(value => addMenuButton(value, () => applyQuery(state, value, true)));
    } else if (query) {
      heading = "Suggested combinations";
      const presets = Array.isArray(window.JA_LK_REVERSE_SEARCH_PRESETS) ? window.JA_LK_REVERSE_SEARCH_PRESETS : [];
      rows = presets.filter(value => String(value).toLowerCase().includes(query))
        .slice(0, 12).map(value => addMenuButton(String(value), () => applyQuery(state, String(value), true)));
    }
    openMenu(state, heading, rows);
  }

  function showResults(state) {
    if (!state.filters.length) return;
    const rows = state.matches.map(year => addMenuButton(
      "Year " + year + " · Age " + (year - 1) + "–" + year,
      () => {
        state.selectedYear = year;
        if (typeof state.onSelect === "function") state.onSelect(year);
        closeMenu(state);
      }
    ));
    const status = document.createElement("div");
    status.className = "ja-lk-reverse-search-status";
    status.textContent = state.complete
      ? (state.matches.length ? state.matches.length + " matching year(s)" : "No matching years in the 120-year cycle")
      : "Searching remaining years… " + state.matches.length + " match(es) found so far";
    rows.unshift(status);
    openMenu(state, "Matching Varshphal years", rows);
  }

  function paint(state) {
    if (!state.search || !state.search.isConnected) return;
    const input = state.search.querySelector("[data-ja-lk-reverse-search-input]");
    const select = state.select;
    renderChips(state);

    const noMatches = state.filters.length && state.complete && !state.matches.length;
    if (state.filters.length && state.matches.length > 0) {
      const years = state.matches || [];
      if (select) {
        const selected = state.selectedYear;
        select.innerHTML = "";
        if (!years.length) {
          select.appendChild(makeOption("Searching years…", "", true));
        } else {
          years.forEach(year => {
            const option = makeOption(
              "Year " + year + " (Age " + (year - 1) + "–" + year + ")" +
                (year === state.runningYear ? " [Running]" : ""),
              year
            );
            if (year === selected) option.selected = true;
            select.appendChild(option);
          });
        }
      }
      if (state.prev) state.prev.dataset.jaLkReverseActive = "true";
      if (state.next) state.next.dataset.jaLkReverseActive = "true";
      if (input && document.activeElement === input && !input.value.trim()) showResults(state);
    } else {
      if (select) {
        const selected = Number(state.selectedYear) || state.runningYear;
        select.innerHTML = "";
        for (let year = 1; year <= 120; year++) {
          select.appendChild(makeOption(
            "Year " + year + " (Age " + (year - 1) + "–" + year + ")" +
              (year === state.runningYear ? " [Running]" : ""),
            year
          ));
        }
        select.value = String(selected);
      }
      if (state.prev) delete state.prev.dataset.jaLkReverseActive;
      if (state.next) delete state.next.dataset.jaLkReverseActive;
      if (input && document.activeElement === input && !input.value.trim()) {
        if (state.filters.length) showResults(state);
        else showSuggestions(state, "recent");
      }
    }
  }

  function applyQuery(state, value, replaceExisting) {
    const parsed = parseConditions(value);
    const input = state.search.querySelector("[data-ja-lk-reverse-search-input]");
    if (parsed.error) {
      if (input) input.setAttribute("aria-invalid", "true");
      const menu = state.search.querySelector("[data-ja-lk-reverse-search-menu]");
      if (menu) {
        menu.innerHTML = "";
        const message = document.createElement("div");
        message.className = "ja-lk-reverse-search-status";
        message.textContent = parsed.error;
        menu.appendChild(message);
        menu.hidden = false;
      }
      return;
    }
    const combined = replaceExisting ? parsed.filters.slice() : state.filters.concat(parsed.filters);
    if (combined.length > MAX_FILTERS) {
      if (input) input.setAttribute("aria-invalid", "true");
      const menu = state.search.querySelector("[data-ja-lk-reverse-search-menu]");
      if (menu) {
        menu.innerHTML = "";
        const message = document.createElement("div");
        message.className = "ja-lk-reverse-search-status";
        message.textContent = "A maximum of three placements can be searched at once.";
        menu.appendChild(message);
        menu.hidden = false;
      }
      return;
    }
    const uniquePlanets = new Set(combined.map(item => item.planet));
    if (uniquePlanets.size !== combined.length) {
      if (input) input.setAttribute("aria-invalid", "true");
      const menu = state.search.querySelector("[data-ja-lk-reverse-search-menu]");
      if (menu) {
        menu.innerHTML = "";
        const message = document.createElement("div");
        message.className = "ja-lk-reverse-search-status";
        message.textContent = "That planet is already a filter. Remove its chip before changing its house.";
        menu.appendChild(message);
        menu.hidden = false;
      }
      return;
    }
    if (input) {
      input.value = "";
      input.removeAttribute("aria-invalid");
    }
    state.filters = combined;
    saveRecent(combined.map(formatFilter).join(", "));
    state.selectedYear = state.selectedYear || state.runningYear;
    warmNearby(state);
    if (!state.matches.includes(state.selectedYear)) {
      state.selectedYear = nearestYear(state.matches, state.runningYear);
    }
    paint(state);
    showResults(state);
    scheduleFullScan(state);
  }

  function getAdjacentYear(root, direction) {
    const state = root && root.__jaLkReverseSearchState;
    if (!state || !state.filters.length) return null;
    const years = state.matches || [];
    if (!years.length) return null;
    const current = Number(state.selectedYear) || Number(state.select && state.select.value);
    const index = years.indexOf(current);
    if (index < 0) return nearestYear(years, current || state.runningYear);
    const nextIndex = index + (direction < 0 ? -1 : 1);
    return years[nextIndex] == null ? null : years[nextIndex];
  }

  function getNearestYear(root) {
    const state = root && root.__jaLkReverseSearchState;
    if (!state || !state.filters.length) return null;
    return nearestYear(state.matches || [], state.runningYear);
  }

  function mount(config) {
    if (!config || !config.root || !config.search || !config.select) return;
    const search = config.search;
    const input = search.querySelector("[data-ja-lk-reverse-search-input]");
    if (!input) return;

    const profileKey = hash(JSON.stringify({
      profile: config.profile || {},
      natalHouses: config.natalHouses,
      matrix: config.matrix
    }));
    let state = states.get(profileKey);
    if (!state) {
      const cache = loadCache(profileKey);
      state = {
        profileKey, cache, scanned: new Set(Object.keys(cache).map(Number)),
        filters: [], matches: [], selectedYear: Number(config.selectedYear) || config.runningYear,
        runningYear: config.runningYear, matrix: config.matrix,
        natalHouses: config.natalHouses, planets: config.planets,
        complete: Object.keys(cache).length >= 120, scanning: false
      };
      states.set(profileKey, state);
    }
    state.search = search;
    state.root = config.root;
    state.select = config.select;
    state.prev = config.prev;
    state.next = config.next;
    state.current = config.current;
    state.runningYear = config.runningYear;
    state.matrix = config.matrix;
    state.natalHouses = config.natalHouses;
    state.planets = config.planets;
    state.onSelect = config.onSelect;
    state.selectedYear = Number(config.selectedYear) || state.selectedYear || config.runningYear;
    config.root.__jaLkReverseSearchState = state;

    if (!search.dataset.jaLkReverseBound) {
      search.dataset.jaLkReverseBound = "true";
      input.addEventListener("focus", () => {
        warmNearby(state);
        if (!state.filters.length && !input.value.trim()) showSuggestions(state, "recent");
        else if (state.filters.length) showResults(state);
      });
      input.addEventListener("input", () => {
        if (!input.value.trim()) {
          closeMenu(state);
          return;
        }
        showSuggestions(state, "filtered");
      });
      input.addEventListener("keydown", event => {
        const pending = input.value.trim();
        const completeCondition = /^[a-z]+\s*(?:[1-9]|1[0-2])\s*h?$/i.test(pending);
        const separator = event.key === "," || event.key === "Enter" ||
          event.key === "Tab" || (event.key === " " && completeCondition);

        if (separator && pending) {
          if (event.key !== "Tab") event.preventDefault();
          applyQuery(state, pending);
          return;
        }
        if (event.key === "Escape") {
          closeMenu(state);
        } else if (event.key === "Backspace" && !input.value && state.filters.length) {
          state.filters.pop();
          if (!state.filters.length) {
            state.matches = [];
            state.scanning = false;
            paint(state);
          } else {
            persistAndPaint(state);
            scheduleFullScan(state);
          }
        }
      });
      const caret = search.querySelector("[data-ja-lk-reverse-search-toggle]");
      if (caret) caret.addEventListener("click", event => {
        event.preventDefault();
        const menu = search.querySelector("[data-ja-lk-reverse-search-menu]");
        const wasOpen = !!(menu && !menu.hidden);
        input.focus();
        if (!input.value.trim() && !state.filters.length) {
          if (wasOpen) closeMenu(state);
          else showSuggestions(state, "recent");
        } else if (state.filters.length) showResults(state);
      });
      search.addEventListener("click", event => {
        const remove = event.target.closest(".ja-lk-reverse-chip-remove");
        if (!remove) return;
      });
    }

    if (!outsideListenerBound) {
      document.addEventListener("pointerdown", event => {
        states.forEach(currentState => {
          if (currentState.search && currentState.search.isConnected &&
              !currentState.search.contains(event.target)) closeMenu(currentState);
        });
      });
      outsideListenerBound = true;
    }

    state.matches = getMatches(state);
    if (state.filters.length && !state.matches.includes(state.selectedYear)) {
      state.selectedYear = nearestYear(state.matches, state.runningYear);
    }
    paint(state);
  }

  window.JALkReverseSearch = {
    mount,
    isActive(root) {
      const state = root && root.__jaLkReverseSearchState;
      return !!(state && state.filters.length && state.matches.length > 0);
    },
    getAdjacentYear,
    getNearestYear
  };
})();
