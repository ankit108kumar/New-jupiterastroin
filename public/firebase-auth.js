/*
 * Jupiter Astro welcome-page authentication.
 * Mirrors the existing website's email-allowlist workflow:
 * independent login/signup/forgot verification state, email-first locking,
 * per-email cooldown, request cancellation, timeout and rate-limit handling.
 *
 * IMPORTANT: browser-side allowlist checks are UX gating, not a security
 * boundary. Enforce the allowlist on a trusted server before production use.
 */
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.2.0/firebase-app.js";
import {
  getAuth, setPersistence, browserLocalPersistence, browserSessionPersistence,
  createUserWithEmailAndPassword, signInWithEmailAndPassword,
  sendEmailVerification, sendPasswordResetEmail, signOut, onIdTokenChanged
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-auth.js";

const firebaseConfig = {
  apiKey: "AIzaSyDwXS689Y4gdyuD9-3ThCwsDiSHkyuNFpU",
  authDomain: "jupiter-astro.firebaseapp.com",
  projectId: "jupiter-astro",
  storageBucket: "jupiter-astro.firebasestorage.app",
  messagingSenderId: "867320173550",
  appId: "1:867320173550:web:fead03b3b96c8fd01034ff"
};
const AUTH_CHECK_URL = "https://script.google.com/macros/s/AKfycbx02wG3xKMKegEYNYMI-pQbmXhnPiielVJbYtPIXs0waU7150qys4Y1psaulXX1U4qx/exec";
const COOLDOWN_MS = 5000;
const REQUEST_TIMEOUT_MS = 30000;

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const $ = id => document.getElementById(id);
const card = $("authCard");
const form = $("authForm");
const email = $("email");
const password = $("password");
const confirmPassword = $("confirmPassword");
const passwordToggle = $("togglePassword");
const heading = $("heading");
const subheading = $("subheading");
const submit = $("submitButton");
const statusBox = $("status");

let mode = "login";
let loginInProgress = false;
const verifiedEmails = { login: "", signup: "", forgot: "" };
const activeRequests = new Map();
const lastRequestAt = Object.create(null);

let authLogSessionId = "";
try {
  authLogSessionId = sessionStorage.getItem("ja_auth_log_session") || "";
  if (!authLogSessionId) {
    authLogSessionId = (window.crypto && crypto.randomUUID)
      ? crypto.randomUUID()
      : "ja-" + Date.now() + "-" + Math.random().toString(36).slice(2);
    sessionStorage.setItem("ja_auth_log_session", authLogSessionId);
  }
} catch (_) {
  authLogSessionId = "ja-" + Date.now();
}

function logAuthEvent(eventName, result, emailValue, reason, metadata = {}) {
  const payload = {
    action: "logEvent",
    event: String(eventName || "").slice(0, 64),
    status: String(result || "").slice(0, 24),
    email: String(emailValue || "").trim().toLowerCase().slice(0, 254),
    reason: String(reason || "").slice(0, 200),
    sessionId: authLogSessionId,
    source: "JupiterAstro welcome page",
    userAgent: navigator.userAgent.slice(0, 300),
    metadata: metadata && typeof metadata === "object" ? metadata : {}
  };
  try {
    fetch(AUTH_CHECK_URL, {
      method: "POST",
      mode: "no-cors",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload),
      keepalive: true
    }).catch(() => {});
  } catch (_) {}
}

let workerSessionSyncPromise = Promise.resolve();
let lastSyncedIdToken = "";
let lastSyncedUid = "";

function protectedReturnTarget() {
  const queryTarget = new URLSearchParams(window.location.search).get("returnTo");
  const allowedTargets = new Set(["/24641", "/24641.html", "/blog-studio", "/blog-studio.html"]);
  const normalizeTarget = target => target === "/blog-studio" ? "/blog-studio.html" : target === "/24641.html" ? "/24641" : target;
  if (allowedTargets.has(queryTarget)) return normalizeTarget(queryTarget);
  const cookieMatch = document.cookie.match(/(?:^|;\\s*)ja_return_to=([^;]+)/);
  if (!cookieMatch) return "";
  try {
    const cookieTarget = decodeURIComponent(cookieMatch[1]);
    return allowedTargets.has(cookieTarget) ? normalizeTarget(cookieTarget) : "";
  } catch (_) {
    return "";
  }
}

