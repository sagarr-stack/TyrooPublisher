"use client";

import { useEffect, useState } from "react";
import ImportExportBar from "@/components/ImportExportBar";
import { exportToExcel, exportToCSV } from "@/lib/export";

interface EditableRow {
  existingId: string | null;
  dirty: boolean;
  companyName: string;
  contactName: string;
  emailId: string;
  phoneNumber: string;
  website: string;
  vertical: string;
  trafficType: string;
  stage: string;
  priority: string;
  followUpDate: string;
  lastContact: string;
  notes: string;
  displayId: string;
  addedBy: string;
}

const STAGE_OPTIONS = ["", "Lead", "Contacted", "Interested", "Negotiating", "Onboarded", "Rejected"];
const PRIORITY_OPTIONS = ["", "High", "Medium", "Low"];
const VERTICAL_OPTIONS = ["", "Finance", "Insurance", "E-commerce", "Gaming", "Education", "Health", "Travel", "Other"];
const STAGE_FILTER_OPTS = ["Lead", "Contacted", "Interested", "Negotiating", "Onboarded", "Rejected"];

function blankRow(): EditableRow {
  return {
    existingId: null, dirty: true,
    companyName: "", contactName: "", emailId: "", phoneNumber: "", website: "",
    vertical: "", trafficType: "", stage: "", priority: "", followUpDate: "",
    lastContact: "", notes: "", displayId: "", addedBy: "",
  };
}

