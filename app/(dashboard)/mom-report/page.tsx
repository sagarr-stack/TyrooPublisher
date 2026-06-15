"use client";

import { useEffect, useState } from "react";
import ImportExportBar from "@/components/ImportExportBar";
import { exportToExcel, exportToCSV } from "@/lib/export";

interface PublisherOption {
  id: string;
  companyName: string;
  trackierId: string;
}

interface EditableRow {
  existingId: string | null;
  dirty: boolean;
  campaign: string;
  publisherId: string;
  publisherName: string;
  publisherTrackierId: string;
  model: string;
  gwp: string;
  percentage: string;
  budget: string;
  units: string;
  rpa: string;
  cpa: string;
  cost: string;
  margin: string;
  marginPct: string;
  ioStatus: string;
  poStatus: string;
  budgetSent: boolean;
  liveStatus: boolean;
  dailyDiscussion: boolean;
  remarks: string;
  displayId: string;
  addedBy: string;
}

const MODEL_OPTIONS = ["", "RevShare", "Leads", "Disbursal"];

function blankRow(): EditableRow {
  return {
    existingId: null, dirty: true,
    campaign: "", publisherId: "", publisherName: "", publisherTrackierId: "",
    model: "", gwp: "", percentage: "", budget: "", units: "", rpa: "", cpa: "",
    cost: "", margin: "", marginPct: "", ioStatus: "", poStatus: "",
    budgetSent: false, liveStatus: false, dailyDiscussion: false,
    remarks: "", displayId: "", addedBy: "",
  };
}

function calcFields(row: EditableRow): EditableRow {
  const units = parseFloat(row.units) || 0;
  const rpa = parseFloat(row.rpa) || 0;
  const cpa = parseFloat(row.cpa) || 0;
  let budget = 0, cost = 0;
  if (row.model === "RevShare") {
    const g = parseFloat(row.gwp) || 0;
    const p = parseFloat(row.percentage) || 0;
    budget = g * (p / 100); cost = budget;
  } else if (row.model === "Leads" || row.model === "Disbursal") {
    budget = units * rpa; cost = units * cpa;
  }
  const margin = budget - cost;
  const marginPct = budget > 0 ? (margin / budget) * 100 : 0;
  return {
    ...row,
    budget: budget ? budget.toFixed(2) : "",
    cost: cost ? cost.toFixed(2) : "",
    margin: margin ? margin.toFixed(2) : "",
    marginPct: marginPct ? marginPct.toFixed(2) : "",
  };
}

function GI({ value, onChange, placeholder, type = "text", readOnly = false }: {
  value: string; onChange?: (v: string) => void; placeholder?: string; type?: string; readOnly?: boolean;
}) {
  return (
    <input
      type={type}
      className={`w-full text-xs border-0 rounded px-1 py-0.5 ${readOnly ? "bg-gray-100 text-gray-500 cursor-default" : "bg-transparent focus:ring-1 focus:ring-blue-300"}`}
      value={value}
      onChange={readOnly ? undefined : (e) => onChange?.(e.target.value)}
      readOnly={readOnly}
      placeholder={placeholder}
    />
  );
}

function GS({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: string[] }) {
  return (
    <select
      className="w-full text-xs border-0 bg-transparent focus:ring-1 focus:ring-blue-300 rounded px-1 py-0.5 cursor-pointer"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      {options.map((o) => <option key={o} value={o}>{o || "—"}</option>)}
    </select>
  );
}

function RO({ value }: { value: string }) {
  return <span className="px-1 text-gray-700 text-xs">{value || <span className="text-gray-300">—</span>}</span>;
}

const fmt = (v: string) => {
  const n = parseFloat(v);
  return isNaN(n) ? "—" : n.toLocaleString("en-IN", { maximumFractionDigits: 2 });
};

