"use client";

import { useRef, useState } from "react";
import { parseImportFile } from "@/lib/export";

function isRealId(v: unknown): boolean {
  const s = String(v ?? "").trim();
  return s !== "" && s !== "AUTO" && !s.startsWith("(paste");
}

export interface ImportResult { updated: number; created: number; skipped: number; errors?: string[]; }

interface ColDef { key: string; label: string; required?: boolean; }

const ENTITY_COLUMNS: Record<string, ColDef[]> = {
  publishers: [
    { key: "id", label: "ID" },
    { key: "companyName", label: "Company Name", required: true },
    { key: "publisherContactName", label: "Publisher Contact Name" },
    { key: "emailId", label: "Email ID" },
    { key: "phoneNumber", label: "Phone Number" },
    { key: "trackierName", label: "Trackier Name" },
    { key: "trackierId", label: "Trackier ID" },
    { key: "publisherNomenclature", label: "Nomenclature" },
  ],
  campaigns: [
    { key: "id", label: "ID" },
    { key: "campaign", label: "Campaign", required: true },
    { key: "companyAdvertiserName", label: "Advertiser", required: true },
    { key: "clientContactName", label: "Client Contact Name" },
    { key: "agencyDirect", label: "Agency/Direct" },
    { key: "emailId", label: "Email" },
    { key: "phoneNumber", label: "Phone" },
    { key: "trackierName", label: "Trackier Name" },
    { key: "trackierId", label: "Trackier ID" },
    { key: "reporting", label: "Reporting" },
    { key: "reportingFrequency", label: "Frequency" },
    { key: "billingCycle", label: "Billing Cycle" },
    { key: "nomenclature", label: "Nomenclature" },
  ],
  briefs: [
    { key: "id", label: "ID" },
    { key: "client", label: "Client", required: true },
    { key: "salesPOC", label: "Sales POC" },
    { key: "campaign", label: "Campaign", required: true },
    { key: "agency", label: "Agency" },
    { key: "briefDate", label: "Brief Date" },
    { key: "emailSubject", label: "Email Subject" },
    { key: "model", label: "Model" },
    { key: "kpi", label: "KPI" },
    { key: "monthlyBudget", label: "Monthly Budget" },
    { key: "duration", label: "Duration" },
    { key: "channels", label: "Channels" },
    { key: "targeting", label: "Targeting" },
    { key: "clientBrief", label: "Client Brief" },
    { key: "publisherBrief", label: "Publisher Brief" },
    { key: "publisherBriefSent", label: "Publisher Brief Sent" },
    { key: "feasibilityCheck", label: "Feasibility" },
    { key: "briefRevertDate", label: "Brief Revert Date" },
    { key: "planSharedDate", label: "Plan Shared Date" },
    { key: "commentsPubTeam", label: "Comments (Pub Team)" },
    { key: "campaignStartedDate", label: "Campaign Started Date" },
    { key: "commentsSalesTeam", label: "Comments (Sales Team)" },
    { key: "briefStatus", label: "Brief Status" },
    { key: "trackierIdIfLive", label: "Trackier ID (If Live)" },
    { key: "trackerId", label: "Tracker ID" },
  ],
  "mom-report": [
    { key: "id", label: "ID" },
    { key: "campaign", label: "Campaign", required: true },
    { key: "publisher", label: "Publisher", required: true },
    { key: "model", label: "Model" },
    { key: "budget", label: "Budget" },
    { key: "units", label: "Units" },
    { key: "rpa", label: "RPA" },
    { key: "cpa", label: "CPA" },
    { key: "cost", label: "Cost" },
    { key: "margin", label: "Margin" },
    { key: "marginPct", label: "Margin%" },
    { key: "ioStatus", label: "IO Status" },
    { key: "poStatus", label: "PO Status" },
    { key: "remarks", label: "Remarks" },
  ],
  "publisher-outreach": [
    { key: "id", label: "ID" },
    { key: "companyName", label: "Company Name", required: true },
    { key: "contactName", label: "Contact" },
    { key: "emailId", label: "Email" },
    { key: "phoneNumber", label: "Phone" },
    { key: "website", label: "Website" },
    { key: "vertical", label: "Vertical" },
    { key: "trafficType", label: "Traffic Type" },
    { key: "stage", label: "Stage" },
    { key: "priority", label: "Priority" },
    { key: "notes", label: "Notes" },
    { key: "followUpDate", label: "Follow-up Date" },
    { key: "lastContact", label: "Last Contact" },
  ],
};

