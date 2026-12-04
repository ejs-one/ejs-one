import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";

/**
 * Fired whenever this app has read notifications, so the count in the sidebar is
 * refreshed without threading state through two components that never render
 * together.
 */
export const NOTIFICATIONS_READ = "sunnydale:notifications-read";

/** The only notification type whose link resolves to a route in this app. */
const MESSAGE_TYPE = "message";

/**
 * How many parent messages are waiting for this person.
 *
 * Staff are routed here by landing logic and previously had no way to see them at
 * all: the row existed, the bell did not. Counted from `notifications` rather than
 * from unread threads, because the notification is what the parent's message
 * already wrote for them.
 */
export function useUnreadMessages(): number {
  const { user } = useAuth();
  const uid = user?.id ?? null;
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    if (!uid) {
      setUnread(0);
      return;
    }
    let cancelled = false;

    const refresh = async () => {
      const { count, error } = await supabase
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("user_id", uid)
        .eq("type", MESSAGE_TYPE)
        .is("read_at", null);
      if (!cancelled && !error && count !== null) setUnread(count);
    };

    void refresh();

    const onChange = () => void refresh();
    window.addEventListener(NOTIFICATIONS_READ, onChange);

    // Realtime covers a message that lands while the sidebar is open; if the
    // subscription is unavailable the count is still correct on the next render.
    const channel = supabase
      .channel(`staff-unread-${uid}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "notifications", filter: `user_id=eq.${uid}` },
        onChange,
      )
      .subscribe();

    return () => {
      cancelled = true;
      window.removeEventListener(NOTIFICATIONS_READ, onChange);
      void supabase.removeChannel(channel);
    };
  }, [uid]);

  return unread;
}
