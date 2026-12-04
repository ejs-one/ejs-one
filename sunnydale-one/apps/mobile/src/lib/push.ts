import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { supabase } from '@/lib/supabase';

/**
 * Push registration for the absence-first notification path.
 *
 * The daily absence batch pushes here first and only falls back to SMS when
 * no live token exists, so reach never drops while the SMS bill shrinks with
 * app adoption. The rules that keep that promise:
 *
 * - No permission → no token. The family simply keeps getting the text; that
 *   is the fallback working, not a failure worth interrupting anyone for.
 * - The Android channel exists before the token is requested (Android 13
 *   shows the permission prompt only after a channel is created).
 * - Sign-out removes this device's token, so a logged-out phone stops
 *   receiving that family's absences.
 */

const CHANNEL_ID = 'sunnydale';

/** Show pushes that arrive while the app is open (banner + tray entry). */
export function setPushNotificationHandler(): void {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldPlaySound: true,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
}

async function expoPushToken(): Promise<string | null> {
  const projectId =
    Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) return null;
  const token = await Notifications.getExpoPushTokenAsync({ projectId });
  return token.data;
}

/** Ask once and store the token against the signed-in user. */
export async function registerPushToken(userId: string): Promise<void> {
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
        name: 'School alerts',
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: '#0f1729',
      });
    }
    const current = await Notifications.getPermissionsAsync();
    const status = current.granted
      ? current.status
      : (await Notifications.requestPermissionsAsync()).status;
    if (status !== 'granted') return;
    const token = await expoPushToken();
    if (!token) {
      if (__DEV__) console.warn('push registration skipped: no Expo push token (projectId missing?)');
      return;
    }
    const { error } = await supabase
      .from('push_tokens')
      .upsert({ user_id: userId, token, platform: Platform.OS }, { onConflict: 'token' });
    if (error && __DEV__) console.warn('push_tokens upsert failed', error.message);
  } catch (error) {
    // Offline or Expo unreachable: retried on the next launch, and the SMS
    // fallback covers this family in the meantime.
    if (__DEV__) console.warn('push registration failed', error);
  }
}

/** Called before signOut, while the session can still write its own row. */
export async function unregisterPushToken(): Promise<void> {
  try {
    const token = await expoPushToken();
    if (!token) return;
    await supabase.from('push_tokens').delete().eq('token', token);
  } catch {
    // Best effort: a row left behind dies the first time Expo rejects it
    // (DeviceNotRegistered), which the batch function prunes.
  }
}
