import schoolBadge from "@/assets/school-badge.png";
import { SCHOOL } from "@/lib/school.config";

export default function LoadingScreen() {
  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-background">
      {/* Animated school badge */}
      <div className="relative mb-6 flex h-32 w-32 items-center justify-center">
        <div className="absolute inset-0 rounded-full bg-primary/20 animate-ping" style={{ animationDuration: "1.5s" }} />
        <div className="absolute inset-2 rounded-full ring-2 ring-primary/40" />
        <img
          src={schoolBadge}
          alt={`${SCHOOL.shortName} badge`}
          className="relative h-28 w-28 object-contain drop-shadow-lg animate-pulse"
        />
      </div>

      {/* School name */}
      <h1 className="mb-2 text-xl font-bold text-foreground tracking-wide">
        {SCHOOL.shortName}
      </h1>

      {/* Loading bar */}
      <div className="w-48 h-1.5 rounded-full bg-muted/40 overflow-hidden">
        <div
          className="h-full rounded-full bg-primary"
          style={{
            animation: "loading-bar 1.4s ease-in-out infinite",
          }}
        />
      </div>

      <p className="mt-4 text-sm text-muted-foreground animate-pulse">
        Loading, please wait…
      </p>

      <style>{`
        @keyframes loading-bar {
          0% { width: 0%; margin-left: 0%; }
          50% { width: 60%; margin-left: 20%; }
          100% { width: 0%; margin-left: 100%; }
        }
      `}</style>
    </div>
  );
}
