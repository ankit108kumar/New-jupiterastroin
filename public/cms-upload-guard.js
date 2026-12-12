// Shared latest-request guard for asynchronous CMS image uploads.
// A newer selection, removal, or form reset invalidates the previous token and aborts its request.
export function createUploadGuard(AbortControllerImpl = AbortController) {
  let sequence = 0;
  let active = null;
  function isCurrent(token) {
    return !!active && active.token === token && !active.controller.signal.aborted;
  }
  return {
    begin() {
      active?.controller.abort();
      const token = ++sequence;
      const controller = new AbortControllerImpl();
      active = { token, controller };
      return { token, controller };
    },
    isCurrent,
    invalidate() {
      sequence++;
      active?.controller.abort();
      active = null;
      return sequence;
    },
    finish(token) {
      if (!isCurrent(token)) return false;
      active = null;
      return true;
    }
  };
}
