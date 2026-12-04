import { useEffect } from 'react';
import { Stack, router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as Notifications from 'expo-notifications';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { NotificationsProvider } from '@/context/NotificationsContext';
import { registerPushToken, setPushNotificationHandler } from '@/lib/push';
import { SchoolHeader } from '@/components/SchoolHeader';
import { UpdateBanner, UpdateBannerProvider } from '@/components/UpdateBanner';

// Incoming pushes show a banner while the app is open. Set once, at module
// load, before any signed-in screen exists.
setPushNotificationHandler();

export default function RootLayout() {
  return (
    <AuthProvider>
      {/* Inner provider: notifications belong to a signed-in session, so it
          reads the auth state AuthProvider provides above it. */}
      <NotificationsProvider>
        <UpdateBannerProvider>
          {/* Light app, dark status bar glyphs — the default left them washed
              out against the white header. */}
          <StatusBar style="dark" />
          <RootNavigator />
        </UpdateBannerProvider>
      </NotificationsProvider>
    </AuthProvider>
  );
}

function RootNavigator() {
  const { session, profile, role, profileLoaded } = useAuth();

  // Staff still need approval: teacher and prefect accounts are created by the
  // school, not by signing up, and approval is a real step for them. Parents are
  // approved the moment they sign up, so nothing stands between a parent and
  // linking their child — the account was never the control there, the code
  // sent to the number on file is.
  const approved =
    !!session &&
    (role === 'admin' || role === 'parent' || profile?.account_status === 'approved');
  const userId = session?.user.id;

  // Register this device for push once the signed-in user is approved. The
  // token is what lets the daily absence batch reach this family by push and
  // text everyone else instead; no permission here means no token and the
  // SMS fallback keeps covering them.
  useEffect(() => {
    if (approved && userId) void registerPushToken(userId);
  }, [approved, userId]);

  // Tapping a push while the app is running opens the page it is about. A
  // tap from a cold start just opens the app — the bell carries the rest.
  useEffect(() => {
    if (!approved) return;
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      const url = response.notification.request.content.data?.url;
      if (typeof url === 'string') router.push(url);
    });
    return () => sub.remove();
  }, [approved]);

  // Wait for the profile lookup before deciding which stack to show.
  if (session && !profileLoaded) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color="#36404f" />
      </View>
    );
  }

  // Staff accounts only. A parent never lands here, because they are approved
  // at sign-up — see the rule above.
  const pending = !!session && !approved;

  return (
    <View style={styles.shell}>
      {/*
        The update bar sits above the navigator rather than inside a screen, so
        one instance covers every route — the tabs, the More destinations and a
        pushed conversation alike. A per-screen banner would have to be added to
        each one and would eventually be missed on the screen a parent opens most
        often to check on their child.
      */}
      <UpdateBanner />

      <Stack
      screenOptions={{
        contentStyle: { backgroundColor: '#f1f5f9' },
        // Every pushed screen wears the school's header too, the way the web
        // portal wraps every page in one shell. The page title takes the
        // subtitle line so the crest and school name stay put, and `back` is
        // true exactly when there is somewhere to go back to.
        //
        // SchoolHeader pads itself for the status bar, and it has to: passing a
        // custom `header` switches the native header off and renders this one
        // in a plain View, so the navigator reserves nothing. The one visible
        // pushed screen is thread/[id], and with the padding removed its whole
        // layout — header, messages and composer — rode up under the status bar.
        header: ({ options, back }) => (
          <SchoolHeader
            title={typeof options.title === 'string' ? options.title : undefined}
            back={!!back}
          />
        ),
      }}
    >
      <Stack.Protected guard={approved}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        {/*
          Everything reachable from inside the app is a tab now — the More
          destinations and the notifications list. As Stack screens they were
          pushed above the tab navigator, so each one arrived filling the screen
          with no tab bar, which is what made them feel like they had left the
          app.

          thread/[id] is the one deliberate exception: a conversation is a layer
          above the page you opened it from rather than a place of its own, and
          the back chevron is the way out.
        */}
        <Stack.Screen name="thread/[id]" options={{ title: 'Conversation' }} />
      </Stack.Protected>

      <Stack.Protected guard={pending}>
        <Stack.Screen name="pending" options={{ title: 'Pending approval' }} />
      </Stack.Protected>

      <Stack.Protected guard={!session}>
        <Stack.Screen name="login" options={{ headerShown: false }} />
        <Stack.Screen name="signup" options={{ title: 'Create account' }} />
      </Stack.Protected>
    </Stack>
    </View>
  );
}

const styles = StyleSheet.create({
  // flex: 1 so the navigator fills what is left under the update bar instead of
  // the bar pushing the navigator off the bottom of the screen.
  shell: { flex: 1, backgroundColor: '#f1f5f9' },
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#f1f5f9',
  },
});
