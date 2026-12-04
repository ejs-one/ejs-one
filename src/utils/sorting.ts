/** Numeric-aware sort key for school class names, e.g. "Grade 10B" -> 1002. */
export function classSortKey(name: string): number {
  const m = name.match(/(\d+)\s*([A-Za-z]?)/);
  if (!m) return 99999;
  const grade = parseInt(m[1], 10);
  const letter = (m[2] || "").toUpperCase().charCodeAt(0) || 0;
  return grade * 100 + letter;
}
