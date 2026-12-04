import { format } from "date-fns";
import badgeUrl from "@/assets/school-badge.png";
import type { AbsenteeRecord } from "@/hooks/useAbsenteeData";
import type { AbsenceForecast } from "@/hooks/useAbsenceForecast";
import { SCHOOL } from "@/lib/school.config";

const SCHOOL_NAME = SCHOOL.name;
const PRINCIPAL_NAME = SCHOOL.principalName;

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function fetchBadgeDataUrl(): Promise<string | null> {
  try {
    const res = await fetch(badgeUrl);
    const blob = await res.blob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === "string" ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

interface ChromeOptions {
  title: string;
  metaLines: string[];
  hideSignature?: boolean;
}

function buildChrome(opts: ChromeOptions, badgeDataUrl: string | null, bodyHtml: string): string {
  const printedAt = format(new Date(), "EEEE, dd MMMM yyyy 'at' HH:mm");
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<title>${esc(SCHOOL_NAME)} — ${esc(opts.title)}</title>
<style>
  @page { size: A4; margin: 12mm; }
  * { box-sizing: border-box; }
  body { font-family: Arial, Helvetica, sans-serif; color: #111827; margin: 0; }
  .header { display: flex; align-items: center; gap: 14px; border-bottom: 3px solid #1f2937; padding-bottom: 10px; }
  .header img { width: 64px; height: 64px; object-fit: contain; }
  .school-name { font-size: 20px; font-weight: bold; letter-spacing: 0.5px; }
  .report-title { font-size: 14px; font-weight: bold; margin-top: 12px; }
  .meta { font-size: 11px; color: #374151; margin-top: 4px; line-height: 1.6; }
  table { width: 100%; border-collapse: collapse; margin-top: 12px; }
  th, td { border: 1px solid #9ca3af; padding: 4px 6px; font-size: 11px; vertical-align: top; }
  th { background: #e5e7eb; text-align: center; }
  td.center, th.center { text-align: center; }
  tr.sev-high td { background: #fee2e2; }
  tr.sev-mid td { background: #fef2f2; }
  .summary { margin-top: 12px; font-size: 11px; background: #f3f4f6; border: 1px solid #9ca3af; padding: 6px 8px; }
  .note { margin-top: 8px; font-size: 9.5px; color: #4b5563; line-height: 1.5; }
  .signature { margin-top: 34px; display: flex; justify-content: space-between; page-break-inside: avoid; }
  .sig-left { width: 45%; }
  .sig-line { border-bottom: 1px solid #111827; height: 26px; }
  .sig-label { font-size: 11px; margin-top: 3px; }
  .sig-right { text-align: right; font-size: 11px; align-self: flex-end; }
  thead { display: table-header-group; }
</style>
</head>
<body>
  <div class="header">
    ${badgeDataUrl ? `<img src="${badgeDataUrl}" alt="School badge" />` : ""}
    <div class="school-name">${esc(SCHOOL_NAME)}</div>
  </div>
  <div class="report-title">${esc(opts.title)}</div>
  <div class="meta">${opts.metaLines.map((l) => esc(l)).join("<br/>")}</div>
  ${bodyHtml}
  ${opts.hideSignature ? "" : `<div class="signature">
    <div class="sig-left">
      <div class="sig-line"></div>
      <div class="sig-label">Principal: ${esc(PRINCIPAL_NAME)}</div>
    </div>
    <div class="sig-right">Date: ${format(new Date(), "dd MMMM yyyy")}</div>
  </div>`}
</body>
</html>`;
}

export interface PrintListOptions {
  records: AbsenteeRecord[];
  rangeLabel: string;
  classNameLabel: string;
  minAbsences: number;
}

export async function printAbsenteesReport(opts: PrintListOptions): Promise<boolean> {
  // Rows are printed in the exact order provided by the caller (matches the on-screen sort).
  const sorted = opts.records;

  const rowsHtml = sorted
    .map((r, i) => {
      const sev = r.totalAbsences >= 5 ? "sev-high" : r.totalAbsences >= 3 ? "sev-mid" : "";
      const dates = r.absentDates
        .map((d) => format(new Date(d + "T00:00:00"), "EEE dd"))
        .join(", ");
      const phone = r.parentPhone ?? "—";
      return `<tr class="${sev}">
        <td class="center">${i + 1}</td>
        <td>${esc(r.studentNumber)}</td>
        <td>${esc(r.lastName)}</td>
        <td>${esc(r.firstName)}</td>
        <td class="center">${esc(r.className)}</td>
        <td class="center"><b>${r.totalAbsences}</b></td>
        <td>${dates}</td>
        <td class="center">${esc(phone)}</td>
      </tr>`;
    })
    .join("");

  const bodyHtml = `
    <table>
      <thead>
        <tr>
          <th style="width:4%">#</th>
          <th style="width:12%">Accession No.</th>
          <th style="width:16%">Surname</th>
          <th style="width:14%">First Name</th>
          <th style="width:10%">Class</th>
          <th style="width:8%">Abs.</th>
          <th>Absent Dates</th>
          <th style="width:13%">Parent Phone</th>
        </tr>
      </thead>
      <tbody>${rowsHtml || `<tr><td colspan="8" class="center">No learners match the current filters.</td></tr>`}</tbody>
    </table>
    <div class="summary">
      Total learners flagged: <b>${sorted.length}</b> &nbsp;·&nbsp; Minimum absences: <b>${opts.minAbsences}+</b> &nbsp;·&nbsp; Basis: registration-period absences only
    </div>
    <div class="note">
      Shading indicates severity (3–4 absences light, 5+ dark). Days on which a learner was logged in
      the prefect late-comer register are excluded from absence counts.
    </div>`;

  return openPrintWindow(
    {
      title: "Frequent Absentees Report",
      metaLines: [
        `Period: ${opts.rangeLabel}`,
        `Class: ${opts.classNameLabel === "all" ? "All classes" : opts.classNameLabel}`,
        `Generated: ${format(new Date(), "EEEE, dd MMMM yyyy")}`,
      ],
    },
    bodyHtml,
  );
}

export async function printForecastReport(forecast: AbsenceForecast): Promise<boolean> {
  const rowsHtml = forecast.rows
    .map((r, i) => {
      const pct = Math.round(r.probability * 100);
      const sev = pct >= 50 ? "sev-high" : pct >= 35 ? "sev-mid" : "";
      const basis =
        r.markedOnDay > 0 ? `${r.absencesOnDay}/${r.markedOnDay}` : "no history";
      return `<tr class="${sev}">
        <td class="center">${i + 1}</td>
        <td>${esc(r.studentNumber)}</td>
        <td>${esc(r.lastName)}</td>
        <td>${esc(r.firstName)}</td>
        <td class="center">${esc(r.className)}</td>
        <td class="center"><b>${pct}%</b></td>
        <td class="center">${basis}</td>
        <td class="center">${r.parentPhone ? esc(r.parentPhone) : "—"}</td>
      </tr>`;
    })
    .join("");

  const typical =
    forecast.typicalCount !== null ? `${forecast.typicalCount}` : "insufficient data";

  const bodyHtml = `
    <table>
      <thead>
        <tr>
          <th style="width:4%">#</th>
          <th style="width:12%">Accession No.</th>
          <th style="width:16%">Surname</th>
          <th style="width:14%">First Name</th>
          <th style="width:10%">Class</th>
          <th style="width:10%">Risk</th>
          <th style="width:14%">History (${format(new Date(forecast.targetDate + "T00:00:00"), "EEE")}s)</th>
          <th>Parent Phone</th>
        </tr>
      </thead>
      <tbody>${rowsHtml || `<tr><td colspan="8" class="center">No learners exceed the risk threshold for this day.</td></tr>`}</tbody>
    </table>
    <div class="summary">
      Expected absentees: <b>${forecast.expectedTotal}</b> &nbsp;·&nbsp;
      Typical for a ${format(new Date(forecast.targetDate + "T00:00:00"), "EEEE")}: <b>${typical}</b> &nbsp;·&nbsp;
      Learners listed: <b>${forecast.rows.length}</b> (risk ≥ 30%)
    </div>
    <div class="note">
      Forecast is statistical, based on each learner's attendance over the last 8 school weeks on
      ${format(new Date(forecast.targetDate + "T00:00:00"), "EEEE")}s. It is a planning aid, not a
      certainty — late-comer log entries are excluded. Public holidays are not yet accounted for.
    </div>`;

  return openPrintWindow(
    {
      title: `Daily Absence Forecast — ${format(new Date(forecast.targetDate + "T00:00:00"), "EEEE dd MMMM yyyy")}`,
      metaLines: [
        `Forecast for: ${forecast.targetLabel}`,
        `Generated: ${format(new Date(), "EEEE, dd MMMM yyyy")}`,
      ],
    },
    bodyHtml,
  );
}

async function openPrintWindow(opts: ChromeOptions, bodyHtml: string): Promise<boolean> {
  const badgeDataUrl = await fetchBadgeDataUrl();
  const win = window.open("", "_blank", "width=900,height=700");
  if (!win) return false;

  win.document.open();
  win.document.write(buildChrome(opts, badgeDataUrl, bodyHtml));
  win.document.close();
  win.focus();
  setTimeout(() => {
    win.print();
  }, 300);
  return true;
}

// ---------------- Individual attendance pattern reports ----------------

export interface PatternPrintEntry {
  firstName: string;
  lastName: string;
  studentNumber: string;
  className: string;
  pattern: import("@/hooks/useStudentAttendancePattern").StudentPattern;
}

function patternSectionHtml(e: PatternPrintEntry, index: number, total: number): string {
  const p = e.pattern;
  const trend = p.absences - p.prevAbsences;
  const trendTxt = trend > 0 ? `+${trend}` : `${trend}`;
  const maxRate = Math.max(...p.weekdayStats.map((w) => w.rate), 0.01);

  const kpis = `
    <div class="kpis">
      <div class="kpi"><div class="kpi-val bad">${p.absences}</div><div class="kpi-lbl">Absences</div></div>
      <div class="kpi"><div class="kpi-val">${Math.round(p.absenceRate * 100)}%</div><div class="kpi-lbl">of ${p.markedDays} days</div></div>
      <div class="kpi"><div class="kpi-val warn">${p.lates}</div><div class="kpi-lbl">Late arrivals</div></div>
      <div class="kpi"><div class="kpi-val">${trendTxt}</div><div class="kpi-lbl">vs prior 8 wks</div></div>
    </div>`;

  const bars = p.weekdayStats
    .map((w) => {
      const pct = Math.round((w.rate / maxRate) * 100);
      const fill = w.rate >= 0.5 ? "#111827" : w.rate >= 0.3 ? "#374151" : w.rate > 0 ? "#9ca3af" : "#e5e7eb";
      return `<div class="bar-row">
        <span class="bar-lbl">${w.label}</span>
        <span class="bar-track"><span class="bar-fill" style="width:${pct}%;background:${fill}"></span></span>
        <span class="bar-val">${w.absences}/${w.marked} · ${Math.round(w.rate * 100)}%</span>
      </div>`;
    })
    .join("");

  const dominant =
    p.dominantDay !== null
      ? `<span class="flag">Flags ${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][p.dominantDay]}s</span>`
      : "";

  const events = p.events.length
    ? p.events
        .map(
          (ev) =>
            `<span class="chip ${ev.status === "absent" ? "chip-abs" : "chip-late"}">${format(
              new Date(ev.date + "T00:00:00"),
              "EEE dd MMM",
            )} · ${ev.status === "absent" ? "Absent" : "Late"}</span>`,
        )
        .join("")
    : `<span class="muted">No absences or late arrivals recorded.</span>`;

  return `
  <div class="learner ${index < total - 1 ? "page-break" : ""}">
    <div class="learner-head">
      <div class="learner-name">${esc(e.lastName)}, ${esc(e.firstName)}</div>
      <div class="learner-meta">Class ${esc(e.className)} &nbsp;·&nbsp; Accession No. ${esc(e.studentNumber)}</div>
      <div class="learner-meta">Attendance pattern · last 8 school weeks (registration period) · ${esc(p.windowLabel)}</div>
    </div>
    ${kpis}
    <div class="sec-title">Absence rate by weekday ${dominant}</div>
    <div class="bars">${bars}</div>
    <div class="sec-title">Recent incidents (${p.events.length})</div>
    <div class="chips">${events}</div>
    <div class="note">
      Percentages are calculated on registration-period records only. Days logged in the prefect
      late-comer register count as late, not absent.
    </div>
    <div class="signature">
      <div class="sig-left"><div class="sig-line"></div><div class="sig-label">Principal: ${esc(PRINCIPAL_NAME)}</div></div>
      <div class="sig-right">Date: ${format(new Date(), "dd MMMM yyyy")}</div>
    </div>
  </div>`;
}

const PATTERN_STYLES = `
  * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .learner { padding-top: 6px; }
  @media print { .bar-fill { background: #111827 !important; } .bar-track { border-color: #111827; } }
  .page-break { page-break-after: always; }
  .learner-head { border-bottom: 1px solid #9ca3af; padding-bottom: 6px; margin-top: 10px; }
  .learner-name { font-size: 15px; font-weight: bold; }
  .learner-meta { font-size: 11px; color: #374151; margin-top: 2px; }
  .kpis { display: flex; gap: 8px; margin-top: 10px; }
  .kpi { flex: 1; border: 1px solid #9ca3af; padding: 8px 4px; text-align: center; }
  .kpi-val { font-size: 20px; font-weight: bold; }
  .kpi-val.bad { color: #b91c1c; }
  .kpi-val.warn { color: #b45309; }
  .kpi-lbl { font-size: 10px; color: #4b5563; margin-top: 2px; }
  .sec-title { font-size: 11px; font-weight: bold; text-transform: uppercase; letter-spacing: .04em; color: #374151; margin: 14px 0 6px; }
  .flag { background: #fee2e2; color: #b91c1c; border: 1px solid #fca5a5; padding: 1px 5px; font-size: 9.5px; text-transform: none; margin-left: 6px; }
  .bar-row { display: flex; align-items: center; gap: 8px; margin-bottom: 4px; }
  .bar-lbl { width: 28px; font-size: 11px; color: #4b5563; }
  .bar-track { flex: 1; height: 12px; background: #f3f4f6; border: 1px solid #d1d5db; display: block; }
  .bar-fill { display: block; height: 100%; }
  .bar-val { width: 92px; text-align: right; font-size: 10.5px; color: #4b5563; }
  .chips { display: flex; flex-wrap: wrap; gap: 4px; }
  .chip { font-size: 10px; border: 1px solid #d1d5db; padding: 2px 5px; }
  .chip-abs { background: #fee2e2; border-color: #fca5a5; color: #b91c1c; }
  .chip-late { background: #fef3c7; border-color: #fcd34d; color: #b45309; }
  .muted { font-size: 11px; color: #6b7280; }
`;

export async function printPatternReports(
  entries: PatternPrintEntry[],
  subtitle: string,
): Promise<boolean> {
  const body = entries.length
    ? entries.map((e, i) => patternSectionHtml(e, i, entries.length)).join("")
    : `<p class="muted">No learners to report.</p>`;

  const badgeDataUrl = await fetchBadgeDataUrl();
  const win = window.open("", "_blank", "width=900,height=700");
  if (!win) return false;

  const html = buildChrome(
    {
      title:
        entries.length === 1
          ? "Individual Attendance Pattern Report"
          : `Individual Attendance Pattern Reports (${entries.length} learners)`,
      metaLines: [subtitle, `Generated: ${format(new Date(), "EEEE, dd MMMM yyyy")}`],
      hideSignature: true,
    },
    badgeDataUrl,
    body,
  ).replace("</style>", `${PATTERN_STYLES}\n</style>`);

  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
  setTimeout(() => win.print(), 400);
  return true;
}
