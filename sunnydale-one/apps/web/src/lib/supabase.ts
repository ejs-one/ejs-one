import { createSupabaseClient } from '@sunnydaleone/shared';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

if (!url || !anonKey) {
  throw new Error(
    'Missing Supabase config. Copy apps/web/.env.example to apps/web/.env and run `supabase status` for the URL and anon key.'
  );
}

export const supabase = createSupabaseClient({ url, anonKey });
