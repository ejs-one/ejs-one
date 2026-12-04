import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createSupabaseClient } from '@sunnydaleone/shared';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

if (!url || !anonKey) {
  throw new Error(
    'Missing EXPO_PUBLIC_SUPABASE_URL or EXPO_PUBLIC_SUPABASE_ANON_KEY. Copy .env.example to .env and run `supabase status` to get the values.'
  );
}

/**
 * Supabase client for React Native: sessions persist in AsyncStorage and
 * URL-based session detection is disabled (there is no browser URL to read).
 */
export const supabase = createSupabaseClient(
  { url, anonKey },
  { storage: AsyncStorage, detectSessionInUrl: false }
);
