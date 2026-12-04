import { useState } from 'react';
import { Link, router } from 'expo-router';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
// No inset handling here at all before: the card drew under the transparent
// status bar. Insets on every edge the OS overlays.
import { SafeAreaView } from 'react-native-safe-area-context';
import { supabase } from '@/lib/supabase';
import { Btn, ErrorNote, Field, Input } from '@/components/ui';

export default function SignupScreen() {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit() {
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    setBusy(true);
    setError(null);
    setNote(null);
    // No role is sent, because none is honoured: handle_new_user assigns every
    // public sign-up a parent account, and teacher/prefect are granted by the
    // school's own tooling afterwards. Sending one here would only make the form
    // appear to offer a choice it does not have.
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { full_name: fullName } },
    });
    setBusy(false);
    if (error) {
      setError(error.message);
      return;
    }
    if (!data.session) {
      setNote('Almost there! Check your email to confirm your account, then sign in.');
      return;
    }
    router.replace('/');
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom', 'left', 'right']}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.card}>
          <Text style={styles.title}>Create your account</Text>
          <Text style={styles.subtitle}>
            Anyone who signs up here gets a parent account, ready to use straight away. Teacher and
            prefect accounts are set up by the school.
          </Text>
          {error ? <ErrorNote message={error} /> : null}
          {note ? <Text style={styles.note}>{note}</Text> : null}
          <Field label="Full name">
            <Input autoCapitalize="words" value={fullName} onChangeText={setFullName} />
          </Field>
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
              autoComplete="new-password"
              placeholder="At least 6 characters"
              value={password}
              onChangeText={setPassword}
            />
          </Field>
          <Btn label={busy ? 'Creating…' : 'Sign up'} onPress={onSubmit} disabled={busy} />
          <Text style={styles.footer}>
            Already registered?{' '}
            <Link href="/login" style={styles.link}>
              Sign in
            </Link>
          </Text>
        </View>
      </KeyboardAvoidingView>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#f1f5f9' },
  scroll: { flex: 1 },
  // Same rhythm as the login card, and capped so the form is not a 12cm-wide
  // field on a tablet.
  content: { padding: 12, justifyContent: 'center' },
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 16,
    padding: 16,
    gap: 12,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    maxWidth: 440,
    width: '100%',
    alignSelf: 'center',
  },
  title: { fontSize: 22, fontWeight: '700', color: '#0f172a' },
  subtitle: { fontSize: 13, color: '#64748b', marginBottom: 4 },
  note: { fontSize: 13, color: '#15803d', backgroundColor: '#f0fdf4', borderRadius: 8, padding: 10 },
  footer: { fontSize: 13, color: '#64748b', textAlign: 'center' },
  link: { color: '#36404f', fontWeight: '600' },
});
