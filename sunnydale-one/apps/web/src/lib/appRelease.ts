import { SCHOOL } from '@sunnydaleone/shared';

const VERSION = '1.1.4';

/**
 * The released version of the Android app.
 *
 * This file is the single source of truth for what the school is running. The
 * download page renders from it, and the in-app update check compares the
 * installed build against `versionCode` here — so bumping this file and
 * rebuilding is the whole release process.
 *
 * `versionCode` must increase on every upload. Android refuses an update whose
 * code is not higher than the installed one, and the Play Store requires the
 * same. It is the number that matters; `version` is the human-readable label.
 */
export const APP_RELEASE = {
  /** Human-readable version, shown on the download page and in the app. */
  version: VERSION,

  /** Android versionCode. Must strictly increase on every release. */
  versionCode: 6,

  /** Release date, shown on the download page. */
  releasedOn: '22 November 2026',

  /**
   * The APK. Served from /downloads/ and committed to git on purpose — the
   * deploy builds from a checkout, so an APK that is not in the repository
   * means a download link that 404s. See RELEASING.md.
   */
  fileName: `${SCHOOL.appFileBase}-${VERSION}-release.apk`,

  /**
   * Download size, for the "about this much" line on the page.
   *
   * Verified against the published file rather than estimated: 61.2 MB for the
   * Sunnydale One 1.1.4 release (61,211,904 bytes; arm64-v8a, armeabi-v7a).
   * Re-check this against the built APK whenever the file changes.
   */
  sizeLabel: 'about 61 MB',

  /** Minimum Android version the APK runs on. Matches minSdkVersion 24. */
  minAndroid: 'Android 7.0 or newer',
} as const;

/** Public path to the APK. Kept next to APP_RELEASE so the two cannot drift. */
export const APP_DOWNLOAD_URL = `/downloads/${APP_RELEASE.fileName}`;

/** URL of the download page itself, for the in-app update prompt. */
export const APP_DOWNLOAD_PAGE = '/download';

/**
 * Machine-readable version endpoint for the in-app update check.
 *
 * Served at the site root so it is fetchable without a session and without the
 * SPA router getting involved.
 */
export const APP_VERSION_ENDPOINT = '/app-version.json';