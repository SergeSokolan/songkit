/** Observe the SW lifecycle independently in each desktop tab, including updates installed by another tab. */
export function watchUpdates(registration: ServiceWorkerRegistration, desktop: boolean) {
  let candidate: ServiceWorker | null = null;
  let retry: number | undefined;
  let requested: ServiceWorker | null = null;
  let reloading = false;

  function apply() {
    if (!candidate || reloading || document.hidden) return;
    if (candidate.state === 'redundant') {
      track(null);
      return;
    }
    if (candidate.state !== 'installed' && candidate.state !== 'activated') return;
    if (
      document.querySelector('[data-update-blocked="true"], dialog[open]') ||
      document.activeElement?.matches('input,textarea,select,[contenteditable=true]')
    ) {
      if (retry === undefined)
        retry = window.setTimeout(() => {
          retry = undefined;
          apply();
        }, 1500);
      return;
    }
    if (candidate.state === 'activated') {
      reloading = true;
      window.location.reload();
    } else if (requested !== candidate) {
      requested = candidate;
      candidate.postMessage({ type: 'SKIP_WAITING' });
    }
  }

  function track(worker: ServiceWorker | null) {
    candidate?.removeEventListener('statechange', apply);
    candidate = worker;
    candidate?.addEventListener('statechange', apply);
    apply();
  }
  function installing() {
    if (desktop && registration.active && registration.installing) track(registration.installing);
  }
  function check() {
    if (document.hidden) return;
    if (desktop && registration.waiting) track(registration.waiting);
    else apply();
    if (navigator.onLine) void registration.update().catch(() => {});
  }
  registration.addEventListener('updatefound', installing);
  installing();
  document.addEventListener('visibilitychange', check);
  window.addEventListener('online', check);
  if (desktop) window.addEventListener('focus', check);
  const poll = desktop ? window.setInterval(check, 60_000) : undefined;
  if (desktop) check();
  return () => {
    clearInterval(poll);
    clearTimeout(retry);
    candidate?.removeEventListener('statechange', apply);
    registration.removeEventListener('updatefound', installing);
    document.removeEventListener('visibilitychange', check);
    window.removeEventListener('online', check);
    window.removeEventListener('focus', check);
  };
}