function clearProtectedReturnTarget() {
  document.cookie = "ja_return_to=; Path=/; Max-Age=0; Secure; SameSite=Lax";
}

async function syncWorkerSession(user, options = {}) {
  if (!user) {
    lastSyncedIdToken = "";
    lastSyncedUid = "";
    const clearOperation = workerSessionSyncPromise.catch(() => {}).then(async () => {
      await fetch("/api/session", {
        method: "DELETE",
        credentials: "same-origin",
        cache: "no-store"
      });
    });
    workerSessionSyncPromise = clearOperation;
    await clearOperation;
    return false;
  }

  // Do not force-refresh on every auth callback. Firebase refreshes ID tokens
  // itself and emits onIdTokenChanged; this keeps the Worker cookie in step.
  const idToken = await user.getIdToken();
  const uid = user.uid;
  const syncOperation = workerSessionSyncPromise.catch(() => {}).then(async () => {
    if (lastSyncedUid === uid && lastSyncedIdToken === idToken) return true;

    // A queued callback for a user who has since signed out or switched
    // accounts must not overwrite the newer browser session.
    if (!auth.currentUser || auth.currentUser.uid !== uid) return false;

    // First validate any existing application session. Create a new one only
    // after an explicit password sign-in, never from a background token refresh.
    let check = await fetch("/api/session", {
      method: "GET", credentials: "same-origin", cache: "no-store"
    });
    if (check.status === 401 && options.allowCreate === true) {
      const response = await fetch("/api/session", {
        method: "POST", credentials: "same-origin", cache: "no-store",
        headers: { Authorization: "Bearer " + idToken }
      });
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw new Error(result.error || "Could not establish the protected workspace session.");
      }
      check = await fetch("/api/session", {
        method: "GET", credentials: "same-origin", cache: "no-store"
      });
    }
    if (!check.ok) {
      const result = await check.json().catch(() => ({}));
      throw new Error(result.error || "The protected session could not be confirmed.");
    }

    lastSyncedUid = uid;
    lastSyncedIdToken = idToken;
    return true;
  });
  workerSessionSyncPromise = syncOperation;

  const established = await syncOperation;
  const requestedTarget = protectedReturnTarget();
  const target = requestedTarget || "";
  if (established && target && window.location.pathname !== target) {
    clearProtectedReturnTarget();
    window.location.replace(target);
    return true;
  }
  if (established && requestedTarget) clearProtectedReturnTarget();
  return established;
}

function showMessage(text, kind = "") {
  statusBox.textContent = text;
  statusBox.classList.add("show");
  statusBox.style.background = kind === "error" ? "#f8e2dc" : "";
  statusBox.style.color = kind === "error" ? "#852d1c" : "";
}
function clearMessage() {
  statusBox.classList.remove("show");
  statusBox.textContent = "";
  statusBox.style.background = "";
  statusBox.style.color = "";
}
function formControlsLocked(locked) {
  password.disabled = locked || mode === "forgot";
  confirmPassword.disabled = locked || mode !== "signup";
  passwordToggle.disabled = password.disabled;
  submit.disabled = locked;
}
function cancelRequest(formType) {
  const request = activeRequests.get(formType);
  if (request) request.cancel();
}
function resetVerification(formType) {
  cancelRequest(formType);
  verifiedEmails[formType] = "";
  if (formType === mode) formControlsLocked(true);
}
function setMode(next) {
  if (!Object.prototype.hasOwnProperty.call(verifiedEmails, next)) return;
  resetVerification(mode);
  mode = next;
  card.classList.toggle("signup", mode === "signup");
  card.classList.toggle("forgot", mode === "forgot");
  if (heading) heading.textContent = mode === "signup" ? "Create your account"
    : mode === "forgot" ? "Reset your password" : "Sign in to continue";
  if (subheading) subheading.textContent = mode === "signup"
    ? "Set a password for your authorized Jupiter Astro account"
    : mode === "forgot"
      ? "Receive a secure password reset link by email"
      : "Access your Jupiter Astro account";
  const signInTab = $("backButton");
  const setPasswordTab = $("signupButton");
  if (signInTab) {
    signInTab.classList.toggle("active", mode === "login");
    signInTab.setAttribute("aria-selected", String(mode === "login"));
  }
  if (setPasswordTab) {
    setPasswordTab.classList.toggle("active", mode === "signup");
    setPasswordTab.setAttribute("aria-selected", String(mode === "signup"));
  }
  submit.textContent = mode === "signup" ? "Set Password & Create Account"
    : mode === "forgot" ? "Send Reset Link" : "Sign In";
  password.autocomplete = mode === "signup" ? "new-password" : "current-password";
  password.value = "";
  syncPasswordVisibilityControl();
  confirmPassword.value = "";
  clearMessage();
  formControlsLocked(true);
}

