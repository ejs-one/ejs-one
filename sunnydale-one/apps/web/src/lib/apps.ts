/**
 * Cross-app links.
 *
 * The staff/prefect register portal is built into this app's own origin under
 * /register (proxied to the `register-keeper` Vercel project, which is wired to
 * the paid Supabase project nkgtkbuvrsmstastevib). Same origin means one
 * browser auth session covers both apps — staff sign in once.
 *
 * Keep this path-relative: an absolute URL would put the user on a second
 * origin, which is exactly what costs them a second login.
 */
export const REGISTER_APP_URL = '/register';
