import {
  createClient,
  type SupabaseClient,
  type SupportedStorage,
} from '@supabase/supabase-js';

export interface SupabaseEnv {
  url: string;
  anonKey: string;
}

/**
 * Creates the Supabase client shared by web and mobile.
 * Storage differs per platform: browsers use localStorage (the default),
 * React Native passes an AsyncStorage-backed adapter.
 */
export function createSupabaseClient(
  env: SupabaseEnv,
  options?: { storage?: SupportedStorage; detectSessionInUrl?: boolean }
): SupabaseClient {
  return createClient(env.url, env.anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      ...(options?.storage ? { storage: options.storage } : {}),
      ...(typeof options?.detectSessionInUrl === 'boolean'
        ? { detectSessionInUrl: options.detectSessionInUrl }
        : {}),
    },
  });
}
