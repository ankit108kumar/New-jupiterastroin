/* =========================================================
   JUPITER ASTRO — FLOATING REFERENCE LIBRARY WINDOW
   Shortcut: Ctrl + Shift + L (Cmd + Shift + L on Mac)
   Window shell only. Cloud provider APIs are separate modules.
   ========================================================= */
(function () {
  "use strict";

  if (window.__JA_LIBRARY_WINDOW_LOADED) return;
  window.__JA_LIBRARY_WINDOW_LOADED = true;

  var WINDOW_ID = "ja-reference-library-window";
  var LAUNCHER_ID = "ja-reference-library-launcher";
  var libraryWindow = null;
  var launcher = null;
  var maximized = false;
  var previousBounds = null;
  var activeProvider = "all";
  var selectedFile = null;
  var SIDEBAR_COLLAPSED_KEY = "ja-library-sidebar-collapsed";
  var sidebarCollapsed = false;
  try { sidebarCollapsed = localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "true"; } catch (error) {}
  var themeMode = "website";
  function syncStandaloneWebsiteTheme() {
    document.documentElement.setAttribute("data-theme","light");
    document.documentElement.removeAttribute("data-palette");
  }
  // The dedicated PWA page opts into app mode explicitly. The normal website
  // keeps the existing floating-window behaviour.
  var isLibraryApp = document.documentElement.getAttribute("data-ja-library-app") === "true";
  if (isLibraryApp) document.documentElement.classList.add("ja-lib-app-mode");

  var providers = [
    { id: "all", label: "All files" },
    { id: "google-drive", label: "Google Drive" },
    { id: "dropbox", label: "Dropbox" },
    { id: "onedrive", label: "OneDrive" }
  ];

  function providerIconMarkup(providerId) {
    var icons = {
      all:
        '<svg viewBox="0 0 24 24" aria-hidden="true">' +
          '<rect x="3" y="3" width="6" height="6" rx="1"></rect>' +
          '<rect x="15" y="3" width="6" height="6" rx="1"></rect>' +
          '<rect x="3" y="15" width="6" height="6" rx="1"></rect>' +
          '<rect x="15" y="15" width="6" height="6" rx="1"></rect>' +
        '</svg>',
      "google-drive":
        '<svg viewBox="0 0 24 24" aria-hidden="true">' +
          '<path fill="#00832D" d="M8.1 2.5h5.1l8.2 14.2h-5.1L8.1 2.5z"></path>' +
          '<path fill="#0066DA" d="M8.1 2.5 1 14.8l2.8 4.7 7.2-12.4-2.9-4.6z"></path>' +
          '<path fill="#FFBA00" d="M3.8 19.5h13.7l3.8-6.5H7.6l-3.8 6.5z"></path>' +
        '</svg>',
      dropbox:
        '<svg viewBox="0 0 24 24" aria-hidden="true">' +
          '<path fill="#0061FF" d="M6.5 1 0.5 5l6 4 6-4-6-4zm11 0-6 4 6 4 6-4-6-4zM0.5 13l6 4 6-4-6-4-6 4zm17-4-6 4 6 4 6-4-6-4zM12 14l-6 4 6 4 6-4-6-4z"></path>' +
        '</svg>',
      onedrive:
        '<svg viewBox="0 0 24 24" aria-hidden="true">' +
          '<path fill="#0078D4" d="M9.1 18.8h10.2a4.2 4.2 0 0 0 .4-8.4 6.4 6.4 0 0 0-12-1.1 4.9 4.9 0 0 0 1.4 9.5z"></path>' +
          '<path fill="#1490DF" d="M5.4 18.8h8.1l4.1-5.3a5.3 5.3 0 0 0-8.7-.5 4.8 4.8 0 0 0-3.5 5.8z"></path>' +
        '</svg>'
    };
    return icons[providerId] || icons.all;
  }

  function createWindow() {
    if (libraryWindow) return;

    libraryWindow = document.createElement("section");
    libraryWindow.id = WINDOW_ID;
    libraryWindow.setAttribute("role", "dialog");
    libraryWindow.setAttribute("aria-label", "Jupiter Astrology Library");
    libraryWindow.setAttribute("aria-modal", "false");

    var providerButtons = providers.map(function (provider) {
      return '<button class="ja-lib-provider' + (provider.id === "all" ? " active" : "") +
        '" type="button" data-ja-provider="' + provider.id + '" data-tooltip="' + provider.label + '" aria-label="' + provider.label + '">' +
        '<span class="ja-lib-provider-icon provider-icon-' + provider.id + '" aria-hidden="true">' + providerIconMarkup(provider.id) + '</span>' +
        '<span>' + provider.label + '</span>' +
        (provider.id !== "all" ? '<span class="ja-lib-provider-state" aria-hidden="true"></span>' : "") +
        '</button>';
    }).join("");

    libraryWindow.innerHTML =
      '<header class="ja-lib-titlebar" data-ja-drag-handle>' +
        '<div class="ja-lib-window-controls" aria-label="Window controls">' +
          '<button class="ja-lib-dot close" type="button" data-ja-action="close" title="Close library" aria-label="Close"></button>' +
          '<button class="ja-lib-dot minimize" type="button" data-ja-action="minimize" title="Minimize library" aria-label="Minimize"></button>' +
          '<button class="ja-lib-dot maximize" type="button" data-ja-action="maximize" title="Maximize or restore library" aria-label="Maximize"></button>' +
        '</div>' +
        '<div class="ja-lib-window-title">Jupiter Astrology · Library</div>' +
        '<div class="ja-lib-titlebar-tools">' +
          '<button class="ja-lib-fullscreen" type="button" data-ja-action="fullscreen" title="Enter full screen" aria-label="Enter full screen">⛶</button>' +
          '<button class="ja-lib-theme-toggle" type="button" data-ja-action="theme-toggle" title="Following website theme · Switch to Apple Light" aria-label="Switch to Apple Light mode" aria-pressed="false"></button>' +
        '</div>' +
      '</header>' +
      '<div class="ja-lib-body">' +
        '<aside class="ja-lib-sidebar">' +
          '<div class="ja-lib-sidebar-head">' +
            '<div class="ja-lib-side-heading">Library sources</div>' +
            '<button class="ja-lib-sidebar-toggle" type="button" data-ja-action="toggle-sidebar" aria-label="Collapse sidebar" aria-expanded="true" aria-controls="ja-lib-provider-nav" title="Collapse sidebar">' +
              '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14.5 5-7 7 7 7"></path></svg>' +
            '</button>' +
          '</div>' +
          '<nav id="ja-lib-provider-nav" aria-label="Cloud storage providers">' +
            providerButtons +
          '</nav>' +
        '</aside>' +
        '<main class="ja-lib-main">' +
          '<div class="ja-lib-main-top">' +
            '<h2 class="ja-lib-heading">Library</h2>' +
            '<span class="ja-lib-readonly">● Read only</span>' +
            '<label class="ja-lib-search-wrap"><span class="ja-lib-search-icon" aria-hidden="true">⌕</span>' +
              '<input class="ja-lib-search" type="search" placeholder="Search files and folders" aria-label="Search files and folders" autocomplete="off">' +
            '</label>' +
          '</div>' +
          '<div class="ja-lib-content"><div class="ja-lib-empty">' +
            '<div class="ja-lib-empty-symbol" aria-hidden="true">▤</div>' +
            '<strong class="ja-lib-empty-title">Your library is ready</strong>' +
            '<p class="ja-lib-empty-description">Connect Google Drive, Dropbox or OneDrive to browse your astrology reference files here. Your original cloud files will remain read-only.</p>' +
          '</div></div>' +
          '<div class="ja-lib-notice" role="status" aria-live="polite"></div>' +
          '<footer class="ja-lib-status"><span class="ja-lib-source-label">All storage providers · Not connected</span>' +
            '<div class="ja-lib-actions"><button class="ja-lib-action" type="button" data-ja-action="preview-selected" disabled>Preview</button>' +
            '<button class="ja-lib-action primary" type="button" disabled>Use in module</button></div>' +
          '</footer>' +
        '</main>' +
      '</div>';

    document.body.appendChild(libraryWindow);
    var previewButton = libraryWindow.querySelector('[data-ja-action="preview-selected"]');
    if (previewButton) previewButton.disabled = !selectedFile;
    applyThemeMode(themeMode, false);
    updateSidebarState();

    launcher = document.createElement("div");
    launcher.id = LAUNCHER_ID;
    launcher.innerHTML = '<button type="button" aria-label="Restore Jupiter Astrology Library">' +
      '<span aria-hidden="true">▤</span><span>Library</span><span aria-hidden="true">↗</span></button>';
    launcher.querySelector("button").addEventListener("click", restoreWindow);
    document.body.appendChild(launcher);

    libraryWindow.addEventListener("click", handleWindowClick);
    libraryWindow.querySelectorAll("[data-ja-provider]").forEach(function (button) {
      button.addEventListener("click", function () {
        selectProvider(button.getAttribute("data-ja-provider"));
      });
    });

    enableDragging();
  }

  function updateSidebarState() {
    if (!libraryWindow) return;
    libraryWindow.classList.toggle("ja-lib-sidebar-collapsed", sidebarCollapsed);

    var button = libraryWindow.querySelector('[data-ja-action="toggle-sidebar"]');
    if (!button) return;
    var label = sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar";
    button.setAttribute("aria-label", label);
    button.setAttribute("title", label);
    button.setAttribute("aria-expanded", sidebarCollapsed ? "false" : "true");
  }

  function toggleSidebar() {
    sidebarCollapsed = !sidebarCollapsed;
    updateSidebarState();
    try { localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(sidebarCollapsed)); } catch (error) {}
  }

  function setSelectedFile(file) {
    selectedFile = file || null;
    if (libraryWindow) {
      var button = libraryWindow.querySelector('[data-ja-action="preview-selected"]');
      if (button) button.disabled = !selectedFile;
    }
  }

  function previewSelectedFile() {
    if (!selectedFile) return Promise.resolve(false);
    if (!window.JupiterLibraryPreview || typeof window.JupiterLibraryPreview.open !== "function") {
      console.warn("Jupiter Astrology: Document preview module has not loaded.");
      return Promise.resolve(false);
    }
    return window.JupiterLibraryPreview.open(selectedFile);
  }

  function selectProvider(providerId) {
    activeProvider = providerId;
    libraryWindow.querySelectorAll("[data-ja-provider]").forEach(function (button) {
      button.classList.toggle("active", button.getAttribute("data-ja-provider") === providerId);
    });

    var provider = providers.find(function (item) { return item.id === providerId; });
    var label = provider ? provider.label : "All files";
    var sourceLabel = libraryWindow.querySelector(".ja-lib-source-label");

    if (providerId === "google-drive") {
      if (window.JupiterLibraryDropbox) window.JupiterLibraryDropbox.clear();
      if (window.JupiterLibraryDrive) {
        if (sourceLabel) sourceLabel.textContent = "Google Drive · Connecting…";
        window.JupiterLibraryDrive.openRoot();
        return;
      }
    }

    if (providerId === "dropbox") {
      if (window.JupiterLibraryDrive) window.JupiterLibraryDrive.clear();
      if (window.JupiterLibraryDropbox) {
        if (sourceLabel) sourceLabel.textContent = "Dropbox · Checking connection…";
        window.JupiterLibraryDropbox.openRoot();
        return;
      }
    }

    if (window.JupiterLibraryDrive) window.JupiterLibraryDrive.clear();
    if (window.JupiterLibraryDropbox) window.JupiterLibraryDropbox.clear();
    if (sourceLabel) {
      sourceLabel.textContent = label + (providerId === "all" ? " · Choose a source" : " · Not connected");
    }

    var content = libraryWindow.querySelector(".ja-lib-content");
    if (providerId === "all") {
      if (content) content.innerHTML =
        '<div class="ja-lib-empty">' +
          '<div class="ja-lib-empty-symbol">▤</div>' +
          '<strong class="ja-lib-empty-title">Your library is ready</strong>' +
          '<p class="ja-lib-empty-description">Choose Google Drive or Dropbox to browse your astrology reference files. Original cloud files remain read-only.</p>' +
        '</div>';
    } else {
      if (content) content.innerHTML =
        '<div class="ja-lib-empty">' +
          '<div class="ja-lib-empty-symbol">!</div>' +
          '<strong class="ja-lib-empty-title">' + label + ' is not available yet</strong>' +
          '<p class="ja-lib-empty-description">This storage provider has not been connected.</p>' +
        '</div>';
    }
  }

  function handleWindowClick(event) {
    var button = event.target.closest("[data-ja-action]");
    if (!button) return;
    var action = button.getAttribute("data-ja-action");
    if (action === "close") closeWindow();
    if (action === "minimize") minimizeWindow();
    if (action === "maximize") toggleMaximize();
    if (action === "fullscreen") toggleFullscreen();
    if (action === "theme-toggle") toggleThemeMode();
    if (action === "toggle-sidebar") toggleSidebar();
    if (action === "preview-selected") previewSelectedFile();
  }

  function toggleFullscreen() {
    if (!libraryWindow || !libraryWindow.classList.contains("ja-lib-open")) return;

    if (document.fullscreenElement === libraryWindow) {
      if (document.exitFullscreen) {
        document.exitFullscreen().catch(function () {});
      }
      return;
    }

    if (typeof libraryWindow.requestFullscreen === "function") {
      libraryWindow.requestFullscreen({ navigationUI: "hide" }).catch(function () {
        var notice = libraryWindow.querySelector(".ja-lib-notice");
        if (notice) {
          notice.textContent = "Full-screen mode is unavailable in this browser session.";
          notice.classList.add("visible");
        }
      });
    }
  }

  function syncFullscreenButton() {
    if (!libraryWindow) return;
    var button = libraryWindow.querySelector('[data-ja-action="fullscreen"]');
    if (!button) return;
    var active = document.fullscreenElement === libraryWindow;
    button.textContent = active ? "⤢" : "⛶";
    button.title = active ? "Exit full screen" : "Enter full screen";
    button.setAttribute("aria-label", button.title);
  }

  document.addEventListener("fullscreenchange", syncFullscreenButton);

  var searchFocusTimer = null;
  var libraryAuthPromptTimer = null;
  var LIBRARY_LOGIN_URL = "/";

  function dismissLibraryAuthPrompt() {
    if (libraryAuthPromptTimer) {
      window.clearTimeout(libraryAuthPromptTimer);
      libraryAuthPromptTimer = null;
    }
    var prompt = document.getElementById("ja-library-auth-prompt");
    if (prompt && prompt.parentNode) prompt.parentNode.removeChild(prompt);
  }

  function openLibraryLogin() {
    dismissLibraryAuthPrompt();
    var accountButton = document.getElementById("accountOpenBtn");
    if (accountButton) {
      accountButton.click();
      return;
    }
    window.location.assign(LIBRARY_LOGIN_URL);
  }

  function showLibraryAuthPrompt() {
    dismissLibraryAuthPrompt();
    var prompt = document.createElement("div");
    prompt.id = "ja-library-auth-prompt";
    prompt.setAttribute("role", "status");
    prompt.setAttribute("aria-live", "polite");

    var icon = document.createElement("span");
    icon.className = "ja-library-auth-prompt-icon";
    icon.setAttribute("aria-hidden", "true");
    icon.innerHTML =
      '<svg viewBox="0 0 24 24" focusable="false">' +
        '<path d="M12 3.2 22 20.5H2L12 3.2Z"></path>' +
        '<path d="M12 9v5.2"></path>' +
        '<circle cx="12" cy="17.4" r=".8"></circle>' +
      '</svg>';

    var message = document.createElement("span");
    message.className = "ja-library-auth-prompt-message";
    message.textContent = "Please log in or sign up to open the Library.";

    var action = document.createElement("button");
    action.type = "button";
    action.className = "ja-library-auth-prompt-action";
    action.textContent = "Log in / Sign up";
    action.addEventListener("click", openLibraryLogin);

    prompt.appendChild(icon);
    prompt.appendChild(message);
    prompt.appendChild(action);
    document.body.appendChild(prompt);

    libraryAuthPromptTimer = window.setTimeout(function () {
      dismissLibraryAuthPrompt();
    }, 7000);
  }

  async function waitForAuthReady() {
    var session=window.JupiterAstroSession;
    if(!session)return null;
    await (window.JupiterAstroSessionReady||session.refresh());
    return session.isAuthenticated()?session.getIdentity():null;
  }
  async function requireLibraryLogin() {
    var user=await waitForAuthReady();
    if(user){dismissLibraryAuthPrompt();return true;}
    showLibraryAuthPrompt();
    return false;
  }

  async function openWindow(options) {
    if (!(await requireLibraryLogin())) return false;

    options = options || {};
    if (searchFocusTimer) {
      window.clearTimeout(searchFocusTimer);
      searchFocusTimer = null;
    }
    createWindow();
    libraryWindow.classList.add("ja-lib-open");
    libraryWindow.setAttribute("aria-hidden", "false");
    launcher.classList.remove("visible");

    if (options.focusSearch !== false) {
      searchFocusTimer = window.setTimeout(function () {
        searchFocusTimer = null;
        if (window.JupiterLibraryPreview && window.JupiterLibraryPreview.isOpen()) return;
        var search = libraryWindow.querySelector(".ja-lib-search");
        if (search) search.focus({ preventScroll: true });
      }, 0);
    }
    return true;
  }

  function closeWindow() {
    if (!libraryWindow) return;
    if (window.JupiterLibraryPreview && window.JupiterLibraryPreview.isOpen()) window.JupiterLibraryPreview.close({ silent:true });
    libraryWindow.classList.remove("ja-lib-open", "ja-lib-maximized");
    libraryWindow.setAttribute("aria-hidden", "true");
    launcher.classList.remove("visible");
    maximized = false;
  }

  function minimizeWindow() {
    if (!libraryWindow || !libraryWindow.classList.contains("ja-lib-open")) return;
    libraryWindow.classList.remove("ja-lib-open");
    launcher.classList.add("visible");
  }

  async function restoreWindow() {
    if (!libraryWindow) return false;
    if (!(await requireLibraryLogin())) return false;
    libraryWindow.classList.add("ja-lib-open");
    libraryWindow.setAttribute("aria-hidden", "false");
    launcher.classList.remove("visible");
    return true;
  }

  function toggleMaximize() {
    if (!libraryWindow) return;
    if (!maximized) {
      var rect = libraryWindow.getBoundingClientRect();
      previousBounds = { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
      libraryWindow.classList.add("ja-lib-maximized");
      maximized = true;
    } else {
      libraryWindow.classList.remove("ja-lib-maximized");
      maximized = false;
      if (previousBounds) {
        libraryWindow.style.left = previousBounds.left + "px";
        libraryWindow.style.top = previousBounds.top + "px";
        libraryWindow.style.width = previousBounds.width + "px";
        libraryWindow.style.height = previousBounds.height + "px";
        libraryWindow.style.transform = "none";
      }
    }
  }

  function enableDragging() {
    // In the installed app, use the operating system's native app-window
    // controls instead of dragging an HTML dialog inside the page.
    if (isLibraryApp) return;

    var handle = libraryWindow.querySelector("[data-ja-drag-handle]");
    var drag = null;
    handle.addEventListener("pointerdown", function (event) {
      if (event.button !== 0 || event.target.closest("button")) return;
      if (maximized) toggleMaximize();
      var rect = libraryWindow.getBoundingClientRect();
      libraryWindow.style.transform = "none";
      libraryWindow.style.left = rect.left + "px";
      libraryWindow.style.top = rect.top + "px";
      drag = { pointerId:event.pointerId, startX:event.clientX, startY:event.clientY, left:rect.left, top:rect.top };
      handle.setPointerCapture(event.pointerId);
      event.preventDefault();
    });
    handle.addEventListener("pointermove", function (event) {
      if (!drag || event.pointerId !== drag.pointerId) return;
      var width = libraryWindow.offsetWidth;
      var height = libraryWindow.offsetHeight;
      var left = drag.left + (event.clientX - drag.startX);
      var top = drag.top + (event.clientY - drag.startY);
      var maxLeft = Math.max(0, window.innerWidth - Math.min(80, width));
      var maxTop = Math.max(0, window.innerHeight - 48);
      libraryWindow.style.left = Math.max(-width + 80, Math.min(maxLeft, left)) + "px";
      libraryWindow.style.top = Math.max(0, Math.min(maxTop, top)) + "px";
    });
    function stopDragging(event) {
      if (drag && event.pointerId === drag.pointerId) drag = null;
    }
    handle.addEventListener("pointerup", stopDragging);
    handle.addEventListener("pointercancel", stopDragging);
  }

  function isApplePlatform() {
    var platform = "";
    if (navigator.userAgentData && navigator.userAgentData.platform) {
      platform = navigator.userAgentData.platform;
    } else {
      platform = navigator.platform || "";
    }
    return /mac|iphone|ipad|ipod/i.test(platform);
  }

  function getLibraryShortcutLabel() {
    return isApplePlatform() ? "⌘ + Shift + L" : "Ctrl + Shift + L";
  }

  document.addEventListener("keydown", function (event) {
    var isLibraryShortcut = event.key && event.key.toLowerCase() === "l";
    var isMac = isApplePlatform();
    var primaryModifier = isMac
      ? event.metaKey && !event.ctrlKey
      : event.ctrlKey && !event.metaKey;

    if (primaryModifier && event.shiftKey && !event.altKey && isLibraryShortcut) {
      event.preventDefault();
      event.stopPropagation();
      if (libraryWindow && libraryWindow.classList.contains("ja-lib-open")) {
        var searchInput = libraryWindow.querySelector(".ja-lib-search");
        if (searchInput) searchInput.focus({ preventScroll: true });
      } else {
        openWindow();
      }
    }
    // Let the browser handle Escape first when exiting Fullscreen.
    if (event.key === "Escape" && !document.fullscreenElement &&
        libraryWindow && libraryWindow.classList.contains("ja-lib-open")) {
      if (window.JupiterLibraryPreview && window.JupiterLibraryPreview.isOpen()) return;
      closeWindow();
    }
  }, true);

  window.addEventListener("ja-auth-state-changed", function (event) {
    var user = event && event.detail &&
      Object.prototype.hasOwnProperty.call(event.detail, "user")
      ? event.detail.user
      : null;

    if (!user && libraryWindow && libraryWindow.classList.contains("ja-lib-open")) {
      closeWindow();
    }
  });

  window.JupiterReferenceLibrary = {
    open: openWindow,
    close: closeWindow,
    setSelectedFile: setSelectedFile,
    previewSelected: previewSelectedFile,
    preview: function (file) { if (file) setSelectedFile(file); return previewSelectedFile(); },
    minimize: minimizeWindow,
    restore: restoreWindow,
    isOpen: function () { return !!libraryWindow && libraryWindow.classList.contains("ja-lib-open"); },
    getActiveProvider: function () { return activeProvider; },
    toggleFullscreen: toggleFullscreen,
    shortcut: getLibraryShortcutLabel()
  };

  // When launched as the installed Library PWA, show the library immediately
  // and register its service worker. This app page runs in its own OS window.
  if (isLibraryApp) {
    syncStandaloneWebsiteTheme();
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", function () {
        openWindow();
      }, { once: true });
    } else {
      openWindow();
    }
    if ("serviceWorker" in navigator) {
      window.addEventListener("load", function () {
        navigator.serviceWorker.register("/window/library-app-sw.js", { scope: "/window/", updateViaCache: "none" })
          .catch(function (error) {
            console.warn("Jupiter Astro Library: service worker registration failed.", error);
          });
      });
    }
  }

  function handleDropboxOAuthReturn() {
    var url = new URL(window.location.href);
    var outcome = url.searchParams.get("dropbox");
    if (!outcome) return;

    url.searchParams.delete("dropbox");
    window.history.replaceState({}, "", url.pathname + url.search + url.hash);

    var start = function () {
      waitForAuthReady().then(function (user) {
        if (!user) return;
        openWindow().then(function () {
          if (outcome === "connected" && window.JupiterLibraryDropbox) {
            selectProvider("dropbox");
          } else if (outcome !== "connected") {
            selectProvider("dropbox");
          }
        });
      });
    };

    if (window.JupiterLibraryDropbox) {
      start();
    } else {
      window.addEventListener("ja-dropbox-connector-ready", start, { once: true });
    }
  }

  handleDropboxOAuthReturn();

  console.info("Jupiter Astro: Library window shell loaded. Shortcut: " + getLibraryShortcutLabel());
})();
