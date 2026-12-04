/**
 * The school this build belongs to.
 *
 * The web app and the Android app are one product with one identity, so they
 * share this file: the name in its three forms, the parent app both sides link
 * to, the origin the register portal is served from, and the base of the APK
 * file name. Standing this up for a different school means editing this file,
 * swapping the badge images, and rebuilding - not searching two apps.
 *
 * What deliberately does NOT live here:
 *
 *  - Internal keys: the dismissed-update key (`sunnydale.dismissedVersionCode`)
 *    and the push channel id (`sunnydale`). They are invisible to users and
 *    renaming them would re-prompt every installed app.
 *  - Android identity: the package name, scheme and app.json live in the
 *    mobile build config, which a second school gets from its own keystore and
 *    package id at provisioning time (see the provisioning checklist).
 *  - Comments and test fixtures, which describe the code rather than what a
 *    user reads.
 */
export const SCHOOL = {
  /** Full name. */
  name: 'Eshowe Junior School',

  /** Short form - the badge caption beside the logo. */
  shortName: 'EJS',

  /** Bare name - used in phrases like "One Sunnydale account". */
  brandName: 'Eshowe Junior',

  /** The parent-facing app, and the title the portal falls back to. */
  appName: 'EJS One',

  /**
   * Where that app is served. Also the origin of the register portal
   * (/register on the same origin), the WebView's trusted origin, and the
   * default origin for the in-app update check.
   */
  appUrl: 'https://ejs-one.vercel.app', // TBC - confirm domain

  /** Base of the release APK file name: `<appFileBase>-<version>-release.apk`. */
  appFileBase: 'EJS-One',
} as const;
