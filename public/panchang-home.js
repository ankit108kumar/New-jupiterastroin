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
})();
