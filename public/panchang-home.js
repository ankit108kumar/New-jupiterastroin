/* Homepage location selector. Panchang calculation remains a separate phase. */
(() => {
  "use strict";
  const trigger = document.getElementById("jaLocationTrigger");
  const menu = document.getElementById("jaLocationMenu");
  const useDevice = document.getElementById("jaUseMyLocation");
  const useDefault = document.getElementById("jaUseDefaultLocation");
  const dateNode = document.getElementById("jaPanchangDate");
  const vaarNode = document.getElementById("jaPanchangVaar");
  const locationNode = document.getElementById("jaPanchangLocation");
  const expandButton = document.getElementById("jaPanchangExpand");
  const morePanel = document.getElementById("jaPanchangMore");

  if (dateNode && vaarNode) {
    const now = new Date();
    dateNode.textContent = new Intl.DateTimeFormat("en-IN", {day:"2-digit",month:"short",year:"numeric"}).format(now);
    vaarNode.textContent = new Intl.DateTimeFormat("en-IN", {weekday:"long"}).format(now);
  }
  if (expandButton && morePanel) {
    expandButton.addEventListener("click", () => {
      const expanded = expandButton.getAttribute("aria-expanded") !== "true";
      expandButton.setAttribute("aria-expanded", String(expanded));
      morePanel.hidden = !expanded;
      expandButton.innerHTML = expanded ? 'See less <span aria-hidden="true">↑</span>' : 'See more <span aria-hidden="true">↓</span>';
    });
  }
  if (!trigger || !menu || !useDevice || !useDefault) return;

  const setMenuOpen = open => {
    trigger.setAttribute("aria-expanded", String(open));
    menu.hidden = !open;
  };
  const setSelection = (location, selectedButton) => {
    if (locationNode) locationNode.textContent = location.label || "Selected location";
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
    setSelection({latitude: 28.6139, longitude: 77.2090, timezoneOffsetHours: 5.5, label: "New Delhi"}, useDefault);
    setMenuOpen(false);
  });
  useDevice.addEventListener("click", () => {
    if (!navigator.geolocation) {
      return;
    }
    useDevice.disabled = true;
    navigator.geolocation.getCurrentPosition(position => {
      const location = {
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
        timezoneOffsetHours: -new Date().getTimezoneOffset() / 60,
        label: "Your location"
      };
      setSelection(location, useDevice);
      useDevice.disabled = false;
      setMenuOpen(false);
    }, () => {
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
