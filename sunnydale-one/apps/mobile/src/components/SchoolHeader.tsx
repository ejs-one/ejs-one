import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Bell } from '@/components/Bell';
import { useUpdateBannerVisible } from '@/components/UpdateBanner';
import { SCHOOL } from '@sunnydaleone/shared';

/**
 * The school's header, matching the web portal's.
 *
 * The app previously showed React Navigation's stock header: a white bar with a
 * page title and a bell. It carried no school identity at all, so the app did
 * not look like it belonged to the same place as the web portal a parent uses
 * for everything else. This is that header, rebuilt as a component: the crest,
 * "Sunnydale Secondary" over "Sunnydale One", the bell, and a hairline border
 * on white — the same parts in the same order as apps/web's AppShell.
 *
 * One detail that is easy to get wrong: the top safe-area inset is applied here,
 * and it is not optional. Supplying `header` to a native-stack turns the native
 * header off entirely (`headerShown: header !== undefined ? false : headerShown`
 * in NativeStackView.native.js) and renders this component instead inside a
 * plain View that carries no padding of its own. The status-bar spacer that
 * React Navigation normally inserts lives in the default Header component,
 * which is skipped completely on this path — so nothing reserves that space
 * except this padding. Turning it off is what made the conversation screen's
 * content sit up under the clock.
 *
 * The exception is the update bar, which renders above the navigator and has
 * already reserved the status bar itself. Two components claiming the same
 * inset is what this padding is meant to prevent, so it yields when the bar is
 * up — see useUpdateBannerVisible.
 *
 * The other detail: on a pushed screen the page title takes the place of the
 * "Sunnydale One" subtitle rather than replacing the whole header, so the
 * school identity stays on screen the way it does on every page of the web app.
 */

const BADGE = require('../../assets/school-badge.png');

export function SchoolHeader({
  title,
  back = false,
  right,
}: {
  /** Page title for pushed screens. Omitted on the tab screens. */
  title?: string;
  /** Show a back chevron. True on pushed screens. */
  back?: boolean;
  /** Overrides the bell, for screens that need something else there. */
  right?: React.ReactNode;
}) {
  const insets = useSafeAreaInsets();
  // The update bar renders above the navigator and already claims the status bar
  // space. Padding again here would push the header down by a second status
  // bar's worth every time an update is on offer — the same "applied twice"
  // mistake this component already had to be corrected for once.
  const bannerOwnsInset = useUpdateBannerVisible();

  return (
    <View style={[styles.wrap, !bannerOwnsInset && { paddingTop: insets.top }]}>
      <View style={styles.bar}>
        {back && (
          <Pressable
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Go back"
            style={styles.backBtn}
          >
            <Ionicons name="chevron-back" size={24} color="#334155" />
          </Pressable>
        )}

        <Image source={BADGE} style={styles.badge} resizeMode="contain" />

        <View style={styles.titles}>
          <Text style={styles.name} numberOfLines={1}>
            {SCHOOL.shortName}
          </Text>
          <Text style={styles.sub} numberOfLines={1}>
            {title ?? SCHOOL.appName}
          </Text>
        </View>

        <View style={styles.right}>{right ?? <Bell />}</View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    backgroundColor: '#ffffff',
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
  },
  bar: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
  },
  backBtn: { padding: 4, marginLeft: -4 },
  badge: { width: 40, height: 40 },
  titles: { flex: 1, justifyContent: 'center' },
  name: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0f172a',
    letterSpacing: -0.1,
  },
  sub: {
    fontSize: 12,
    fontWeight: '500',
    color: '#64748b',
    marginTop: 1,
  },
  right: { flexDirection: 'row', alignItems: 'center' },
});
