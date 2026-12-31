/* Phase 1: populate only the local calendar labels. Panchang calculation is Phase 2. */
(() => {
  "use strict";
  const dateNode = document.getElementById("jaPanchangDate");
  const vaarNode = document.getElementById("jaPanchangVaar");
  if (!dateNode || !vaarNode) return;
  const now = new Date();
  dateNode.textContent = new Intl.DateTimeFormat("en-IN", {
    day: "2-digit", month: "short", year: "numeric"
  }).format(now);
  vaarNode.textContent = new Intl.DateTimeFormat("en-IN", {
    weekday: "long"
  }).format(now);

  const trigger = document.getElementById("jaLocationTrigger");
  const menu = document.getElementById("jaLocationMenu");
  const useDevice = document.getElementById("jaUseMyLocation");
  const useDefault = document.getElementById("jaUseDefaultLocation");
  const locationLabel = document.getElementById("jaPanchangLocation");
  const feedback = document.getElementById("jaLocationFeedback");
  if (!trigger || !menu || !useDevice || !useDefault || !locationLabel) return;

  const setMenuOpen = open => {
    trigger.setAttribute("aria-expanded", String(open));
    menu.hidden = !open;
  };
  const setSelection = (label, location, selectedButton) => {
    locationLabel.textContent = label;
    [useDevice, useDefault].forEach(button => {
      const selected = button === selectedButton;
      button.classList.toggle("is-selected", selected);
      if (selected) button.setAttribute("aria-current", "true");
      else button.removeAttribute("aria-current");
      const oldCheck = button.querySelector(".ja-location-check");
      if (oldCheck) oldCheck.remove();
      if (selected) {
        const check = document.createElement("span");
        check.className = "ja-location-check";
        check.setAttribute("aria-hidden", "true");
        check.textContent = "✓";
        button.appendChild(check);
      }
    });
    window.dispatchEvent(new CustomEvent("ja-panchang-location-change", {detail: location}));
  };

  trigger.addEventListener("click", () => setMenuOpen(trigger.getAttribute("aria-expanded") !== "true"));
  useDefault.addEventListener("click", () => {
    setSelection("New Delhi", {latitude: 28.6139, longitude: 77.2090, timezoneOffsetHours: 5.5, label: "New Delhi"}, useDefault);
    feedback.textContent = "New Delhi selected as the default location.";
    setMenuOpen(false);
  });
  useDevice.addEventListener("click", () => {
    if (!navigator.geolocation) {
      feedback.textContent = "Location access is not supported by this browser.";
      return;
    }
    useDevice.disabled = true;
    feedback.textContent = "Waiting for location permission…";
    navigator.geolocation.getCurrentPosition(position => {
      const location = {
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
        timezoneOffsetHours: -new Date().getTimezoneOffset() / 60,
        label: "Your location"
      };
      setSelection("Your location", location, useDevice);
      feedback.textContent = "Your device location is selected for Panchang.";
      useDevice.disabled = false;
      setMenuOpen(false);
    }, error => {
      const message = error && error.code === 1
        ? "Location permission was denied. New Delhi remains selected."
        : "Unable to get your location. New Delhi remains selected.";
      feedback.textContent = message;
      useDevice.disabled = false;
    }, {enableHighAccuracy: false, timeout: 10000, maximumAge: 300000});
  });
  document.addEventListener("click", event => {
    if (!event.target.closest(".ja-location-control")) setMenuOpen(false);
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && trigger.getAttribute("aria-expanded") === "true") {
      setMenuOpen(false);
      trigger.focus();
    }
  });
})();
