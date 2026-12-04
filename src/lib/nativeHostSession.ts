// Adopting the session the Sunnydale One app already holds.
//
// The register portal is normally opened in a browser, where it authenticates
// itself. Inside the Sunnydale One app it runs in a WebView that has its own
// storage and therefore its own, empty, session — so a teacher who has already
// signed in to the app would be asked to sign in again, in the middle of the
// app. This asks the native side for the session it already has and adopts it.
//
// Deliberately a no-op in a normal browser: most staff keep using the portal
// directly, and that path must not change. With no bridge present this resolves
// to null and the app authenticates exactly as it did before.
//
// Only reached when the *page* decides it has no session. It never overwrites a
// session the WebView already has, so signing out inside the portal stays
// possible and is not silently undone on the next launch.

const REQUEST = 'sunnydale-host:request-session';
const RESULT = 'sunnydale-host:session';

/**
 * How long to keep asking while the host is still working out the roles.
 *
 * The retry is not politeness. The portal loads and asks before the app has
 * finished its own role lookup, and the host says "pending" until it knows.
 * Without this, a member of staff whose lookup had not landed would be answered
 * "no" and shown a login form inside the app, with nothing to explain why — the
 * single most confusing failure this screen could produce.
 */
const BUDGET_MS = 8000;

/** Pause between attempts. Short enough to be invisible, long enough not to spin. */
const RETRY_MS = 400;

/** A single round trip is abandoned after this, even inside the budget. */
const ONE_SHOT_TIMEOUT_MS = 2000;

/**
 * Origins the native host is allowed to send a session from.
 *
 * The session is a bearer credential, so a reply from any other origin is
 * ignored. An empty list means "not running inside the app", which is the normal
 * browser case and the common path.
 */
const TRUSTED_HOST_ORIGINS = (() => {
  if (typeof document === 'undefined') return [];
  try {
    // The portal is served under /register on this same origin, so the page's
    // own origin is the only one that should ever answer.
    return [window.location.origin];
  } catch {
    return [];
  }
})();

export interface HostSession {
  access_token: string;
  refresh_token: string;
}

/** What the host is able to say about the account behind this screen. */
type HostAnswer =
  /** It knows: here is the session. */
  | { state: 'ready'; session: HostSession | null }
  /** It has not finished checking yet — ask again shortly. */
  | { state: 'pending' }
  /** Signed out, or not staff. No further asking will help. */
  | { state: 'denied' };

function bridge(): { postMessage: (data: string) => void } | null {
  const candidate = (window as any).ReactNativeWebView;
  return typeof candidate?.postMessage === 'function' ? candidate : null;
}

/** One request/response exchange. Resolves null if the host did not answer. */
function askOnce(): Promise<HostAnswer | null> {
  const host = bridge();
  if (!host || TRUSTED_HOST_ORIGINS.length === 0) return Promise.resolve(null);

  return new Promise<HostAnswer | null>((resolve) => {
    let settled = false;
    const finish = (value: HostAnswer | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      window.removeEventListener('message', onMessage);
      resolve(value);
    };

    const onMessage = (event: MessageEvent) => {
      if (TRUSTED_HOST_ORIGINS.indexOf(event.origin) < 0) return;
      let payload: any;
      try {
        payload = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
      } catch {
        return;
      }
      if (payload?.type !== RESULT) return;

      if (payload.state === 'pending') return finish({ state: 'pending' });
      if (payload.state === 'denied') return finish({ state: 'denied' });

      const session = payload.session;
      finish(
        session?.access_token && session?.refresh_token
          ? { state: 'ready', session }
          : { state: 'ready', session: null },
      );
    };

    const timer = setTimeout(() => finish(null), ONE_SHOT_TIMEOUT_MS);
    window.addEventListener('message', onMessage);
    try {
      host.postMessage(JSON.stringify({ type: REQUEST }));
    } catch {
      finish(null);
    }
  });
}

/**
 * Ask the Sunnydale One app for its session.
 *
 * Resolves null when there is no host, when the host has nothing to give, or
 * when the budget runs out — never hangs, and never adopts a session the host
 * did not offer.
 */
export async function adoptHostSession(): Promise<HostSession | null> {
  if (!bridge()) return null;

  const deadline = Date.now() + BUDGET_MS;

  // 'pending' is the only answer worth retrying. 'denied' is a decision and
  // 'ready' with no session is a final answer, so both stop the loop.
  for (;;) {
    const answer = await askOnce();
    if (!answer) return null;
    if (answer.state === 'ready') return answer.session;
    if (answer.state === 'denied') return null;
    if (Date.now() >= deadline) return null;
    await new Promise((r) => setTimeout(r, RETRY_MS));
  }
}