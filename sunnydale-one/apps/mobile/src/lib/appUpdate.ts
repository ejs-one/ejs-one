import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { Linking } from 'react-native';
import { decideUpdate } from '@/lib/updateDecision';
import { SCHOOL } from '@sunnydaleone/shared';

/**
 * Tells the app when a newer build has been published.
 *
 * How this works, and why it is not expo-updates:
 *
 * An installed APK cannot update itself. Android only lets an app install a
 * package silently when it is the device owner or the default installer, neither
 * of which applies to a school phone. So the best any app can do is notice that
 * something newer exists and send the user to a download. That is exactly what
 * this does, and it needs no native dependency and no EAS project — expo-updates
 * would want both, plus a code-signing story we deliberately do not have.
 *
 * The version of record lives on the web app as app-version.json. Comparing
 * versionCode — Android's integer build number — rather than the human-readable
 * version string is deliberate: Android refuses an install whose versionCode is
 * not higher than the installed one, so that is the number that decides whether
 * an update is even possible. "1.1" is not reliably greater than "1.0.10".
 */

const DEFAULT_WEB_ORIGIN = SCHOOL.appUrl;

/** Overridable so a staging build does not point parents at production. */
const WEB_ORIGIN = (
  process.env.EXPO_PUBLIC_WEB_URL ?? DEFAULT_WEB_ORIGIN
).replace(/\/+$/, '');

/** How long to wait before giving up. A banner is not worth a hung splash. */
const TIMEOUT_MS = 6000;

const DISMISSED_KEY = 'sunnydale.dismissedVersionCode';

export interface LatestRelease {
  version: string;
  versionCode: number;
  releasedOn: string;
  downloadUrl: string;
  downloadPage: string;
  notes?: string;
}

/**
 * The versionCode this build was installed as.
 *
 * Read from the baked-in app config rather than a native module so it works
 * without adding a dependency. Returns null when it genuinely cannot be
 * determined, in which case the banner simply stays hidden — better a missing
 * update notice than one shown against the wrong number.
 */
export function installedVersionCode(): number | null {
  const raw =
    Constants.expoConfig?.android?.versionCode ?? Constants.expoConfig?.ios?.buildNumber;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

/** Absolute URL for a site-relative path. */
function absolute(path: string): string {
  return /^https?:\/\//i.test(path) ? path : `${WEB_ORIGIN}${path}`;
}

async function fetchLatest(timeoutMs = TIMEOUT_MS): Promise<LatestRelease | null> {
  // Android's fetch has no timeout of its own; without this a network that
  // accepts the connection and then stalls would hang the check indefinitely.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${WEB_ORIGIN}/app-version.json`, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const body = (await res.json()) as Partial<LatestRelease>;
    const versionCode = Number(body.versionCode);
    if (!Number.isFinite(versionCode) || !body.version || !body.downloadUrl) return null;
    return {
      version: body.version,
      versionCode,
      releasedOn: body.releasedOn ?? '',
      downloadUrl: absolute(body.downloadUrl),
      downloadPage: absolute(body.downloadPage ?? '/download'),
      notes: body.notes,
    };
  } catch {
    // Offline, DNS failure, malformed JSON, timeout — all the same answer here:
    // say nothing. The app works exactly as it did before, and the next launch
    // checks again.
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** The versionCode the user has already dismissed, if any. */
async function dismissedVersionCode(): Promise<number | null> {
  try {
    const raw = await AsyncStorage.getItem(DISMISSED_KEY);
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * The release to offer, or null when the app is already current.
 *
 * All fetching and persistence; the comparison itself lives in updateDecision.ts
 * so it can be tested without a device.
 */
export async function checkForUpdate(): Promise<LatestRelease | null> {
  const installed = installedVersionCode();
  const latest = await fetchLatest();
  const dismissed = await dismissedVersionCode();

  return decideUpdate({ installed, latest, dismissed }).show ? latest : null;
}

/** Stop offering this release. Called when the user taps "Later". */
export async function dismissUpdate(versionCode: number): Promise<void> {
  try {
    await AsyncStorage.setItem(DISMISSED_KEY, String(versionCode));
  } catch {
    // Nothing to do: worst case the banner is offered again next launch, which
    // is a better outcome than an error the user has to read.
  }
}

/** Clear a dismissal. Used by the "Check for updates" action on the download page. */
export async function clearDismissedUpdate(): Promise<void> {
  try {
    await AsyncStorage.removeItem(DISMISSED_KEY);
  } catch {
    // Best effort.
  }
}

/** Open the download page, where the APK and the install steps both live. */
export async function openDownloadPage(page: string): Promise<void> {
  try {
    // Ask the system browser rather than an in-app webview: the page's job is
    // to hand over a file, and a webview cannot start an install the user is
    // meant to see and approve.
    await Linking.openURL(page);
  } catch {
    // Nothing sensible to retry; the banner stays available for another tap.
  }
}