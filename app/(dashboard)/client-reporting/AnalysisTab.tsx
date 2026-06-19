"use client";

import { useState, useRef, useCallback } from "react";
import * as XLSX from "xlsx";

// ─── Types ────────────────────────────────────────────────────────────────────

interface ParsedSheet {
  name: string;
  columns: string[];
  rows: (string | number | null)[][];
  totalRows: number;
  rawRows?: (string | number | null)[][];
}

interface KeyMetric { label: string; value: string; trend: "up" | "down" | "neutral"; note: string; }
interface TodoItem { priority: "high" | "medium" | "low"; action: string; }
interface ChartSpec {
  type: "bar" | "line" | "pie";
  title: string;
  sheet: string;
  x_key: string;
  y_key: string;
  description: string;
  is_monetary?: boolean;
}

interface PerformanceRow {
  metric: string;
  current: number;
  achievable: number;
  unit: "count" | "currency" | "pct";
}

interface Analysis {
  executive_summary: string;
  key_metrics: KeyMetric[];
  performance_comparison?: PerformanceRow[];
  key_findings: string[];
  performance_insights: string[];
  publisher_analysis?: string[];
  brand_performance?: string[];
  revenue_potential?: string[];
  improvement_plans?: string[];
  opportunities: string[];
  risks: string[];
  recommendations: string[];
  todos: TodoItem[];
  charts: ChartSpec[];
}

type Stage = "upload" | "selecting" | "analyzing" | "results";

