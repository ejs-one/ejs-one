import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/context/AuthContext';
import { Btn, Card } from '@/components/ui';

export default function PendingScreen() {
  const { profile, signOut } = useAuth();
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16 }]}>
      <Card>
        <Text style={styles.title}>Account pending approval</Text>
        <Text style={styles.body}>
          {profile?.full_name ? `Hi ${profile.full_name}. ` : ''}Staff accounts are set up by the
          school and approved by an administrator before they can be used. Contact the school office
          if you are expecting access.
        </Text>
        <Btn label="Sign out" onPress={() => void signOut()} />
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f1f5f9', paddingHorizontal: 16, justifyContent: 'center' },
  title: { fontSize: 18, fontWeight: '700', color: '#0f172a' },
  body: { fontSize: 14, color: '#64748b', lineHeight: 20 },
});
