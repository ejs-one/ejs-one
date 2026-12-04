import { useEffect, useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";

export default function WelcomeGreeting() {
  const { user } = useAuth();
  const [name, setName] = useState<string | null>(null);
  const [show, setShow] = useState(false);
  const [fadeOut, setFadeOut] = useState(false);

  useEffect(() => {
    if (!user) return;
    // Show greeting once per login – flag lives only in memory so
    // every fresh login (new page load) triggers it again.
    const key = `welcome_shown_${user.id}`;
    if ((window as any)[key]) return;

    supabase
      .from("profiles")
      .select("full_name")
      .eq("user_id", user.id)
      .maybeSingle()
      .then(({ data }) => {
        setName(data?.full_name || user.email?.split("@")[0] || "");
        setShow(true);
        (window as any)[key] = true;
        setTimeout(() => setFadeOut(true), 2500);
        setTimeout(() => setShow(false), 3200);
      });
  }, [user]);

  if (!show) return null;

  return (
    <div
      className={`fixed inset-0 z-[100] flex items-center justify-center bg-background/80 backdrop-blur-sm transition-opacity duration-700 px-4 ${
        fadeOut ? "opacity-0 pointer-events-none" : "opacity-100"
      }`}
    >
      <div className="flex flex-col items-center gap-4 animate-fade-in w-full max-w-sm mx-auto">
        <span className="text-5xl sm:text-6xl animate-bounce">😊</span>
        <h1 className="text-xl sm:text-3xl font-bold text-foreground text-center leading-tight">
          Welcome Back, {name}!
        </h1>
        <p className="text-muted-foreground text-xs sm:text-sm text-center">Have a great day ahead ✨</p>
      </div>
    </div>
  );
}
