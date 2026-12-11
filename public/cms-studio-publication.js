/**
 * Shared completion rules for a successful CMS publication.
 * Kept DOM-independent so the timer/storage ordering can be regression-tested.
 */
export function isCmsPublicationComplete({role,status}={}){
  return role==="editor"&&status==="published";
}

export function finalizeCmsPublication({timer=null,clearTimeoutFn=clearTimeout,storage,recoveryKey,resetForm}={}){
  if(timer!==null&&timer!==undefined)clearTimeoutFn(timer);
  try{storage?.removeItem(recoveryKey);}catch{}
  if(typeof resetForm==="function")resetForm();
  return null;
}
