import * as XLSX from "xlsx";

export function exportToExcel(data: Record<string, unknown>[], filename: string, pkField = "id") {
  const ws = XLSX.utils.json_to_sheet(data);

  const headers = Object.keys(data[0] || {});
  const pkIdx = headers.indexOf(pkField);

  if (pkIdx >= 0) {
    const cellAddr = XLSX.utils.encode_cell({ r: 0, c: pkIdx });
    if (!ws[cellAddr]) ws[cellAddr] = { v: pkField, t: "s" };
    ws[cellAddr].s = {
      fill: { fgColor: { rgb: "DBEAFE" } },
      font: { bold: true, color: { rgb: "1D4ED8" } },
    };
  }

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Data");
  XLSX.writeFile(wb, `${filename}.xlsx`);
}

export function exportToExcelMultiSheet(
  sheets: { name: string; data: Record<string, unknown>[] }[],
  filename: string,
) {
  const wb = XLSX.utils.book_new();
  for (const { name, data } of sheets) {
    const ws = XLSX.utils.json_to_sheet(data);
    XLSX.utils.book_append_sheet(wb, ws, name);
  }
  XLSX.writeFile(wb, `${filename}.xlsx`);
}

export function exportToCSV(data: Record<string, unknown>[], filename: string) {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(data);
  XLSX.utils.book_append_sheet(wb, ws, "Data");
  XLSX.writeFile(wb, `${filename}.csv`, { bookType: "csv" });
}

// Hint-row values from the import templates — rows containing these should be skipped
const HINT_PATTERN = /^(AUTO|Required|Optional|e\.g\.|Format:|Choose from:|10-digit|YYYY-MM-DD|Whole number|Numeric value|Must match|Copy (id|the)|\(paste)/i;

function isHintRow(row: Record<string, unknown>): boolean {
  const vals = Object.values(row).filter((v) => v !== "" && v != null);
  if (vals.length === 0) return true; // empty row
  return vals.every((v) => HINT_PATTERN.test(String(v)));
}

function isPlaceholderId(id: unknown): boolean {
  const s = String(id ?? "");
  return s === "AUTO" || s.startsWith("(paste") || s === "";
}

export function parseImportFile(file: File): Promise<Record<string, unknown>[]> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target?.result as ArrayBuffer);
        const wb = XLSX.read(data, { type: "array" });
        const ws = wb.Sheets[wb.SheetNames[0]];

        // Detect template format: cell A1 contains the Tyroo title
        const a1 = ws["A1"];
        const isTemplate =
          typeof a1?.v === "string" && a1.v.includes("Tyroo Publisher Tracker");

        // Templates: headers live in row 3 (0-indexed = 2)
        // Exports:   headers live in row 1 (0-indexed = 0)
        const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, {
          range: isTemplate ? 2 : 0,
          defval: "",
        });

        // Remove hint/instruction row (first row when using template) and empty rows
        const cleaned = rows.filter((row, idx) => {
          if (isTemplate && idx === 0) return false; // hint row
          if (isHintRow(row)) return false;
          // Remove sample rows with placeholder IDs (but only if no real data exists)
          if (isTemplate && isPlaceholderId(row.id)) {
            // keep if has meaningful non-id data (user may have kept the id blank intentionally)
            const hasData = Object.entries(row)
              .filter(([k]) => k !== "id")
              .some(([, v]) => v !== "" && v != null);
            return hasData;
          }
          return true;
        });

        resolve(cleaned);
      } catch {
        reject(new Error("Failed to parse file"));
      }
    };
    reader.onerror = () => reject(new Error("Failed to read file"));
    reader.readAsArrayBuffer(file);
  });
}
