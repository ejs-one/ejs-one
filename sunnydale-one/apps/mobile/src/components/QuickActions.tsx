import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useAuth } from '@/context/AuthContext';
import { useStaffStatus } from '@/hooks/useIsStaff';

/**
 * The handful of things anyone opens this app to do, one tap from the home page.
 *
 * This exists because the four-tab bar plus a More sheet makes everything a
 * parent or a teacher actually wants take two or three taps and a decision. A
 * teacher marking a register between periods should not have to find it. A
 * parent reporting an absence should not have to wonder where it is.
 *
 * Shown to everyone, but not the same to everyone: the items a given account
 * cannot use are omitted rather than disabled, because a greyed-out tile is a
 * question the app has no answer to. Nobody is shown the register portal unless
 * they hold a staff role, and nobody is shown school fees unless they are a
 * parent.
 *
 * Deliberately short. A wall of shortcuts is the old problem wearing new
 * clothes — if everything is quick, nothing is. Six is about the limit before
 * people start reading rather than tapping.
 */

type Action = {
  label: string;
  href: string;
  icon: keyof typeof Ionicons.glyphMap;
  /** Only shown when the account holds this role. */
  roles?: ('parent' | 'admin' | 'staff')[];
};

const ACTIONS: Action[] = [
  { label: 'Report absence', href: '/report-absence', icon: 'alert-circle-outline', roles: ['parent'] },
  { label: 'Messages', href: '/messages', icon: 'chatbubbles-outline' },
  { label: 'Register portal', href: '/register', icon: 'clipboard-outline', roles: ['staff'] },
  { label: 'Homework', href: '/assignments', icon: 'book-outline', roles: ['staff'] },
  { label: 'My children', href: '/my-children', icon: 'heart-outline', roles: ['parent'] },
  { label: 'School fees', href: '/fees', icon: 'card-outline', roles: ['parent'] },
  { label: 'Announcements', href: '/announcements', icon: 'megaphone-outline' },
  { label: 'Meetings', href: '/meetings', icon: 'people-outline' },
  { label: 'Admin', href: '/admin', icon: 'shield-outline', roles: ['admin'] },
];

export function QuickActions() {
  const router = useRouter();
  const { role } = useAuth();
  // Resolved from the account's real roles rather than the profile's single role
  // column, so an admin who also teaches still gets the register portal.
  const { staff } = useStaffStatus();

  const items = ACTIONS.filter((a) => {
    if (!a.roles) return true;
    if (a.roles.includes('staff') && staff) return true;
    if (a.roles.includes('parent') && role === 'parent') return true;
    return a.roles.includes('admin') && role === 'admin';
  });

  if (items.length === 0) return null;

  return (
    <View>
      <Text style={styles.label}>Quick actions</Text>
      <View style={styles.grid}>
        {items.map((action) => (
          <Pressable
            key={action.href}
            onPress={() => router.push(action.href)}
            accessibilityRole="button"
            accessibilityLabel={action.label}
            style={({ pressed }) => [styles.tile, pressed && styles.tilePressed]}
          >
            <Ionicons name={action.icon} size={24} color="#36404f" />
            <Text style={styles.tileLabel} numberOfLines={2}>
              {action.label}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: '#64748b',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 6,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: {
    // Two per row on the narrowest phone most staff and parents carry, and they
    // stay two on a tablet rather than stretching into unreadable wide bands.
    width: '48%',
    flexGrow: 1,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#c8d3df',
    paddingVertical: 14,
    paddingHorizontal: 12,
    gap: 6,
    minHeight: 76,
  },
  tilePressed: { backgroundColor: '#f1f5f9' },
  tileLabel: { fontSize: 14, fontWeight: '600', color: '#0f172a' },
});