interface SheetConfig {
  headerRow: number;
  rowStart: number;
  rowEnd: number;
  cols: string[];
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function findColIdx(columns: string[], key: string): number {
  const k = key.toLowerCase().trim();
  let idx = columns.findIndex(c => c.toLowerCase().trim() === k);
  if (idx !== -1) return idx;
  idx = columns.findIndex(c => c.toLowerCase().includes(k) || k.includes(c.toLowerCase().trim()));
  return idx;
}

function toNum(v: string | number | null): number {
  if (typeof v === "number") return v;
  return parseFloat(String(v ?? "").replace(/[^0-9.-]/g, "")) || 0;
}

function fmtNum(v: number, currency = false): string {
  const p = currency ? "₹" : "";
  const sign = v < 0 ? "-" : "";
  return `${sign}${p}${Math.round(Math.abs(v)).toLocaleString("en-IN")}`;
}

function fmtPct(v: number): string {
  return `${v % 1 === 0 ? v : v.toFixed(1)}%`;
}

function fmtVal(v: number, unit: "count" | "currency" | "pct"): string {
  if (unit === "currency") return fmtNum(v, true);
  if (unit === "pct") return fmtPct(v);
  return Math.round(v).toLocaleString("en-IN");
}

function getChartData(sheets: ParsedSheet[], spec: ChartSpec, topN = 12): { label: string; value: number }[] {
  const sheet = sheets.find(s => s.name === spec.sheet) ?? sheets[0];
  if (!sheet) return [];
  const xIdx = findColIdx(sheet.columns, spec.x_key);
  const yIdx = findColIdx(sheet.columns, spec.y_key);
  if (xIdx === -1 || yIdx === -1) return [];
  return sheet.rows
    .slice(0, 200)
    .map(row => ({ label: String(row[xIdx] ?? "").slice(0, 25), value: toNum(row[yIdx]) }))
    .filter(d => d.label && d.value !== 0)
    .sort((a, b) => b.value - a.value)
    .slice(0, topN);
}

// ─── Chart Components ─────────────────────────────────────────────────────────

const CHART_COLORS = ["#4f46e5","#0891b2","#16a34a","#d97706","#dc2626","#7c3aed","#0d9488","#ea580c"];

function BarChart({ data, title, description, currency = false }: { data: { label: string; value: number }[]; title: string; description?: string; currency?: boolean }) {
  if (!data.length) return <p className="text-xs text-gray-400">No matching data for this chart</p>;
  const max = Math.max(...data.map(d => d.value), 1);
  return (
    <div>
      <p className="text-xs font-bold text-gray-700 mb-0.5">{title}</p>
      {description && <p className="text-xs text-gray-400 mb-3">{description}</p>}
      <div className="space-y-2">
        {data.map((d, i) => (
          <div key={i}>
            <div className="flex justify-between text-xs text-gray-600 mb-0.5">
              <span className="truncate max-w-[55%]">{d.label}</span>
              <span className="font-medium">{fmtNum(d.value, currency)}</span>
            </div>
            <div className="h-2.5 bg-gray-100 rounded-full overflow-hidden">
              <div className="h-full rounded-full transition-all"
                style={{ width: `${Math.max((d.value / max) * 100, 2)}%`, background: CHART_COLORS[i % CHART_COLORS.length] }} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function LineChart({ data, title, description, currency = false }: { data: { label: string; value: number }[]; title: string; description?: string; currency?: boolean }) {
  if (data.length < 2) return <p className="text-xs text-gray-400">Need at least 2 data points</p>;
  const W = 320, H = 100, PAD = { t: 10, r: 10, b: 24, l: 36 };
  const cW = W - PAD.l - PAD.r, cH = H - PAD.t - PAD.b;
  const vals = data.map(d => d.value);
  const min = Math.min(...vals), max = Math.max(...vals);
  const range = max - min || 1;
  const x = (i: number) => PAD.l + (i / (data.length - 1)) * cW;
  const y = (v: number) => PAD.t + cH - ((v - min) / range) * cH;
  const points = data.map((d, i) => `${x(i)},${y(d.value)}`).join(" ");
  const area = `M${x(0)},${H - PAD.b} ${data.map((d, i) => `L${x(i)},${y(d.value)}`).join(" ")} L${x(data.length - 1)},${H - PAD.b} Z`;
  return (
    <div>
      <p className="text-xs font-bold text-gray-700 mb-0.5">{title}</p>
      {description && <p className="text-xs text-gray-400 mb-2">{description}</p>}
      <svg width="100%" viewBox={`0 0 ${W} ${H}`} className="block overflow-visible">
        <defs>
          <linearGradient id={`lg-${title.slice(0,4)}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#4f46e5" stopOpacity="0.25" />
            <stop offset="100%" stopColor="#4f46e5" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0, 0.5, 1].map((t, i) => (
          <line key={i} x1={PAD.l} x2={W - PAD.r} y1={PAD.t + cH * (1 - t)} y2={PAD.t + cH * (1 - t)}
            stroke="#e5e7eb" strokeWidth="1" strokeDasharray="3,3" />
        ))}
        <path d={area} fill={`url(#lg-${title.slice(0,4)})`} />
        <polyline points={points} fill="none" stroke="#4f46e5" strokeWidth="2" strokeLinejoin="round" />
        {data.map((d, i) => (
          <g key={i}>
            <circle cx={x(i)} cy={y(d.value)} r="3" fill="#4f46e5" />
            <text x={x(i)} y={H - 4} textAnchor="middle" fontSize="8" fill="#9ca3af">
              {d.label.slice(0, 6)}
            </text>
          </g>
        ))}
        <text x={PAD.l - 4} y={PAD.t} textAnchor="end" fontSize="8" fill="#9ca3af">{fmtNum(max, currency)}</text>
        <text x={PAD.l - 4} y={H - PAD.b} textAnchor="end" fontSize="8" fill="#9ca3af">{fmtNum(min, currency)}</text>
      </svg>
    </div>
  );
}

function PieChart({ data, title, description }: { data: { label: string; value: number }[]; title: string; description?: string }) {
  if (!data.length) return <p className="text-xs text-gray-400">No data</p>;
  const total = data.reduce((s, d) => s + d.value, 0) || 1;
  const cx = 55, cy = 55, r = 44, ir = 24;
  let angle = -Math.PI / 2;
  const slices = data.slice(0, 8).map((d, i) => {
    const pct = d.value / total;
    const sa = angle, ea = angle + pct * 2 * Math.PI;
    angle = ea;
    const lg = pct > 0.5 ? 1 : 0;
    const p = (a: number, radius: number) => [cx + radius * Math.cos(a), cy + radius * Math.sin(a)];
    const [ox, oy] = p(sa, r), [ix, iy] = p(ea, r), [iix, iiy] = p(ea, ir), [iiix, iiiy] = p(sa, ir);
    return {
      d: `M${ox},${oy} A${r},${r} 0 ${lg} 1 ${ix},${iy} L${iix},${iiy} A${ir},${ir} 0 ${lg} 0 ${iiix},${iiiy} Z`,
      color: CHART_COLORS[i % CHART_COLORS.length], label: d.label, pct,
    };
  });
  return (
    <div>
      <p className="text-xs font-bold text-gray-700 mb-0.5">{title}</p>
      {description && <p className="text-xs text-gray-400 mb-2">{description}</p>}
      <div className="flex items-start gap-4">
        <svg width="110" height="110" viewBox="0 0 110 110" className="flex-shrink-0">
          {slices.map((s, i) => <path key={i} d={s.d} fill={s.color} />)}
        </svg>
        <div className="space-y-1.5 flex-1 min-w-0">
          {slices.map((s, i) => (
            <div key={i} className="flex items-center gap-1.5 text-xs">
              <div className="w-2.5 h-2.5 rounded-sm flex-shrink-0" style={{ background: s.color }} />
              <span className="text-gray-700 truncate flex-1">{s.label}</span>
              <span className="text-gray-400 font-medium flex-shrink-0">{(s.pct * 100).toFixed(0)}%</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function ChartCard({ spec, sheets }: { spec: ChartSpec; sheets: ParsedSheet[] }) {
  const data = getChartData(sheets, spec);
  const cur = spec.is_monetary ?? false;
  return (
    <div className="card p-4">
      {spec.type === "bar" && <BarChart data={data} title={spec.title} description={spec.description} currency={cur} />}
      {spec.type === "line" && <LineChart data={data} title={spec.title} description={spec.description} currency={cur} />}
      {spec.type === "pie" && <PieChart data={data} title={spec.title} description={spec.description} />}
    </div>
  );
}

// ─── Badge Components ─────────────────────────────────────────────────────────

function PriorityBadge({ p }: { p: string }) {
  const map: Record<string, string> = { high: "bg-red-100 text-red-700", medium: "bg-amber-100 text-amber-700", low: "bg-green-100 text-green-700" };
  return <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase ${map[p] ?? "bg-gray-100 text-gray-600"}`}>{p}</span>;
}

function TrendBadge({ t }: { t: string }) {
  if (t === "up") return <span className="text-green-600 text-xs font-bold">▲</span>;
  if (t === "down") return <span className="text-red-500 text-xs font-bold">▼</span>;
  return <span className="text-gray-400 text-xs">→</span>;
}

// ─── Performance Comparison Table ────────────────────────────────────────────

function PerformanceComparison({ rows }: { rows: PerformanceRow[] }) {
  return (
    <div className="card p-5 print:break-inside-avoid">
      <div className="flex items-center gap-2 mb-4">
        <span className="text-base">📊</span>
        <p className="text-xs font-bold text-gray-700 uppercase tracking-wide">Current Performance vs Achievable</p>
        <span className="text-[10px] text-gray-400 ml-1">(if recommendations are actioned)</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b-2 border-gray-200">
              <th className="text-left py-2 pr-4 text-xs text-gray-500 font-semibold uppercase">Metric</th>
              <th className="text-right py-2 px-4 text-xs text-gray-500 font-semibold uppercase">Current</th>
              <th className="text-right py-2 px-4 text-xs text-indigo-600 font-semibold uppercase">Achievable</th>
              <th className="text-right py-2 pl-4 text-xs text-gray-500 font-semibold uppercase">Uplift</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => {
              const delta = row.achievable - row.current;
              const isPositive = delta > 0;
              const isNeutral = delta === 0;
              return (
                <tr key={i} className={`border-b border-gray-50 ${i % 2 === 0 ? "bg-white" : "bg-gray-50/50"}`}>
                  <td className="py-2.5 pr-4 font-medium text-gray-700 text-sm">{row.metric}</td>
                  <td className="py-2.5 px-4 text-right text-gray-600 font-mono text-sm">{fmtVal(row.current, row.unit)}</td>
                  <td className="py-2.5 px-4 text-right font-mono font-bold text-indigo-700 text-sm">{fmtVal(row.achievable, row.unit)}</td>
                  <td className={`py-2.5 pl-4 text-right font-mono font-bold text-sm ${isNeutral ? "text-gray-400" : isPositive ? "text-green-600" : "text-red-500"}`}>
                    {isNeutral ? "—" : `${isPositive ? "+" : ""}${fmtVal(delta, row.unit)}`}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ─── Section Block ────────────────────────────────────────────────────────────

function Section({ icon, title, items, color = "blue", bullet = "•" }: { icon: string; title: string; items: string[]; color?: string; bullet?: string }) {
  const colors: Record<string, string> = {
    blue: "border-blue-200 bg-blue-50",
    green: "border-green-200 bg-green-50",
    amber: "border-amber-200 bg-amber-50",
    red: "border-red-200 bg-red-50",
    purple: "border-purple-200 bg-purple-50",
  };
  const textColors: Record<string, string> = { blue: "text-blue-700", green: "text-green-700", amber: "text-amber-700", red: "text-red-700", purple: "text-purple-700" };
  if (!items?.length) return null;
  return (
    <div className={`card p-4 border ${colors[color]}`}>
      <div className="flex items-center gap-2 mb-3">
        <span className="text-base">{icon}</span>
        <p className={`text-xs font-bold uppercase tracking-wide ${textColors[color]}`}>{title}</p>
      </div>
      <ul className="space-y-2">
        {items.map((item, i) => (
          <li key={i} className="flex items-start gap-2 text-sm text-gray-700 leading-relaxed">
            <span className={`flex-shrink-0 mt-0.5 text-xs font-bold ${textColors[color]}`}>{bullet}</span>
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}

// ─── Export helpers ───────────────────────────────────────────────────────────

function exportToExcel(filename: string, selectedSheets: ParsedSheet[], analysis: Analysis) {
  const wb = XLSX.utils.book_new();

  // Original data sheets
  for (const sheet of selectedSheets) {
    const rows = [sheet.columns, ...sheet.rows.map(r => sheet.columns.map((_, i) => r[i] ?? ""))];
    const ws = XLSX.utils.aoa_to_sheet(rows);
    XLSX.utils.book_append_sheet(wb, ws, sheet.name.slice(0, 30));
  }

  // Analysis sheet
  const analysisRows: (string | number)[][] = [
    ["REPORT ANALYSIS & INSIGHTS"],
    ["File", filename],
    ["Generated", new Date().toLocaleDateString("en-IN")],
    [],
    ["EXECUTIVE SUMMARY"],
    [analysis.executive_summary],
    [],
    ["KEY METRICS", "Value", "Trend", "Note"],
    ...(analysis.key_metrics?.map(m => [m.label, m.value, m.trend === "up" ? "▲" : m.trend === "down" ? "▼" : "→", m.note]) ?? []),
    [],
    ["KEY FINDINGS"],
    ...(analysis.key_findings?.map(f => ["•", f]) ?? []),
    [],
    ["PERFORMANCE INSIGHTS"],
    ...(analysis.performance_insights?.map(i => ["•", i]) ?? []),
    [],
    ["OPPORTUNITIES"],
    ...(analysis.opportunities?.map(o => ["•", o]) ?? []),
    [],
    ["RISKS & CONCERNS"],
    ...(analysis.risks?.map(r => ["•", r]) ?? []),
    [],
    ["RECOMMENDATIONS"],
    ...(analysis.recommendations?.map((r, i) => [`${i + 1}.`, r]) ?? []),
    [],
    ["ACTION ITEMS (TODOS)", "Priority"],
    ...(analysis.todos?.map(t => [t.action, t.priority.toUpperCase()]) ?? []),
  ];

  const ws = XLSX.utils.aoa_to_sheet(analysisRows);
  ws["!cols"] = [{ wch: 30 }, { wch: 60 }, { wch: 12 }, { wch: 40 }];
  XLSX.utils.book_append_sheet(wb, ws, "Analysis & Insights");

  XLSX.writeFile(wb, `${filename.replace(/\.[^.]+$/, "")}-analysis.xlsx`);
}

// ─── Email Modal ──────────────────────────────────────────────────────────────

function EmailModal({ filename, selectedSheets, analysis, onClose }: {
  filename: string; selectedSheets: string[]; analysis: Analysis; onClose: () => void;
}) {
  const [form, setForm] = useState({ to: "", cc: "", recipientName: "" });
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState("");

  async function send() {
    if (!form.to.trim()) { setErr("Recipient email is required"); return; }
    setSending(true); setErr("");
    const res = await fetch("/api/client-reports/analyze/email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...form, filename, selectedSheets, analysis }),
    });
    setSending(false);
    if (res.ok) setSent(true);
    else { const d = await res.json(); setErr(d.error || "Failed to send"); }
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-2xl max-w-md w-full p-6">
        {sent ? (
          <div className="text-center py-4">
            <div className="text-4xl mb-3">✉️</div>
            <p className="font-semibold text-gray-800 mb-1">Report sent!</p>
            <p className="text-sm text-gray-500 mb-4">The analysis has been emailed to {form.to}</p>
            <button onClick={onClose} className="btn-primary btn-sm">Done</button>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-semibold text-gray-800">Email Report</h3>
              <button onClick={onClose} className="text-gray-400 hover:text-gray-600">✕</button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="label">To *</label>
                <input className="input" placeholder="recipient@email.com" value={form.to}
                  onChange={e => setForm(f => ({ ...f, to: e.target.value }))} />
              </div>
              <div>
                <label className="label">CC</label>
                <input className="input" placeholder="cc@email.com" value={form.cc}
                  onChange={e => setForm(f => ({ ...f, cc: e.target.value }))} />
              </div>
              <div>
                <label className="label">Recipient Name (optional)</label>
                <input className="input" placeholder="e.g. John Smith" value={form.recipientName}
                  onChange={e => setForm(f => ({ ...f, recipientName: e.target.value }))} />
              </div>
              {err && <p className="text-xs text-red-500">{err}</p>}
            </div>
            <div className="flex gap-2 mt-4">
              <button onClick={onClose} className="btn-secondary flex-1">Cancel</button>
              <button onClick={send} disabled={sending} className="btn-primary flex-1">
                {sending ? "Sending…" : "Send Report"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ─── Main AnalysisTab ─────────────────────────────────────────────────────────

export default function AnalysisTab() {
  const [stage, setStage] = useState<Stage>("upload");
  const [dragging, setDragging] = useState(false);
  const [parsedFile, setParsedFile] = useState<{ filename: string; sheets: ParsedSheet[] } | null>(null);
  const [selectedSheets, setSelectedSheets] = useState<string[]>([]);
  const [userNote, setUserNote] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [analysisError, setAnalysisError] = useState("");
  const [previewSheet, setPreviewSheet] = useState<string>("");
  const [showEmailModal, setShowEmailModal] = useState(false);
  const [sheetConfigs, setSheetConfigs] = useState<Record<string, SheetConfig>>({});
  const [expandedSheet, setExpandedSheet] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  function initConfig(sheet: ParsedSheet): SheetConfig {
    const raw = sheet.rawRows ?? [sheet.columns.map(c => c ?? null), ...sheet.rows];
    const entries = parseHeaderRow(raw[0] ?? []);
    return { headerRow: 1, rowStart: 1, rowEnd: sheet.totalRows, cols: entries.map(e => e.name) };
  }

  function updateConfig(name: string, patch: Partial<SheetConfig>) {
    setSheetConfigs(prev => ({ ...prev, [name]: { ...prev[name], ...patch } }));
  }

  function toggleCol(name: string, col: string) {
    setSheetConfigs(prev => {
      const cfg = prev[name];
      if (!cfg) return prev;
      const next = cfg.cols.includes(col) ? cfg.cols.filter(c => c !== col) : [...cfg.cols, col];
      return { ...prev, [name]: { ...cfg, cols: next } };
    });
  }

  // Parses a raw header row handling two pivot-table problems:
  // 1. Merged-cell nulls — forward-fill from the last real value so every
  //    column gets a name (e.g. [null,"Brand A",null] → ["","Brand A","Brand A"])
  // 2. Duplicate names — appends " (2)", " (3)" so each column is unique and
  //    toggle / select-all work correctly without stomping sibling columns
  function parseHeaderRow(rawRow: (string | number | null)[]): { name: string; origIdx: number }[] {
    let last = "";
    const nameCounts: Record<string, number> = {};
    return rawRow.map((c, origIdx) => {
      const s = String(c ?? "").trim();
      if (s) last = s;
      const base = s || last; // forward-fill blank / merged cells
      if (!base) return null; // still blank at the start of the row — skip
      nameCounts[base] = (nameCounts[base] ?? 0) + 1;
      const n = nameCounts[base];
      return { name: n === 1 ? base : `${base} (${n})`, origIdx };
    }).filter(Boolean) as { name: string; origIdx: number }[];
  }

  function getSheetDerived(s: ParsedSheet, cfg: SheetConfig) {
    const raw = s.rawRows ?? [s.columns, ...s.rows];
    const headerIdx = Math.max(0, (cfg.headerRow ?? 1) - 1);
    const entries = parseHeaderRow(raw[headerIdx] ?? []);
    const columns = entries.map(e => e.name);
    const colOriginalIdxs = entries.map(e => e.origIdx);
    const dataRows = raw.slice(headerIdx + 1).filter(r => r.some(v => v !== null && v !== ""));
    return { columns, dataRows, total: dataRows.length, colOriginalIdxs };
  }

  function changeHeaderRow(name: string, headerRow: number, s: ParsedSheet) {
    const raw = s.rawRows ?? [s.columns, ...s.rows];
    const entries = parseHeaderRow(raw[Math.max(0, headerRow - 1)] ?? []);
    const newCols = entries.map(e => e.name);
    const newTotal = raw.slice(headerRow).filter(r => r.some(v => v !== null && v !== "")).length;
    setSheetConfigs(prev => ({
      ...prev,
      [name]: { headerRow, rowStart: 1, rowEnd: newTotal, cols: newCols },
    }));
  }

  // Client-side file parsing
  function parseFile(file: File) {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target?.result as ArrayBuffer);
        const wb = XLSX.read(data, { type: "array", cellDates: true });
        const sheets: ParsedSheet[] = wb.SheetNames.map(name => {
          const ws = wb.Sheets[name];
          const rawAll = XLSX.utils.sheet_to_json<(string | number | null)[]>(ws, { header: 1, defval: null }) as (string | number | null)[][];
          const columns = (rawAll[0] ?? []).map(c => String(c ?? ""));
          const rows = rawAll.slice(1).filter(r => r.some(v => v !== null && v !== ""));
          return { name, columns, rows, totalRows: rows.length, rawRows: rawAll };
        }).filter(s => s.columns.length > 0);

        const configs: Record<string, SheetConfig> = {};
        sheets.forEach(s => { configs[s.name] = initConfig(s); });
        setParsedFile({ filename: file.name, sheets });
        setSelectedSheets(sheets.map(s => s.name));
        setSheetConfigs(configs);
        setExpandedSheet(null);
        setPreviewSheet(sheets[0]?.name ?? "");
        setStage("selecting");
      } catch {
        alert("Could not parse file. Please upload a valid .xlsx, .xls or .csv file.");
      }
    };
    reader.readAsArrayBuffer(file);
  }

  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault(); setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) parseFile(file);
  }, []);

  async function runAnalysis() {
    if (!parsedFile || !selectedSheets.length) return;
    setAnalyzing(true); setStage("analyzing"); setAnalysisError("");

    const sheets = parsedFile.sheets
      .filter(s => selectedSheets.includes(s.name))
      .map(s => {
        const cfg = sheetConfigs[s.name];
        if (!cfg) return { name: s.name, columns: s.columns, rows: s.rows, totalRows: s.totalRows };
        const { columns: allCols, dataRows, colOriginalIdxs } = getSheetDerived(s, cfg);
        // Map selected column names → their original raw-row positions
        const selected = allCols
          .map((c, i) => cfg.cols.includes(c) ? { name: c, rawIdx: colOriginalIdxs[i] } : null)
          .filter(Boolean) as { name: string; rawIdx: number }[];
        const columns = selected.map(e => e.name);
        const rows = dataRows.slice(cfg.rowStart - 1, cfg.rowEnd).map(row => selected.map(e => row[e.rawIdx] ?? null));
        return { name: s.name, columns, rows, totalRows: rows.length };
      });

    const res = await fetch("/api/client-reports/analyze/insights", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ filename: parsedFile.filename, sheets, userNote }),
    });

    if (!res.ok) {
      const d = await res.json();
      setAnalysisError(d.error || "Analysis failed");
      setStage("selecting");
    } else {
      const data = await res.json();
      setAnalysis(data);
      setStage("results");
    }
    setAnalyzing(false);
  }

  function reset() {
    setStage("upload"); setParsedFile(null); setSelectedSheets([]);
    setAnalysis(null); setAnalysisError(""); setUserNote(""); setPreviewSheet("");
    setSheetConfigs({}); setExpandedSheet(null);
  }

  const activeSheets = parsedFile?.sheets.filter(s => selectedSheets.includes(s.name)) ?? [];
  const previewData = parsedFile?.sheets.find(s => s.name === previewSheet);

  // ── Upload stage ───────────────────────────────────────────────────────────
  if (stage === "upload") return (
    <div className="max-w-2xl mx-auto mt-6">
      <div
        onDrop={onDrop}
        onDragOver={e => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onClick={() => fileRef.current?.click()}
        className={`border-2 border-dashed rounded-2xl p-16 text-center cursor-pointer transition-all
          ${dragging ? "border-indigo-500 bg-indigo-50" : "border-gray-300 bg-gray-50 hover:border-indigo-400 hover:bg-indigo-50"}`}>
        <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" className="hidden"
          onChange={e => { const f = e.target.files?.[0]; if (f) parseFile(f); e.target.value = ""; }} />
        <div className="text-5xl mb-4">📂</div>
        <p className="text-lg font-semibold text-gray-700 mb-1">Drop your file here or click to browse</p>
        <p className="text-sm text-gray-400">Supports Excel (.xlsx, .xls) and CSV files</p>
        <button className="mt-6 btn-primary pointer-events-none">Choose File</button>
      </div>
    </div>
  );

  // ── Sheet selection stage ──────────────────────────────────────────────────
  if (stage === "selecting") return (
    <div className="flex-1 min-h-0 overflow-y-auto">
    <div className="space-y-4 max-w-3xl mx-auto py-4">
      <div className="card p-5">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-xs text-gray-400 uppercase font-semibold tracking-wide">Uploaded file</p>
            <p className="text-base font-bold text-gray-800 mt-0.5">📄 {parsedFile?.filename}</p>
            <p className="text-xs text-gray-400 mt-0.5">{parsedFile?.sheets.length} worksheet{parsedFile?.sheets.length !== 1 ? "s" : ""} detected</p>
          </div>
          <button onClick={reset} className="text-xs text-gray-400 hover:text-gray-600 underline">Change file</button>
        </div>

        <div className="mt-5 border-t pt-4">
          <p className="text-sm font-semibold text-gray-700 mb-3">Select & configure worksheets</p>
          <div className="space-y-2">
            {parsedFile?.sheets.map(s => {
              const selected = selectedSheets.includes(s.name);
              const cfg = sheetConfigs[s.name];
              const isExpanded = expandedSheet === s.name;
              const derived = cfg ? getSheetDerived(s, cfg) : null;
              const rowCount = cfg ? cfg.rowEnd - cfg.rowStart + 1 : s.totalRows;
              const colCount = cfg ? cfg.cols.length : s.columns.length;
              return (
                <div key={s.name} className={`rounded-lg border transition-all ${selected ? "border-indigo-300" : "border-gray-200"}`}>
                  {/* Sheet header row */}
                  <div className={`flex items-center gap-3 p-3 ${selected ? "bg-indigo-50" : "bg-white hover:bg-gray-50"} rounded-lg`}>
                    <input type="checkbox" checked={selected} className="accent-indigo-600 flex-shrink-0"
                      onChange={e => {
                        if (e.target.checked) {
                          setSelectedSheets(prev => [...prev, s.name]);
                          setSheetConfigs(prev => ({ ...prev, [s.name]: prev[s.name] ?? initConfig(s) }));
                        } else {
                          setSelectedSheets(prev => prev.filter(n => n !== s.name));
                          setExpandedSheet(p => p === s.name ? null : p);
                        }
                      }} />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-gray-800">{s.name}</p>
                      <p className="text-xs text-gray-400">
                        {selected && cfg && derived
                          ? <><span className="text-indigo-600 font-medium">{rowCount} rows · {colCount} cols</span><span className="text-gray-300 mx-1">·</span>of {derived.total} data rows, {derived.columns.length} cols</>
                          : <>{s.totalRows} rows · {s.columns.length} cols</>}
                      </p>
                    </div>
                    {selected && (
                      <button onClick={() => setExpandedSheet(isExpanded ? null : s.name)}
                        className="text-xs text-indigo-600 hover:text-indigo-800 font-medium flex items-center gap-1 flex-shrink-0">
                        {isExpanded ? "▲ Hide" : "▼ Configure"}
                      </button>
                    )}
                  </div>

                  {/* Per-sheet config panel */}
                  {selected && isExpanded && cfg && derived && (
                    <div className="border-t border-indigo-100 bg-white rounded-b-lg p-4 space-y-5">

                      {/* Data row range */}
                      <div>
                        <p className="text-xs font-semibold text-gray-600 uppercase tracking-wide mb-2">Data rows</p>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm text-gray-500">From</span>
                          <input type="number" min={1} max={derived.total} value={cfg.rowStart}
                            onChange={e => updateConfig(s.name, { rowStart: Math.max(1, Math.min(cfg.rowEnd, parseInt(e.target.value) || 1)) })}
                            className="input w-20 text-center" />
                          <span className="text-sm text-gray-500">to</span>
                          <input type="number" min={cfg.rowStart} max={derived.total} value={cfg.rowEnd}
                            onChange={e => updateConfig(s.name, { rowEnd: Math.min(derived.total, Math.max(cfg.rowStart, parseInt(e.target.value) || derived.total)) })}
                            className="input w-20 text-center" />
                          <span className="text-xs text-gray-400">of {derived.total} data rows</span>
                          <button onClick={() => updateConfig(s.name, { rowStart: 1, rowEnd: derived.total })}
                            className="text-xs text-gray-400 hover:text-gray-600 underline">All</button>
                        </div>
                      </div>

                      {/* Column selection */}
                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <p className="text-xs font-semibold text-gray-600 uppercase tracking-wide">Columns to include</p>
                          <div className="flex gap-3">
                            <button onClick={() => updateConfig(s.name, { cols: [...derived.columns] })}
                              className="text-xs text-indigo-600 hover:underline">Select all</button>
                            <button onClick={() => updateConfig(s.name, { cols: [] })}
                              className="text-xs text-gray-400 hover:underline">Clear</button>
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {derived.columns.map(col => {
                            const on = cfg.cols.includes(col);
                            return (
                              <button key={col} onClick={() => toggleCol(s.name, col)}
                                className={`px-2 py-1 rounded text-xs border transition-colors ${on ? "bg-indigo-100 border-indigo-300 text-indigo-700 font-medium" : "bg-gray-50 border-gray-200 text-gray-400"}`}>
                                {col}
                              </button>
                            );
                          })}
                        </div>
                        {cfg.cols.length === 0 && <p className="text-xs text-amber-600 mt-1">⚠ Select at least one column</p>}
                      </div>

                      {/* Header row + Preview together */}
                      {cfg.cols.length > 0 && (
                        <div>
                          <div className="flex items-center justify-between mb-2">
                            <p className="text-xs font-semibold text-gray-600 uppercase tracking-wide">Preview</p>
                            <div className="flex items-center gap-2">
                              <span className="text-xs text-gray-500">Header row:</span>
                              {/* key remounts on external changes; onBlur-only means typing never resets the preview */}
                              <input
                                key={cfg.headerRow}
                                type="number"
                                min={1}
                                max={Math.max(1, (s.rawRows?.length ?? s.totalRows + 1) - 1)}
                                defaultValue={cfg.headerRow}
                                onBlur={e => {
                                  const v = parseInt(e.target.value);
                                  const clamped = Math.max(1, Math.min(Math.max(1, (s.rawRows?.length ?? s.totalRows + 1) - 1), isNaN(v) ? cfg.headerRow : v));
                                  if (clamped !== cfg.headerRow) changeHeaderRow(s.name, clamped, s);
                                  else e.target.value = String(cfg.headerRow);
                                }}
                                className="input w-16 text-center py-0.5 text-xs"
                              />
                              {cfg.headerRow !== 1 && (
                                <button onClick={() => changeHeaderRow(s.name, 1, s)}
                                  className="text-xs text-gray-400 hover:text-gray-600 underline">Reset</button>
                              )}
                            </div>
                          </div>
                          <div className="overflow-x-auto rounded border border-gray-200">
                            <table className="text-xs w-full">
                              <thead>
                                <tr className="bg-gray-50 border-b border-gray-200">
                                  {cfg.cols.map(c => (
                                    <th key={c} className="px-2 py-1.5 text-left text-gray-600 whitespace-nowrap font-medium">{c}</th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {derived.dataRows.slice(cfg.rowStart - 1, cfg.rowStart + 4).map((row, ri) => (
                                  <tr key={ri} className="border-b border-gray-50 hover:bg-gray-50">
                                    {derived.columns.map((col, ci) => cfg.cols.includes(col) ? (
                                      <td key={ci} className="px-2 py-1 text-gray-700 whitespace-nowrap max-w-[180px] truncate">
                                        {String(row[derived.colOriginalIdxs[ci]] ?? "")}
                                      </td>
                                    ) : null)}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                          <p className="text-[10px] text-gray-400 mt-1">Showing first 5 rows of your selection · Header from row {cfg.headerRow}</p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="mt-4">
          <label className="label">Focus note for the AI (optional)</label>
          <input className="input" value={userNote} onChange={e => setUserNote(e.target.value)}
            placeholder="e.g. Focus on publisher revenue trends and underperforming accounts" />
        </div>

        {analysisError && <p className="mt-3 text-sm text-red-500 bg-red-50 p-3 rounded-lg">{analysisError}</p>}

        <div className="mt-5 flex items-center justify-between">
          <button onClick={reset} className="btn-secondary btn-sm">← Back</button>
          <button onClick={runAnalysis}
            disabled={!selectedSheets.length || analyzing || selectedSheets.some(n => (sheetConfigs[n]?.cols.length ?? 0) === 0)}
            className="btn-primary flex items-center gap-2">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" />
            </svg>
            Analyse {selectedSheets.length} worksheet{selectedSheets.length !== 1 ? "s" : ""}
          </button>
        </div>
      </div>
    </div>
    </div>
  );

  // ── Analyzing stage ────────────────────────────────────────────────────────
  if (stage === "analyzing") return (
    <div className="flex flex-col items-center justify-center py-24 gap-5">
      <div className="relative">
        <div className="w-16 h-16 rounded-full border-4 border-indigo-100" />
        <div className="w-16 h-16 rounded-full border-4 border-indigo-600 border-t-transparent animate-spin absolute inset-0" />
      </div>
      <div className="text-center">
        <p className="font-semibold text-gray-800 mb-1">Analysing your data…</p>
        <p className="text-sm text-gray-400">AI is reviewing {selectedSheets.length} worksheet{selectedSheets.length !== 1 ? "s" : ""} and generating insights</p>
      </div>
    </div>
  );

  // ── Results stage ──────────────────────────────────────────────────────────
  if (stage === "results" && analysis && parsedFile) return (
    <div className="flex flex-col flex-1 min-h-0 print:block print:h-auto print:overflow-visible" id="analysis-results">

      {/* ── Fixed toolbar ─── */}
      <div className="flex-shrink-0 flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-gray-200 print:hidden">
        <p className="text-xs text-gray-400 truncate max-w-xs">📄 {parsedFile.filename} · {selectedSheets.join(", ")}</p>
        <div className="flex items-center gap-1.5 flex-wrap">
          <button onClick={() => setStage("selecting")} className="btn-secondary btn-sm">← Reanalyse</button>
          <button onClick={reset} className="btn-secondary btn-sm">New File</button>
          <button onClick={() => exportToExcel(parsedFile.filename, activeSheets, analysis)}
            className="btn-secondary btn-sm flex items-center gap-1.5">
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
            Excel
          </button>
          <button onClick={() => window.print()}
            className="btn-secondary btn-sm flex items-center gap-1.5">
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
            </svg>
            PDF
          </button>
          <button onClick={() => setShowEmailModal(true)}
            className="btn-primary btn-sm flex items-center gap-1.5">
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
            </svg>
            Email
          </button>
        </div>
      </div>

      {/* ── Scrollable content body ─── */}
      <div className="flex-1 overflow-y-auto overflow-x-hidden pt-4 space-y-4 pr-1 print:overflow-visible print:h-auto print:flex-none">

      {/* ── DATA PREVIEW ─── */}
      <div className="card overflow-hidden min-w-0">
        <div className="px-4 py-3 border-b border-gray-200 bg-gray-50 flex items-center justify-between gap-2 min-w-0">
          <p className="text-xs font-semibold text-gray-600 uppercase tracking-wide flex-shrink-0">Data Preview</p>
          {activeSheets.length > 1 && (
            <div className="flex gap-1 flex-wrap justify-end">
              {activeSheets.map(s => (
                <button key={s.name} onClick={() => setPreviewSheet(s.name)}
                  className={`px-2.5 py-1 rounded text-xs font-medium transition-colors
                    ${previewSheet === s.name ? "bg-indigo-600 text-white" : "text-gray-500 hover:bg-gray-100"}`}>
                  {s.name}
                </button>
              ))}
            </div>
          )}
        </div>
        {previewData && (
          <div className="overflow-x-auto max-h-72">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-200 sticky top-0">
                  {previewData.columns.map((col, i) => (
                    <th key={i} className="px-3 py-2 text-left font-semibold text-gray-600 whitespace-nowrap">{col}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {previewData.rows.slice(0, 50).map((row, ri) => (
                  <tr key={ri} className="border-b border-gray-50 hover:bg-gray-50">
                    {previewData.columns.map((_, ci) => (
                      <td key={ci} className="px-3 py-1.5 text-gray-700 whitespace-nowrap">{String(row[ci] ?? "")}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            {previewData.totalRows > 50 && (
              <p className="text-xs text-gray-400 text-center py-2">Showing 50 of {previewData.totalRows} rows</p>
            )}
          </div>
        )}
      </div>

      {/* ── AI HEADLINE ─── */}
      <div className="card p-5 border-l-4 border-indigo-500 bg-indigo-50 print:break-inside-avoid">
        <div className="flex items-start gap-3">
          <span className="text-2xl flex-shrink-0">🤖</span>
          <div>
            <p className="text-[10px] font-bold text-indigo-600 uppercase tracking-wide mb-1">AI Analysis · {parsedFile.filename}</p>
            <p className="text-sm font-medium text-gray-800 leading-relaxed">{analysis.executive_summary}</p>
          </div>
        </div>
      </div>

      {/* ── KEY METRICS ─── */}
      {analysis.key_metrics?.length > 0 && (
        <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-8 gap-3 print:break-inside-avoid">
          {analysis.key_metrics.map((m, i) => (
            <div key={i} className="card p-3 text-center">
              <div className="flex items-center justify-center gap-1 mb-1">
                <p className="text-xl font-bold text-gray-800">{m.value}</p>
                <TrendBadge t={m.trend} />
              </div>
              <p className="text-[10px] font-semibold text-gray-500 uppercase">{m.label}</p>
              {m.note && <p className="text-[10px] text-gray-400 mt-0.5 leading-tight">{m.note}</p>}
            </div>
          ))}
        </div>
      )}

      {/* ── CURRENT vs ACHIEVABLE ─── */}
      {(analysis.performance_comparison?.length ?? 0) > 0 && (
        <PerformanceComparison rows={analysis.performance_comparison!} />
      )}

      {/* ── CHARTS ─── */}
      {analysis.charts?.length > 0 && (
        <div>
          <p className="text-xs font-bold text-gray-500 uppercase tracking-wide mb-3">Visual Analysis</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 print:break-inside-avoid">
            {analysis.charts.map((spec, i) => (
              <ChartCard key={i} spec={spec} sheets={activeSheets} />
            ))}
          </div>
        </div>
      )}

      {/* ── FINDINGS + INSIGHTS side by side ─── */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 print:break-inside-avoid">
        <Section icon="🔍" title="Key Findings" items={analysis.key_findings} color="blue" />
        <Section icon="💡" title="Performance Insights" items={analysis.performance_insights} color="purple" />
      </div>

      {/* ── PUBLISHER ANALYSIS ─── */}
      {(analysis.publisher_analysis?.length ?? 0) > 0 && (
        <Section icon="🏢" title="Publisher & Sub-ID Analysis" items={analysis.publisher_analysis!} color="blue" bullet="→" />
      )}

      {/* ── BRAND PERFORMANCE ─── */}
      {(analysis.brand_performance?.length ?? 0) > 0 && (
        <Section icon="📊" title="Brand Performance" items={analysis.brand_performance!} color="purple" bullet="→" />
      )}

      {/* ── REVENUE POTENTIAL ─── */}
      {(analysis.revenue_potential?.length ?? 0) > 0 && (
        <Section icon="💰" title="Revenue Potential" items={analysis.revenue_potential!} color="green" bullet="→" />
      )}

      {/* ── IMPROVEMENT PLANS ─── */}
      {(analysis.improvement_plans?.length ?? 0) > 0 && (
        <Section icon="🛠️" title="Improvement Plans" items={analysis.improvement_plans!} color="amber" bullet="→" />
      )}

      {/* ── OPPORTUNITIES + RISKS ─── */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 print:break-inside-avoid">
        <Section icon="🚀" title="Opportunities" items={analysis.opportunities} color="green" />
        <Section icon="⚠️" title="Risks & Concerns" items={analysis.risks} color="red" />
      </div>

      {/* ── RECOMMENDATIONS ─── */}
      {analysis.recommendations?.length > 0 && (
        <div className="card p-5 print:break-inside-avoid">
          <div className="flex items-center gap-2 mb-4">
            <span className="text-base">🎯</span>
            <p className="text-xs font-bold text-gray-700 uppercase tracking-wide">Recommendations</p>
          </div>
          <ol className="space-y-3">
            {analysis.recommendations.map((r, i) => (
              <li key={i} className="flex items-start gap-3 text-sm text-gray-700 leading-relaxed">
                <span className="w-6 h-6 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center text-xs font-bold flex-shrink-0 mt-0.5">{i + 1}</span>
                {r}
              </li>
            ))}
          </ol>
        </div>
      )}

      {/* ── TODOS ─── */}
      {analysis.todos?.length > 0 && (
        <div className="card p-5 print:break-inside-avoid">
          <div className="flex items-center gap-2 mb-4">
            <span className="text-base">✅</span>
            <p className="text-xs font-bold text-gray-700 uppercase tracking-wide">Action Items</p>
          </div>
          <div className="space-y-2.5">
            {analysis.todos.map((t, i) => (
              <div key={i} className="flex items-start gap-3 py-2 border-b border-gray-50 last:border-0">
                <PriorityBadge p={t.priority} />
                <p className="text-sm text-gray-700 leading-relaxed flex-1">{t.action}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {showEmailModal && (
        <EmailModal
          filename={parsedFile.filename}
          selectedSheets={selectedSheets}
          analysis={analysis}
          onClose={() => setShowEmailModal(false)}
        />
      )}

      </div>
    </div>
  );

  return null;
}