function showAuthorizationMessage(text, kind) {
  showMessage(text, kind);
}

function verifyEmail(formType) {
  const value = email.value.trim().toLowerCase();
  if (!value) {
    verifiedEmails[formType] = "";
    if (formType === mode) formControlsLocked(true);
    clearMessage();
    return Promise.resolve(false);
  }
  if (!email.checkValidity()) {
    verifiedEmails[formType] = "";
    if (formType === mode) formControlsLocked(true);
    showAuthorizationMessage("Please enter a valid email address.", "error");
    return Promise.resolve(false);
  }
  if (verifiedEmails[formType] === value) return Promise.resolve(true);
  if (activeRequests.has(formType)) return activeRequests.get(formType).promise;

  const now = Date.now();
  const previous = lastRequestAt[value] || 0;
  const elapsed = now - previous;
  if (elapsed < COOLDOWN_MS) {
    const remaining = Math.ceil((COOLDOWN_MS - elapsed) / 1000);
    showAuthorizationMessage(
      "Please wait " + remaining + " second(s) before checking this email again.",
      "error"
    );
    return Promise.resolve(false);
  }

  lastRequestAt[value] = now;
  verifiedEmails[formType] = "";
  if (formType === mode) formControlsLocked(true);
  showAuthorizationMessage("Verifying email…", "");

  let resolvePromise;
  const promise = new Promise(resolve => { resolvePromise = resolve; });
  const callbackName = "jaEmailAuthorization_" + Date.now() + "_" +
    Math.floor(Math.random() * 1000000);
  const script = document.createElement("script");
  const params = new URLSearchParams({
    action: "verifyEmail",
    email: value,
    callback: callbackName
  });
  let completed = false;
  let timeoutId = null;

  function isCurrent() {
    return email.value.trim().toLowerCase() === value && mode === formType;
  }
  function cleanup() {
    if (completed) return;
    completed = true;
    if (timeoutId !== null) clearTimeout(timeoutId);
    script.remove();
    delete window[callbackName];
    if (activeRequests.get(formType) === request) activeRequests.delete(formType);
  }
  function finish(result) {
    cleanup();
    resolvePromise(!!result);
  }
  const request = {
    promise,
    cancel() {
      cleanup();
      resolvePromise(false);
    }
  };
  activeRequests.set(formType, request);

  timeoutId = setTimeout(() => {
    cleanup();
    if (isCurrent()) {
      logAuthEvent("EMAIL_AUTHORIZATION_CHECK", "FAILED", value, "Verification timed out");
      formControlsLocked(true);
      showAuthorizationMessage("Verification timed out. Please try again later.", "error");
    }
    resolvePromise(false);
  }, REQUEST_TIMEOUT_MS);

  window[callbackName] = result => {
    cleanup();
    if (!isCurrent()) {
      resolvePromise(false);
      return;
    }
    if (result && result.status === "rate_limited") {
      logAuthEvent("EMAIL_AUTHORIZATION_CHECK", "BLOCKED", value, "Rate limited");
      formControlsLocked(true);
      showAuthorizationMessage(
        "Please wait " + Number(result.retryAfter || 0) +
        " second(s) before trying again.", "error"
      );
      resolvePromise(false);
      return;
    }
    if (result && result.success === true && result.authorized === true) {
      logAuthEvent("EMAIL_AUTHORIZATION_CHECK", "SUCCESS", value,
        "Email is authorized for " + formType);
      verifiedEmails[formType] = value;
      formControlsLocked(false);
      showAuthorizationMessage("Email authorized successfully.", "success");
      resolvePromise(true);
      return;
    }
    verifiedEmails[formType] = "";
    formControlsLocked(true);
    if (result && result.success === true && result.authorized === false) {
      logAuthEvent(formType === "signup" ? "SET_PASSWORD" : "AUTHORIZATION",
        "BLOCKED", value, "Email is not on the authorized allowlist");
      showAuthorizationMessage(
        "This email ID " + value +
        " is not authorized. Please contact consult@jupiterastrology108.com for authorization.",
        "error"
      );
    } else {
      showAuthorizationMessage("Unable to verify email. Please try again later.", "error");
    }
    resolvePromise(false);
  };

  script.onerror = () => {
    cleanup();
    if (isCurrent()) {
      logAuthEvent("EMAIL_AUTHORIZATION_CHECK", "FAILED", value,
        "Verification request failed");
      formControlsLocked(true);
      showAuthorizationMessage("Verification request failed. Please try again later.", "error");
    }
    resolvePromise(false);
  };
  script.src = AUTH_CHECK_URL + "?" + params.toString();
  document.body.appendChild(script);
  return promise;
}