function GI({ value, onChange, placeholder, type = "text" }: { value: string; onChange: (v: string) => void; placeholder?: string; type?: string }) {
  return (
    <input
      type={type}
      className="w-full text-xs border-0 bg-transparent focus:ring-1 focus:ring-blue-300 rounded px-1 py-0.5"
      value={value}
      onChange={(e) => onChange(e.target.value)}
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

const priorityColor = (p: string) =>
  p === "High" ? "badge-red" : p === "Medium" ? "badge-yellow" : "badge-gray";

const stageColor = (s: string) =>
  s === "Onboarded" ? "badge-green" : s === "Rejected" ? "badge-red" :
  s === "Interested" || s === "Negotiating" ? "badge-blue" : "badge-gray";

export default function PublisherOutreachPage() {
  const [rows, setRows] = useState<EditableRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedCount, setSavedCount] = useState(0);
  const [importing, setImporting] = useState(false);
  const [search, setSearch] = useState("");
  const [stageFilter, setStageFilter] = useState("");
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [editingSet, setEditingSet] = useState<Set<number>>(new Set());
  const [snapshots, setSnapshots] = useState<Record<number, EditableRow>>({});

  async function load() {
    setLoading(true);
    const res = await fetch("/api/publisher-outreach");
    const data = await res.json();
    const mapped: EditableRow[] = data.map((r: {
      id: string; companyName: string; contactName: string | null; emailId: string | null;
      phoneNumber: string | null; website: string | null; vertical: string | null;
      trafficType: string | null; stage: string | null; priority: string | null;
      followUpDate: string | null; lastContact: string | null; notes: string | null;
      createdBy?: { name: string };
    }) => ({
      existingId: r.id, dirty: false,
      companyName: r.companyName || "", contactName: r.contactName || "",
      emailId: r.emailId || "", phoneNumber: r.phoneNumber || "",
      website: r.website || "", vertical: r.vertical || "",
      trafficType: r.trafficType || "", stage: r.stage || "",
      priority: r.priority || "",
      followUpDate: r.followUpDate ? r.followUpDate.slice(0, 10) : "",
      lastContact: r.lastContact ? r.lastContact.slice(0, 10) : "",
      notes: r.notes || "", displayId: r.id.slice(0, 8) + "…", addedBy: r.createdBy?.name || "",
    }));
    setRows(mapped);
    setEditingSet(new Set());
    setSnapshots({});
    setLoading(false);
    setSelected(new Set());
  }

  useEffect(() => { load(); }, []);

  function updateRow(idx: number, field: keyof EditableRow, value: string) {
    setRows((prev) => prev.map((r, i) => i === idx ? { ...r, [field]: value, dirty: true } : r));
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
      companyName: row.companyName, contactName: row.contactName || null,
      emailId: row.emailId || null, phoneNumber: row.phoneNumber || null,
      website: row.website || null, vertical: row.vertical || null,
      trafficType: row.trafficType || null, stage: row.stage || null,
      priority: row.priority || null, followUpDate: row.followUpDate || null,
      lastContact: row.lastContact || null, notes: row.notes || null,
    };
    if (row.existingId) {
      await fetch(`/api/publisher-outreach/${row.existingId}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      setRows((prev) => prev.map((r, i) => i === idx ? { ...r, dirty: false } : r));
    } else {
      const res = await fetch("/api/publisher-outreach", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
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
        companyName: row.companyName, contactName: row.contactName || null,
        emailId: row.emailId || null, phoneNumber: row.phoneNumber || null,
        website: row.website || null, vertical: row.vertical || null,
        trafficType: row.trafficType || null, stage: row.stage || null,
        priority: row.priority || null, followUpDate: row.followUpDate || null,
        lastContact: row.lastContact || null, notes: row.notes || null,
      };
      if (row.existingId) {
        await fetch(`/api/publisher-outreach/${row.existingId}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
        updated[idx] = { ...row, dirty: false };
      } else {
        const res = await fetch("/api/publisher-outreach", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
        const created = await res.json();
        updated[idx] = { ...row, existingId: created.id, displayId: created.id.slice(0, 8) + "…", addedBy: created.createdBy?.name || "", dirty: false };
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
    if (!confirm("Archive this record?")) return;
    if (row.existingId) {
      await fetch(`/api/publisher-outreach/${row.existingId}`, { method: "DELETE" });
    }
    setRows((prev) => prev.filter((_, i) => i !== idx));
    setEditingSet((prev) => { const s = new Set(prev); s.delete(idx); return s; });
    setSelected((prev) => { const s = new Set(prev); s.delete(idx); return s; });
  }

  async function bulkArchive() {
    if (!selected.size || !confirm(`Archive ${selected.size} selected record${selected.size !== 1 ? "s" : ""}?`)) return;
    const idxList = Array.from(selected).sort((a, b) => b - a);
    const idsToDelete = idxList.map((i) => rows[i].existingId).filter((id): id is string => id !== null);
    if (idsToDelete.length > 0) {
      await fetch("/api/publisher-outreach/bulk", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: idsToDelete }) });
    }
    setRows((prev) => prev.filter((_, i) => !selected.has(i)));
    setSelected(new Set());
  }

  async function handleImport(importedRows: Record<string, unknown>[], mode: "update" | "create") {
    setImporting(true);
    const res = await fetch("/api/publisher-outreach/import", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rows: importedRows, mode }) });
    setImporting(false); load();
    return res.ok ? res.json() : undefined;
  }

  function handleExportExcel() {
    exportToExcel(rows.filter((r) => r.existingId).map((r) => ({
      id: r.existingId, companyName: r.companyName, contactName: r.contactName,
      emailId: r.emailId, phoneNumber: r.phoneNumber, website: r.website,
      vertical: r.vertical, trafficType: r.trafficType, stage: r.stage,
      priority: r.priority, notes: r.notes, followUpDate: r.followUpDate, lastContact: r.lastContact,
    })), "publisher_outreach");
  }

  function handleExportCSV() {
    exportToCSV(rows.filter((r) => r.existingId).map((r) => ({
      id: r.existingId, companyName: r.companyName, contactName: r.contactName,
      emailId: r.emailId, stage: r.stage, priority: r.priority,
    })), "publisher_outreach");
  }

  const filteredIndices = rows
    .map((r, i) => ({ r, i }))
    .filter(({ r }) => {
      const matchSearch =
        r.companyName.toLowerCase().includes(search.toLowerCase()) ||
        r.contactName.toLowerCase().includes(search.toLowerCase()) ||
        r.emailId.toLowerCase().includes(search.toLowerCase());
      const matchStage = !stageFilter || r.stage === stageFilter;
      return matchSearch && matchStage;
    })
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
          <h1 className="text-xl font-bold text-gray-900">Publisher BD Outreach</h1>
          <p className="text-sm text-gray-500 mt-0.5">{rows.filter((r) => r.existingId).length} publishers in pipeline</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={handleAddRow} className="btn-secondary btn-sm">+ Add Row</button>
          <button onClick={handleSaveAll} disabled={saving || dirtyCount === 0} className="btn-primary btn-sm">
            {saving ? "Saving…" : savedCount > 0 ? `Saved ${savedCount} ✓` : dirtyCount > 0 ? `Save All (${dirtyCount})` : "Save All"}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-3 lg:grid-cols-6 gap-3">
        {STAGE_FILTER_OPTS.map((s) => {
          const count = rows.filter((r) => r.stage === s).length;
          return (
            <button key={s} onClick={() => setStageFilter(stageFilter === s ? "" : s)}
              className={`card p-3 text-center transition-all hover:shadow-md ${stageFilter === s ? "ring-2 ring-blue-500" : ""}`}>
              <p className="text-lg font-bold text-gray-800">{count}</p>
              <p className="text-xs text-gray-500">{s}</p>
            </button>
          );
        })}
      </div>

      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2">
          <input className="input max-w-xs" placeholder="Search publishers…" value={search} onChange={(e) => setSearch(e.target.value)} />
          <select className="select w-40" value={stageFilter} onChange={(e) => setStageFilter(e.target.value)}>
            <option value="">All Stages</option>
            {STAGE_FILTER_OPTS.map((s) => <option key={s}>{s}</option>)}
          </select>
        </div>
        <ImportExportBar onImport={handleImport} onExportExcel={handleExportExcel} onExportCSV={handleExportCSV} templateEntity="publisher-outreach" importing={importing} />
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
          <table className="w-full text-xs border-collapse" style={{ minWidth: "2400px" }}>
            <thead>
              <tr className="bg-gray-50 border-b border-gray-200">
                <th className="w-8 text-center px-2 py-2 text-gray-500 font-medium border-r border-gray-200">
                  <input type="checkbox" checked={allSelected} onChange={(e) => setSelected(e.target.checked ? new Set(filteredIndices) : new Set())} className="w-3.5 h-3.5 rounded" />
                </th>
                <th className="min-w-[80px] text-left px-3 py-2 text-gray-500 font-medium border-r border-gray-200">ID</th>
                <th className="min-w-[160px] text-left px-3 py-2 text-gray-500 font-medium border-r border-gray-200">Company Name</th>
                <th className="min-w-[140px] text-left px-3 py-2 text-gray-500 font-medium border-r border-gray-200">Contact</th>
                <th className="min-w-[170px] text-left px-3 py-2 text-gray-500 font-medium border-r border-gray-200">Email</th>
                <th className="min-w-[120px] text-left px-3 py-2 text-gray-500 font-medium border-r border-gray-200">Phone</th>
                <th className="min-w-[140px] text-left px-3 py-2 text-gray-500 font-medium border-r border-gray-200">Website</th>
                <th className="min-w-[130px] text-left px-3 py-2 text-gray-500 font-medium border-r border-gray-200">Vertical</th>
                <th className="min-w-[140px] text-left px-3 py-2 text-gray-500 font-medium border-r border-gray-200">Traffic Type</th>
                <th className="min-w-[130px] text-left px-3 py-2 text-gray-500 font-medium border-r border-gray-200">Stage</th>
                <th className="min-w-[110px] text-left px-3 py-2 text-gray-500 font-medium border-r border-gray-200">Priority</th>
                <th className="min-w-[130px] text-left px-3 py-2 text-gray-500 font-medium border-r border-gray-200">Follow-up Date</th>
                <th className="min-w-[130px] text-left px-3 py-2 text-gray-500 font-medium border-r border-gray-200">Last Contact</th>
                <th className="min-w-[200px] text-left px-3 py-2 text-gray-500 font-medium border-r border-gray-200">Notes</th>
                <th className="min-w-[100px] text-left px-3 py-2 text-gray-500 font-medium border-r border-gray-200">Added By</th>
                <th className="min-w-[120px] text-center px-2 py-2 text-gray-500 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredIndices.length === 0 ? (
                <tr><td colSpan={16} className="text-center py-10 text-gray-400">{rows.length === 0 ? 'No records — click "+ Add Row"' : "No results"}</td></tr>
              ) : (
                filteredIndices.map((idx, di) => {
                  const row = rows[idx];
                  const isEditing = editingSet.has(idx);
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
                      <td className="px-2 py-1 border-r border-gray-100">{isEditing ? <GI value={row.companyName} onChange={(v) => updateRow(idx, "companyName", v)} placeholder="Company name" /> : <RO value={row.companyName} />}</td>
                      <td className="px-2 py-1 border-r border-gray-100">{isEditing ? <GI value={row.contactName} onChange={(v) => updateRow(idx, "contactName", v)} placeholder="Contact name" /> : <RO value={row.contactName} />}</td>
                      <td className="px-2 py-1 border-r border-gray-100">{isEditing ? <GI value={row.emailId} onChange={(v) => updateRow(idx, "emailId", v)} placeholder="email@example.com" /> : <RO value={row.emailId} />}</td>
                      <td className="px-2 py-1 border-r border-gray-100">{isEditing ? <GI value={row.phoneNumber} onChange={(v) => updateRow(idx, "phoneNumber", v)} placeholder="+91 …" /> : <RO value={row.phoneNumber} />}</td>
                      <td className="px-2 py-1 border-r border-gray-100">{isEditing ? <GI value={row.website} onChange={(v) => updateRow(idx, "website", v)} placeholder="https://…" /> : <RO value={row.website} />}</td>
                      <td className="px-2 py-1 border-r border-gray-100">
                        {isEditing ? <GS value={row.vertical} onChange={(v) => updateRow(idx, "vertical", v)} options={VERTICAL_OPTIONS} /> : <RO value={row.vertical} />}
                      </td>
                      <td className="px-2 py-1 border-r border-gray-100">{isEditing ? <GI value={row.trafficType} onChange={(v) => updateRow(idx, "trafficType", v)} placeholder="Display, Native…" /> : <RO value={row.trafficType} />}</td>
                      <td className="px-2 py-1 border-r border-gray-100">
                        {isEditing ? (
                          <div className={row.stage ? `badge ${stageColor(row.stage)} !py-0 !px-0 w-full` : "w-full"}>
                            <GS value={row.stage} onChange={(v) => updateRow(idx, "stage", v)} options={STAGE_OPTIONS} />
                          </div>
                        ) : (
                          row.stage ? <span className={`badge ${stageColor(row.stage)}`}>{row.stage}</span> : <RO value="" />
                        )}
                      </td>
                      <td className="px-2 py-1 border-r border-gray-100">
                        {isEditing ? (
                          <div className={row.priority ? `badge ${priorityColor(row.priority)} !py-0 !px-0 w-full` : "w-full"}>
                            <GS value={row.priority} onChange={(v) => updateRow(idx, "priority", v)} options={PRIORITY_OPTIONS} />
                          </div>
                        ) : (
                          row.priority ? <span className={`badge ${priorityColor(row.priority)}`}>{row.priority}</span> : <RO value="" />
                        )}
                      </td>
                      <td className="px-2 py-1 border-r border-gray-100">{isEditing ? <GI type="date" value={row.followUpDate} onChange={(v) => updateRow(idx, "followUpDate", v)} /> : <RO value={row.followUpDate ? new Date(row.followUpDate).toLocaleDateString() : ""} />}</td>
                      <td className="px-2 py-1 border-r border-gray-100">{isEditing ? <GI type="date" value={row.lastContact} onChange={(v) => updateRow(idx, "lastContact", v)} /> : <RO value={row.lastContact ? new Date(row.lastContact).toLocaleDateString() : ""} />}</td>
                      <td className="px-2 py-1 border-r border-gray-100">{isEditing ? <GI value={row.notes} onChange={(v) => updateRow(idx, "notes", v)} placeholder="Notes…" /> : <RO value={row.notes} />}</td>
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
