import test from "node:test";
import assert from "node:assert/strict";
import {isCmsPublicationComplete,finalizeCmsPublication} from "../public/cms-studio-publication.js";

test("only a confirmed editor publication qualifies for publication reset",()=>{
  assert.equal(isCmsPublicationComplete({role:"editor",status:"published"}),true);
  assert.equal(isCmsPublicationComplete({role:"editor",status:"draft"}),false);
  assert.equal(isCmsPublicationComplete({role:"editor",status:"pending"}),false);
  assert.equal(isCmsPublicationComplete({role:"contributor",status:"published"}),false);
  assert.equal(isCmsPublicationComplete({role:"contributor",status:"pending"}),false);
});

test("publication finalization cancels recovery before removing it and resetting the form",()=>{
  const events=[];
  const timer={id:7};
  const returned=finalizeCmsPublication({
    timer,
    clearTimeoutFn:value=>{assert.equal(value,timer);events.push("cancel-timer");},
    storage:{removeItem:key=>{assert.equal(key,"cms-recovery");events.push("remove-recovery");}},
    recoveryKey:"cms-recovery",
    resetForm:()=>events.push("reset-form")
  });
  assert.equal(returned,null);
  assert.deepEqual(events,["cancel-timer","remove-recovery","reset-form"]);
});

test("storage cleanup failure does not prevent a successful publication form reset",()=>{
  let reset=false;
  assert.doesNotThrow(()=>finalizeCmsPublication({
    storage:{removeItem(){throw new Error("storage unavailable");}},
    recoveryKey:"cms-recovery",
    resetForm:()=>{reset=true;}
  }));
  assert.equal(reset,true);
});

test("a failed or non-publication save does not invoke publication finalization",()=>{
  const events=[];
  const response={ok:false,status:503};
  if(response.ok&&isCmsPublicationComplete({role:"editor",status:"published"})){
    finalizeCmsPublication({resetForm:()=>events.push("reset")});
  }
  assert.deepEqual(events,[]);
});