function firebaseError(err) {
  const map = {
    "auth/email-already-in-use": "An account already exists with this email. Please use Sign In.",
    "auth/invalid-email": "Please enter a valid email address.",
    "auth/weak-password": "Your password does not meet the required password policy.",
    "auth/operation-not-allowed": "Email/password authentication is not enabled in Firebase.",
    "auth/invalid-credential": "Incorrect email address or password.",
    "auth/wrong-password": "Incorrect email address or password.",
    "auth/user-not-found": "Incorrect email address or password.",
    "auth/user-disabled": "This account has been disabled.",
    "auth/too-many-requests": "Too many attempts. Please try again later.",
    "auth/network-request-failed": "Network error. Please check your internet connection.",
    "auth/unauthorized-domain": "This domain is not authorized in Firebase Authentication."
  };
  return map[err.code] || "Authentication failed. " + (err.code || "Please try again.");
}
function validPassword(value) {
  return value.length >= 8 && value.length <= 32 &&
    /[A-Z]/.test(value) && /[a-z]/.test(value) &&
    /[0-9]/.test(value) && /[^A-Za-z0-9]/.test(value);
}

$("signupButton").addEventListener("click", () => setMode("signup"));
$("backButton").addEventListener("click", () => setMode("login"));
const signupTextLink = $("signupTextLink");
if (signupTextLink) signupTextLink.addEventListener("click", () => setMode("signup"));
const backToSignInText = $("backToSignInText");
if (backToSignInText) backToSignInText.addEventListener("click", () => setMode("login"));
$("forgot").addEventListener("click", () => setMode("forgot"));
function syncPasswordVisibilityControl() {
  const hasPassword = password.value.length > 0;
  passwordToggle.hidden = !hasPassword;
  passwordToggle.setAttribute("aria-hidden", String(!hasPassword));
  passwordToggle.tabIndex = hasPassword ? 0 : -1;
  if (!hasPassword) {
    password.type = "password";
    passwordToggle.classList.add("is-hidden");
    passwordToggle.setAttribute("aria-label", "Show password");
    passwordToggle.setAttribute("aria-pressed", "false");
  }
}
password.addEventListener("input", syncPasswordVisibilityControl);
passwordToggle.addEventListener("click", () => {
  if (!password.value) return;
  const show = password.type === "password";
  password.type = show ? "text" : "password";
  passwordToggle.classList.toggle("is-hidden", !show);
  passwordToggle.setAttribute("aria-label", show ? "Hide password" : "Show password");
  passwordToggle.setAttribute("aria-pressed", String(show));
});
syncPasswordVisibilityControl();

