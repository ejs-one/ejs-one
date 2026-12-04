import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { AppNotification } from '@sunnydaleone/shared';
import { router } from 'expo-router';
import { useNotifications } from '@/context/NotificationsContext';
import { Card, Empty, Meta, Screen, SectionTitle } from '@/components/ui';

/**
 * The account's notifications, newest first.
 *
 * Tapping one marks it read and follows its link — an absence report
 * confirmation takes the parent straight back to the report they just filed,
 * and an acknowledgement lands them where they can see the office's answer.
 */
export default function NotificationsScreen() {
  const { notifications, markRead } = useNotifications();

  function open(n: AppNotification) {
    if (!n.read_at) markRead(n.id);
    if (n.link) router.push(n.link);
  }

  return (
    <Screen>
      <Card>
        <SectionTitle>Notifications</SectionTitle>
        {notifications.length === 0 ? (
          <Empty message="No notifications yet." />
        ) : (
          notifications.map((n) => (
            <Pressable
              key={n.id}
              onPress={() => open(n)}
              style={({ pressed }) => [styles.row, pressed && { backgroundColor: '#f8fafc' }]}
              accessibilityRole="button"
              accessibilityLabel={`Notification: ${n.title}`}
            >
              <View style={styles.main}>
                <Text style={[styles.title, !n.read_at && styles.titleUnread]}>{n.title}</Text>
                <Meta>{n.body}</Meta>
              </View>
              <Meta>
                {new Date(n.created_at).toLocaleDateString(undefined, {
                  day: 'numeric',
                  month: 'short',
                })}
              </Meta>
            </Pressable>
          ))
        )}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
    paddingVertical: 8,
  },
  main: { flex: 1, gap: 2 },
  title: { fontSize: 14, color: '#475569' },
  titleUnread: { fontWeight: '700', color: '#0f172a' },
});
