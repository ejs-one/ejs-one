import { useState, useRef, useCallback, useEffect } from "react";
import * as XLSX from "xlsx";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { Download, XCircle, Loader2, FileUp, Phone, CheckSquare, Tags } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";

interface ClassOption { id: string; name: string; }

interface ParsedRow {
  firstName: string;
  lastName: string;
  studentNumber: string;
  className: string;
  classId: string | null;
  parentPhone: string;
  errors: string[];
  warnings: string[];
}

interface PhoneUpdateRow {
  studentNumber: string;
  firstName: string;
  lastName: string;
  parentPhone: string;
  status: "pending" | "matched" | "not_found" | "no_phone";
}

interface AssignRow {
  studentNumber: string;
  firstName: string;
  lastName: string;
  detectedClass: string;
  // After matching
  status: "pending" | "matched" | "name_mismatch" | "not_found";
  dbFirstName?: string;
  dbLastName?: string;
  studentId?: string;
}

interface BulkStudentImportProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImported: () => void;
}

// ── helpers ──

function norm(s: string): string {
  return s.replace(/[\r\n]+/g, " ").replace(/\s+/g, " ").trim().toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

const FIRST_NAME_PATTERNS = [/^first\s*name$/, /^name$/, /^learner\s*first\s*name$/, /^first$/, /^given\s*name$/, /^learner\s*name$/, /^learner\s*first/];
const LAST_NAME_PATTERNS  = [/^last\s*name$/, /^surname$/, /^learner\s*surname$/, /^last$/, /^family\s*name$/, /^learner\s*surname/];
const STUDENT_NUM_PATTERNS = [/^student\s*(number|no|id|#)$/, /^accession\s*number$/, /^accession\s*#$/, /^accession$/, /^learner\s*id$/, /^id\s*number$/, /^number$/, /^admission\s*(number|no)$/, /^reg(istration)?\s*(number|no|#)?$/, /^no\.?$/, /^emis\s*number$/, /^emis(no|num|#)?$/, /^emisnumber$/];
const CLASS_PATTERNS       = [/^class$/, /^grade$/, /^class\s*name$/, /^section$/, /^form$/, /^group$/];
const FULL_NAME_PATTERNS   = [/^full\s*name$/, /^student\s*name$/, /^learner$/, /^learner\s*name$/];
const PARENT_PHONE_PATTERNS = [/^parent\s*(phone|number|cell|mobile|contact)$/, /^phone$/, /^cell(\s*phone)?(\s*number)?$/, /^mobile$/, /^contact\s*number$/, /^guardian\s*(phone|number|cell|mobile)$/, /^cell\s*phone\s*number$/, /^cell\s*phone/];

function matchCol(headers: string[], patterns: RegExp[]): number {
  for (const p of patterns) {
    const idx = headers.findIndex(h => p.test(norm(h)));
    if (idx !== -1) return idx;
  }
  return -1;
}

// Flexible fallback: starts-with or contains match
function matchColFuzzy(headers: string[], terms: string[]): number {
  const normed = headers.map(h => norm(h));
  for (const t of terms) {
    const idx = normed.findIndex(h => h.startsWith(t) || h.includes(t));
    if (idx !== -1) return idx;
  }
  return -1;
}

function parseCSVText(text: string): string[][] {
  const rows: string[][] = [];
  let cur = "";
  let inQ = false;
  let row: string[] = [];
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQ) {
      if (ch === '"' && text[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') inQ = false;
      else cur += ch;
    } else {
      if (ch === '"') inQ = true;
      else if (ch === "," || ch === ";" || ch === "\t") { row.push(cur); cur = ""; }
      else if (ch === "\n" || (ch === "\r" && text[i + 1] === "\n")) {
        if (ch === "\r") i++;
        row.push(cur); cur = "";
        if (row.some(c => c.trim())) rows.push(row);
        row = [];
      } else cur += ch;
    }
  }
  row.push(cur);
  if (row.some(c => c.trim())) rows.push(row);
  return rows;
}

function extractClassFromExcelSheet(ws: XLSX.WorkSheet): string {
  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 10; c++) {
      const cell = ws[XLSX.utils.encode_cell({ r, c })];
      if (cell && typeof cell.v === "string") {
        const m = cell.v.match(/Class:\s*(\S+)/i);
        if (m) return m[1].trim();
      }
    }
  }
  return "";
}

// ── component ──

export default function BulkStudentImport({ open, onOpenChange, onImported }: BulkStudentImportProps) {
  // Full import state
  const [rows, setRows] = useState<ParsedRow[]>([]);
  const [classMapState, setClassMapState] = useState<Map<string, string>>(new Map());
  const [selectedRows, setSelectedRows] = useState<Set<number>>(new Set());
  const [bulkClass, setBulkClass] = useState("");
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [gradeFilter, setGradeFilter] = useState<string>(""); // "" = no filter (use file's class col)

  // Phone update state
  const [phoneRows, setPhoneRows] = useState<PhoneUpdateRow[]>([]);
  const [rawHeaders, setRawHeaders] = useState<string[]>([]);
  const [rawData, setRawData] = useState<string[][]>([]);
  const [detectedSnIdx, setDetectedSnIdx] = useState<number>(-1);
  const [detectedLnIdx, setDetectedLnIdx] = useState<number>(-1);
  const [detectedFnIdx, setDetectedFnIdx] = useState<number>(-1);
  const [selectedPhoneCol, setSelectedPhoneCol] = useState<string>("");
  const [phoneColConfirmed, setPhoneColConfirmed] = useState(false);
  // Multi-sheet support
  const [availableSheets, setAvailableSheets] = useState<string[]>([]);
  const [selectedSheet, setSelectedSheet] = useState<string>("");
  const [pendingWorkbook, setPendingWorkbook] = useState<XLSX.WorkBook | null>(null);

  const [mode, setMode] = useState<"import" | "phones" | "assign">("import");

  // Assign-class mode state
  const [assignRows, setAssignRows] = useState<AssignRow[]>([]);
  const [assignClass, setAssignClass] = useState<string>(""); // detected or manually chosen
  const [assignClassId, setAssignClassId] = useState<string | null>(null);
  const assignFileRef = useRef<HTMLInputElement>(null);

  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [summary, setSummary] = useState<{ imported: number; skipped: number } | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const phoneFileRef = useRef<HTMLInputElement>(null);

  const [classesLoaded, setClassesLoaded] = useState(false);

  useEffect(() => {
    if (!classesLoaded && open) {
      supabase.from("classes").select("id, name").order("sort_order").then(({ data }) => {
        setClasses(data || []);
        setClassesLoaded(true);
      });
    }
  }, [open, classesLoaded]);

  const { toast } = useToast();

  function updateRowClass(index: number, newClassName: string) {
    setRows(prev => {
      const updated = [...prev];
      const row = { ...updated[index] };
      row.className = newClassName;
      row.classId = classMapState.get(newClassName.trim().toLowerCase()) || null;
      const errors: string[] = [];
      if (!row.firstName) errors.push("Missing first name");
      if (!row.lastName) errors.push("Missing last name");
      if (!row.studentNumber) errors.push("Missing student number");
      if (!newClassName.trim()) errors.push("Missing class");
      row.errors = errors;
      updated[index] = row;
      return updated;
    });
  }

  function toggleRow(i: number) {
    setSelectedRows(prev => {
      const next = new Set(prev);
      if (next.has(i)) { next.delete(i); } else { next.add(i); }
      return next;
    });
  }

  function toggleAll() {
    if (selectedRows.size === rows.length) {
      setSelectedRows(new Set());
    } else {
      setSelectedRows(new Set(rows.map((_, i) => i)));
    }
  }

  function applyBulkClass() {
    if (!bulkClass.trim() || selectedRows.size === 0) return;
    selectedRows.forEach(i => updateRowClass(i, bulkClass.trim()));
    setSelectedRows(new Set());
    setBulkClass("");
  }

  const reset = useCallback(() => {
    setRows([]); setProgress(0); setSummary(null); setFileError(null);
    setSelectedRows(new Set()); setBulkClass(""); setGradeFilter("");
    setPhoneRows([]); setRawHeaders([]); setRawData([]); setDetectedSnIdx(-1); setDetectedLnIdx(-1); setDetectedFnIdx(-1);
    setSelectedPhoneCol(""); setPhoneColConfirmed(false);
    setAvailableSheets([]); setSelectedSheet(""); setPendingWorkbook(null);
    setAssignRows([]); setAssignClass(""); setAssignClassId(null);
    if (fileRef.current) fileRef.current.value = "";
    if (phoneFileRef.current) phoneFileRef.current.value = "";
    if (assignFileRef.current) assignFileRef.current.value = "";
  }, []);

  function downloadTemplate() {
    const ws = XLSX.utils.aoa_to_sheet([["First Name", "Last Name", "Student Number", "Class", "Parent Phone"]]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Students");
    XLSX.writeFile(wb, "student_import_template.xlsx");
  }

  // ── Parse file for full student import ──
  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setSummary(null); setFileError(null); setRows([]);

    const ext = file.name.split(".").pop()?.toLowerCase();
    let headerRow: string[] = [];
    let dataRows: string[][] = [];
    let sheetClassName = "";

    try {
      if (ext === "csv") {
        const text = await file.text();
        const allRows = parseCSVText(text);
        if (allRows.length < 2) { setFileError("File has no data rows."); return; }
        headerRow = allRows[0];
        dataRows = allRows.slice(1);
      } else if (ext === "xlsx" || ext === "xls") {
        const buf = await file.arrayBuffer();
        const wb = XLSX.read(buf);
        const ws = wb.Sheets[wb.SheetNames[0]];
        const json = XLSX.utils.sheet_to_json<string[]>(ws, { header: 1, defval: "" });
        if (json.length < 2) { setFileError("File has no data rows."); return; }
        sheetClassName = extractClassFromExcelSheet(ws);
        let headerIdx = 0;
        for (let i = 0; i < Math.min(json.length, 15); i++) {
          const r = (json[i] as string[]).map(String);
          if (matchCol(r, FIRST_NAME_PATTERNS) !== -1 || matchCol(r, LAST_NAME_PATTERNS) !== -1 || matchCol(r, STUDENT_NUM_PATTERNS) !== -1) {
            headerIdx = i; break;
          }
        }
        headerRow = (json[headerIdx] as string[]).map(String);
        dataRows = (json.slice(headerIdx + 1) as string[][]).map(r => r.map(String));
      } else {
        setFileError("Unsupported file type. Please upload a .csv, .xlsx, or .xls file.");
        return;
      }
    } catch {
      setFileError("Failed to read file. Make sure it is a valid CSV or Excel file.");
      return;
    }

    const fnIdx = matchCol(headerRow, FIRST_NAME_PATTERNS);
    const lnIdx = matchCol(headerRow, LAST_NAME_PATTERNS);
    const snIdx = matchCol(headerRow, STUDENT_NUM_PATTERNS);
    const clIdx = matchCol(headerRow, CLASS_PATTERNS);
    const fullNameIdx = matchCol(headerRow, FULL_NAME_PATTERNS);
    const ppIdx = matchCol(headerRow, PARENT_PHONE_PATTERNS);

    if (fnIdx === -1 && lnIdx === -1 && fullNameIdx === -1 && snIdx === -1) {
      setFileError(`Could not detect required columns. Found headers: [${headerRow.join(", ")}]. Make sure headers include Name/First Name, Surname/Last Name, and Student Number/ID.`);
      return;
    }

    const [{ data: classes }, { data: existingStudents }] = await Promise.all([
      supabase.from("classes").select("id, name"),
      supabase.from("students").select("student_number"),
    ]);

    const classMap = new Map<string, string>();
    (classes || []).forEach((c: ClassOption) => classMap.set(c.name.trim().toLowerCase(), c.id));
    setClassMapState(classMap);

    const allClassNames = new Set<string>();
    dataRows.filter(cols => cols.some(c => c.trim() !== "")).forEach(cols => {
      const cn = clIdx !== -1 ? (cols[clIdx] || "").trim() : sheetClassName;
      if (cn && !classMap.has(cn.toLowerCase())) allClassNames.add(cn);
    });

    if (allClassNames.size > 0) {
      const newClasses = Array.from(allClassNames).map(name => ({ name }));
      const { data: created, error: createErr } = await supabase.from("classes").insert(newClasses).select("id, name");
      if (createErr) { setFileError(`Failed to create classes: ${createErr.message}`); return; }
      (created || []).forEach((c: ClassOption) => classMap.set(c.name.trim().toLowerCase(), c.id));
      toast({ title: `Auto-created ${created?.length || 0} class(es)` });
    }

    const existingNumbers = new Set(
      (existingStudents || []).map((s: { student_number: string }) => s.student_number.trim().toLowerCase())
    );
    const seenNumbers = new Map<string, number>();

    const parsed: ParsedRow[] = dataRows.filter(cols => cols.some(c => c.trim() !== "")).map((cols, idx) => {
      let firstName = fnIdx !== -1 ? (cols[fnIdx] || "").trim() : "";
      let lastName = lnIdx !== -1 ? (cols[lnIdx] || "").trim() : "";
      if (!firstName && !lastName && fullNameIdx !== -1) {
        const full = (cols[fullNameIdx] || "").trim();
        const parts = full.split(/\s+/);
        firstName = parts[0] || "";
        lastName = parts.slice(1).join(" ") || "";
      }
      const studentNumber = snIdx !== -1 ? (cols[snIdx] || "").trim() : "";
      // If admin selected a grade filter, always use it; otherwise read from file
      const rawClassName = gradeFilter || (clIdx !== -1 ? (cols[clIdx] || "").trim() : sheetClassName);
      const className = rawClassName;
      const parentPhone = ppIdx !== -1 ? (cols[ppIdx] || "").trim() : "";
      const errors: string[] = [];
      const warnings: string[] = [];
      if (!firstName) errors.push("Missing first name");
      if (!lastName) errors.push("Missing last name");
      if (!studentNumber) errors.push("Missing student number");
      const classId = classMap.get(className.toLowerCase()) || null;
      if (className && !classId) errors.push(`Unknown class "${className}"`);
      const numKey = studentNumber.toLowerCase();
      if (studentNumber && existingNumbers.has(numKey)) warnings.push("Already exists — will update");
      if (!className) warnings.push("No class — will assign Unassigned");
      if (studentNumber && seenNumbers.has(numKey)) errors.push(`Duplicate of row ${seenNumbers.get(numKey)! + 1}`);
      if (studentNumber) seenNumbers.set(numKey, idx + 1);
      return { firstName, lastName, studentNumber, className, classId, parentPhone, errors, warnings };
    });

    setRows(parsed);
  }

  // ── Helper: parse a sheet's data into headers + rows ──
  // Scans up to 15 rows to find the real header row (handles title/metadata rows at top).
  // Cell values with newlines (e.g. "Accession\nNumber") are collapsed to a single space.
  function parseSheetData(wb: XLSX.WorkBook, sheetName: string): { headerRow: string[]; dataRows: string[][] } | null {
    const ws = wb.Sheets[sheetName];
    if (!ws) return null;
    // Use raw=false so dates etc. come as strings; defval="" fills empty cells
    const json = XLSX.utils.sheet_to_json<string[]>(ws, { header: 1, defval: "", raw: false });
    if (json.length < 2) return null;

    // Collapse newlines inside cell values (e.g. "Accession\nNumber" → "Accession Number")
    const flattenCell = (v: unknown) => String(v ?? "").replace(/[\r\n]+/g, " ").trim();

    // Find the header row — scan up to 20 rows
    let headerIdx = 0;
    for (let i = 0; i < Math.min(json.length, 20); i++) {
      const r = (json[i] as unknown[]).map(flattenCell);
      const rNorm = r.map(h => norm(h));
      const hasAccession = rNorm.some(h => h.includes("accession") || h.includes("emis") || h.includes("student") || h.includes("number"));
      const hasName = rNorm.some(h => h.includes("surname") || h.includes("last") || h.includes("first name") || h.includes("learner"));
      if (hasAccession && hasName) {
        headerIdx = i;
        break;
      }
    }

    const headerRow = (json[headerIdx] as unknown[]).map(flattenCell);
    const dataRows = (json.slice(headerIdx + 1) as unknown[][]).map(r => r.map(flattenCell));
    return { headerRow, dataRows };
  }

  function applySheetData(headerRow: string[], dataRows: string[][]) {
    // Try to find accession number column — use strict then fuzzy
    let snIdx = matchCol(headerRow, STUDENT_NUM_PATTERNS);
    if (snIdx === -1) snIdx = matchColFuzzy(headerRow, ["accession", "emis", "student", "admission"]);

    // Also detect name columns for preview display
    let lnIdx = matchCol(headerRow, LAST_NAME_PATTERNS);
    if (lnIdx === -1) lnIdx = matchColFuzzy(headerRow, ["surname", "last"]);
    let fnIdx = matchCol(headerRow, FIRST_NAME_PATTERNS);
    if (fnIdx === -1) fnIdx = matchColFuzzy(headerRow, ["first name", "firstname", "first"]);

    if (snIdx === -1) {
      setFileError(`Could not find an Accession Number column. Found: [${headerRow.join(", ")}].`);
      return;
    }

    // Try to auto-detect phone column
    let ppIdx = matchCol(headerRow, PARENT_PHONE_PATTERNS);
    if (ppIdx === -1) ppIdx = matchColFuzzy(headerRow, ["cell phone", "phone", "cell", "mobile", "contact", "tel"]);

    setFileError(null);
    setRawHeaders(headerRow);
    setRawData(dataRows.filter(cols => cols.some(c => c.trim() !== "")));
    setDetectedSnIdx(snIdx);
    setDetectedLnIdx(lnIdx);
    setDetectedFnIdx(fnIdx);
    setSelectedPhoneCol(ppIdx !== -1 ? String(ppIdx) : "");
    setPhoneColConfirmed(false);
  }

  // ── Parse file for phone-only update mode ──
  async function handlePhoneFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setSummary(null); setFileError(null); setPhoneRows([]);
    setSelectedPhoneCol(""); setPhoneColConfirmed(false);
    setAvailableSheets([]); setSelectedSheet(""); setPendingWorkbook(null);

    const ext = file.name.split(".").pop()?.toLowerCase();

    try {
      if (ext === "csv") {
        const text = await file.text();
        const allRows = parseCSVText(text);
        if (allRows.length < 2) { setFileError("File has no data rows."); return; }
        applySheetData(allRows[0], allRows.slice(1));
      } else if (ext === "xlsx" || ext === "xls") {
        const buf = await file.arrayBuffer();
        const wb = XLSX.read(buf);
        const sheets = wb.SheetNames;

        // Auto-detect: look for a sheet named Learner_info (case-insensitive)
        const learnerSheet = sheets.find(s => s.toLowerCase().replace(/[\s_]/g, "") === "learnerinfo");
        const targetSheet = learnerSheet || sheets[0];

        if (sheets.length > 1 && !learnerSheet) {
          // Multiple sheets but no auto-match — show picker
          setPendingWorkbook(wb);
          setAvailableSheets(sheets);
          setSelectedSheet(sheets[0]);
          return;
        }

        const result = parseSheetData(wb, targetSheet);
        if (!result) { setFileError(`Sheet "${targetSheet}" has no data.`); return; }
        if (learnerSheet) {
          toast({ title: `Auto-selected sheet: "${learnerSheet}"` });
        }
        applySheetData(result.headerRow, result.dataRows);
      } else {
        setFileError("Unsupported file type."); return;
      }
    } catch {
      setFileError("Failed to read file."); return;
    }
  }

  function confirmSheet() {
    if (!pendingWorkbook || !selectedSheet) return;
    const result = parseSheetData(pendingWorkbook, selectedSheet);
    if (!result) { setFileError(`Sheet "${selectedSheet}" has no data.`); return; }
    setAvailableSheets([]); setPendingWorkbook(null);
    applySheetData(result.headerRow, result.dataRows);
  }

  function buildPhonePreview() {
    const ppIdx = parseInt(selectedPhoneCol);
    const preview: PhoneUpdateRow[] = rawData.map(cols => ({
      studentNumber: detectedSnIdx !== -1 ? (cols[detectedSnIdx] || "").trim() : "",
      firstName: detectedFnIdx !== -1 ? (cols[detectedFnIdx] || "").trim() : "",
      lastName: detectedLnIdx !== -1 ? (cols[detectedLnIdx] || "").trim() : "",
      parentPhone: isNaN(ppIdx) ? "" : (cols[ppIdx] || "").trim(),
      status: "pending" as const,
    })).filter(r => r.studentNumber || r.lastName);
    setPhoneRows(preview);
    setPhoneColConfirmed(true);
  }

  async function importPhones() {
    if (phoneRows.length === 0) return;
    setImporting(true); setProgress(0);

    // Fetch all students — match strictly by accession number only
    const { data: students } = await supabase.from("students").select("id, student_number");
    
    const studentByNumber = new Map<string, string>();
    (students || []).forEach((s: { id: string; student_number: string }) => {
      studentByNumber.set(s.student_number.trim().toLowerCase(), s.id);
    });

    let updated = 0;
    const updatedRows: PhoneUpdateRow[] = [...phoneRows];

    // Only process rows that have a phone number — skip blanks silently
    const rowsWithPhone = phoneRows.filter(r => r.parentPhone && r.studentNumber);

    for (let i = 0; i < phoneRows.length; i++) {
      const row = phoneRows[i];
      const studentId = row.studentNumber ? studentByNumber.get(row.studentNumber.toLowerCase()) : undefined;

      if (!row.studentNumber) {
        updatedRows[i] = { ...row, status: "not_found" as const };
      } else if (!studentId) {
        updatedRows[i] = { ...row, status: "not_found" as const };
      } else if (!row.parentPhone) {
        // No phone in the file — skip silently (don't overwrite existing)
        updatedRows[i] = { ...row, status: "no_phone" as const };
      } else {
        const { error } = await supabase.from("students").update({ parent_phone: row.parentPhone }).eq("id", studentId);
        if (!error) {
          updatedRows[i] = { ...row, status: "matched" as const };
          updated++;
        }
      }
      setProgress(Math.round(((i + 1) / phoneRows.length) * 100));
    }

    setPhoneRows(updatedRows);
    const skipped = rowsWithPhone.length - updated;
    setSummary({ imported: updated, skipped });
    setImporting(false);
    if (updated > 0) onImported();
    toast({ title: `Updated ${updated} parent phone number(s)` });
  }

  // ── Full import ──
  async function importValid() {
    const currentClassMap = new Map(classMapState);

    // Auto-create any classes referenced by valid rows that don't exist yet
    const missingClassNames = new Set<string>();
    rows.forEach(r => {
      if (r.errors.length === 0 && r.className.trim() && !currentClassMap.get(r.className.trim().toLowerCase())) {
        missingClassNames.add(r.className.trim());
      }
    });

    // Ensure "Unassigned" class exists for rows with no class
    const needsUnassigned = rows.some(r => r.errors.length === 0 && !r.className.trim());
    if (needsUnassigned && !currentClassMap.has("unassigned")) {
      missingClassNames.add("Unassigned");
    }

    if (missingClassNames.size > 0) {
      const { data: created, error: createErr } = await supabase.from("classes").insert(Array.from(missingClassNames).map(name => ({ name }))).select("id, name");
      if (createErr) { toast({ title: "Failed to create classes", description: createErr.message, variant: "destructive" }); return; }
      (created || []).forEach((c: ClassOption) => currentClassMap.set(c.name.trim().toLowerCase(), c.id));
      setClassMapState(new Map(currentClassMap));
      toast({ title: `Auto-created ${created?.length || 0} class(es)` });
    }

    const unassignedId = currentClassMap.get("unassigned") || null;

    const valid = rows.filter(r => r.errors.length === 0).map(r => ({
      ...r,
      classId: r.classId || currentClassMap.get(r.className.trim().toLowerCase()) || unassignedId,
    }));
    if (valid.length === 0) { toast({ title: "No valid rows to import", variant: "destructive" }); return; }

    setImporting(true); setProgress(0);
    const batchSize = 50;
    let imported = 0;

    for (let i = 0; i < valid.length; i += batchSize) {
      const batch = valid.slice(i, i + batchSize);
      const toInsert = batch.filter(r => !r.warnings.some(w => w.startsWith("Already exists")));
      const toUpdate = batch.filter(r => r.warnings.some(w => w.startsWith("Already exists")));

      if (toInsert.length > 0) {
        const payload = toInsert.map(r => ({ first_name: r.firstName, last_name: r.lastName, student_number: r.studentNumber, class_id: r.classId!, parent_phone: r.parentPhone || null }));
        const { error } = await supabase.from("students").insert(payload);
        if (error) { toast({ title: "Import error", description: error.message, variant: "destructive" }); break; }
        imported += toInsert.length;
      }

      for (const r of toUpdate) {
        const { error } = await supabase.from("students")
          .update({ first_name: r.firstName, last_name: r.lastName, class_id: r.classId!, parent_phone: r.parentPhone || null })
          .eq("student_number", r.studentNumber);
        if (!error) imported++;
      }

      setProgress(Math.round(((i + batch.length) / valid.length) * 100));
    }

    const skipped = rows.length - valid.length;
    setSummary({ imported, skipped });
    setImporting(false);
    if (imported > 0) onImported();
    toast({ title: `Imported/updated ${imported} student(s), ${skipped} skipped` });
  }

  // ── Assign class mode: parse file and match against DB ──
  async function handleAssignFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setSummary(null); setFileError(null); setAssignRows([]);
    const ext = file.name.split(".").pop()?.toLowerCase();
    let headerRow: string[] = [];
    let dataRows: string[][] = [];
    let detectedClassName = "";
    try {
      if (ext === "xlsx" || ext === "xls") {
        const buf = await file.arrayBuffer();
        const wb = XLSX.read(buf);
        const ws = wb.Sheets[wb.SheetNames[0]];
        detectedClassName = extractClassFromExcelSheet(ws);
        const json = XLSX.utils.sheet_to_json<string[]>(ws, { header: 1, defval: "", raw: false });
        const flattenCell = (v: unknown) => String(v ?? "").replace(/[\r\n]+/g, " ").trim();
        let headerIdx = 0;
        for (let i = 0; i < Math.min(json.length, 20); i++) {
          const r = (json[i] as unknown[]).map(flattenCell);
          const hasAccession = r.map(h => norm(h)).some(h => h.includes("accession") || h.includes("number") || h.includes("emis"));
          const hasName = r.map(h => norm(h)).some(h => h.includes("surname") || h.includes("last") || h.includes("learner"));
          if (hasAccession && hasName) { headerIdx = i; break; }
        }
        headerRow = (json[headerIdx] as unknown[]).map(v => String(v ?? "").replace(/[\r\n]+/g, " ").trim());
        dataRows = (json.slice(headerIdx + 1) as unknown[][]).map(r => r.map(v => String(v ?? "").replace(/[\r\n]+/g, " ").trim()));
      } else if (ext === "csv") {
        const text = await file.text();
        const allRows = parseCSVText(text);
        if (allRows.length < 2) { setFileError("File has no data rows."); return; }
        headerRow = allRows[0]; dataRows = allRows.slice(1);
      } else { setFileError("Unsupported file type."); return; }
    } catch { setFileError("Failed to read file."); return; }

    const fnIdx = matchCol(headerRow, FIRST_NAME_PATTERNS);
    const lnIdx = matchCol(headerRow, LAST_NAME_PATTERNS);
    const snIdx = matchCol(headerRow, STUDENT_NUM_PATTERNS);
    if (snIdx === -1) { setFileError(`Could not find Accession Number column. Found: [${headerRow.join(", ")}]`); return; }

    const [{ data: students }, { data: classData }] = await Promise.all([
      supabase.from("students").select("id, student_number, first_name, last_name"),
      supabase.from("classes").select("id, name"),
    ]);
    const studentMap = new Map<string, { id: string; first_name: string; last_name: string }>();
    (students || []).forEach((s: { id: string; student_number: string; first_name: string; last_name: string }) => {
      studentMap.set(s.student_number.trim().toLowerCase(), s);
    });
    const classMap = new Map<string, string>();
    (classData || []).forEach((c: ClassOption) => classMap.set(c.name.trim().toLowerCase(), c.id));

    setAssignClass(detectedClassName);
    setAssignClassId(detectedClassName ? classMap.get(detectedClassName.trim().toLowerCase()) || null : null);

    const parsed: AssignRow[] = dataRows
      .filter(cols => cols.some(c => c.trim() !== ""))
      .map(cols => {
        const studentNumber = (cols[snIdx] || "").trim();
        const firstName = fnIdx !== -1 ? (cols[fnIdx] || "").trim() : "";
        const lastName = lnIdx !== -1 ? (cols[lnIdx] || "").trim() : "";
        if (!studentNumber) return null;
        const dbStudent = studentMap.get(studentNumber.toLowerCase());
        if (!dbStudent) return { studentNumber, firstName, lastName, detectedClass: detectedClassName, status: "not_found" as const };
        const firstMatch = !firstName || dbStudent.first_name.toLowerCase() === firstName.toLowerCase();
        const lastMatch = !lastName || dbStudent.last_name.toLowerCase() === lastName.toLowerCase();
        if (!firstMatch || !lastMatch) {
          return { studentNumber, firstName, lastName, detectedClass: detectedClassName, status: "name_mismatch" as const, dbFirstName: dbStudent.first_name, dbLastName: dbStudent.last_name, studentId: dbStudent.id };
        }
        return { studentNumber, firstName, lastName, detectedClass: detectedClassName, status: "matched" as const, dbFirstName: dbStudent.first_name, dbLastName: dbStudent.last_name, studentId: dbStudent.id };
      })
      .filter(Boolean) as AssignRow[];
    setAssignRows(parsed);
  }

  async function importAssign() {
    let classId = assignClassId;
    if (assignClass && !classId) {
      const { data: created, error } = await supabase.from("classes").insert({ name: assignClass }).select("id, name").single();
      if (error) { toast({ title: "Failed to create class", description: error.message, variant: "destructive" }); return; }
      classId = created.id; setAssignClassId(classId);
    }
    if (!classId) { toast({ title: "No class selected", variant: "destructive" }); return; }
    const toUpdate = assignRows.filter(r => r.status === "matched" && r.studentId);
    if (toUpdate.length === 0) { toast({ title: "No matched students to assign", variant: "destructive" }); return; }
    setImporting(true); setProgress(0);
    let updated = 0;
    for (let i = 0; i < toUpdate.length; i++) {
      const { error } = await supabase.from("students").update({ class_id: classId! }).eq("id", toUpdate[i].studentId!);
      if (!error) updated++;
      setProgress(Math.round(((i + 1) / toUpdate.length) * 100));
    }
    setImporting(false);
    setSummary({ imported: updated, skipped: toUpdate.length - updated });
    if (updated > 0) onImported();
    toast({ title: `Assigned ${updated} student(s) to ${assignClass}` });
  }

  const validCount = rows.filter(r => r.errors.length === 0).length;
  const errorCount = rows.filter(r => r.errors.length > 0).length;

  return (

    <Dialog open={open} onOpenChange={v => { if (!importing) { onOpenChange(v); if (!v) reset(); } }}>
      <DialogContent className="max-w-3xl max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>Import Students</DialogTitle>
        </DialogHeader>

        <Tabs value={mode} onValueChange={v => { setMode(v as "import" | "phones" | "assign"); reset(); }} className="flex flex-col flex-1 min-h-0">
          <TabsList className="w-full">
            <TabsTrigger value="import" className="flex-1">Import New Students</TabsTrigger>
            <TabsTrigger value="phones" className="flex-1">
              <Phone className="mr-1.5 h-3.5 w-3.5" />
              Update Parent Phones
            </TabsTrigger>
            <TabsTrigger value="assign" className="flex-1">
              <Tags className="mr-1.5 h-3.5 w-3.5" />
              Assign Class
            </TabsTrigger>
          </TabsList>

          {/* ── Tab: Full student import ── */}
          <TabsContent value="import" className="flex flex-col flex-1 min-h-0 mt-3">
            <p className="text-sm text-muted-foreground mb-3">
              Upload a <strong>.csv</strong> or <strong>.xlsx</strong> file. The first row should be column headers
              (e.g. First Name, Last Name, Student Number).
            </p>

            {/* Grade selector — set this first to override any class column in the file */}
            <div className="flex items-center gap-3 mb-4 p-3 rounded-md border bg-muted/30">
              <div className="flex-1">
                <p className="text-sm font-medium mb-1">Upload for a specific grade <span className="text-muted-foreground font-normal">(optional)</span></p>
                <p className="text-xs text-muted-foreground">All rows in the file will be assigned to this grade, ignoring any class column in the file.</p>
              </div>
              <Select value={gradeFilter} onValueChange={v => { setGradeFilter(v === "__none__" ? "" : v); setRows([]); setSummary(null); if (fileRef.current) fileRef.current.value = ""; }}>
                <SelectTrigger className="w-44">
                  <SelectValue placeholder="Any grade (use file)" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">Any grade (use file)</SelectItem>
                  {classes.map(c => <SelectItem key={c.id} value={c.name}>{c.name}</SelectItem>)}
                </SelectContent>
              </Select>
              {gradeFilter && (
                <Badge className="shrink-0">{gradeFilter}</Badge>
              )}
            </div>

            <div className="flex items-center gap-3 mb-4">
              <Button variant="outline" size="sm" onClick={downloadTemplate}>
                <Download className="mr-2 h-4 w-4" /> Download Template
              </Button>
              <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
                <FileUp className="mr-2 h-4 w-4" /> Select File
              </Button>
              <input ref={fileRef} type="file" accept=".csv,.xlsx,.xls" className="hidden" onChange={handleFile} />
            </div>

            {fileError && (
              <div className="flex items-start gap-2 p-3 rounded-md bg-destructive/10 text-destructive text-sm mb-2">
                <XCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{fileError}</span>
              </div>
            )}

            {rows.length > 0 && (
              <>
                <div className="flex flex-wrap items-center gap-3 mb-2 text-sm">
                  <Badge variant="secondary">{rows.length} rows</Badge>
                  <Badge variant="outline" className="border-primary text-primary">{validCount} valid</Badge>
                  {errorCount > 0 && <Badge variant="destructive">{errorCount} errors</Badge>}
                  {selectedRows.size > 0 && (
                    <Badge variant="secondary" className="ml-auto">{selectedRows.size} selected</Badge>
                  )}
                </div>

                {/* Bulk assign toolbar */}
                {selectedRows.size > 0 && (
                  <div className="flex items-center gap-2 mb-2 p-2 rounded-md bg-muted/50 border">
                    <CheckSquare className="h-4 w-4 text-muted-foreground shrink-0" />
                    <span className="text-sm text-muted-foreground">Assign {selectedRows.size} selected to grade:</span>
                    <Input
                      value={bulkClass}
                      onChange={e => setBulkClass(e.target.value)}
                      onKeyDown={e => e.key === "Enter" && applyBulkClass()}
                      placeholder="e.g. 8A"
                      className="h-7 text-sm w-24"
                    />
                    <Button size="sm" onClick={applyBulkClass} disabled={!bulkClass.trim()}>Apply</Button>
                    <Button size="sm" variant="ghost" onClick={() => setSelectedRows(new Set())}>Clear</Button>
                  </div>
                )}

                <div className="flex-1 overflow-auto border rounded-md">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-8 pr-0">
                          <Checkbox
                            checked={rows.length > 0 && selectedRows.size === rows.length}
                            onCheckedChange={toggleAll}
                          />
                        </TableHead>
                        <TableHead className="w-8">#</TableHead>
                        <TableHead>First Name</TableHead>
                        <TableHead>Last Name</TableHead>
                        <TableHead>Accession Number</TableHead>
                        <TableHead>Class</TableHead>
                        <TableHead>Parent Phone</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {rows.map((r, i) => (
                        <TableRow
                          key={i}
                          className={selectedRows.has(i) ? "bg-primary/5" : r.errors.length > 0 ? "bg-destructive/10" : r.warnings.length > 0 ? "bg-muted" : ""}
                          onClick={() => toggleRow(i)}
                          style={{ cursor: "pointer" }}
                        >
                          <TableCell className="pr-0" onClick={e => e.stopPropagation()}>
                            <Checkbox checked={selectedRows.has(i)} onCheckedChange={() => toggleRow(i)} />
                          </TableCell>
                          <TableCell className="text-muted-foreground">{i + 1}</TableCell>
                          <TableCell>{r.firstName}</TableCell>
                          <TableCell>{r.lastName}</TableCell>
                          <TableCell>{r.studentNumber}</TableCell>
                          <TableCell onClick={e => e.stopPropagation()}>
                            <Input value={r.className} onChange={(e) => updateRowClass(i, e.target.value)} className="h-7 text-sm w-24" placeholder="e.g. 8A" />
                            {r.errors.length > 0 && <p className="text-xs text-destructive mt-1">{r.errors.join("; ")}</p>}
                            {r.errors.length === 0 && r.warnings.length > 0 && <p className="text-xs text-muted-foreground mt-1">{r.warnings.join("; ")}</p>}
                          </TableCell>
                          <TableCell className="font-mono text-xs text-muted-foreground">{r.parentPhone || "—"}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                {importing && <Progress value={progress} className="mt-3" />}
                {summary && <p className="text-sm mt-2">✅ {summary.imported} imported, ⚠️ {summary.skipped} skipped</p>}
                {!summary && (
                  <Button onClick={importValid} disabled={importing || validCount === 0} className="mt-3">
                    {importing && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    Import {validCount} Valid Student{validCount !== 1 ? "s" : ""}
                  </Button>
                )}
              </>
            )}
          </TabsContent>

          {/* ── Tab: Update parent phones ── */}
          <TabsContent value="phones" className="flex flex-col flex-1 min-h-0 mt-3">
            <p className="text-sm text-muted-foreground mb-3">
              Upload any spreadsheet (e.g. from Microsoft Access) containing an <strong>accession/EMIS number</strong> and a parent phone column.
              The system will match on student number and update the phone — no other data is changed.
            </p>

            <div className="flex items-center gap-3 mb-4">
              <Button variant="outline" size="sm" onClick={() => phoneFileRef.current?.click()}>
                <FileUp className="mr-2 h-4 w-4" /> Select File
              </Button>
              <input ref={phoneFileRef} type="file" accept=".csv,.xlsx,.xls" className="hidden" onChange={handlePhoneFile} />
            </div>

            {fileError && (
              <div className="flex items-start gap-2 p-3 rounded-md bg-destructive/10 text-destructive text-sm mb-2">
                <XCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{fileError}</span>
              </div>
            )}

            {/* Sheet picker (when multiple sheets and no Learner_info auto-match) */}
            {availableSheets.length > 0 && (
              <div className="space-y-3 mb-4 p-4 border rounded-md bg-muted/30">
                <p className="text-sm font-medium">This file has multiple sheets. Select the one containing parent phone numbers:</p>
                <p className="text-xs text-muted-foreground">💡 Tip: looking for a sheet named <strong>Learner_info</strong></p>
                <Select value={selectedSheet} onValueChange={setSelectedSheet}>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Choose a sheet…" />
                  </SelectTrigger>
                  <SelectContent>
                    {availableSheets.map(s => (
                      <SelectItem key={s} value={s}>{s}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button onClick={confirmSheet} disabled={!selectedSheet}>Use This Sheet</Button>
              </div>
            )}

            {rawHeaders.length > 0 && !phoneColConfirmed && availableSheets.length === 0 && (
              <div className="space-y-3 mb-4 p-4 border rounded-md bg-muted/30">
                <div>
                  <p className="text-sm font-medium mb-1">
                    Accession number column detected: <Badge variant="secondary">{rawHeaders[detectedSnIdx]}</Badge>
                  </p>
                  <p className="text-xs text-muted-foreground">Column index {detectedSnIdx} (0-based)</p>
                </div>
                <div>
                  <p className="text-sm font-medium mb-1.5">Select the column that contains the parent phone number:</p>
                  <Select value={selectedPhoneCol} onValueChange={setSelectedPhoneCol}>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Choose a column…" />
                    </SelectTrigger>
                    <SelectContent>
                      {rawHeaders.map((h, i) => (
                        <SelectItem key={i} value={String(i)}>
                          [{i}] {h || <span className="italic text-muted-foreground">unnamed</span>}
                          {rawData[0] && rawData[0][i] ? ` — e.g. "${rawData[0][i]}"` : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <Button onClick={buildPhonePreview} disabled={!selectedPhoneCol}>
                  Preview Matches
                </Button>
              </div>
            )}

            {phoneColConfirmed && phoneRows.length > 0 && (
              <>
                <div className="flex items-center gap-3 mb-2 text-sm">
                  <Badge variant="secondary">{phoneRows.length} rows</Badge>
                  <Badge variant="outline" className="border-primary text-primary">{phoneRows.filter(r => r.status === "matched").length} updated</Badge>
                  <Badge variant="outline" className="border-destructive text-destructive">{phoneRows.filter(r => r.status === "not_found").length} not matched</Badge>
                </div>
                <div className="flex-1 overflow-auto border rounded-md">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Accession #</TableHead>
                        <TableHead>Name</TableHead>
                        <TableHead>Parent Phone</TableHead>
                        <TableHead>Status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {phoneRows.map((r, i) => (
                        <TableRow key={i} className={r.status === "not_found" ? "bg-destructive/10" : r.status === "matched" ? "bg-primary/10" : ""}>
                          <TableCell className="font-mono text-sm">{r.studentNumber || <span className="italic text-muted-foreground">—</span>}</TableCell>
                          <TableCell className="text-sm">{r.lastName}{r.firstName ? `, ${r.firstName}` : ""}</TableCell>
                          <TableCell className="font-mono text-sm">{r.parentPhone || <span className="italic text-muted-foreground">—</span>}</TableCell>
                          <TableCell>
                            {r.status === "pending" && <Badge variant="secondary">Pending</Badge>}
                            {r.status === "matched" && <Badge variant="default">Updated</Badge>}
                            {r.status === "not_found" && <Badge variant="destructive">Not found</Badge>}
                            {r.status === "no_phone" && <Badge variant="outline">No phone</Badge>}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                {importing && <Progress value={progress} className="mt-3" />}
                {summary && <p className="text-sm mt-2">✅ {summary.imported} phones updated, ⚠️ {summary.skipped} skipped</p>}
                {!summary && (
                  <div className="flex gap-2 mt-3">
                    <Button onClick={importPhones} disabled={importing || phoneRows.filter(r => r.parentPhone).length === 0}>
                      {importing && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                      Update {phoneRows.filter(r => r.parentPhone).length} Phone Number{phoneRows.filter(r => r.parentPhone).length !== 1 ? "s" : ""}
                    </Button>
                    <Button variant="outline" onClick={() => setPhoneColConfirmed(false)}>Change Column</Button>
                  </div>
                )}
              </>
            )}
          </TabsContent>

          {/* ── Tab: Assign Class ── */}
          <TabsContent value="assign" className="flex flex-col flex-1 min-h-0 mt-3">
            <p className="text-sm text-muted-foreground mb-4">
              Upload a class list (e.g. from the school portal). The system will read the class from the file header,
              then match each learner by <strong>Accession Number + Name + Surname</strong> and update their class in the database.
            </p>

            <div className="flex items-center gap-3 mb-4">
              <Button variant="outline" size="sm" onClick={() => assignFileRef.current?.click()}>
                <FileUp className="mr-2 h-4 w-4" /> Select Class List File
              </Button>
              <input ref={assignFileRef} type="file" accept=".csv,.xlsx,.xls" className="hidden" onChange={handleAssignFile} />
              {assignClass && (
                <div className="flex items-center gap-2">
                  <span className="text-sm text-muted-foreground">Detected class:</span>
                  <Badge>{assignClass}</Badge>
                  {!assignClassId && <span className="text-xs text-muted-foreground">(will be created)</span>}
                </div>
              )}
            </div>

            {fileError && (
              <div className="flex items-start gap-2 p-3 rounded-md bg-destructive/10 text-destructive text-sm mb-2">
                <XCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{fileError}</span>
              </div>
            )}

            {assignRows.length > 0 && (
              <>
                <div className="flex flex-wrap items-center gap-2 mb-2 text-sm">
                  <Badge variant="secondary">{assignRows.length} rows</Badge>
                  <Badge variant="outline" className="border-primary text-primary">
                    {assignRows.filter(r => r.status === "matched").length} matched
                  </Badge>
                  {assignRows.filter(r => r.status === "name_mismatch").length > 0 && (
                    <Badge variant="outline" className="border-muted-foreground text-muted-foreground">
                      {assignRows.filter(r => r.status === "name_mismatch").length} name mismatch
                    </Badge>
                  )}
                  {assignRows.filter(r => r.status === "not_found").length > 0 && (
                    <Badge variant="destructive">
                      {assignRows.filter(r => r.status === "not_found").length} not found
                    </Badge>
                  )}
                </div>

                <div className="flex-1 overflow-auto border rounded-md">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Accession #</TableHead>
                        <TableHead>File: Surname</TableHead>
                        <TableHead>File: First Name</TableHead>
                        <TableHead>DB: Name (if different)</TableHead>
                        <TableHead>Status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {assignRows.map((r, i) => (
                        <TableRow key={i} className={
                          r.status === "matched" ? "bg-primary/5" :
                          r.status === "name_mismatch" ? "bg-muted/60" :
                          "bg-destructive/10"
                        }>
                          <TableCell className="font-mono text-sm">{r.studentNumber}</TableCell>
                          <TableCell>{r.lastName}</TableCell>
                          <TableCell>{r.firstName}</TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {r.status === "name_mismatch"
                              ? <span className="text-destructive text-xs">{r.dbLastName}, {r.dbFirstName}</span>
                              : "—"}
                          </TableCell>
                          <TableCell>
                            {r.status === "matched" && <Badge variant="outline" className="border-primary text-primary">✓ Match</Badge>}
                            {r.status === "name_mismatch" && <Badge variant="outline">Name mismatch</Badge>}
                            {r.status === "not_found" && <Badge variant="destructive">Not found</Badge>}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>

                {importing && <Progress value={progress} className="mt-3" />}
                {summary && <p className="text-sm mt-2">✅ {summary.imported} students assigned to {assignClass}</p>}
                {!summary && (
                  <Button
                    onClick={importAssign}
                    disabled={importing || assignRows.filter(r => r.status === "matched").length === 0}
                    className="mt-3"
                  >
                    {importing && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    Assign {assignRows.filter(r => r.status === "matched").length} Student{assignRows.filter(r => r.status === "matched").length !== 1 ? "s" : ""} to {assignClass || "class"}
                  </Button>
                )}
              </>
            )}
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}

