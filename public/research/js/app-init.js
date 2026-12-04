/* Phase 1 research application bootstrap.
   This file deliberately does not import the legacy application's Firebase
   authentication or feature code. The existing protected Worker session is
   the sole application-session authority. */
import { initializeApp, getApps } from "https://www.gstatic.com/firebasejs/13.2.0/firebase-app.js";
import { getAuth, signOut } from "https://www.gstatic.com/firebasejs/13.2.0/firebase-auth.js";

const firebaseConfig={
  apiKey:"AIzaSyDwXS689Y4gdyuD9-3ThCwsDiSHkyuNFpU",
  authDomain:"jupiter-astro.firebaseapp.com",
  projectId:"jupiter-astro",
  storageBucket:"jupiter-astro.firebasestorage.app",
  messagingSenderId:"867320173550",
  appId:"1:867320173550:web:fead03b3b96c8fd01034ff"
};
const app=getApps().length?getApps()[0]:initializeApp(firebaseConfig);
const auth=getAuth(app);
const logoutButton=document.getElementById("logoutButton");
const sessionState={authenticated:false,email:"",expiresAt:0,ready:false};
function publishSession(){
  const user=sessionState.authenticated?{uid:sessionState.email,email:sessionState.email}:null;
  window.dispatchEvent(new CustomEvent("ja-auth-state-changed",{detail:{user,session:{...sessionState}}}));
}
async function refreshSession(){
  try{
    const response=await fetch("/api/session",{credentials:"same-origin",cache:"no-store"});
    const payload=await response.json().catch(()=>({}));
    sessionState.authenticated=response.ok&&payload.ok===true;
    sessionState.email=sessionState.authenticated?String(payload.email||""):"";
    sessionState.expiresAt=sessionState.authenticated?Number(payload.expiresAt)||0:0;
  }catch(error){sessionState.authenticated=false;sessionState.email="";sessionState.expiresAt=0;}
  sessionState.ready=true;
  const emailNode=document.getElementById("accountEmail");
  const initialNode=document.getElementById("accountInitial");
  if(emailNode)emailNode.textContent=sessionState.email||"Not signed in";
  if(initialNode)initialNode.textContent=sessionState.email?sessionState.email.slice(0,1).toUpperCase():"•";
  publishSession();
  return sessionState.authenticated;
}
window.JupiterAstroSession=Object.freeze({
  get current(){return {...sessionState};},
  isAuthenticated:()=>sessionState.authenticated,
  getIdentity:()=>sessionState.authenticated?{uid:sessionState.email,email:sessionState.email}:null,
  refresh:refreshSession,
  request:(url,options={})=>fetch(url,{...options,credentials:"same-origin",cache:options.cache||"no-store"})
});
window.JupiterAstroSessionReady=refreshSession();

logoutButton?.addEventListener("click",async()=>{
  logoutButton.disabled=true;
  logoutButton.textContent="Logging out…";
  try{
    // Revoke the Cloudflare application session before Firebase sign-out.
    const response=await fetch("/api/session",{
      method:"DELETE",
      credentials:"same-origin",
      cache:"no-store"
    });
    if(!response.ok)throw new Error("The application session could not be revoked.");

    // The application session is already revoked if Firebase sign-out fails.
    try{await signOut(auth);}
    catch(error){console.error("Firebase sign-out failed after session revocation",error);}

    window.dispatchEvent(new CustomEvent("ja-auth-state-changed",{detail:{user:null,session:{authenticated:false}}}));
    window.location.replace("/");
  }catch(error){
    console.error("Jupiter Astro logout failed",error);
    logoutButton.disabled=false;
    logoutButton.textContent="Log out";
    alert("Could not securely end your application session. Please try again.");
  }
});

// Stable mount point for the next migration phase.
const researchRoot=document.getElementById("researchAppRoot");
if(researchRoot){
  researchRoot.dataset.workspaceState="shell-ready";
  window.JupiterAstroResearch=window.JupiterAstroResearch||{};
  window.JupiterAstroResearch.mountPoint=researchRoot;
}
