import { useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Calendar,
  CalendarClock,
  Download,
  Loader2,
  MessageSquare,
  Printer,
  RefreshCw,
  TrendingUp,
  UserX,
} from "lucide-react";
import { format } from "date-fns";
import SendSmsDialog from "@/components/teacher/SendSmsDialog";
import LearnerDrillDown from "@/components/admin/LearnerDrillDown";
import { useAbsenteeData, type AbsenteeRecord, type ViewMode } from "@/hooks/useAbsenteeData";
import { useAbsenceForecast, type ForecastRow } from "@/hooks/useAbsenceForecast";
import { downloadAbsenteesExcel } from "@/utils/downloadAbsentees";
import {
  printAbsenteesReport,
  printForecastReport,
  printPatternReports,
} from "@/utils/printAbsenteeReport";
import { fetchStudentPattern } from "@/hooks/useStudentAttendancePattern";
import { classSortKey } from "@/utils/sorting";

type ListSortKey = "accession" | "name" | "className" | "absences";
type ForecastSortKey = "accession" | "name" | "className" | "risk";
type SortDir = "asc" | "desc";

export default function FrequentAbsentees() {
  const {
    records, loading, viewMode, setViewMode,
    selectedDay, setSelectedDay,
    selectedWeek, setSelectedWeek, selectedMonth, setSelectedMonth,
    customStart, setCustomStart, customEnd, setCustomEnd,
    classFilter, setClassFilter, classes, minAbsences, setMinAbsences,
    rangeLabel, reload,
  } = useAbsenteeData();

  const [smsTarget, setSmsTarget] = useState<AbsenteeRecord | null>(null);
  const [drillTarget, setDrillTarget] = useState<AbsenteeRecord | null>(null);
  const [activeTab, setActiveTab] = useState<string>("list");
  const [printing, setPrinting] = useState(false);

  const [listSortKey, setListSortKey] = useState<ListSortKey>("absences");
  const [listSortDir, setListSortDir] = useState<SortDir>("desc");
  const [fcSortKey, setFcSortKey] = useState<ForecastSortKey>("risk");
  const [fcSortDir, setFcSortDir] = useState<SortDir>("desc");

  function handleListSort(key: ListSortKey) {
    if (key === listSortKey) {
      setListSortDir(listSortDir === "asc" ? "desc" : "asc");
    } else {
      setListSortKey(key);
      setListSortDir(key === "absences" ? "desc" : "asc");
    }
  }

  function handleForecastSort(key: ForecastSortKey) {
    if (key === fcSortKey) {
      setFcSortDir(fcSortDir === "asc" ? "desc" : "asc");
    } else {
      setFcSortKey(key);
      setFcSortDir(key === "risk" ? "desc" : "asc");
    }
  }

  const sortedRecords = useMemo(() => {
    const nameCmp = (a: AbsenteeRecord, b: AbsenteeRecord) =>
      (a.lastName + a.firstName).localeCompare(b.lastName + b.firstName);
    const comparators: Record<ListSortKey, (a: AbsenteeRecord, b: AbsenteeRecord) => number> = {
      accession: (a, b) => a.studentNumber.localeCompare(b.studentNumber),
      name: nameCmp,
      className: (a, b) =>
        classSortKey(a.className) - classSortKey(b.className) || nameCmp(a, b),
      absences: (a, b) =>
        a.totalAbsences - b.totalAbsences || classSortKey(a.className) - classSortKey(b.className) || nameCmp(a, b),
    };
    const cmp = comparators[listSortKey];
    return [...records].sort((a, b) => (listSortDir === "asc" ? cmp(a, b) : cmp(b, a)));
  }, [records, listSortKey, listSortDir]);

  const forecastEnabled = activeTab === "forecast";
  const { forecast, loading: forecastLoading, reload: reloadForecast } =
    useAbsenceForecast(forecastEnabled);

  const sortedForecastRows = useMemo(() => {
    if (!forecast) return [];
    const nameCmp = (a: ForecastRow, b: ForecastRow) =>
      (a.lastName + a.firstName).localeCompare(b.lastName + b.firstName);
    const comparators: Record<ForecastSortKey, (a: ForecastRow, b: ForecastRow) => number> = {
      accession: (a, b) => a.studentNumber.localeCompare(b.studentNumber),
      name: nameCmp,
      className: (a, b) =>
        classSortKey(a.className) - classSortKey(b.className) || nameCmp(a, b),
      risk: (a, b) =>
        a.probability - b.probability || classSortKey(a.className) - classSortKey(b.className) || nameCmp(a, b),
    };
    const cmp = comparators[fcSortKey];
    return [...forecast.rows].sort((a, b) => (fcSortDir === "asc" ? cmp(a, b) : cmp(b, a)));
  }, [forecast, fcSortKey, fcSortDir]);

  async function handlePrintList() {
    setPrinting(true);
    await printAbsenteesReport({
      records: sortedRecords,
      rangeLabel,
      classNameLabel:
        classFilter !== "all"
          ? classes.find((c) => c.id === classFilter)?.name ?? classFilter
          : "all",
      minAbsences,
    });
    setPrinting(false);
  }

  async function handlePrintPatterns() {
    if (sortedRecords.length === 0) return;
    setPrinting(true);
    const entries = [];
    for (const r of sortedRecords) {
      const pattern = await fetchStudentPattern(r.studentId);
      if (pattern) {
        entries.push({
          firstName: r.firstName,
          lastName: r.lastName,
          studentNumber: r.studentNumber,
          className: r.className,
          pattern,
        });
      }
    }
    await printPatternReports(
      entries,
      `Learners: ${entries.length} · Period filter: ${rangeLabel}`,
    );
    setPrinting(false);
  }

  async function handlePrintForecast() {
    if (!forecast) return;
    setPrinting(true);
    await printForecastReport({ ...forecast, rows: sortedForecastRows });
    setPrinting(false);
  }

  return (
    <div className="animate-fade-in">
      <div className="mb-6 sm:mb-8">
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight flex items-center gap-2">
          <UserX className="h-5 w-5 sm:h-6 sm:w-6 text-destructive" />
          Frequent Absentees
        </h1>
        <p className="mt-1 text-xs sm:text-sm text-muted-foreground">
          Track absentee trends, forecast daily absences, and print reports
        </p>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="mb-4">
          <TabsTrigger value="list" className="gap-1.5">
            <UserX className="h-4 w-4" /> Absentee List
          </TabsTrigger>
          <TabsTrigger value="forecast" className="gap-1.5">
            <CalendarClock className="h-4 w-4" /> Daily Forecast
          </TabsTrigger>
        </TabsList>

        {/* ---------------- Absentee List ---------------- */}
        <TabsContent value="list" className="space-y-4">
          {/* Filters */}
          <Card>
            <CardContent className="pt-4 pb-4">
              <div className="flex flex-wrap gap-3 items-end">
                {/* View mode */}
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">View</label>
                  <Select value={viewMode} onValueChange={(v) => { setViewMode(v as ViewMode); }}>
                    <SelectTrigger className="w-[120px] h-9">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="daily">Daily</SelectItem>
                      <SelectItem value="weekly">Weekly</SelectItem>
                      <SelectItem value="monthly">Monthly</SelectItem>
                      <SelectItem value="custom">Custom Range</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {/* Period selector */}
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">
                    {viewMode === "daily" ? "Day" : viewMode === "custom" ? "From / To" : viewMode === "weekly" ? "Week" : "Month"}
                  </label>
                  {viewMode === "daily" ? (
                    <Select value={String(selectedDay)} onValueChange={(v) => setSelectedDay(Number(v))}>
                      <SelectTrigger className="w-[160px] h-9">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="0">Today</SelectItem>
                        <SelectItem value="-1">Yesterday</SelectItem>
                        <SelectItem value="-2">2 Days Ago</SelectItem>
                        <SelectItem value="-3">3 Days Ago</SelectItem>
                        <SelectItem value="-4">4 Days Ago</SelectItem>
                        <SelectItem value="-5">5 Days Ago</SelectItem>
                        <SelectItem value="-6">6 Days Ago</SelectItem>
                      </SelectContent>
                    </Select>
                  ) : viewMode === "custom" ? (
                    <div className="flex items-center gap-2">
                      <Input
                        type="date"
                        value={customStart}
                        max={customEnd}
                        onChange={(e) => setCustomStart(e.target.value)}
                        className="h-9 w-[140px]"
                      />
                      <span className="text-xs text-muted-foreground">to</span>
                      <Input
                        type="date"
                        value={customEnd}
                        min={customStart}
                        onChange={(e) => setCustomEnd(e.target.value)}
                        className="h-9 w-[140px]"
                      />
                    </div>
                  ) : viewMode === "weekly" ? (
                    <Select value={String(selectedWeek)} onValueChange={(v) => setSelectedWeek(Number(v))}>
                      <SelectTrigger className="w-[160px] h-9">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="0">This Week</SelectItem>
                        <SelectItem value="-1">Last Week</SelectItem>
                        <SelectItem value="-2">2 Weeks Ago</SelectItem>
                        <SelectItem value="-3">3 Weeks Ago</SelectItem>
                        <SelectItem value="-4">4 Weeks Ago</SelectItem>
                      </SelectContent>
                    </Select>
                  ) : (
                    <Select value={String(selectedMonth)} onValueChange={(v) => setSelectedMonth(Number(v))}>
                      <SelectTrigger className="w-[160px] h-9">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="0">This Month</SelectItem>
                        <SelectItem value="-1">Last Month</SelectItem>
                        <SelectItem value="-2">2 Months Ago</SelectItem>
                        <SelectItem value="-3">3 Months Ago</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                </div>

                {/* Class filter */}
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">Class</label>
                  <Select value={classFilter} onValueChange={setClassFilter}>
                    <SelectTrigger className="w-[150px] h-9">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Classes</SelectItem>
                      {classes.map((c) => (
                        <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Min absences */}
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">Min Absences</label>
                  <Select value={String(minAbsences)} onValueChange={(v) => setMinAbsences(Number(v))}>
                    <SelectTrigger className="w-[100px] h-9">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="1">1+</SelectItem>
                      <SelectItem value="2">2+</SelectItem>
                      <SelectItem value="3">3+</SelectItem>
                      <SelectItem value="5">5+</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {/* Actions */}
                <div className="flex gap-2 ml-auto">
                  <Button variant="outline" size="sm" className="gap-1.5 h-9" onClick={reload} disabled={loading}>
                    <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
                    Refresh
                  </Button>
                  <Button
                    size="sm"
                    className="gap-1.5 h-9"
                    disabled={records.length === 0}
                    onClick={() => {
                      const className = classFilter !== "all"
                        ? classes.find((c) => c.id === classFilter)?.name ?? classFilter
                        : "all";
                      downloadAbsenteesExcel(records, rangeLabel, className);
                    }}
                  >
                    <Download className="h-3.5 w-3.5" />
                    Excel
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="gap-1.5 h-9"
                    onClick={handlePrintList}
                    disabled={printing}
                  >
                    {printing ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Printer className="h-3.5 w-3.5" />
                    )}
                    Print
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="gap-1.5 h-9"
                    onClick={handlePrintPatterns}
                    disabled={printing || sortedRecords.length === 0}
                  >
                    {printing ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Printer className="h-3.5 w-3.5" />
                    )}
                    Print patterns
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Results */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
                <Calendar className="h-5 w-5 text-primary" />
                {rangeLabel}
              </CardTitle>
              <p className="text-xs sm:text-sm text-muted-foreground">
                {records.length} learner{records.length !== 1 ? "s" : ""} with {minAbsences}+ absence{minAbsences !== 1 ? "s" : ""}
                <span className="ml-2 hidden sm:inline text-xs">· click a learner for their attendance pattern</span>
              </p>
            </CardHeader>
            <CardContent>
              {loading ? (
                <div className="flex items-center justify-center py-12">
                  <RefreshCw className="h-6 w-6 animate-spin text-muted-foreground" />
                  <span className="ml-2 text-sm text-muted-foreground">Loading absentee data...</span>
                </div>
              ) : records.length === 0 ? (
                <div className="text-center py-8 sm:py-12">
                  <UserX className="h-10 w-10 sm:h-12 sm:w-12 text-muted-foreground/30 mx-auto mb-3" />
                  <p className="text-sm font-medium text-muted-foreground">
                    No learners match the current filters
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Try adjusting the date range, class, or minimum absences
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <Table className="min-w-[650px]">
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-10">#</TableHead>
                        <SortableHead
                          label="Accession No."
                          active={listSortKey === "accession"}
                          dir={listSortDir}
                          onClick={() => handleListSort("accession")}
                        />
                        <SortableHead
                          label="Learner Name"
                          active={listSortKey === "name"}
                          dir={listSortDir}
                          onClick={() => handleListSort("name")}
                        />
                        <SortableHead
                          label="Class"
                          active={listSortKey === "className"}
                          dir={listSortDir}
                          onClick={() => handleListSort("className")}
                        />
                        <SortableHead
                          label="Absences"
                          className="text-center"
                          active={listSortKey === "absences"}
                          dir={listSortDir}
                          onClick={() => handleListSort("absences")}
                        />
                        <TableHead>Absent Dates</TableHead>
                        <TableHead>Parent Phone</TableHead>
                        <TableHead className="text-center">Action</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {sortedRecords.map((s, i) => (
                        <TableRow
                          key={s.studentId}
                          tabIndex={0}
                          title="View attendance pattern"
                          className={`cursor-pointer border-l-[6px] ${s.totalAbsences >= 5 ? "border-l-red-700 bg-red-600/30 dark:bg-red-600/20" : s.totalAbsences >= 3 ? "border-l-red-500 bg-red-500/20 dark:bg-red-500/15" : "border-l-rose-400 bg-rose-400/20 dark:bg-rose-400/15"} hover:bg-red-500/30 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary`}
                          onClick={() => setDrillTarget(s)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") setDrillTarget(s);
                          }}
                        >
                          <TableCell className="text-muted-foreground text-xs">{i + 1}</TableCell>
                          <TableCell className="font-mono text-sm">{s.studentNumber}</TableCell>
                          <TableCell className="font-medium">{s.lastName}, {s.firstName}</TableCell>
                          <TableCell>{s.className}</TableCell>
                          <TableCell className="text-center">
                            <Badge
                              variant={s.totalAbsences >= 3 ? "destructive" : "secondary"}
                              className="font-bold"
                            >
                              {s.totalAbsences} day{s.totalAbsences !== 1 ? "s" : ""}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-sm text-muted-foreground">
                            <div className="flex flex-wrap gap-1">
                              {s.absentDates.map((d) => (
                                <Badge
                                  key={d}
                                  variant="outline"
                                  className={`text-xs ${s.totalAbsences >= 3 ? "border-destructive/30 text-destructive" : ""}`}
                                >
                                  {format(new Date(d + "T00:00:00"), "EEE dd")}
                                </Badge>
                              ))}
                            </div>
                          </TableCell>
                          <TableCell className="text-sm">{s.parentPhone || "—"}</TableCell>
                          <TableCell className="text-center">
                            {s.parentPhone ? (
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 px-2 text-primary hover:text-primary"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSmsTarget(s);
                                }}
                              >
                                <MessageSquare className="h-3.5 w-3.5 mr-1" />
                                SMS
                              </Button>
                            ) : (
                              <span className="text-xs text-muted-foreground">No phone</span>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ---------------- Daily Forecast ---------------- */}
        <TabsContent value="forecast">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex flex-wrap items-center gap-2 text-base sm:text-lg">
                <CalendarClock className="h-5 w-5 text-primary" />
                {forecast ? `Expected absences — ${forecast.targetLabel}` : "Daily Absence Forecast"}
              </CardTitle>
              <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1 text-xs sm:text-sm text-muted-foreground">
                <span>
                  Expected total:{" "}
                  <b className="text-foreground">{forecastLoading ? "…" : forecast?.expectedTotal ?? "—"}</b>
                </span>
                <span>
                  Typical:{" "}
                  <b className="text-foreground">
                    {forecastLoading ? "…" : forecast?.typicalCount !== null && forecast ? `${forecast.typicalCount}` : "no data"}
                  </b>
                </span>
                <span>
                  Flagged learners:{" "}
                  <b className="text-foreground">{forecastLoading ? "…" : forecast?.rows.length ?? "—"}</b>
                </span>
              </div>
            </CardHeader>
            <CardContent>
              {forecastLoading ? (
                <div className="flex items-center justify-center py-12">
                  <Loader2 className="mr-2 h-5 w-5 animate-spin text-muted-foreground" />
                  <span className="text-sm text-muted-foreground">Computing forecast...</span>
                </div>
              ) : !forecast || forecast.rows.length === 0 ? (
                <div className="text-center py-8 sm:py-12">
                  <TrendingUp className="h-10 w-10 sm:h-12 sm:w-12 text-muted-foreground/30 mx-auto mb-3" />
                  <p className="text-sm font-medium text-muted-foreground">
                    No learners exceed the risk threshold for this day
                  </p>
                </div>
              ) : (
                <>
                  <div className="mb-3 flex justify-end gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      className="gap-1.5 h-9"
                      onClick={reloadForecast}
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Refresh
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="gap-1.5 h-9"
                      onClick={handlePrintForecast}
                      disabled={printing}
                    >
                      {printing ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Printer className="h-3.5 w-3.5" />
                      )}
                      Print
                    </Button>
                  </div>
                  <div className="overflow-x-auto">
                    <Table className="min-w-[600px]">
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-10">#</TableHead>
                        <SortableHead
                          label="Accession No."
                          active={fcSortKey === "accession"}
                          dir={fcSortDir}
                          onClick={() => handleForecastSort("accession")}
                        />
                        <SortableHead
                          label="Learner Name"
                          active={fcSortKey === "name"}
                          dir={fcSortDir}
                          onClick={() => handleForecastSort("name")}
                        />
                        <SortableHead
                          label="Class"
                          active={fcSortKey === "className"}
                          dir={fcSortDir}
                          onClick={() => handleForecastSort("className")}
                        />
                        <SortableHead
                          label="Risk"
                          className="text-center"
                          active={fcSortKey === "risk"}
                          dir={fcSortDir}
                          onClick={() => handleForecastSort("risk")}
                        />
                        <TableHead className="text-center">History on that weekday</TableHead>
                        <TableHead>Parent Phone</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {sortedForecastRows.map((r, i) => {
                          const pct = Math.round(r.probability * 100);
                          return (
                            <TableRow key={r.studentId}>
                              <TableCell className="text-muted-foreground text-xs">{i + 1}</TableCell>
                              <TableCell className="font-mono text-sm">{r.studentNumber}</TableCell>
                              <TableCell className="font-medium">{r.lastName}, {r.firstName}</TableCell>
                              <TableCell>{r.className}</TableCell>
                              <TableCell className="text-center">
                                <Badge
                                  variant={pct >= 50 ? "destructive" : "secondary"}
                                  className="font-bold"
                                >
                                  {pct}%
                                </Badge>
                              </TableCell>
                              <TableCell className="text-center text-sm text-muted-foreground">
                                {r.markedOnDay > 0 ? `${r.absencesOnDay} of ${r.markedOnDay}` : "—"}
                              </TableCell>
                              <TableCell className="text-sm">{r.parentPhone || "—"}</TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </div>
                  <div className="mt-4 flex gap-2 rounded-md border border-warning/40 bg-warning/10 p-3 text-xs leading-relaxed text-muted-foreground">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" />
                    <p>
                      Statistical estimate from each learner's last 8 school weeks of registration-period
                      attendance on this weekday. A planning aid, not a certainty — public holidays are not
                      yet accounted for.
                    </p>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {smsTarget && (
        <SendSmsDialog
          open={!!smsTarget}
          onOpenChange={(open) => !open && setSmsTarget(null)}
          studentName={`${smsTarget.firstName} ${smsTarget.lastName}`}
          studentId={smsTarget.studentId}
          parentPhone={smsTarget.parentPhone!}
          defaultReason="absence"
        />
      )}

      <LearnerDrillDown
        record={drillTarget}
        open={!!drillTarget}
        onOpenChange={(open) => !open && setDrillTarget(null)}
      />
    </div>
  );
}

function SortableHead({
  label,
  active,
  dir,
  onClick,
  className,
}: {
  label: string;
  active: boolean;
  dir: SortDir;
  onClick: () => void;
  className?: string;
}) {
  const Icon = !active ? ArrowUpDown : dir === "asc" ? ArrowUp : ArrowDown;
  return (
    <TableHead className={className}>
      <button
        type="button"
        onClick={onClick}
        className={`inline-flex items-center gap-1 rounded-sm px-0.5 py-0.5 text-left transition-colors hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${
          active ? "font-semibold text-foreground" : ""
        }`}
      >
        {label}
        <Icon className={`h-3 w-3 ${active ? "text-primary" : "text-muted-foreground/50"}`} />
      </button>
    </TableHead>
  );
}