export default function MOMReportPage() {
  const [rows, setRows] = useState<EditableRow[]>([]);
  const [publishers, setPublishers] = useState<PublisherOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedCount, setSavedCount] = useState(0);
  const [importing, setImporting] = useState(false);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [editingSet, setEditingSet] = useState<Set<number>>(new Set());
  const [snapshots, setSnapshots] = useState<Record<number, EditableRow>>({});

  async function load() {
    setLoading(true);
    const [repRes, pubRes] = await Promise.all([fetch("/api/mom-report"), fetch("/api/publishers")]);
    const data = await repRes.json();
    const pubs: PublisherOption[] = await pubRes.json();
    setPublishers(pubs);
    const mapped: EditableRow[] = data.map((r: {
      id: string; campaign: string; publisherId: string; model: string;
      gwp: number | null; percentage: number | null; budget: number | null;
      units: number | null; rpa: number | null; cpa: number | null;
      cost: number | null; margin: number | null; marginPct: number | null;
      ioStatus: string | null; poStatus: string | null; budgetSent: boolean;
      liveStatus: boolean; dailyDiscussion: boolean; remarks: string | null;
      publisher?: { companyName: string; trackierId: string };
      createdBy?: { name: string };
    }) => ({
      existingId: r.id, dirty: false,
      campaign: r.campaign || "", publisherId: r.publisherId || "",
      publisherName: r.publisher?.companyName || "", publisherTrackierId: r.publisher?.trackierId || "",
      model: r.model || "", gwp: r.gwp?.toString() || "", percentage: r.percentage?.toString() || "",
      budget: r.budget?.toString() || "", units: r.units?.toString() || "",
      rpa: r.rpa?.toString() || "", cpa: r.cpa?.toString() || "",
      cost: r.cost?.toString() || "", margin: r.margin?.toString() || "",
      marginPct: r.marginPct?.toString() || "", ioStatus: r.ioStatus || "",
      poStatus: r.poStatus || "", budgetSent: r.budgetSent || false,
      liveStatus: r.liveStatus || false, dailyDiscussion: r.dailyDiscussion || false,
      remarks: r.remarks || "", displayId: r.id.slice(0, 8) + "…", addedBy: r.createdBy?.name || "",
    }));
    setRows(mapped);
    setEditingSet(new Set());
    setSnapshots({});
    setLoading(false);
    setSelected(new Set());
  }

  useEffect(() => { load(); }, []);

  function updateRow(idx: number, field: keyof EditableRow, value: string | boolean) {
    setRows((prev) => prev.map((r, i) => {
      if (i !== idx) return r;
      const updated = { ...r, [field]: value, dirty: true };
      if (field === "publisherId") {
        const pub = publishers.find((p) => p.id === value);
        updated.publisherName = pub?.companyName || "";
        updated.publisherTrackierId = pub?.trackierId || "";
      }
      return calcFields(updated);
    }));
  }

  function startEdit(idx: number) {
    setEditingSet((prev) => new Set(Array.from(prev).concat(idx)));
    setSnapshots((prev) => ({ ...prev, [idx]: { ...rows[idx] } }));
  }

  function cancelEdit(idx: number) {
    setEditingSet((prev) => { const s = new Set(prev); s.delete(idx); return s; });
    if (snapshots[idx]) {
      setRows((prev) => prev.map((r, i) => i === idx ? { ...snapshots[idx], dirty: false } : r));
      setSnapshots((prev) => { const s = { ...prev }; delete s[idx]; return s; });
    } else {
      setRows((prev) => prev.filter((_, i) => i !== idx));
    }
  }

  async function saveRow(idx: number) {
    const row = rows[idx];
    setSaving(true);
    const payload = {
      campaign: row.campaign, publisherId: row.publisherId || undefined, model: row.model,
      gwp: row.gwp ? parseFloat(row.gwp) : null, percentage: row.percentage ? parseFloat(row.percentage) : null,
      budget: row.budget ? parseFloat(row.budget) : null, units: row.units ? parseFloat(row.units) : null,
      rpa: row.rpa ? parseFloat(row.rpa) : null, cpa: row.cpa ? parseFloat(row.cpa) : null,
      cost: row.cost ? parseFloat(row.cost) : null, margin: row.margin ? parseFloat(row.margin) : null,
      marginPct: row.marginPct ? parseFloat(row.marginPct) : null,
      ioStatus: row.ioStatus || null, poStatus: row.poStatus || null,
      budgetSent: row.budgetSent, liveStatus: row.liveStatus, dailyDiscussion: row.dailyDiscussion,
      remarks: row.remarks || null,
    };
    if (row.existingId) {
      await fetch(`/api/mom-report/${row.existingId}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      setRows((prev) => prev.map((r, i) => i === idx ? { ...r, dirty: false } : r));
    } else {
      const res = await fetch("/api/mom-report", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const created = await res.json();
      setRows((prev) => prev.map((r, i) => i === idx ? { ...r, existingId: created.id, displayId: created.id.slice(0, 8) + "…", addedBy: created.createdBy?.name || "", dirty: false } : r));
    }
    setEditingSet((prev) => { const s = new Set(prev); s.delete(idx); return s; });
    setSnapshots((prev) => { const s = { ...prev }; delete s[idx]; return s; });
    setSaving(false);
    setSavedCount((n) => n + 1);
    setTimeout(() => setSavedCount(0), 3000);
  }

  async function handleSaveAll() {
    const dirtyIdxs = rows.map((r, i) => ({ r, i })).filter(({ r }) => r.dirty).map(({ i }) => i);
    if (!dirtyIdxs.length) return;
    setSaving(true);
    const updated = [...rows];
    for (const idx of dirtyIdxs) {
      const row = rows[idx];
      const payload = {
        campaign: row.campaign, publisherId: row.publisherId || undefined, model: row.model,
        gwp: row.gwp ? parseFloat(row.gwp) : null, percentage: row.percentage ? parseFloat(row.percentage) : null,
        budget: row.budget ? parseFloat(row.budget) : null, units: row.units ? parseFloat(row.units) : null,
        rpa: row.rpa ? parseFloat(row.rpa) : null, cpa: row.cpa ? parseFloat(row.cpa) : null,
        cost: row.cost ? parseFloat(row.cost) : null, margin: row.margin ? parseFloat(row.margin) : null,
        marginPct: row.marginPct ? parseFloat(row.marginPct) : null,
        ioStatus: row.ioStatus || null, poStatus: row.poStatus || null,
        budgetSent: row.budgetSent, liveStatus: row.liveStatus, dailyDiscussion: row.dailyDiscussion,
        remarks: row.remarks || null,
      };
      if (row.existingId) {
        await fetch(`/api/mom-report/${row.existingId}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
        updated[idx] = { ...row, dirty: false };
      } else {
        const res = await fetch("/api/mom-report", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
        const created = await res.json();
        updated[idx] = { ...row, existingId: created.id, displayId: created.id.slice(0, 8) + "…", dirty: false };
      }
    }
    setRows(updated);
    setEditingSet(new Set());
    setSnapshots({});
    setSaving(false);
    setSavedCount(dirtyIdxs.length);
    setTimeout(() => setSavedCount(0), 3000);
  }

  function handleAddRow() {
    const newIdx = rows.length;
    setRows((prev) => [...prev, blankRow()]);
    setEditingSet((prev) => new Set(Array.from(prev).concat(newIdx)));
  }

  async function handleArchive(idx: number) {
    const row = rows[idx];
    if (!confirm("Archive this entry?")) return;
    if (row.existingId) {
      await fetch(`/api/mom-report/${row.existingId}`, { method: "DELETE" });
    }
    setRows((prev) => prev.filter((_, i) => i !== idx));
    setEditingSet((prev) => { const s = new Set(prev); s.delete(idx); return s; });
    setSelected((prev) => { const s = new Set(prev); s.delete(idx); return s; });
  }

  async function bulkArchive() {
    if (!selected.size || !confirm(`Archive ${selected.size} selected entr${selected.size !== 1 ? "ies" : "y"}?`)) return;
    const idxList = Array.from(selected).sort((a, b) => b - a);
    const idsToDelete = idxList.map((i) => rows[i].existingId).filter((id): id is string => id !== null);
    if (idsToDelete.length > 0) {
      await fetch("/api/mom-report/bulk", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: idsToDelete }) });
    }
    setRows((prev) => prev.filter((_, i) => !selected.has(i)));
    setSelected(new Set());
  }

  async function handleImport(importedRows: Record<string, unknown>[], mode: "update" | "create") {
    setImporting(true);
    const res = await fetch("/api/mom-report/import", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rows: importedRows, mode }) });
    setImporting(false); load();
    return res.ok ? res.json() : undefined;
  }

  function handleExportExcel() {
    exportToExcel(rows.filter((r) => r.existingId).map((r) => ({
      id: r.existingId, campaign: r.campaign, publisher: r.publisherName,
      pubId: r.publisherTrackierId, model: r.model, budget: r.budget, units: r.units,
      rpa: r.rpa, cpa: r.cpa, cost: r.cost, margin: r.margin, marginPct: r.marginPct,
      ioStatus: r.ioStatus, poStatus: r.poStatus, budgetSent: r.budgetSent,
      liveStatus: r.liveStatus, dailyDiscussion: r.dailyDiscussion, remarks: r.remarks,
    })), "mom_report");
  }

  function handleExportCSV() {
    exportToCSV(rows.filter((r) => r.existingId).map((r) => ({
      id: r.existingId, campaign: r.campaign, publisher: r.publisherName,
      model: r.model, budget: r.budget, cost: r.cost, margin: r.margin,
    })), "mom_report");
  }

  const filteredIndices = rows
    .map((r, i) => ({ r, i }))
    .filter(({ r }) =>
      r.campaign.toLowerCase().includes(search.toLowerCase()) ||
      r.publisherName.toLowerCase().includes(search.toLowerCase())
    )
    .map(({ i }) => i);

  const dirtyCount = rows.filter((r) => r.dirty).length;
  const allSelected = filteredIndices.length > 0 && filteredIndices.every((i) => selected.has(i));

  function toggleSelect(idx: number) {
    setSelected((prev) => { const s = new Set(prev); s.has(idx) ? s.delete(idx) : s.add(idx); return s; });
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-gray-900">MOM Loading Report</h1>
          <p className="text-sm text-gray-500 mt-0.5">{rows.filter((r) => r.existingId).length} entries</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={handleAddRow} className="btn-secondary btn-sm">+ Add Row</button>
          <button onClick={handleSaveAll} disabled={saving || dirtyCount === 0} className="btn-primary btn-sm">
            {saving ? "Saving…" : savedCount > 0 ? `Saved ${savedCount} ✓` : dirtyCount > 0 ? `Save All (${dirtyCount})` : "Save All"}
          </button>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 flex-wrap">
        <input className="input max-w-xs" placeholder="Search…" value={search} onChange={(e) => setSearch(e.target.value)} />
        <ImportExportBar onImport={handleImport} onExportExcel={handleExportExcel} onExportCSV={handleExportCSV} templateEntity="mom-report" importing={importing} />
      </div>

      {selected.size > 0 && (
        <div className="flex items-center gap-3 bg-slate-800 text-white px-4 py-2.5 rounded-lg">
          <span className="text-sm font-medium">{selected.size} selected</span>
          <button onClick={bulkArchive} className="text-sm text-red-300 hover:text-red-200 font-medium">Archive selected</button>
          <button onClick={() => setSelected(new Set())} className="text-sm text-slate-400 hover:text-white ml-auto">Clear selection</button>
        </div>
      )}

      <div className="card overflow-x-auto">
        {loading ? (
          <div className="text-center py-10 text-sm text-gray-400">Loading…</div>
        ) : (
          <table className="w-full text-xs border-collapse" style={{ minWidth: "2800px" }}>
            <thead>
              <tr className="bg-gray-50 border-b border-gray-200">
                <th className="w-8 text-center px-2 py-2 text-gray-500 font-medium border-r border-gray-200">
                  <input type="checkbox" checked={allSelected} onChange={(e) => setSelected(e.target.checked ? new Set(filteredIndices) : new Set())} className="w-3.5 h-3.5 rounded" />
                </th>
                <th className="min-w-[80px] text-left px-3 py-2 text-gray-500 font-medium border-r border-gray-200">ID</th>
                <th className="min-w-[180px] text-left px-3 py-2 text-gray-500 font-medium border-r border-gray-200">Campaign</th>
                <th className="min-w-[160px] text-left px-3 py-2 text-gray-500 font-medium border-r border-gray-200">Publisher</th>
                <th className="min-w-[100px] text-left px-3 py-2 text-gray-500 font-medium border-r border-gray-200">Pub ID</th>
                <th className="min-w-[120px] text-left px-3 py-2 text-gray-500 font-medium border-r border-gray-200">Model</th>
                <th className="min-w-[110px] text-left px-3 py-2 text-gray-500 font-medium border-r border-gray-200">GWP</th>
                <th className="min-w-[90px] text-left px-3 py-2 text-gray-500 font-medium border-r border-gray-200">%</th>
                <th className="min-w-[110px] text-left px-3 py-2 text-gray-500 font-medium border-r border-gray-200">Units</th>
                <th className="min-w-[100px] text-left px-3 py-2 text-gray-500 font-medium border-r border-gray-200">RPA</th>
                <th className="min-w-[100px] text-left px-3 py-2 text-gray-500 font-medium border-r border-gray-200">CPA</th>
                <th className="min-w-[110px] text-right px-3 py-2 text-gray-500 font-medium border-r border-gray-200">Budget</th>
                <th className="min-w-[110px] text-right px-3 py-2 text-gray-500 font-medium border-r border-gray-200">Cost</th>
                <th className="min-w-[110px] text-right px-3 py-2 text-gray-500 font-medium border-r border-gray-200">Margin</th>
                <th className="min-w-[90px] text-right px-3 py-2 text-gray-500 font-medium border-r border-gray-200">Margin%</th>
                <th className="min-w-[120px] text-left px-3 py-2 text-gray-500 font-medium border-r border-gray-200">IO Status</th>
                <th className="min-w-[120px] text-left px-3 py-2 text-gray-500 font-medium border-r border-gray-200">PO Status</th>
                <th className="min-w-[80px] text-center px-2 py-2 text-gray-500 font-medium border-r border-gray-200">Budget Sent</th>
                <th className="min-w-[60px] text-center px-2 py-2 text-gray-500 font-medium border-r border-gray-200">Live</th>
                <th className="min-w-[80px] text-center px-2 py-2 text-gray-500 font-medium border-r border-gray-200">Daily Disc.</th>
                <th className="min-w-[180px] text-left px-3 py-2 text-gray-500 font-medium border-r border-gray-200">Remarks</th>
                <th className="min-w-[100px] text-left px-3 py-2 text-gray-500 font-medium border-r border-gray-200">Added By</th>
                <th className="min-w-[120px] text-center px-2 py-2 text-gray-500 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredIndices.length === 0 ? (
                <tr><td colSpan={23} className="text-center py-10 text-gray-400">{rows.length === 0 ? 'No entries — click "+ Add Row"' : "No results"}</td></tr>
              ) : (
                filteredIndices.map((idx, di) => {
                  const row = rows[idx];
                  const isEditing = editingSet.has(idx);
                  const isRevShare = row.model === "RevShare";
                  const isLeadsOrDisb = row.model === "Leads" || row.model === "Disbursal";
                  const marginNum = parseFloat(row.margin);
                  return (
                    <tr key={idx} className={`border-b border-gray-100 ${
                      isEditing ? "bg-blue-50/60" : row.dirty ? "bg-amber-50" : di % 2 === 0 ? "bg-white" : "bg-gray-50/40"
                    } hover:bg-blue-50/30`}>
                      <td className="text-center px-2 py-1.5 border-r border-gray-100">
                        <input type="checkbox" checked={selected.has(idx)} onChange={() => toggleSelect(idx)} className="w-3.5 h-3.5 rounded" />
                      </td>
                      <td className="px-3 py-1.5 font-mono text-gray-400 border-r border-gray-100 whitespace-nowrap">
                        {row.displayId || <span className="italic text-gray-300">new</span>}
                      </td>
                      <td className="px-2 py-1 border-r border-gray-100">{isEditing ? <GI value={row.campaign} onChange={(v) => updateRow(idx, "campaign", v)} placeholder="Campaign" /> : <RO value={row.campaign} />}</td>
                      <td className="px-2 py-1 border-r border-gray-100">
                        {isEditing ? (
                          <select className="w-full text-xs border-0 bg-transparent focus:ring-1 focus:ring-blue-300 rounded px-1 py-0.5 cursor-pointer" value={row.publisherId} onChange={(e) => updateRow(idx, "publisherId", e.target.value)}>
                            <option value="">— Select —</option>
                            {publishers.map((p) => <option key={p.id} value={p.id}>{p.companyName}</option>)}
                          </select>
                        ) : <RO value={row.publisherName} />}
                      </td>
                      <td className="px-3 py-1.5 text-gray-500 border-r border-gray-100 whitespace-nowrap"><RO value={row.publisherTrackierId} /></td>
                      <td className="px-2 py-1 border-r border-gray-100">
                        {isEditing ? <GS value={row.model} onChange={(v) => updateRow(idx, "model", v)} options={MODEL_OPTIONS} /> : (
                          row.model ? <span className="badge badge-blue">{row.model}</span> : <RO value="" />
                        )}
                      </td>
                      <td className="px-2 py-1 border-r border-gray-100">
                        {isEditing && isRevShare ? <GI type="number" value={row.gwp} onChange={(v) => updateRow(idx, "gwp", v)} placeholder="GWP" /> : <RO value={isRevShare ? row.gwp : ""} />}
                      </td>
                      <td className="px-2 py-1 border-r border-gray-100">
                        {isEditing && isRevShare ? <GI type="number" value={row.percentage} onChange={(v) => updateRow(idx, "percentage", v)} placeholder="%" /> : <RO value={isRevShare ? (row.percentage ? row.percentage + "%" : "") : ""} />}
                      </td>
                      <td className="px-2 py-1 border-r border-gray-100">
                        {isEditing && isLeadsOrDisb ? <GI type="number" value={row.units} onChange={(v) => updateRow(idx, "units", v)} placeholder="Units" /> : <RO value={isLeadsOrDisb ? row.units : ""} />}
                      </td>
                      <td className="px-2 py-1 border-r border-gray-100">
                        {isEditing && isLeadsOrDisb ? <GI type="number" value={row.rpa} onChange={(v) => updateRow(idx, "rpa", v)} placeholder="RPA" /> : <RO value={isLeadsOrDisb ? row.rpa : ""} />}
                      </td>
                      <td className="px-2 py-1 border-r border-gray-100">
                        {isEditing && isLeadsOrDisb ? <GI type="number" value={row.cpa} onChange={(v) => updateRow(idx, "cpa", v)} placeholder="CPA" /> : <RO value={isLeadsOrDisb ? row.cpa : ""} />}
                      </td>
                      <td className="px-2 py-1 border-r border-gray-100 text-right font-mono text-gray-600 text-xs">{fmt(row.budget)}</td>
                      <td className="px-2 py-1 border-r border-gray-100 text-right font-mono text-gray-600 text-xs">{fmt(row.cost)}</td>
                      <td className={`px-2 py-1 border-r border-gray-100 text-right font-mono font-medium text-xs ${!row.margin ? "text-gray-300" : marginNum >= 0 ? "text-green-700" : "text-red-600"}`}>{fmt(row.margin)}</td>
                      <td className="px-2 py-1 border-r border-gray-100 text-right font-mono text-gray-600 text-xs">{row.marginPct ? `${parseFloat(row.marginPct).toFixed(1)}%` : "—"}</td>
                      <td className="px-2 py-1 border-r border-gray-100">{isEditing ? <GI value={row.ioStatus} onChange={(v) => updateRow(idx, "ioStatus", v)} placeholder="IO status" /> : <RO value={row.ioStatus} />}</td>
                      <td className="px-2 py-1 border-r border-gray-100">{isEditing ? <GI value={row.poStatus} onChange={(v) => updateRow(idx, "poStatus", v)} placeholder="PO status" /> : <RO value={row.poStatus} />}</td>
                      <td className="px-2 py-1.5 text-center border-r border-gray-100">
                        <input type="checkbox" checked={row.budgetSent} onChange={(e) => updateRow(idx, "budgetSent", e.target.checked)} className="w-3.5 h-3.5 accent-blue-600" disabled={!isEditing} />
                      </td>
                      <td className="px-2 py-1.5 text-center border-r border-gray-100">
                        <input type="checkbox" checked={row.liveStatus} onChange={(e) => updateRow(idx, "liveStatus", e.target.checked)} className="w-3.5 h-3.5 accent-green-600" disabled={!isEditing} />
                      </td>
                      <td className="px-2 py-1.5 text-center border-r border-gray-100">
                        <input type="checkbox" checked={row.dailyDiscussion} onChange={(e) => updateRow(idx, "dailyDiscussion", e.target.checked)} className="w-3.5 h-3.5 accent-blue-600" disabled={!isEditing} />
                      </td>
                      <td className="px-2 py-1 border-r border-gray-100">{isEditing ? <GI value={row.remarks} onChange={(v) => updateRow(idx, "remarks", v)} placeholder="Remarks…" /> : <RO value={row.remarks} />}</td>
                      <td className="px-3 py-1.5 text-gray-400 border-r border-gray-100 whitespace-nowrap">{row.addedBy || "—"}</td>
                      <td className="px-2 py-1.5 text-center">
                        {isEditing ? (
                          <div className="flex items-center justify-center gap-1">
                            <button onClick={() => saveRow(idx)} disabled={saving} className="btn-primary btn-sm !py-0.5 !px-2 text-xs">Save</button>
                            <button onClick={() => cancelEdit(idx)} className="btn-secondary btn-sm !py-0.5 !px-2 text-xs">Cancel</button>
                          </div>
                        ) : (
                          <div className="flex items-center justify-center gap-1">
                            <button onClick={() => startEdit(idx)} className="btn-secondary btn-sm !py-0.5 !px-2 text-xs">Edit</button>
                            <button onClick={() => handleArchive(idx)} className="text-red-400 hover:text-red-600" title="Archive">
                              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                              </svg>
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
