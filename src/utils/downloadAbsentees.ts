import { format } from "date-fns";
import type { AbsenteeRecord } from "@/hooks/useAbsenteeData";
import ExcelJS from "exceljs";
import badgeUrl from "@/assets/school-badge.png";
import { SCHOOL } from "@/lib/school.config";

const SCHOOL_NAME = SCHOOL.name;
const PRINCIPAL_NAME = SCHOOL.principalName;

function classSortKey(name: string): number {
  const m = name.match(/(\d+)\s*([A-Za-z]?)/);
  if (!m) return 99999;
  const grade = parseInt(m[1], 10);
  const letter = (m[2] || "").toUpperCase().charCodeAt(0) || 0;
  return grade * 100 + letter;
}

async function fetchBadgeBuffer(): Promise<ArrayBuffer | null> {
  try {
    const res = await fetch(badgeUrl);
    return await res.arrayBuffer();
  } catch {
    return null;
  }
}

const thinBorder = {
  top: { style: "thin" as const, color: { argb: "FF000000" } },
  bottom: { style: "thin" as const, color: { argb: "FF000000" } },
  left: { style: "thin" as const, color: { argb: "FF000000" } },
  right: { style: "thin" as const, color: { argb: "FF000000" } },
};

export async function downloadAbsenteesExcel(
  records: AbsenteeRecord[],
  rangeLabel: string,
  classFilter: string,
) {
  const sorted = [...records].sort((a, b) => {
    const ca = classSortKey(a.className);
    const cb = classSortKey(b.className);
    if (ca !== cb) return ca - cb;
    return (a.lastName + a.firstName).localeCompare(b.lastName + b.firstName);
  });

  const wb = new ExcelJS.Workbook();
  wb.creator = SCHOOL_NAME;
  const ws = wb.addWorksheet("Absentees", {
    pageSetup: {
      orientation: "landscape",
      paperSize: 9,
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      horizontalCentered: true,
      margins: {
        left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2,
      },
    },
  });

  ws.columns = [
    { width: 5 },
    { width: 15 },
    { width: 20 },
    { width: 20 },
    { width: 9 },
    { width: 60 },
  ];

  // Reserve top rows for badge + school name
  ws.getRow(1).height = 22;
  ws.getRow(2).height = 22;
  ws.getRow(3).height = 22;
  ws.getRow(4).height = 22;

  // School name (rows 1-2 merged across cols B-F so badge sits in col A)
  ws.mergeCells("B1:F2");
  const nameCell = ws.getCell("B1");
  nameCell.value = SCHOOL_NAME;
  nameCell.font = { name: "Arial", bold: true, size: 18, color: { argb: "FF0F1B3D" } };
  nameCell.alignment = { horizontal: "center", vertical: "middle" };

  // Subtitle row (range label)
  ws.mergeCells("A3:F3");
  const subCell = ws.getCell("A3");
  subCell.value = `Absentees — ${rangeLabel}${classFilter !== "all" ? ` (${classFilter})` : ""}`;
  subCell.font = { name: "Arial", bold: true, size: 13 };
  subCell.alignment = { horizontal: "center", vertical: "middle" };

  // Empty spacer row 4
  ws.mergeCells("A4:F4");

  // Add badge image in row 1-2, column A
  const badgeBuf = await fetchBadgeBuffer();
  if (badgeBuf) {
    const imgId = wb.addImage({ buffer: badgeBuf as any, extension: "png" });
    ws.addImage(imgId, {
      tl: { col: 0.1, row: 0.1 },
      ext: { width: 60, height: 60 },
      editAs: "oneCell",
    });
  }

  // Header row at row 5
  const headerRowIdx = 5;
  const headers = ["#", "Accession No.", "Surname", "First Name", "Class", "Absent Dates"];
  const headerRow = ws.getRow(headerRowIdx);
  headers.forEach((h, i) => {
    const cell = headerRow.getCell(i + 1);
    cell.value = h;
    cell.font = { name: "Arial", bold: true, size: 11 };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE5E7EB" } };
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    cell.border = thinBorder;
  });
  headerRow.height = 22;

  // Data rows
  sorted.forEach((r, i) => {
    const row = ws.getRow(headerRowIdx + 1 + i);
    const values = [
      i + 1,
      r.studentNumber,
      r.lastName,
      r.firstName,
      r.className,
      r.absentDates.map((d) => format(new Date(d + "T00:00:00"), "EEE dd MMM")).join(", "),
    ];
    values.forEach((v, c) => {
      const cell = row.getCell(c + 1);
      cell.value = v as any;
      cell.font = { name: "Arial", size: 10 };
      cell.alignment = {
        horizontal: c === 5 ? "left" : "center",
        vertical: "middle",
        wrapText: true,
      };
      cell.border = thinBorder;
    });
  });

  // Repeat header row when printing across pages
  ws.pageSetup.printTitlesRow = `${headerRowIdx}:${headerRowIdx}`;

  // Signature block — placed two rows after the last data row
  const lastDataRow = headerRowIdx + sorted.length;
  const sigRow = lastDataRow + 3;
  const printedDate = format(new Date(), "EEEE, dd MMMM yyyy");

  // Signature line label (left) and date label (right) on row sigRow
  ws.mergeCells(sigRow, 1, sigRow, 3);
  const sigLine = ws.getCell(sigRow, 1);
  sigLine.value = "____________________________";
  sigLine.alignment = { horizontal: "left", vertical: "middle" };
  sigLine.font = { name: "Arial", size: 11 };

  ws.mergeCells(sigRow, 5, sigRow, 6);
  const dateLine = ws.getCell(sigRow, 5);
  dateLine.value = `Date: ${printedDate}`;
  dateLine.alignment = { horizontal: "right", vertical: "middle" };
  dateLine.font = { name: "Arial", size: 11 };

  // Caption row underneath
  const capRow = sigRow + 1;
  ws.mergeCells(capRow, 1, capRow, 3);
  const capCell = ws.getCell(capRow, 1);
  capCell.value = `Principal: ${PRINCIPAL_NAME}`;
  capCell.font = { name: "Arial", italic: true, size: 10, color: { argb: "FF555555" } };
  capCell.alignment = { horizontal: "left", vertical: "middle" };

  ws.mergeCells(capRow, 5, capRow, 6);
  const capDate = ws.getCell(capRow, 5);
  capDate.value = "(Date printed)";
  capDate.font = { name: "Arial", italic: true, size: 10, color: { argb: "FF555555" } };
  capDate.alignment = { horizontal: "right", vertical: "middle" };

  // Try to keep the signature block on the last page (not in its own page)
  // by inserting a page break above only if there are many records (let Excel's fit-to-page handle it).

  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `Absentees_${rangeLabel.replace(/[^a-zA-Z0-9]/g, "_")}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
