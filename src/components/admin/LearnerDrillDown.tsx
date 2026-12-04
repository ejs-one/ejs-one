import { format } from "date-fns";
import {
  ArrowDownRight,
  ArrowUpRight,
  CalendarX2,
  Clock,
  Loader2,
  Minus,
  Printer,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { printPatternReports } from "@/utils/printAbsenteeReport";
import type { AbsenteeRecord } from "@/hooks/useAbsenteeData";
import { useStudentAttendancePattern } from "@/hooks/useStudentAttendancePattern";

interface Props {
  record: AbsenteeRecord | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function rateColor(rate: number): string {
  if (rate >= 0.5) return "bg-destructive";
  if (rate >= 0.3) return "bg-warning";
  if (rate > 0) return "bg-muted-foreground/50";
  return "bg-border";
}

export default function LearnerDrillDown({ record, open, onOpenChange }: Props) {
  const { pattern, loading } = useStudentAttendancePattern(open ? record?.studentId ?? null : null);

  const trend = pattern
    ? pattern.absences - pattern.prevAbsences
    : 0;
  const maxRate = pattern ? Math.max(...pattern.weekdayStats.map((w) => w.rate), 0.01) : 1;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        {record && (
          <>
            <DialogHeader>
              <DialogTitle className="flex flex-wrap items-center gap-2 text-lg">
                {record.lastName}, {record.firstName}
                <Badge variant="outline">{record.className}</Badge>
                <span className="font-mono text-xs font-normal text-muted-foreground">
                  #{record.studentNumber}
                </span>
              </DialogTitle>
              <DialogDescription>
                Attendance pattern · last 8 school weeks (registration period)
              </DialogDescription>
            </DialogHeader>

            {loading || !pattern ? (
              <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading attendance history...
              </div>
            ) : (
              <div className="space-y-5">
                {/* KPIs */}
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <div className="rounded-md border bg-card p-3 text-center">
                    <p className="text-xl font-bold text-destructive">{pattern.absences}</p>
                    <p className="text-[11px] text-muted-foreground">Absences</p>
                  </div>
                  <div className="rounded-md border bg-card p-3 text-center">
                    <p className="text-xl font-bold">{Math.round(pattern.absenceRate * 100)}%</p>
                    <p className="text-[11px] text-muted-foreground">of {pattern.markedDays} days</p>
                  </div>
                  <div className="rounded-md border bg-card p-3 text-center">
                    <p className="text-xl font-bold text-warning">{pattern.lates}</p>
                    <p className="text-[11px] text-muted-foreground">Late arrivals</p>
                  </div>
                  <div className="rounded-md border bg-card p-3 text-center">
                    <p
                      className={`flex items-center justify-center gap-0.5 text-xl font-bold ${
                        trend > 0 ? "text-destructive" : trend < 0 ? "text-success" : ""
                      }`}
                    >
                      {trend > 0 ? (
                        <ArrowUpRight className="h-5 w-5" />
                      ) : trend < 0 ? (
                        <ArrowDownRight className="h-5 w-5" />
                      ) : (
                        <Minus className="h-5 w-5" />
                      )}
                      {trend > 0 ? `+${trend}` : trend}
                    </p>
                    <p className="text-[11px] text-muted-foreground">vs prior 8 wks</p>
                  </div>
                </div>

                {/* Weekday pattern */}
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Absence rate by weekday
                    {pattern.dominantDay !== null && (
                      <Badge variant="destructive" className="ml-2 normal-case">
                        Flags {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][pattern.dominantDay]}s
                      </Badge>
                    )}
                  </p>
                  <div className="space-y-1.5">
                    {pattern.weekdayStats.map((w) => (
                      <div key={w.day} className="flex items-center gap-2">
                        <span className="w-8 text-xs text-muted-foreground">{w.label}</span>
                        <div className="h-4 flex-1 overflow-hidden rounded-sm bg-muted/50">
                          <div
                            className={`h-full rounded-sm ${rateColor(w.rate)} ${
                              w.day === pattern.dominantDay ? "ring-1 ring-destructive" : ""
                            }`}
                            style={{ width: `${(w.rate / maxRate) * 100}%` }}
                          />
                        </div>
                        <span className="w-20 text-right text-xs tabular-nums text-muted-foreground">
                          {w.absences}/{w.marked} · {Math.round(w.rate * 100)}%
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Recent events */}
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Recent incidents ({pattern.events.length})
                  </p>
                  {pattern.events.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No absences or late arrivals recorded.</p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {pattern.events.slice(0, 24).map((e) => (
                        <Badge
                          key={`${e.date}-${e.status}`}
                          variant="outline"
                          className={
                            e.status === "absent"
                              ? "border-destructive/40 bg-destructive/10 text-destructive"
                              : "border-warning/40 bg-warning/10 text-warning"
                          }
                        >
                          {e.status === "absent" ? (
                            <CalendarX2 className="mr-1 h-3 w-3" />
                          ) : (
                            <Clock className="mr-1 h-3 w-3" />
                          )}
                          {format(new Date(e.date + "T00:00:00"), "EEE dd MMM")}
                        </Badge>
                      ))}
                      {pattern.events.length > 24 && (
                        <span className="self-center text-xs text-muted-foreground">
                          +{pattern.events.length - 24} more
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <Button
                  variant="outline"
                  size="sm"
                  className="w-full gap-2"
                  onClick={() =>
                    printPatternReports(
                      [
                        {
                          firstName: record.firstName,
                          lastName: record.lastName,
                          studentNumber: record.studentNumber,
                          className: record.className,
                          pattern,
                        },
                      ],
                      `Learner: ${record.lastName}, ${record.firstName} (${record.className})`,
                    )
                  }
                >
                  <Printer className="h-4 w-4" />
                  Print this attendance pattern
                </Button>

                <p className="text-[11px] leading-relaxed text-muted-foreground">
                  Based on registration-period records from{" "}
                  {pattern.windowLabel}. Days logged in the prefect late-comer register count as late,
                  not absent.
                </p>
              </div>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
