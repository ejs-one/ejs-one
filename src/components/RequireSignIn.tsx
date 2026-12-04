import { useEffect } from "react";
import { Navigate } from "react-router-dom";
import { sharedLoginHref } from "@/lib/basePath";
import LoadingScreen from "@/components/LoadingScreen";

/**
 * Sends a signed-out visitor to sign in, coming back to where they were headed.
 *
 * Two very different navigations, and the difference matters:
 *
 * - On the shared origin the sign-in page belongs to Sunnydale One, a different app
 *   on the same origin. react-router's <Navigate> resolves a path against the
 *   router's basename, so to="/login" here would become "/register/login" and land
 *   on this app's own 404 instead. Crossing to the other app needs a real
 *   navigation, which is what the effect below does.
 * - On this app's own domain there is no other app, so /auth is a page of this one
 *   and a client-side <Navigate> is correct.
 */
export default function RequireSignIn() {
  const shared = sharedLoginHref(
    import.meta.env.BASE_URL,
    window.location.pathname,
    window.location.search,
  );

  useEffect(() => {
    if (shared) window.location.replace(shared);
  }, [shared]);

  if (shared) return <LoadingScreen />;
  return <Navigate to="/auth" replace />;
}
