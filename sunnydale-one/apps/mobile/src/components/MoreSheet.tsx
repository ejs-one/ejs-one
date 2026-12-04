import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/context/AuthContext';
import { Btn, Meta } from '@/components/ui';

type Item = {
  label: string;
  href: string;
  icon: keyof typeof Ionicons.glyphMap;
};

/**
 * Everything that does not fit the four-tab bar.
 *
 * A phone bar fits four destinations and an overflow button, so the rest of the
 * app lives behind "More" — the same split the web app makes below `md`. Same
 * destinations, same order, same parent/staff split, so a parent who learned
 * either app can find their way around the other.
 */
function useMenuItems(): Item[] {
  const { role } = useAuth();
  const isParent = role === 'parent';

  const items: Item[] = [
    { label: 'Announcements', href: '/announcements', icon: 'megaphone-outline' },
  ];
  if (!isParent) {
    // A parent reaches homework from the home page links; staff check it daily
    // but it still does not outrank the four tabs, so it sits here.
    items.push({ label: 'Homework', href: '/assignments', icon: 'book-outline' });
  }
  items.push(
    { label: 'Events', href: '/events', icon: 'calendar-outline' },
    { label: 'Meetings', href: '/meetings', icon: 'people-outline' },
  );
  if (isParent) {
    items.push(
      { label: 'My Children', href: '/my-children', icon: 'heart-outline' },
      { label: 'School fees', href: '/fees', icon: 'card-outline' },
      { label: 'Learner log', href: '/learner-log', icon: 'document-text-outline' },
    );
  }
  if (role === 'admin') {
    items.push({ label: 'Admin', href: '/admin', icon: 'shield-outline' });
  }
  // The register portal is deliberately absent. It is the thing staff most need
  // and least want to hunt for, so it lives on the home page as a quick action
  // rather than at the bottom of a sheet most people never open.
  return items;
}

/**
 * The row list on its own, so the sheet and the fallback `/more` screen render
 * one list from one source rather than drifting apart.
 */
export function MenuRows({ onNavigate }: { onNavigate: () => void }) {
  const items = useMenuItems();
  return (
    <>
      {items.map((item) => (
        <Pressable
          key={item.href}
          onPress={() => {
            onNavigate();
            router.push(item.href);
          }}
          style={styles.row}
          accessibilityRole="button"
        >
          <Ionicons name={item.icon} size={20} color="#94a3b8" />
          <Text style={styles.rowLabel}>{item.label}</Text>
          <Ionicons name="chevron-forward" size={16} color="#cbd5e1" />
        </Pressable>
      ))}
    </>
  );
}

/**
 * A bottom sheet listing the rest of the app, matching how a phone menu works
 * and mirroring the web app's "More" sheet.
 */
export function MoreSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { profile, role, signOut } = useAuth();
  const insets = useSafeAreaInsets();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityLabel="Close menu"
        />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}>
          <View style={styles.sheetHead}>
            <View style={styles.who}>
              <Text style={styles.name} numberOfLines={1}>
                {profile?.full_name ?? 'Signed in'}
              </Text>
              <Meta>
                {profile?.email ? `${profile.email} · ` : ''}
                {role ?? 'no role'}
              </Meta>
            </View>
            <Pressable onPress={onClose} hitSlop={8} accessibilityLabel="Close menu">
              <Ionicons name="close" size={22} color="#64748b" />
            </Pressable>
          </View>

          <MenuRows onNavigate={onClose} />

          <View style={styles.signOut}>
            <Btn
              label="Sign out"
              variant="secondary"
              onPress={() => {
                onClose();
                void signOut();
              }}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.4)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: '#ffffff',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    overflow: 'hidden',
  },
  sheetHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  who: { flex: 1, gap: 1 },
  name: { fontSize: 15, fontWeight: '600', color: '#0f172a' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
  },
  rowLabel: { flex: 1, fontSize: 16, color: '#334155' },
  signOut: { paddingHorizontal: 16, paddingTop: 16 },
});