email.addEventListener("input", () => {
  Object.keys(verifiedEmails).forEach(resetVerification);
  clearMessage();
  formControlsLocked(true);
});
email.addEventListener("blur", () => {
  if (email.value.trim() && email.checkValidity()) verifyEmail(mode);
});

// Mirror the existing website's capture-phase submit guard: no downstream
// action is allowed unless this form's current email has been authorized.
form.addEventListener("submit", event => {
  const currentEmail = email.value.trim().toLowerCase();
  if (!currentEmail || currentEmail !== verifiedEmails[mode]) {
    event.preventDefault();
    event.stopImmediatePropagation();
    showAuthorizationMessage("Please verify your email address before proceeding.", "error");
  }
}, true);

form.addEventListener("submit", async event => {
  event.preventDefault();
  const value = email.value.trim().toLowerCase();
  const isLoginAttempt = mode === "login";
  if (isLoginAttempt) {
    loginInProgress = true;
    const loadingOverlay = $("jaPageLoadingOverlay");
    if (loadingOverlay) {
      loadingOverlay.classList.remove("is-hidden");
      loadingOverlay.setAttribute("aria-hidden", "false");
    }
  }
  submit.disabled = true;
  try {
    if (!email.checkValidity()) throw new Error("Please enter a valid email address.");
    if (verifiedEmails[mode] !== value && !(await verifyEmail(mode))) return;

    if (mode === "forgot") {
      await sendPasswordResetEmail(auth, value);
      logAuthEvent("PASSWORD_RESET_REQUEST", "SUCCESS", value,
        "Reset email request accepted by Firebase");
      showMessage(
        "If an account exists for this email address, a password reset link has been sent. Please check your inbox and spam folder.",
        "success"
      );
      return;
    }

    const passwordValue = password.value;
    if (!passwordValue) throw new Error("Please enter your password.");
    if (mode === "signup") {
      if (!validPassword(passwordValue)) {
        throw new Error("Password must be 8–32 characters and include uppercase, lowercase, number and special character.");
      }
      if (passwordValue !== confirmPassword.value) {
        throw new Error("Passwords do not match.");
      }
      await setPersistence(auth, browserSessionPersistence);
      const credential = await createUserWithEmailAndPassword(auth, value, passwordValue);
      logAuthEvent("SET_PASSWORD", "SUCCESS", value,
        "Authorized account created; verification email follows");
      logAuthEvent("LOGIN", "SUCCESS", value,
        "Automatic sign-in after account creation");
      password.value = "";
      confirmPassword.value = "";
      formControlsLocked(true);
      try {
        await sendEmailVerification(credential.user);
        showMessage(
          "Your account has been created successfully. A verification link has been sent to " +
          value + ". You are signed in for this browser session.",
          "success"
        );
      } catch (verificationError) {
        logAuthEvent("EMAIL_VERIFICATION", "FAILED", value,
          verificationError.code || "verification_email_failed");
        showMessage(
          "Your account was created and you are signed in, but the verification email could not be sent. Please try again later.",
          "error"
        );
      }
    } else {
      const persistence = $("rememberMe").checked
        ? browserLocalPersistence : browserSessionPersistence;
      await setPersistence(auth, persistence);
      // The login overlay was displayed immediately when the user submitted
      // the form. Keep it visible through Firebase and Worker authorization.
      const credential = await signInWithEmailAndPassword(auth, value, passwordValue);
      const established = await syncWorkerSession(credential.user, { allowCreate: true });
      if (!established) throw new Error("The protected session could not be confirmed.");
      logAuthEvent("LOGIN", "SUCCESS", credential.user.email,
        "Firebase sign-in succeeded");
      password.value = "";
      clearMessage();
      const spaceToggle = $("astrologerSpaceToggle");
      if (spaceToggle) {
        spaceToggle.dataset.jaAuthState = "authenticated";
        spaceToggle.disabled = false;
        spaceToggle.removeAttribute("aria-busy");
      }
      loginInProgress = false;
      const loadingOverlay = $("jaPageLoadingOverlay");
      if (loadingOverlay) {
        loadingOverlay.classList.add("is-hidden");
        loadingOverlay.setAttribute("aria-hidden", "true");
      }
      window.dispatchEvent(new CustomEvent("ja-authenticated"));
    }
  } catch (err) {
    const reason = err && err.code ? err.code : "validation_failed";
    if (mode === "signup") logAuthEvent("SET_PASSWORD", "FAILED", value, reason);
    else if (mode === "login") logAuthEvent("LOGIN", "FAILED", value, reason);
    else logAuthEvent("PASSWORD_RESET_REQUEST", "FAILED", value, reason);
    // If Firebase accepted the credentials but Worker authorization failed,
    // clear that Firebase identity so the next attempt starts cleanly.
    if (isLoginAttempt && auth.currentUser) {
      try { await signOut(auth); } catch (_) {}
    }
    loginInProgress = false;
    const loadingOverlay = $("jaPageLoadingOverlay");
    if (loadingOverlay) {
      loadingOverlay.classList.add("is-hidden");
      loadingOverlay.setAttribute("aria-hidden", "true");
    }
    showMessage(err.message && !err.code ? err.message : firebaseError(err), "error");
    if (isLoginAttempt && window.location.pathname !== "/" &&
        window.location.pathname !== "/index.html") {
      window.location.replace("/");
    }
  } finally {
    // If validation returned early or an action completed without navigation,
    // release the overlay and let the user interact with the welcome page.
    if (isLoginAttempt && loginInProgress) {
      loginInProgress = false;
      const loadingOverlay = $("jaPageLoadingOverlay");
      if (loadingOverlay) {
        loadingOverlay.classList.add("is-hidden");
        loadingOverlay.setAttribute("aria-hidden", "true");
      }
    }
    // Successful signup deliberately stays locked; all other actions unlock
    // only if the email remains verified for the active form.
    if (mode !== "signup" || !auth.currentUser) {
      formControlsLocked(verifiedEmails[mode] !== email.value.trim().toLowerCase());
    }
  }
});

