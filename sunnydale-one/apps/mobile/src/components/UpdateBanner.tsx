import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  checkForUpdate,
  dismissUpdate,
  openDownloadPage,
  type LatestRelease,
} from '@/lib/appUpdate';

interface UpdateState {
  /** The newer build on offer, or null when this app is current. */
  release: LatestRelease | null;
  /** Stop offering it, until a version newer than this one ships. */
  later: () => void;
  /** Open the download page. */
  update: () => void;
}

const UpdateContext = createContext<UpdateState | undefined>(undefined);

/**
 * Works out once per launch whether a newer build exists.
 *
 * Held in a provider rather than inside the banner so the header can react to
 * it. That is the whole reason for the indirection, and it is a real layout
 * problem: this bar renders above the navigator and applies the status-bar
 * inset itself, while SchoolHeader applies the same inset for itself. With both
 * on, a visible banner would push every screen's header down by a second status
 * bar's worth of padding. The header therefore asks whether the banner is up and
 * stands down when it is.
 */
export function UpdateBannerProvider({ children }: { children: ReactNode }) {
  const [release, setRelease] = useState<LatestRelease | null>(null);

  useEffect(() => {
    let cancelled = false;

    // Deferred so the check never competes with the first paint or with the auth
    // lookup on a cold start. Nothing here is urgent — a parent who opens the app
    // tomorrow sees the same offer.
    const timer = setTimeout(() => {
      void checkForUpdate().then((found) => {
        if (!cancelled) setRelease(found);
      });
    }, 1500);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, []);

  const later = useCallback(() => {
    setRelease((current) => {
      if (current) void dismissUpdate(current.versionCode);
      return null;
    });
  }, []);

  const update = useCallback(() => {
    if (release) void openDownloadPage(release.downloadPage);
  }, [release]);

  return (
    <UpdateContext.Provider value={{ release, later, update }}>{children}</UpdateContext.Provider>
  );
}

/**
 * True while the update bar is on screen, so the header can skip its own status
 * bar padding and let this bar own that space.
 *
 * Returns false outside the provider so SchoolHeader stays safe to render
 * anywhere, including in tests and previews.
 */
export function useUpdateBannerVisible(): boolean {
  return useContext(UpdateContext)?.release != null;
}

/**
 * A quiet bar offering a newer build of the app.
 *
 * Deliberately not a modal and not a blocking screen. Parents open this app to
 * see whether their child is in school; an update notice standing between them
 * and that is the fastest way to make them uninstall. The bar says what is
 * available and can be dismissed for good — until a newer version than the one
 * dismissed actually ships.
 *
 * It renders nothing at all when the app is current, so the common case costs
 * one small fetch on launch and no pixels on screen.
 */
export function UpdateBanner() {
  const insets = useSafeAreaInsets();
  const { release, later, update } = useContext(UpdateContext) ?? {
    release: null,
    later: () => {},
    update: () => {},
  };

  if (!release) return null;

  return (
    <View style={[styles.wrap, { paddingTop: insets.top }]}>
      <View style={styles.bar}>
        <Ionicons name="cloud-download-outline" size={20} color="#1d4ed8" />
        <View style={styles.text}>
          <Text style={styles.title}>Version {release.version} is available</Text>
          <Text style={styles.sub} numberOfLines={2}>
            {release.notes ?? 'Update for the latest fixes.'}
          </Text>
        </View>
        <Pressable
          onPress={update}
          accessibilityRole="button"
          accessibilityLabel={`Update to version ${release.version}`}
          style={({ pressed }) => [styles.action, pressed && { opacity: 0.7 }]}
        >
          <Text style={styles.actionLabel}>Update</Text>
        </Pressable>
        <Pressable
          onPress={later}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Not now"
          style={({ pressed }) => [styles.close, pressed && { opacity: 0.5 }]}
        >
          <Ionicons name="close" size={18} color="#64748b" />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: '#eff6ff', borderBottomWidth: 1, borderBottomColor: '#bfdbfe' },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  text: { flex: 1 },
  title: { fontSize: 13, fontWeight: '700', color: '#1e3a8a' },
  sub: { fontSize: 12, color: '#1d4ed8', marginTop: 1 },
  action: { paddingHorizontal: 12, paddingVertical: 6, backgroundColor: '#1d4ed8' },
  actionLabel: { color: '#ffffff', fontSize: 13, fontWeight: '700' },
  close: { padding: 2 },
});