function normalize(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function buildAutoMap(fileCols: string[], tableCols: ColDef[]): Record<string, string> {
  const used = new Set<string>();
  const result: Record<string, string> = {};
  for (const fc of fileCols) {
    const fcNorm = normalize(fc);
    const match = tableCols.find(
      (tc) => !used.has(tc.key) && (normalize(tc.key) === fcNorm || normalize(tc.label) === fcNorm)
    );
    result[fc] = match?.key ?? "";
    if (match) used.add(match.key);
  }
  return result;
}

interface Props {
  onImport: (rows: Record<string, unknown>[], mode: "update" | "create") => Promise<ImportResult | void>;
  onExportExcel: () => void;
  onExportCSV: () => void;
  templateEntity?: string;
  importing?: boolean;
}

export default function ImportExportBar({
  onImport,
  onExportExcel,
  onExportCSV,
  templateEntity,
  importing,
}: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [chosenMode, setChosenMode] = useState<"update" | "create" | null>(null);
  const [parsing, setParsing] = useState(false);
  const [rawRows, setRawRows] = useState<Record<string, unknown>[]>([]);
  const [rowSelected, setRowSelected] = useState<boolean[]>([]);
  const [colMap, setColMap] = useState<Record<string, string>>({});
  const [confirming, setConfirming] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const [preflight, setPreflight] = useState<{ rowIndex: number; reason: string; blocking: boolean }[] | null>(null);

  const tableCols = ENTITY_COLUMNS[templateEntity ?? ""] ?? [];
  const fileCols = rawRows.length > 0 ? Object.keys(rawRows[0]) : [];

  function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) setPendingFile(file);
    e.target.value = "";
  }

  async function handleModeSelect(mode: "update" | "create") {
    if (!pendingFile) return;
    setParsing(true);
    setChosenMode(mode);
    setPendingFile(null);
    try {
      const rows = await parseImportFile(pendingFile);
      const fCols = rows.length > 0 ? Object.keys(rows[0]) : [];
      setRawRows(rows);
      setRowSelected(rows.map(() => true));
      setColMap(buildAutoMap(fCols, tableCols));
    } catch { /* ignore parse error */ }
    setParsing(false);
  }

  function setMapping(fc: string, tableKey: string) {
    setColMap((prev) => {
      const next = { ...prev };
      // Clear any other file column already mapped to this tableKey to prevent duplicates
      if (tableKey !== "") {
        for (const otherFc of Object.keys(next)) {
          if (otherFc !== fc && next[otherFc] === tableKey) {
            next[otherFc] = "";
          }
        }
      }
      next[fc] = tableKey;
      return next;
    });
  }

  function getAvailableOptions(currentFc: string): ColDef[] {
    const usedKeys = new Set(
      Object.entries(colMap)
        .filter(([fc, tk]) => fc !== currentFc && tk !== "")
        .map(([, tk]) => tk)
    );
    return tableCols.filter((tc) => !usedKeys.has(tc.key));
  }

  function getRowType(raw: Record<string, unknown>): "update" | "create" {
    if (chosenMode === "create") return "create";
    const idFileCol = Object.entries(colMap).find(([, v]) => v === "id")?.[0];
    return isRealId(idFileCol ? raw[idFileCol] : undefined) ? "update" : "create";
  }

  function toggleRow(i: number) {
    setRowSelected((prev) => prev.map((v, idx) => (idx === i ? !v : v)));
  }

  function toggleAll(checked: boolean) {
    setRowSelected(rawRows.map(() => checked));
  }

  function cancelPreview() {
    setRawRows([]);
    setRowSelected([]);
    setColMap({});
    setChosenMode(null);
    setResult(null);
    setImportErrors([]);
    setPreflight(null);
  }

  function validateRows(): { rowIndex: number; reason: string; blocking: boolean }[] {
    const issues: { rowIndex: number; reason: string; blocking: boolean }[] = [];
    const requiredCols = tableCols.filter((tc) => tc.required);
    const idFileCol = Object.entries(colMap).find(([, v]) => v === "id")?.[0];

    // Global: update mode with no ID column mapped at all
    if (chosenMode === "update" && !idFileCol) {
      issues.push({ rowIndex: -1, reason: "\"ID\" column is not mapped — all rows will be inserted as new records instead of updated", blocking: false });
    }

    rawRows.forEach((raw, i) => {
      if (!rowSelected[i]) return;

      // Check required fields have a mapping and a non-empty value
      for (const reqCol of requiredCols) {
        const fileCol = Object.entries(colMap).find(([, v]) => v === reqCol.key)?.[0];
        if (!fileCol) {
          issues.push({ rowIndex: i, reason: `Row ${i + 1}: required field "${reqCol.label}" is not mapped to any column`, blocking: true });
        } else {
          const val = String(raw[fileCol] ?? "").trim();
          if (!val) {
            issues.push({ rowIndex: i, reason: `Row ${i + 1}: "${reqCol.label}" is empty`, blocking: true });
          }
        }
      }

      // Per-row ID warning in update mode
      if (chosenMode === "update" && idFileCol) {
        const idVal = String(raw[idFileCol] ?? "").trim();
        if (!isRealId(idVal)) {
          issues.push({ rowIndex: i, reason: `Row ${i + 1}: no valid ID — will be inserted as new`, blocking: false });
        }
      }
    });

    return issues;
  }

  async function doImport(blockedIndices: Set<number>) {
    setConfirming(true);
    try {
      const selected = rawRows
        .filter((_, i) => rowSelected[i] && !blockedIndices.has(i))
        .map((raw) => {
          const mapped: Record<string, unknown> = {};
          for (const [fc, tk] of Object.entries(colMap)) {
            if (tk) mapped[tk] = raw[fc];
          }
          return mapped;
        })
        .filter((m) => Object.keys(m).length > 0);

      const res = await onImport(selected, chosenMode!);
      cancelPreview();
      if (res) {
        const parts: string[] = [];
        if (res.updated) parts.push(`${res.updated} updated`);
        if (res.created) parts.push(`${res.created} created`);
        if (res.skipped) parts.push(`${res.skipped} skipped`);
        setResult(parts.length ? parts.join(", ") : "No changes made");
        setImportErrors(res.errors ?? []);
        setTimeout(() => { setResult(null); setImportErrors([]); }, 12000);
      }
    } finally {
      setConfirming(false);
    }
  }

  function handleConfirm() {
    if (!rawRows.length || !chosenMode || confirming) return;
    const issues = validateRows();
    if (issues.length > 0) {
      setPreflight(issues);
    } else {
      doImport(new Set());
    }
  }

  function handlePreflightProceed() {
    if (!preflight) return;
    const blockedIndices = new Set(
      preflight.filter((p) => p.blocking && p.rowIndex >= 0).map((p) => p.rowIndex)
    );
    setPreflight(null);
    doImport(blockedIndices);
  }

  function downloadTemplate() {
    if (!templateEntity) return;
    const a = document.createElement("a");
    a.href = `/api/templates/${templateEntity}`;
    a.download = `${templateEntity}_import_template.xlsx`;
    a.click();
  }

  // Derived counts
  const totalSelected = rowSelected.filter(Boolean).length;
  const allSelected = rawRows.length > 0 && rowSelected.every(Boolean);
  const updateCount = rawRows.filter((r, i) => rowSelected[i] && getRowType(r) === "update").length;
  const createCount = rawRows.filter((r, i) => rowSelected[i] && getRowType(r) === "create").length;
  const mappedCount = Object.values(colMap).filter(Boolean).length;

  // Preflight summary
  const blockingCount = (preflight ?? []).filter((p) => p.blocking && p.rowIndex >= 0).length;
  const warningCount = (preflight ?? []).filter((p) => !p.blocking || p.rowIndex < 0).length;
  const validRowCount = totalSelected - blockingCount;

  const showPreview = rawRows.length > 0;

  return (
    <>
      {/* Toolbar buttons */}
      <div className="flex items-center gap-2 flex-wrap">
        {templateEntity && (
          <button
            onClick={downloadTemplate}
            className="btn btn-sm bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 flex items-center gap-1.5"
            title="Download import template"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M9 12h6m-3-3v6m-7 4h14a2 2 0 002-2V7l-5-5H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
            </svg>
            Import Template
          </button>
        )}
        <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={handleFile} />
        <button
          onClick={() => fileRef.current?.click()}
          disabled={importing || confirming}
          className="btn-secondary btn-sm flex items-center gap-1.5"
        >
          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
              d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
          </svg>
          Import CSV/Excel
        </button>

        {result && (
          <span className={`text-sm border rounded-md px-3 py-1.5 flex items-center gap-1.5 ${importErrors.length > 0 ? "text-amber-700 bg-amber-50 border-amber-200" : "text-green-700 bg-green-50 border-green-200"}`}>
            <svg className="w-3.5 h-3.5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
            Import complete: {result}
            {importErrors.length > 0 && (
              <span className="ml-1 text-amber-600 font-medium">
                — {importErrors.length} row{importErrors.length !== 1 ? "s" : ""} skipped
              </span>
            )}
          </span>
        )}
        {importErrors.length > 0 && (
          <div className="w-full mt-1 text-xs text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2 max-h-24 overflow-y-auto space-y-0.5">
            {importErrors.slice(0, 10).map((e, i) => <div key={i}>• {e}</div>)}
            {importErrors.length > 10 && <div className="text-red-400">…and {importErrors.length - 10} more</div>}
          </div>
        )}

        <button onClick={onExportExcel} className="btn-secondary btn-sm flex items-center gap-1.5">
          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
              d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
          </svg>
          Export Excel
        </button>
        <button onClick={onExportCSV} className="btn-secondary btn-sm flex items-center gap-1.5">
          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
              d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
          </svg>
          Export CSV
        </button>
      </div>

      {/* Mode choice modal */}
      {pendingFile && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl shadow-xl p-6 w-full max-w-md mx-4">
            <h3 className="text-base font-semibold text-slate-800 mb-1">Import file</h3>
            <p className="text-sm text-slate-500 mb-5 truncate">{pendingFile.name}</p>
            <div className="grid grid-cols-2 gap-3 mb-5">
              <button
                onClick={() => handleModeSelect("update")}
                className="flex flex-col gap-1.5 text-left p-4 rounded-lg border-2 border-slate-200 hover:border-blue-400 hover:bg-blue-50 transition-colors"
              >
                <div className="flex items-center gap-2">
                  <svg className="w-4 h-4 text-blue-600 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                  </svg>
                  <span className="text-sm font-semibold text-slate-800">Update existing</span>
                </div>
                <p className="text-xs text-slate-500 leading-snug">Rows with IDs are updated. Rows without IDs are added as new.</p>
              </button>
              <button
                onClick={() => handleModeSelect("create")}
                className="flex flex-col gap-1.5 text-left p-4 rounded-lg border-2 border-slate-200 hover:border-green-400 hover:bg-green-50 transition-colors"
              >
                <div className="flex items-center gap-2">
                  <svg className="w-4 h-4 text-green-600 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                  </svg>
                  <span className="text-sm font-semibold text-slate-800">Add as new</span>
                </div>
                <p className="text-xs text-slate-500 leading-snug">All rows are added as new records. IDs are ignored.</p>
              </button>
            </div>
            <div className="flex justify-end">
              <button onClick={() => setPendingFile(null)} className="text-sm text-slate-500 hover:text-slate-700 px-3 py-1.5">Cancel</button>
            </div>
          </div>
        </div>
      )}

      {/* Parsing loader */}
      {parsing && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl shadow-xl p-8 flex items-center gap-3">
            <svg className="w-5 h-5 text-blue-600 animate-spin" fill="none" viewBox="0 0 24 24">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
            </svg>
            <span className="text-sm text-slate-600">Parsing file…</span>
          </div>
        </div>
      )}

      {/* Preview + mapping modal */}
      {showPreview && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-7xl max-h-[92vh] flex flex-col">

            {/* Header */}
            <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between flex-shrink-0">
              <div>
                <h3 className="text-base font-semibold text-slate-800">Map columns &amp; preview</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Select which table field each file column maps to. Columns left as
                  <span className="mx-1 font-medium text-slate-400">Skip</span>
                  won&apos;t be uploaded.
                </p>
              </div>
              <button onClick={cancelPreview} className="text-slate-400 hover:text-slate-600 flex-shrink-0 ml-4">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Table */}
            <div className="flex-1 overflow-auto">
              <table className="text-xs w-full border-separate border-spacing-0">
                {/* Column mapping row (sticky) */}
                <thead className="sticky top-0 z-10">
                  <tr className="bg-slate-800 text-white">
                    {/* Select-all */}
                    <th className="w-24 px-3 py-2.5 border-b border-slate-700 text-left font-medium whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={allSelected}
                          onChange={(e) => toggleAll(e.target.checked)}
                          className="w-3.5 h-3.5 rounded"
                        />
                        <span className="text-slate-300 text-xs">
                          {totalSelected}/{rawRows.length}
                        </span>
                      </div>
                    </th>

                    {/* One column per file column */}
                    {fileCols.map((fc) => {
                      const mapped = !!colMap[fc];
                      return (
                        <th key={fc} className="px-2 py-2 border-b border-slate-700 min-w-[150px]">
                          <div className="space-y-1">
                            <p className="text-slate-400 text-xs truncate max-w-[140px]" title={fc}>{fc}</p>
                            <select
                              value={colMap[fc] ?? ""}
                              onChange={(e) => setMapping(fc, e.target.value)}
                              className={`w-full text-xs rounded px-1.5 py-0.5 border focus:outline-none focus:ring-1 focus:ring-blue-400 ${
                                mapped
                                  ? "border-blue-400 bg-blue-900 text-blue-100"
                                  : "border-slate-600 bg-slate-700 text-slate-400"
                              }`}
                            >
                              <option value="">— Skip —</option>
                              {getAvailableOptions(fc).map((tc) => (
                                <option key={tc.key} value={tc.key}>{tc.label}</option>
                              ))}
                            </select>
                          </div>
                        </th>
                      );
                    })}
                  </tr>
                </thead>

                {/* Data rows */}
                <tbody>
                  {rawRows.map((raw, i) => {
                    const rowType = getRowType(raw);
                    const isSelected = rowSelected[i];
                    return (
                      <tr
                        key={i}
                        className={`cursor-pointer border-b border-slate-100 transition-colors ${
                          isSelected
                            ? rowType === "update" ? "bg-blue-50 hover:bg-blue-100/60" : "bg-green-50 hover:bg-green-100/60"
                            : "bg-white opacity-40 hover:opacity-70"
                        }`}
                        onClick={() => toggleRow(i)}
                      >
                        {/* Checkbox + type badge */}
                        <td className="px-3 py-2 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => toggleRow(i)}
                              onClick={(e) => e.stopPropagation()}
                              className="w-3.5 h-3.5 rounded flex-shrink-0"
                            />
                            <span className={`text-xs font-medium px-1.5 py-0.5 rounded-full whitespace-nowrap ${
                              rowType === "update"
                                ? "bg-blue-100 text-blue-700"
                                : "bg-green-100 text-green-700"
                            }`}>
                              {rowType === "update" ? "↑ Update" : "+ New"}
                            </span>
                          </div>
                        </td>

                        {/* Data cells */}
                        {fileCols.map((fc) => {
                          const isMapped = !!colMap[fc];
                          const val = String(raw[fc] ?? "");
                          return (
                            <td
                              key={fc}
                              className={`px-3 py-2 max-w-[180px] truncate ${
                                isMapped ? "text-slate-700" : "text-slate-300 bg-slate-50/80"
                              }`}
                              title={val}
                            >
                              {val || <span className="text-slate-300">—</span>}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Footer */}
            <div className="px-5 py-3.5 border-t border-slate-200 flex items-center justify-between flex-shrink-0 bg-slate-50 rounded-b-xl">
              <div className="flex items-center gap-4 text-xs text-slate-500">
                <span>
                  <span className="font-semibold text-slate-700">{totalSelected}</span> rows selected
                </span>
                {totalSelected > 0 && (
                  <>
                    {updateCount > 0 && (
                      <span className="flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-blue-400 inline-block" />
                        {updateCount} to update
                      </span>
                    )}
                    {createCount > 0 && (
                      <span className="flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-green-400 inline-block" />
                        {createCount} to add
                      </span>
                    )}
                  </>
                )}
                <span className="text-slate-400">
                  {mappedCount} of {fileCols.length} column{fileCols.length !== 1 ? "s" : ""} mapped
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button onClick={cancelPreview} className="btn-secondary btn-sm">Cancel</button>
                <button
                  onClick={handleConfirm}
                  disabled={confirming || totalSelected === 0 || mappedCount === 0}
                  className="btn-primary btn-sm flex items-center gap-1.5"
                >
                  {confirming ? (
                    <>
                      <svg className="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                      </svg>
                      Importing…
                    </>
                  ) : `Confirm Import (${totalSelected})`}
                </button>
              </div>
            </div>

          </div>
        </div>
      )}

      {/* Preflight issues overlay */}
      {preflight && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[60] p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg">
            <div className="px-5 py-4 border-b border-slate-200">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-full bg-amber-100 flex items-center justify-center flex-shrink-0">
                  <svg className="w-4.5 h-4.5 text-amber-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
                  </svg>
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-slate-800">Issues found before importing</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {blockingCount > 0 && `${blockingCount} row${blockingCount !== 1 ? "s" : ""} will be skipped`}
                    {blockingCount > 0 && warningCount > 0 && " · "}
                    {warningCount > 0 && `${warningCount} warning${warningCount !== 1 ? "s" : ""}`}
                  </p>
                </div>
              </div>
            </div>

            <div className="px-5 py-3 max-h-64 overflow-y-auto space-y-1.5">
              {preflight.map((issue, idx) => (
                <div key={idx} className={`flex items-start gap-2 text-xs rounded-md px-2.5 py-2 ${issue.blocking ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-700"}`}>
                  <span className="mt-0.5 flex-shrink-0">
                    {issue.blocking ? "✗" : "⚠"}
                  </span>
                  <span>{issue.reason}</span>
                </div>
              ))}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 rounded-b-xl">
              {blockingCount > 0 && validRowCount > 0 && (
                <p className="text-xs text-slate-500 mb-3">
                  <span className="font-semibold text-slate-700">{validRowCount} valid row{validRowCount !== 1 ? "s" : ""}</span> will be imported. The {blockingCount} row{blockingCount !== 1 ? "s" : ""} with errors will be skipped.
                </p>
              )}
              {blockingCount > 0 && validRowCount === 0 && (
                <p className="text-xs text-red-600 mb-3 font-medium">All selected rows have errors — nothing will be imported. Go back and fix the issues.</p>
              )}
              {blockingCount === 0 && (
                <p className="text-xs text-slate-500 mb-3">
                  All <span className="font-semibold text-slate-700">{totalSelected} row{totalSelected !== 1 ? "s" : ""}</span> will be imported. Review the warnings above, then proceed or go back.
                </p>
              )}
              <div className="flex items-center justify-end gap-2">
                <button onClick={() => setPreflight(null)} className="btn-secondary btn-sm">
                  Go back to fix
                </button>
                {(blockingCount === 0 || validRowCount > 0) && (
                  <button
                    onClick={handlePreflightProceed}
                    disabled={confirming}
                    className="btn-primary btn-sm flex items-center gap-1.5"
                  >
                    {confirming ? (
                      <>
                        <svg className="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                        </svg>
                        Importing…
                      </>
                    ) : blockingCount > 0
                      ? `Proceed with ${validRowCount} valid row${validRowCount !== 1 ? "s" : ""}`
                      : `Proceed (${totalSelected} row${totalSelected !== 1 ? "s" : ""})`
                    }
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
