import { useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";

/**
 * Triggers `onChange` whenever the teacher's class assignments may have changed.
 * - Re-fetches when window regains focus or tab becomes visible
 * - Re-fetches on realtime updates to class_teachers / class_subject_teachers
 *   for the given user.
 *
 * This ensures teachers always see the latest list of classes assigned to
 * them by an admin, without needing to sign out and back in.
 */
export function useTeacherAssignmentsRefresh(userId: string | undefined, onChange: () => void) {
  useEffect(() => {
    if (!userId) return;

    const handleFocus = () => onChange();
    const handleVisibility = () => {
      if (document.visibilityState === "visible") onChange();
    };
    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleVisibility);

    const channel = supabase
      .channel(`teacher-assignments-${userId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "class_teachers", filter: `user_id=eq.${userId}` },
        () => onChange()
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "class_subject_teachers", filter: `teacher_id=eq.${userId}` },
        () => onChange()
      )
      .subscribe();

    return () => {
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleVisibility);
      supabase.removeChannel(channel);
    };
  }, [userId, onChange]);
}
