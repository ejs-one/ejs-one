import { useEffect, useState } from "react";
import { CheckCircle2 } from "lucide-react";

interface Props {
  show: boolean;
  onDone: () => void;
  absentCount: number;
  totalCount: number;
}

export default function AttendanceSuccess({ show, onDone, absentCount, totalCount }: Props) {
  const [fadeOut, setFadeOut] = useState(false);

  useEffect(() => {
    if (!show) return;
    setFadeOut(false);
    const t1 = setTimeout(() => setFadeOut(true), 2200);
    const t2 = setTimeout(() => onDone(), 2900);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [show, onDone]);

  if (!show) return null;

  const presentCount = totalCount - absentCount;

  return (
    <div
      className={`fixed inset-0 z-[100] flex items-center justify-center bg-background/80 backdrop-blur-sm transition-opacity duration-700 px-4 ${
        fadeOut ? "opacity-0 pointer-events-none" : "opacity-100"
      }`}
    >
      <div className="flex flex-col items-center gap-4 animate-fade-in w-full max-w-sm mx-auto">
        <div className="rounded-full bg-green-100 p-4">
          <CheckCircle2 className="h-12 w-12 sm:h-16 sm:w-16 text-green-600 animate-bounce" />
        </div>
        <h2 className="text-xl sm:text-2xl font-bold text-foreground text-center leading-tight">
          Attendance Saved!
        </h2>
        <div className="flex gap-4 text-sm">
          <span className="inline-flex items-center gap-1 rounded-full bg-green-100 px-3 py-1 font-semibold text-green-700">
            ✓ {presentCount} Present
          </span>
          {absentCount > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-3 py-1 font-semibold text-red-700">
              ✗ {absentCount} Absent
            </span>
          )}
        </div>
        <p className="text-muted-foreground text-xs sm:text-sm text-center">Successfully processed ✨</p>
      </div>
    </div>
  );
}
