import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Platform, StyleSheet, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { Btn, Card, Empty, Screen, SectionTitle, uiStyles } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useStaffStatus } from '@/hooks/useIsStaff';
import { SCHOOL } from '@sunnydaleone/shared';

/**
 * The staff register portal, inside the app.
 *
 * What this is, precisely: the same register portal every member of staff
 * already uses, loaded from the web, so a teacher can mark a register or read a
 * parent who replied without opening a laptop or a browser. It is not a native
 * rewrite — that would be months of work against a large, working app, and the
 * portable version exists precisely because most of what staff do here is
 * genuinely desktop-shaped.
 *
 * Three things make it work rather than merely load:
 *
 * The session. A WebView has its own storage, so it starts signed out even
 * though the person signed in to the app. Rather than show them a login form,
 * the page asks this screen for the session the app already holds and adopts it.
 * The reply is only sent when the account actually holds a staff role, so a
 * parent can never receive their session here.
 *
 * The role gate. The tab is hidden from anyone without a staff role, and this
 * screen re-checks before doing anything. Neither is a security boundary on its
 * own — the portal is already public on the internet and every row it reads is
 * governed by RLS — but the app should not be offering a parent a staff screen
 * just because the role column said so at some earlier point.
 *
 * The back button. Android's back gesture belongs to the page while it has
 * somewhere to go, and only returns to the app at the top of the portal's own
 * history. Without this, back exits the app from three screens deep in a
 * register.
 */

/** Where the portal is served. Matches the /register proxy on the web app. */
const PORTAL_URL = `${SCHOOL.appUrl}/register`;

const REQUEST_SESSION = 'sunnydale-host:request-session';
const RESULT_SESSION = 'sunnydale-host:session';

/**
 * Origins a session request may come from.
 *
 * The portal is served under /register on the same origin as the page above it,
 * and Vercel redirects /register/ -> /register, so both spellings are listed. A
 * request from anywhere else is answered with nothing rather than with a token.
 */
const TRUSTED_ORIGINS: string[] = [SCHOOL.appUrl];

/**
 * The origin the portal is served from, taken from the message's own URL.
 *
 * Parsed rather than sliced off at '/register': a wrong targetOrigin makes
 * window.postMessage drop the message silently, so string surgery here would
 * turn a routing change into a session handoff that never happens, with nothing
 * in any log to say why.
 */
function portalOrigin(url: string): string | null {
  try {
    const parsed = new URL(url);
    return TRUSTED_ORIGINS.includes(parsed.origin) ? parsed.origin : null;
  } catch {
    return null;
  }
}

export default function RegisterScreen() {
  const { session } = useAuth();
  const webRef = useRef<WebView>(null);

  const { staff, checked } = useStaffStatus();
  const [canGoBack, setCanGoBack] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);

  /**
   * Hand the portal the session it cannot see for itself.
   *
   * Gated twice: the origin has to be ours, and the account has to hold a staff
   * role. Both matter — the first stops a token going to a page that merely
   * asked, the second stops a parent receiving one at all.
   */
  const onMessage = useCallback(
    (event: WebViewMessageEvent) => {
      const origin = portalOrigin(event.nativeEvent.url);
      if (!origin) return;

      let payload: { type?: string };
      try {
        payload = JSON.parse(event.nativeEvent.data);
      } catch {
        return;
      }
      if (payload.type !== REQUEST_SESSION) return;

      // The portal asks before this screen has finished its own role lookup. The
      // old reply collapsed "not staff" and "not known yet" into one answer, so a
      // member of staff whose lookup had not landed was told no and shown a login
      // form inside the app with nothing to explain it. "Ask me again" is the
      // difference between that and a working screen.
      let reply: unknown;
      if (!checked) {
        reply = { type: RESULT_SESSION, state: 'pending' };
      } else if (!session || !staff) {
        reply = { type: RESULT_SESSION, state: 'denied' };
      } else {
        reply = {
          type: RESULT_SESSION,
          state: 'ready',
          session: { access_token: session.access_token, refresh_token: session.refresh_token },
        };
      }

      webRef.current?.injectJavaScript(
        `window.postMessage(${JSON.stringify(JSON.stringify(reply))}, ${JSON.stringify(origin)}); true;`,
      );
    },
    [session, staff, checked],
  );

  // Sign out of the app means sign out of the portal too. Without this the
  // WebView keeps its own copy of the session in localStorage, and on a shared
  // phone the next person to pick it up has a signed-in register portal waiting.
  useEffect(() => {
    if (session) return;
    webRef.current?.injectJavaScript('try{localStorage.clear();}catch(e){}; true;');
  }, [session]);

  // Back belongs to the page while it has history of its own.
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!canGoBack) return false;
      webRef.current?.goBack();
      return true;
    });
    return () => sub.remove();
  }, [canGoBack]);

  if (checked && !staff) {
    return (
      <Screen>
        <Card>
          <SectionTitle>Register portal</SectionTitle>
          <Empty message="This account does not have a staff role, so the register portal is not available here." />
        </Card>
      </Screen>
    );
  }

  if (failed) {
    return (
      <Screen>
        <Card>
          <SectionTitle>Register portal</SectionTitle>
          <Empty message={failed} />
          <Btn label="Try again" onPress={() => setFailed(null)} />
        </Card>
      </Screen>
    );
  }

  return (
    <View style={styles.wrap}>
      {/* Rendered underneath rather than instead of the WebView: the portal is a
          normal page load and swapping a spinner in for it produces a visible
          flash. This only ever sits over it for the moment the role check takes. */}
      {!checked && (
        <View style={styles.loading} pointerEvents="none">
          <ActivityIndicator color="#36404f" />
        </View>
      )}
      <WebView
        ref={webRef}
        source={{ uri: PORTAL_URL }}
        onMessage={onMessage}
        onNavigationStateChange={(nav) => setCanGoBack(nav.canGoBack)}
        onError={() =>
          setFailed(
            'The register portal could not be reached. Check your connection and try again — the portal also works in any browser.',
          )
        }
        onHttpError={(e) => {
          // A 401 from the portal itself means the session handoff failed. The
          // portal is still reachable in a browser, so say that rather than
          // leaving a blank white screen.
          if (e.nativeEvent.statusCode === 401) {
            setFailed('Could not sign you in to the register portal. Please try again.');
          }
        }}
        // Third-party cookies are not needed: the session is injected directly
        // rather than read from a cookie store.
        thirdPartyCookiesEnabled={false}
        allowsInlineMediaPlayback
        style={styles.web}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: uiStyles.screen.backgroundColor },
  web: { flex: 1, backgroundColor: '#ffffff' },
  loading: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#ffffff',
  },
});