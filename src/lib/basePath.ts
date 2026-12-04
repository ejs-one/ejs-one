/**
 * The app is served under a sub-path (VITE_BASE_PATH=/register) so that it shares
 * an origin — and therefore one auth session — with Sunnydale One. The same build
 * is also reachable at the root of its own domain, where that base does not apply.
 *
 * So the base is only honoured when the current path is actually inside it.
 * Otherwise the router falls back to root mode, which keeps deep links working on
 * the standalone domain instead of rendering a blank page.
 */

/** Vite's BASE_URL always has a trailing slash; a basename must not. */
function trimBase(baseUrl: string | undefined): string {
  return (baseUrl ?? "").replace(/\/+$/, "");
}

function isUnder(pathname: string, base: string): boolean {
  return pathname === base || pathname.startsWith(`${base}/`);
}

/**
 * Router basename for the current location.
 *
 * A basename with a trailing slash makes react-router require that exact prefix, so
 * on the URL "/register" (the form our own cross-app links use, and the form people
 * type) it could not strip the basename, no route matched, and the app rendered
 * nothing at all rather than even the 404. Dropping the slash makes both
 * "/register" and "/register/" match.
 *
 * A root deployment (BASE_URL "/"), or a path outside the base, must pass undefined
 * so react-router keeps its default behaviour.
 */
export function routerBasename(baseUrl: string | undefined, pathname: string): string | undefined {
  const base = trimBase(baseUrl);
  if (base === "" || !isUnder(pathname, base)) return undefined;
  return base;
}

/**
 * Absolute path of the app's own root at this location, for links and auth
 * redirects. Uses the sub-path when we are inside it, otherwise "/".
 */
export function appHomePath(baseUrl: string | undefined, pathname: string): string {
  const base = trimBase(baseUrl);
  if (base === "" || !isUnder(pathname, base)) return "/";
  return `${base}/`;
}

/**
 * The one sign-in page, when this app is served under the shared origin.
 *
 * There should be a single place to sign in: this app is mounted at /register on
 * Sunnydale One's origin, so its /auth is a redirect to that page rather than a
 * second sign-in form. `next` carries the page they were heading for, so a deep
 * link like /register/admin survives the trip through sign-in.
 *
 * Returns null when this build is being served at the root of its own domain: the
 * parent portal does not exist there, so the form has to stay.
 */
export function sharedLoginHref(
  baseUrl: string | undefined,
  pathname: string,
  search = "",
): string | null {
  if (appHomePath(baseUrl, pathname) === "/") return null;
  return `/login?next=${encodeURIComponent(`${pathname}${search}`)}`;
}
