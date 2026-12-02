/*
 * Jupiter Astro welcome-page Firebase authentication.
 * Firebase client config is public by design; secure account provisioning
 * still requires a trusted server-side allowlist gate before production.
 */
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.2.0/firebase-app.js";
import {
  getAuth, setPersistence, browserLocalPersistence,
  createUserWithEmailAndPassword, signInWithEmailAndPassword,
  sendEmailVerification, sendPasswordResetEmail, signOut,
  onAuthStateChanged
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
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const $ = id => document.getElementById(id);
const card=$("authCard"), form=$("authForm"), email=$("email"), password=$("password");
const heading=$("heading"), subheading=$("subheading"), submit=$("submitButton");
const statusBox=$("status"), signout=$("signoutButton");
let mode="login", authorizedEmail="", checking=false;

let authLogSessionId = "";
try {
  authLogSessionId = sessionStorage.getItem("ja_auth_log_session") || "";
  if (!authLogSessionId) {
    authLogSessionId = crypto.randomUUID
      ? crypto.randomUUID()
      : "ja-" + Date.now() + "-" + Math.random().toString(36).slice(2);
    sessionStorage.setItem("ja_auth_log_session", authLogSessionId);
  }
} catch (_) {
  authLogSessionId = "ja-" + Date.now();
}
function logAuthEvent(eventName, result, emailValue, reason) {
  const payload = {
    action: "logEvent",
    event: String(eventName || "").slice(0, 64),
    status: String(result || "").slice(0, 24),
    email: String(emailValue || "").trim().toLowerCase().slice(0, 254),
    reason: String(reason || "").slice(0, 200),
    sessionId: authLogSessionId,
    source: "JupiterAstro welcome page",
    userAgent: navigator.userAgent.slice(0, 300)
  };
  fetch(AUTH_CHECK_URL, {
    method: "POST",
    mode: "no-cors",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(payload),
    keepalive: true
  }).catch(() => {});
}


function message(text, kind="") {
  statusBox.textContent=text;
  statusBox.classList.add("show");
  statusBox.style.background = kind==="error" ? "#f8e2dc" : "";
  statusBox.style.color = kind==="error" ? "#852d1c" : "";
}
function clearMessage(){statusBox.classList.remove("show");statusBox.textContent="";}
function setMode(next) {
  mode=next;
  const signup=next==="signup";
  card.classList.toggle("signup",signup);
  heading.textContent=signup?"Create your account":"Sign in to continue";
  subheading.textContent=signup?"Set a password for your authorized Jupiter Astro account":"Access your Jupiter Astro account";
  submit.textContent=signup?"Set Password & Create Account":"Sign In";
  password.autocomplete=signup?"new-password":"current-password";
  $("confirmPassword").value="";
  authorizedEmail="";
  clearMessage();
}
function jsonp(url) {
  return new Promise((resolve,reject)=>{
    const cb="jaAuthCheck_"+Date.now()+"_"+Math.random().toString(36).slice(2);
    const script=document.createElement("script");
    const timer=setTimeout(()=>finish(new Error("Authorization check timed out.")),15000);
    function finish(error,result){
      clearTimeout(timer); delete window[cb]; script.remove();
      error?reject(error):resolve(result);
    }
    window[cb]=result=>finish(null,result);
    script.onerror=()=>finish(new Error("Could not contact the authorization service."));
    const params=new URLSearchParams({action:"verifyEmail",email:url,callback:cb});
    script.src=AUTH_CHECK_URL+"?"+params.toString();
    document.head.appendChild(script);
  });
}
async function verifyEmail() {
  const value=email.value.trim().toLowerCase();
  authorizedEmail="";
  if(!value || !email.checkValidity()) return false;
  if(checking) return false;
  checking=true; message("Checking administrator authorization…");
  try {
    const result=await jsonp(value);
    if(result?.success===true && result?.authorized===true) {
      authorizedEmail=value; logAuthEvent("EMAIL_AUTHORIZATION_CHECK","SUCCESS",value,"Email authorized"); message("Email authorized. You can continue.");
      return true;
    }
    logAuthEvent("EMAIL_AUTHORIZATION_CHECK","BLOCKED",value,"Email is not on the authorized allowlist");
    message(result?.success===true
      ? "This email is not authorized. Contact consult@jupiterastrology108.com for access."
      : "Unable to verify authorization. Please try again.", "error");
    return false;
  } catch(err) {
    logAuthEvent("EMAIL_AUTHORIZATION_CHECK","FAILED",value,err.message);
    message(err.message+" Please retry in a moment.", "error"); return false;
  } finally { checking=false; }
}
$("signupButton").addEventListener("click",()=>setMode("signup"));
$("backButton").addEventListener("click",()=>setMode("login"));
$("togglePassword").addEventListener("click",()=>{
  const show=password.type==="password"; password.type=show?"text":"password";
  $("togglePassword").setAttribute("aria-label",show?"Hide password":"Show password");
});
$("forgot").addEventListener("click",async()=>{
  if(!email.value.trim()){message("Enter your email address first.");email.focus();return;}
  if(!email.checkValidity()){message("Enter a valid email address.","error");return;}
  const ok=await verifyEmail(); if(!ok)return;
  try {
    await sendPasswordResetEmail(auth,email.value.trim());
    logAuthEvent("PASSWORD_RESET","SUCCESS",email.value,"Password reset email requested");
    message("Password reset email sent. Check your inbox.");
  } catch(err) { logAuthEvent("PASSWORD_RESET","FAILED",email.value,err.code||"reset_failed"); message(firebaseError(err),"error"); }
});
email.addEventListener("input",()=>{authorizedEmail="";clearMessage();});
email.addEventListener("blur",()=>{if(email.value.trim() && email.checkValidity()) verifyEmail();});
function firebaseError(err) {
  const map={
    "auth/email-already-in-use":"An account already exists with this email. Please sign in.",
    "auth/invalid-email":"Please enter a valid email address.",
    "auth/weak-password":"Password does not meet Firebase password requirements.",
    "auth/operation-not-allowed":"Email/password sign-in is not enabled in Firebase Authentication.",
    "auth/invalid-credential":"Incorrect email address or password.",
    "auth/user-disabled":"This account has been disabled.",
    "auth/too-many-requests":"Too many attempts. Please try again later.",
    "auth/network-request-failed":"Network error. Check your internet connection.",
    "auth/unauthorized-domain":"This domain is not authorized in Firebase Authentication."
  };
  return map[err.code] || "Authentication failed. "+(err.code||"Please try again.");
}
function validPassword(p) {
  return p.length>=8 && p.length<=32 && /[A-Z]/.test(p) &&
    /[a-z]/.test(p) && /[0-9]/.test(p) && /[^A-Za-z0-9]/.test(p);
}
form.addEventListener("submit",async e=>{
  e.preventDefault(); submit.disabled=true;
  try {
    const value=email.value.trim().toLowerCase();
    if(!email.checkValidity()) throw new Error("Enter a valid email address.");
    if(authorizedEmail!==value && !(await verifyEmail())) return;
    const p=password.value;
    if(!p) throw new Error("Enter your password.");
    await setPersistence(auth,browserLocalPersistence);
    if(mode==="signup") {
      if(!validPassword(p)) throw new Error("Password must be 8–32 characters and include uppercase, lowercase, number and special character.");
      if(p!==$("confirmPassword").value) throw new Error("The passwords do not match.");
      const credential=await createUserWithEmailAndPassword(auth,value,p);
      try { await sendEmailVerification(credential.user); }
      catch(e) { message("Account created, but the verification email could not be sent. "+firebaseError(e),"error"); return; }
      password.value=""; $("confirmPassword").value="";
      logAuthEvent("SET_PASSWORD","SUCCESS",value,"Account created; verification email sent");
      logAuthEvent("LOGIN","SUCCESS",value,"Automatic sign-in after account creation");
      message("Account created. A verification email has been sent to "+value+". You are now signed in.");
    } else {
      const credential=await signInWithEmailAndPassword(auth,value,p);
      logAuthEvent("LOGIN","SUCCESS",value,"Firebase sign-in succeeded");
      password.value="";
      message("Welcome back. Signed in as "+(credential.user.email||value)+".");
    }
  } catch(err) { message(err.message && !err.code ? err.message : firebaseError(err),"error"); }
  finally { submit.disabled=false; }
});
signout.addEventListener("click",async()=>{
  signout.disabled=true;
  try { const user=auth.currentUser; await signOut(auth); logAuthEvent("LOGOUT","SUCCESS",user?.email,"User initiated logout"); message("You have been signed out."); }
  catch(err) { message(firebaseError(err),"error"); }
  finally { signout.disabled=false; }
});
onAuthStateChanged(auth,user=>{
  signout.hidden=!user;
  if(user) {
    if(!statusBox.classList.contains("show")) message("Signed in as "+(user.email||"your account")+(user.emailVerified?"":" · Email verification pending."));
  }
});
setMode("login");
