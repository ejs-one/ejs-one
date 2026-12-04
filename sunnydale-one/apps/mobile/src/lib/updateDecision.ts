/**
 * Deciding whether to offer an update.
 *
 * Kept free of imports on purpose. The comparison is where the subtle failures
 * live, and importing it for a test must not drag in expo-constants,
 * react-native or a device runtime — that is exactly what makes logic like this
 * untested in practice. appUpdate.ts owns the fetching and delegates here.
 *
 * The rule throughout: when in doubt, show nothing. A missing update notice is
 * an inconvenience; a wrong one either nags every launch or sends a parent to
 * reinstall a build that is already current.
 */

/** The minimum this needs from a published release. */
export interface ReleaseInfo {
  version: string;
  versionCode: number;
}

export interface UpdateDecision {
  show: boolean;
  /** Why. Logged in dev and asserted on by the tests. */
  reason: string;
}

export function decideUpdate(input: {
  /** versionCode of the running build, or null if it cannot be determined. */
  installed: number | null;
  /** The published release, or null when it could not be fetched. */
  latest: ReleaseInfo | null;
  /** The versionCode the user already dismissed, if any. */
  dismissed: number | null;
}): UpdateDecision {
  const { installed, latest, dismissed } = input;

  // Without a known installed versionCode there is nothing safe to compare
  // against, and offering an update on a guess is worse than staying quiet.
  if (installed === null) return { show: false, reason: 'installed version unknown' };

  // Offline, or app-version.json unreachable. The app behaves exactly as it does
  // without this feature.
  if (!latest) return { show: false, reason: 'no release info (offline?)' };

  // Compared as integers on purpose. Android refuses an install whose versionCode
  // is not higher than the installed one, so a "1.10.0" published against a
  // versionCode of 2 is not an update at all — and a string comparison would
  // happily say it was.
  if (latest.versionCode <= installed) {
    return { show: false, reason: `already current (${installed})` };
  }

  // Dismissal is recorded against a versionCode, not as a boolean, so tapping
  // "Later" on 1.1 silences 1.1 and not every future release as well.
  if (dismissed !== null && latest.versionCode <= dismissed) {
    return { show: false, reason: `dismissed at ${dismissed}` };
  }

  return { show: true, reason: `${installed} -> ${latest.versionCode}` };
}