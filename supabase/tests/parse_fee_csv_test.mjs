// Verify the SA-SAMS parser against the real export. Run from the repo root:
//   node supabase/tests/parse_fee_csv_test.mjs
import { readFileSync } from "node:fs";
import * as XLSX from "xlsx";

function cleanAmount(raw) {
  if (!raw) return null;
  let s = raw.replace(/\s+/g, "");
  let neg = false;
  if (s.startsWith("(") && s.endsWith(")")) { neg = true; s = s.slice(1, -1); }
  const n = parseFloat(s);
  if (Number.isNaN(n)) return null;
  return neg ? -n : n;
}
function gradeNumber(label) {
  const m = label.match(/(\d+)/);
  return m ? String(parseInt(m[1], 10)) : "";
}

function parseSaSamsCsv(data, fileName) {
  const wb = XLSX.read(data, { type: "buffer" });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const grid = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "" });
  const rows = [];
  let grade = "", className = "", educator = "", inData = false;
  for (const raw of grid) {
    const r = raw.map((c) => String(c ?? "").trim());
    const first = r[0] ?? "";
    const gMatch = first.match(/^Grade:\s*(.+)/i);
    if (gMatch) { grade = gradeNumber(gMatch[1]); inData = false; continue; }
    const cMatch = first.match(/^Class:\s*([^,]+)/i);
    if (cMatch) {
      className = cMatch[1].trim();
      const edCell = r.find((c) => /^Educator:/i.test(c)) ?? "";
      educator = edCell.replace(/^Educator:\s*/i, "").trim();
      inData = false; continue;
    }
    if (/^Surname/i.test(first) && r.some((c) => /Account\s*No/i.test(c))) { inData = true; continue; }
    if (!inData) continue;
    if (/^Sub\s*Total/i.test(first) || /^\*/.test(first) || /^Total Amount Owing/i.test(first)) { inData = false; continue; }
    if (r.every((c) => c === "")) continue;
    const surname = r[0] ?? "", firstName = r[2] ?? "", accountNo = r[5] ?? "";
    const owing = cleanAmount(r[7] ?? ""), paid = cleanAmount(r[8] ?? "");
    if (!accountNo && !surname) continue;
    const warnings = [];
    if (!accountNo) warnings.push("No account number");
    if (!surname) warnings.push("No surname");
    if (!firstName) warnings.push("No first name");
    if (owing === null) warnings.push("Invalid owing amount");
    if (paid === null) warnings.push("Invalid paid amount");
    rows.push({ account_no: accountNo, surname, first_name: firstName, grade, class_name: className, educator, total_owing: owing ?? 0, total_paid: paid ?? 0, warnings });
  }
  return rows;
}

const file = process.argv[2];
// SA-SAMS exports are Excel files. Read as binary so .xlsx/.xls (and .csv) parse.
const buf = readFileSync(file);
const rows = parseSaSamsCsv(buf, file);

const byClass = new Map();
for (const r of rows) {
  const k = r.class_name || "(no class)";
  const s = byClass.get(k) ?? { class_name: k, educator: r.educator, learners: 0, owing: 0, paid: 0 };
  s.learners++; s.owing += r.total_owing; s.paid += r.total_paid;
  byClass.set(k, s);
}

console.log(`Parsed ${rows.length} learner rows\n`);
console.log("Class | Educator | Learners | Owing | Paid | Balance");
for (const s of byClass.values()) {
  console.log(`${s.class_name} | ${s.educator || "-"} | ${s.learners} | ${s.owing.toFixed(2)} | ${s.paid.toFixed(2)} | ${(s.owing - s.paid).toFixed(2)}`);
}
const totOwing = rows.reduce((a, r) => a + r.total_owing, 0);
const totPaid = rows.reduce((a, r) => a + r.total_paid, 0);
console.log(`\nTOTAL | | ${rows.length} | ${totOwing.toFixed(2)} | ${totPaid.toFixed(2)} | ${(totOwing - totPaid).toFixed(2)}`);

const withWarnings = rows.filter((r) => r.warnings.length > 0);
console.log(`\nRows with warnings: ${withWarnings.length}`);
for (const r of withWarnings.slice(0, 10)) {
  console.log(`  ${r.surname} ${r.first_name} (acct ${r.account_no}): ${r.warnings.join(", ")}`);
}

// Cross-check: balance in the file vs computed (owing - paid)
console.log("\nSample rows (surname, acct, owing, paid, computed balance):");
for (const r of rows.slice(0, 5)) {
  console.log(`  ${r.surname}, ${r.account_no}, ${r.total_owing}, ${r.total_paid}, ${(r.total_owing - r.total_paid).toFixed(2)}`);
}
