import { useState } from 'react';
import { Link, router } from 'expo-router';
import { Image, KeyboardAvoidingView, Platform, StyleSheet, Text, View } from 'react-native';
// React Native's own SafeAreaView does nothing on Android, so the form drew
// under the transparent status and navigation bars. This one insets on both.
import { SafeAreaView } from 'react-native-safe-area-context';
import { supabase } from '@/lib/supabase';
import { SCHOOL } from '@sunnydaleone/shared';
import { Btn, ErrorNote, Field, Input } from '@/components/ui';

export default function LoginScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [resetSent, setResetSent] = useState(false);

  async function onSubmit() {
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (error) {
      setError(error.message);
      return;
    }
    router.replace('/');
  }

  async function onForgotPassword() {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) {
      setError('Enter your email address first, then tap Forgot password.');
      return;
    }
    setResetBusy(true);
    setError(null);
    const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
      redirectTo: `${SCHOOL.appUrl}/reset-password`,
    });
    setResetBusy(false);
    if (error) {
      setError(error.message);
      return;
    }
    setResetSent(true);
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.container}>
          <View style={styles.card}>
            <View style={styles.brand}>
              <Image source={require('../../assets/school-badge.png')} style={styles.badge} />
              <View>
                <Text style={styles.title}>{SCHOOL.shortName}</Text>
                <Text style={styles.subtitle}>{SCHOOL.appName} · Sign in</Text>
              </View>
            </View>
            {error ? <ErrorNote message={error} /> : null}
            {resetSent ? (
              <Text style={styles.resetNote}>Check {email.trim().toLowerCase()} for a password-reset link.</Text>
            ) : null}
            <Field label="Email">
              <Input
                autoCapitalize="none"
                autoComplete="email"
                keyboardType="email-address"
                placeholder="you@school.test"
                value={email}
                onChangeText={setEmail}
              />
            </Field>
            <Field label="Password">
              <Input
                secureTextEntry
                autoComplete="password"
                placeholder="••••••••"
                value={password}
                onChangeText={setPassword}
              />
            </Field>
            <Btn label={busy ? 'Signing in...' : 'Sign in'} onPress={onSubmit} disabled={busy || resetBusy} />
            <Btn
              label={resetBusy ? 'Sending link...' : 'Forgot password?'}
              onPress={onForgotPassword}
              disabled={busy || resetBusy}
              variant="secondary"
            />
            <Text style={styles.footer}>
              New here?{' '}
              <Link href="/signup" style={styles.link}>
                Create an account
              </Link>
            </Text>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#f1f5f9' },
  flex: { flex: 1 },
  // 12 outside + 16 inside keeps the form off the screen edge without eating
  // 40px of a 360px-wide phone before a single field is drawn.
  container: { flex: 1, justifyContent: 'center', padding: 12 },
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 0,
    padding: 16,
    gap: 12,
    borderWidth: 1,
    borderColor: '#c8d3df',
    maxWidth: 440,
    width: '100%',
    alignSelf: 'center',
  },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 4 },
  badge: { width: 48, height: 48, objectFit: 'contain' },
  title: { fontSize: 20, fontWeight: '700', color: '#0f1729' },
  subtitle: { fontSize: 13, color: '#64748b' },
  footer: { fontSize: 13, color: '#64748b', textAlign: 'center' },
  link: { color: '#36404f', fontWeight: '600' },
  resetNote: { fontSize: 13, color: '#166534', backgroundColor: '#f0fdf4', padding: 10, borderRadius: 6, textAlign: 'center' },
});