onIdTokenChanged(auth, user => {
  // The explicit submit handler owns session creation and the loading overlay.
  // A simultaneous token callback must not run a competing GET-only check.
  if (loginInProgress) return;
  const loadingOverlay = $("jaPageLoadingOverlay");
  const spaceToggle = $("astrologerSpaceToggle");
  if (user) {
    if (spaceToggle) {
      spaceToggle.dataset.jaAuthState = "checking";
      spaceToggle.disabled = true;
      spaceToggle.setAttribute("aria-busy", "true");
    }
    const hasPendingWorkspaceRedirect = !!protectedReturnTarget();
    if (loadingOverlay) {
      loadingOverlay.classList.toggle("is-hidden", !hasPendingWorkspaceRedirect);
      loadingOverlay.setAttribute("aria-hidden", String(!hasPendingWorkspaceRedirect));
    }
    syncWorkerSession(user).then(established => {
      if (spaceToggle) {
        spaceToggle.dataset.jaAuthState = established ? "authenticated" : "logged-out";
        spaceToggle.disabled = false;
        spaceToggle.removeAttribute("aria-busy");
      }
      if (loadingOverlay && !protectedReturnTarget()) {
        loadingOverlay.classList.add("is-hidden");
        loadingOverlay.setAttribute("aria-hidden", "true");
      }
    }).catch(() => {
      if (spaceToggle) {
        spaceToggle.dataset.jaAuthState = "logged-out";
        spaceToggle.disabled = false;
        spaceToggle.removeAttribute("aria-busy");
      }
      if (loadingOverlay) {
        loadingOverlay.classList.add("is-hidden");
        loadingOverlay.setAttribute("aria-hidden", "true");
      }
    });
  } else {
    if (spaceToggle) {
      spaceToggle.dataset.jaAuthState = "logged-out";
      spaceToggle.disabled = false;
      spaceToggle.removeAttribute("aria-busy");
    }
    if (loadingOverlay) {
      loadingOverlay.classList.add("is-hidden");
      loadingOverlay.setAttribute("aria-hidden", "true");
    }
    clearMessage();
  }
});

setMode("login");
