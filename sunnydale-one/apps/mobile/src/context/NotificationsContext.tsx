import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import type { AppNotification } from '@sunnydaleone/shared';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabase';

interface NotificationsState {
  /** The account's most recent notifications, newest first. */
  notifications: AppNotification[];
  /** How many of them are still unread. */
  unread: number;
  /** Mark one as read — locally and in the database. */
  markRead: (id: string) => void;
}

const NotificationsContext = createContext<NotificationsState | undefined>(undefined);

/**
 * The signed-in account's notifications, shared by the header bell and the
 * list screen so a read tap updates both at once.
 *
 * Loaded once per signed-in user; new rows arrive over realtime the moment the
 * database writes them, which is how a parent hears the office acknowledged
 * their report without pulling to refresh. RLS still decides which rows exist
 * for this account — the subscription cannot show anyone else's.
 */
export function NotificationsProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [rows, setRows] = useState<AppNotification[]>([]);

  useEffect(() => {
    // Signed out means there is nothing to load; the value computed below
    // shows an empty list rather than clearing state from inside the effect.
    if (!userId) return;

    supabase
      .from('notifications')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(20)
      .then(({ data }) => setRows((data as AppNotification[]) ?? []));

    const channel = supabase
      .channel('notifications')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications' },
        (payload) => {
          setRows((prev) => [payload.new as AppNotification, ...prev]);
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [userId]);

  const markRead = useCallback((id: string) => {
    const now = new Date().toISOString();
    setRows((prev) => prev.map((n) => (n.id === id ? { ...n, read_at: n.read_at ?? now } : n)));
    // Fire-and-forget: the local state is what the user is looking at, and a
    // failed write just means the badge comes back next launch.
    void supabase.from('notifications').update({ read_at: now }).eq('id', id);
  }, []);

  // Between users (signed out, or switching accounts) the rows from the last
  // session are not this account's — show nothing until the load lands.
  const notifications = userId ? rows : [];
  const unread = notifications.filter((n) => !n.read_at).length;

  return (
    <NotificationsContext.Provider value={{ notifications, unread, markRead }}>
      {children}
    </NotificationsContext.Provider>
  );
}

export function useNotifications(): NotificationsState {
  const ctx = useContext(NotificationsContext);
  if (!ctx) throw new Error('useNotifications must be used inside NotificationsProvider');
  return ctx;
}
