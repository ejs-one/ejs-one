import { useEffect, useRef, useState } from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import AppSidebar from "./AppSidebar";
import { Button } from "@/components/ui/button";
import { Menu, RefreshCw, Fingerprint } from "lucide-react";
import schoolBadge from "@/assets/school-badge.png";
import { SCHOOL } from "@/lib/school.config";
import IntercomListener from "@/components/intercom/IntercomListener";
import AICopilot from "@/components/ai/AICopilot";
import { useAuth } from "@/hooks/useAuth";

export default function AppLayout() {
  const [open, setOpen] = useState(true);
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const { role } = useAuth();
  const checkInPath = role === "admin" ? "/admin/staff-attendance" : "/teacher/staff-attendance";
  const showCheckInQuickAction = role === "admin" || role === "teacher";

  // Pull-to-refresh state
  const scrollRef = useRef<HTMLDivElement>(null);
  const touchStartY = useRef<number | null>(null);
  const [pullDistance, setPullDistance] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const PULL_THRESHOLD = 70;
  const MAX_PULL = 110;

  // Auto-close mobile drawer on route change
  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  // Lock body scroll when mobile drawer open
  useEffect(() => {
    if (mobileOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [mobileOpen]);

  // Pull-to-refresh handlers (touch only, mobile gesture)
  const onTouchStart = (e: React.TouchEvent) => {
    if (refreshing) return;
    const el = scrollRef.current;
    if (el && el.scrollTop <= 0) {
      touchStartY.current = e.touches[0].clientY;
    } else {
      touchStartY.current = null;
    }
  };

  const onTouchMove = (e: React.TouchEvent) => {
    if (touchStartY.current === null || refreshing) return;
    const delta = e.touches[0].clientY - touchStartY.current;
    if (delta > 0) {
      // Apply resistance curve
      const eased = Math.min(MAX_PULL, delta * 0.5);
      setPullDistance(eased);
    }
  };

  const onTouchEnd = () => {
    if (touchStartY.current === null) return;
    if (pullDistance >= PULL_THRESHOLD) {
      setRefreshing(true);
      setPullDistance(60);
      // Trigger reload
      setTimeout(() => window.location.reload(), 250);
    } else {
      setPullDistance(0);
    }
    touchStartY.current = null;
  };

  return (
    <div className="app-shell flex overflow-hidden bg-background">
      <IntercomListener />
      {/* Mobile overlay with blur */}
      <div
        className={[
          "fixed inset-0 z-20 bg-black/60 backdrop-blur-sm transition-opacity duration-300 md:hidden",
          mobileOpen ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none",
        ].join(" ")}
        onClick={() => setMobileOpen(false)}
        aria-hidden="true"
      />

      {/* Sidebar — mobile: slide-in drawer with shadow, desktop: collapsible */}
      <div
        className={[
          "fixed inset-y-0 left-0 z-30 transition-transform duration-300 ease-out shadow-2xl md:shadow-none md:relative md:translate-x-0 md:z-auto md:shrink-0",
          mobileOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0",
          open ? "md:w-[260px]" : "md:w-[60px]",
        ].join(" ")}
      >
        <AppSidebar
          collapsed={!open}
          onClose={() => setMobileOpen(false)}
          onToggleCollapse={() => setOpen((v) => !v)}
        />
      </div>

      {/* Main content */}
      <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Top bar — cleaner mobile experience with brand */}
        <header className="flex items-center gap-2 px-3 sm:px-4 py-2.5 sm:py-3 border-b border-border bg-card/95 backdrop-blur-sm shrink-0 sticky top-0 z-10">
          {/* Mobile hamburger */}
          <Button
            variant="ghost"
            size="icon"
            className="md:hidden h-10 w-10 -ml-1"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label="Open menu"
          >
            <Menu className="h-5 w-5" />
          </Button>

          {/* Mobile brand (visible only on mobile) */}
          <div className="flex items-center gap-2 md:hidden">
            <img src={schoolBadge} alt={SCHOOL.shortName} className="h-7 w-7 object-contain" />
            <span className="text-sm font-bold tracking-tight text-foreground truncate max-w-[180px]">
              {SCHOOL.shortName}
            </span>
          </div>

          {/* Desktop toggle */}
          <Button
            variant="ghost"
            size="icon"
            className="hidden md:flex"
            onClick={() => setOpen((v) => !v)}
            aria-label="Toggle sidebar"
          >
            <Menu className="h-5 w-5" />
          </Button>

          {/* Quick action: Staff Check-In */}
          {showCheckInQuickAction && (
            <Button
              size="sm"
              onClick={() => navigate(`${checkInPath}?action=checkin`)}
              className="ml-auto gap-1.5 bg-primary text-primary-foreground hover:bg-primary/90 shadow-sm h-9 px-3"
              aria-label="Staff Check-In"
            >
              <Fingerprint className="h-4 w-4" />
              <span className="hidden sm:inline text-xs font-semibold">Staff Check-In</span>
              <span className="sm:hidden text-xs font-semibold">Check-In</span>
            </Button>
          )}
        </header>

        <div className="relative flex-1 min-h-0 overflow-hidden">
          {/* Pull-to-refresh indicator */}
          <div
            className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-center"
            style={{
              height: `${pullDistance}px`,
              opacity: pullDistance > 10 ? 1 : 0,
              transition: touchStartY.current === null ? "height 250ms ease, opacity 250ms ease" : "none",
            }}
          >
            <div className="mt-2 flex h-10 w-10 items-center justify-center rounded-full bg-card shadow-md ring-1 ring-border">
              <RefreshCw
                className={[
                  "h-5 w-5 text-primary",
                  refreshing ? "animate-spin" : "",
                ].join(" ")}
                style={{
                  transform: refreshing
                    ? undefined
                    : `rotate(${Math.min(360, (pullDistance / PULL_THRESHOLD) * 270)}deg)`,
                  transition: touchStartY.current === null ? "transform 250ms ease" : "none",
                }}
              />
            </div>
          </div>

          <div
            ref={scrollRef}
            onTouchStart={onTouchStart}
            onTouchMove={onTouchMove}
            onTouchEnd={onTouchEnd}
            className="h-full overflow-y-auto overflow-x-hidden -webkit-overflow-scrolling-touch"
            style={{
              transform: `translateY(${pullDistance}px)`,
              transition: touchStartY.current === null ? "transform 250ms ease" : "none",
            }}
          >
            <div className="safe-bottom mx-auto max-w-6xl px-3 py-4 sm:px-4 sm:py-6 md:px-8 md:py-8">
              <Outlet />
            </div>
          </div>
        </div>
      </main>
      <AICopilot />
    </div>
  );
}

