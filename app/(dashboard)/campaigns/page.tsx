"use client";

import { useEffect, useState } from "react";
import EmailModal from "@/components/EmailModal";
import ImportExportBar from "@/components/ImportExportBar";
import { exportToExcel, exportToCSV } from "@/lib/export";
import { buildBulkOutreachEmail } from "@/lib/emailTemplates";
import PublisherPickerModal, { PickablePublisher } from "@/components/PublisherPickerModal";

interface EditableRow {
  existingId: string | null;
  dirty: boolean;
  campaign: string;
  companyAdvertiserName: string;
  clientContactName: string;
  agencyDirect: string;
  emailId: string;
  phoneNumber: string;
  trackierName: string;
  trackierId: string;
  reporting: string;
  reportingFrequency: string;
  billingCycle: string;
  nomenclature: string;
  displayId: string;
  addedBy: string;
}

function blankRow(): EditableRow {
  return {
    existingId: null, dirty: true,
    campaign: "", companyAdvertiserName: "", clientContactName: "",
    agencyDirect: "", emailId: "", phoneNumber: "", trackierName: "",
    trackierId: "", reporting: "", reportingFrequency: "", billingCycle: "",
    nomenclature: "", displayId: "", addedBy: "",
  };
}

function extractTrackierArray(data: unknown, keys: string[] = []): Record<string, unknown>[] {
  if (Array.isArray(data)) return data as Record<string, unknown>[];
  if (!data || typeof data !== "object") return [];
  const obj = data as Record<string, unknown>;
  for (const key of [...keys, "campaigns", "affiliates", "publishers", "data", "items", "results"]) {
    if (Array.isArray(obj[key])) return obj[key] as Record<string, unknown>[];
    if (obj[key] && typeof obj[key] === "object") {
      const nested = extractTrackierArray(obj[key], keys);
      if (nested.length > 0) return nested;
    }
  }
  return [];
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

export default function CampaignsPage() {
  const [rows, setRows] = useState<EditableRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedCount, setSavedCount] = useState(0);
  const [search, setSearch] = useState("");
  const [importing, setImporting] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [editingSet, setEditingSet] = useState<Set<number>>(new Set());
  const [snapshots, setSnapshots] = useState<Record<number, EditableRow>>({});
  const [emailRow, setEmailRow] = useState<EditableRow | null>(null);
  const [showPublisherPicker, setShowPublisherPicker] = useState(false);
  const [showBulkEmail, setShowBulkEmail] = useState(false);
  const [emailTargets, setEmailTargets] = useState<PickablePublisher[]>([]);
  const [publishers, setPublishers] = useState<PickablePublisher[]>([]);
  const [showTrackierSync, setShowTrackierSync] = useState(false);
  const [trackierCampaigns, setTrackierCampaigns] = useState<Array<{ id: string; title: string; status?: string }>>([]);
  const [loadingTrackier, setLoadingTrackier] = useState(false);
  const [trackierError, setTrackierError] = useState<string | null>(null);
  const [selectedTrackierIds, setSelectedTrackierIds] = useState<Set<string>>(new Set());

  async function load() {
    setLoading(true);
    const [campRes, pubRes] = await Promise.all([fetch("/api/campaigns"), fetch("/api/publishers")]);
    const data = await campRes.json();
    const mapped: EditableRow[] = data.map((r: {
      id: string; campaign: string; companyAdvertiserName: string; clientContactName: string | null;
      agencyDirect: string | null; emailId: string | null; phoneNumber: string | null;
      trackierName: string | null; trackierId: string | null; reporting: string | null;
      reportingFrequency: string | null; billingCycle: string | null; nomenclature: string | null;
      createdBy?: { name: string };
    }) => ({
      existingId: r.id, dirty: false,
      campaign: r.campaign || "", companyAdvertiserName: r.companyAdvertiserName || "",
      clientContactName: r.clientContactName || "", agencyDirect: r.agencyDirect || "",
      emailId: r.emailId || "", phoneNumber: r.phoneNumber || "",
      trackierName: r.trackierName || "", trackierId: r.trackierId || "",
      reporting: r.reporting || "", reportingFrequency: r.reportingFrequency || "",
      billingCycle: r.billingCycle || "", nomenclature: r.nomenclature || "",
      displayId: r.id.slice(0, 8) + "…", addedBy: r.createdBy?.name || "",
    }));
    setRows(mapped);
    const pubs = await pubRes.json();
    setPublishers(pubs.map((p: { id: string; companyName: string; emailId: string; publisherContactName?: string }) => ({
      id: p.id, companyName: p.companyName, emailId: p.emailId, publisherContactName: p.publisherContactName,
    })));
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
      campaign: row.campaign, companyAdvertiserName: row.companyAdvertiserName,
      clientContactName: row.clientContactName || null, agencyDirect: row.agencyDirect || null,
      emailId: row.emailId || null, phoneNumber: row.phoneNumber || null,
      trackierName: row.trackierName || null, trackierId: row.trackierId || null,
      reporting: row.reporting || null, reportingFrequency: row.reportingFrequency || null,
      billingCycle: row.billingCycle || null, nomenclature: row.nomenclature || null,
    };
    if (row.existingId) {
      await fetch(`/api/campaigns/${row.existingId}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      setRows((prev) => prev.map((r, i) => i === idx ? { ...r, dirty: false } : r));
    } else {
      const res = await fetch("/api/campaigns", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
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
        campaign: row.campaign, companyAdvertiserName: row.companyAdvertiserName,
        clientContactName: row.clientContactName || null, agencyDirect: row.agencyDirect || null,
        emailId: row.emailId || null, phoneNumber: row.phoneNumber || null,
        trackierName: row.trackierName || null, trackierId: row.trackierId || null,
        reporting: row.reporting || null, reportingFrequency: row.reportingFrequency || null,
        billingCycle: row.billingCycle || null, nomenclature: row.nomenclature || null,
      };
      if (row.existingId) {
        await fetch(`/api/campaigns/${row.existingId}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
        updated[idx] = { ...row, dirty: false };
      } else {
        const res = await fetch("/api/campaigns", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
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

  async function openTrackierSync() {
    setShowTrackierSync(true);
    setLoadingTrackier(true);
    setTrackierError(null);
    setSelectedTrackierIds(new Set());
    try {
      const res = await fetch("/api/trackier?type=campaigns");
      const data = await res.json();
      if (!res.ok) {
        setTrackierError(data.error || "Failed to fetch Trackier campaigns");
        setTrackierCampaigns([]);
      } else {
        const arr = extractTrackierArray(data);
        setTrackierCampaigns(arr.map((c) => ({
          id: String(c.id ?? c._id ?? ""),
          title: String(c.title ?? c.name ?? c.campaign_name ?? ""),
          status: c.status ? String(c.status) : undefined,
        })));
      }
    } catch {
      setTrackierError("Could not reach Trackier");
      setTrackierCampaigns([]);
    }
    setLoadingTrackier(false);
  }

  function importTrackierCampaigns() {
    const toImport = trackierCampaigns.filter((c) => selectedTrackierIds.has(c.id));
    const startIdx = rows.length;
    const newRows: EditableRow[] = toImport.map((c) => ({
      ...blankRow(),
      campaign: c.title, trackierName: c.title, trackierId: c.id,
    }));
    setRows((prev) => [...prev, ...newRows]);
    setEditingSet((prev) => {
      const s = new Set(Array.from(prev));
      newRows.forEach((_, i) => s.add(startIdx + i));
      return s;
    });
    setShowTrackierSync(false);
  }

  async function handleArchive(idx: number) {
    const row = rows[idx];
    if (!confirm("Archive this campaign?")) return;
    if (row.existingId) {
      await fetch(`/api/campaigns/${row.existingId}`, { method: "DELETE" });
    }
    setRows((prev) => prev.filter((_, i) => i !== idx));
    setEditingSet((prev) => { const s = new Set(prev); s.delete(idx); return s; });
    setSelected((prev) => { const s = new Set(prev); s.delete(idx); return s; });
  }

  async function bulkArchive() {
    if (!selected.size || !confirm(`Archive ${selected.size} selected campaign${selected.size !== 1 ? "s" : ""}?`)) return;
    const idxList = Array.from(selected).sort((a, b) => b - a);
    const idsToDelete = idxList.map((i) => rows[i].existingId).filter((id): id is string => id !== null);
    if (idsToDelete.length > 0) {
      await fetch("/api/campaigns/bulk", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: idsToDelete }) });
    }
    setRows((prev) => prev.filter((_, i) => !selected.has(i)));
    setSelected(new Set());
  }

  async function handleImport(importedRows: Record<string, unknown>[], mode: "update" | "create") {
    setImporting(true);
    const res = await fetch("/api/campaigns/import", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rows: importedRows, mode }) });
    setImporting(false); load();
    return res.ok ? res.json() : undefined;
  }

  function handleExportExcel() {
    exportToExcel(rows.filter((r) => r.existingId).map((r) => ({
      id: r.existingId, campaign: r.campaign, companyAdvertiserName: r.companyAdvertiserName,
      clientContactName: r.clientContactName, agencyDirect: r.agencyDirect, emailId: r.emailId,
      phoneNumber: r.phoneNumber, trackierName: r.trackierName, trackierId: r.trackierId,
      reporting: r.reporting, reportingFrequency: r.reportingFrequency, billingCycle: r.billingCycle, nomenclature: r.nomenclature,
    })), "campaigns");
  }

  function handleExportCSV() {
    exportToCSV(rows.filter((r) => r.existingId).map((r) => ({
      id: r.existingId, campaign: r.campaign, companyAdvertiserName: r.companyAdvertiserName,
      clientContactName: r.clientContactName, agencyDirect: r.agencyDirect, emailId: r.emailId, phoneNumber: r.phoneNumber,
    })), "campaigns");
  }

  async function sendCampaignEmail(opts: { to: string; cc: string; bcc: string; subject: string; body: string }) {
    const res = await fetch("/api/email/send", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...opts, type: "campaign", relatedId: emailRow?.existingId }) });
    if (!res.ok) throw new Error("Failed to send email");
  }

  async function sendBulkEmail(opts: { to: string; cc: string; bcc: string; subject: string; body: string }) {
    const res = await fetch("/api/email/send", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...opts, type: "bulk_campaign" }) });
    if (!res.ok) throw new Error("Failed to send email");
  }

  const filteredIndices = rows
    .map((r, i) => ({ r, i }))
    .filter(({ r }) =>
      r.campaign.toLowerCase().includes(search.toLowerCase()) ||
      r.companyAdvertiserName.toLowerCase().includes(search.toLowerCase())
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
          <h1 className="text-xl font-bold text-gray-900">Campaigns</h1>
          <p className="text-sm text-gray-500 mt-0.5">{rows.filter((r) => r.existingId).length} total campaigns</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => setShowPublisherPicker(true)} className="btn-warning btn-sm">Bulk Email</button>
          <button onClick={openTrackierSync} className="btn-secondary btn-sm">⟳ Sync Trackier</button>
          <button onClick={handleAddRow} className="btn-secondary btn-sm">+ Add Row</button>
          <button onClick={handleSaveAll} disabled={saving || dirtyCount === 0} className="btn-primary btn-sm">
            {saving ? "Saving…" : savedCount > 0 ? `Saved ${savedCount} ✓` : dirtyCount > 0 ? `Save All (${dirtyCount})` : "Save All"}
          </button>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 flex-wrap">
        <input className="input max-w-xs" placeholder="Search campaigns…" value={search} onChange={(e) => setSearch(e.target.value)} />
        <ImportExportBar onImport={handleImport} onExportExcel={handleExportExcel} onExportCSV={handleExportCSV} templateEntity="campaigns" importing={importing} />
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
                <th className="min-w-[180px] text-left px-3 py-2 text-gray-500 font-medium border-r border-gray-200">Campaign</th>
                <th className="min-w-[160px] text-left px-3 py-2 text-gray-500 font-medium border-r border-gray-200">Advertiser</th>
                <th className="min-w-[140px] text-left px-3 py-2 text-gray-500 font-medium border-r border-gray-200">Client Contact</th>
                <th className="min-w-[110px] text-left px-3 py-2 text-gray-500 font-medium border-r border-gray-200">Agency/Direct</th>
                <th className="min-w-[170px] text-left px-3 py-2 text-gray-500 font-medium border-r border-gray-200">Email</th>
                <th className="min-w-[120px] text-left px-3 py-2 text-gray-500 font-medium border-r border-gray-200">Phone</th>
                <th className="min-w-[140px] text-left px-3 py-2 text-gray-500 font-medium border-r border-gray-200">Trackier Name</th>
                <th className="min-w-[120px] text-left px-3 py-2 text-gray-500 font-medium border-r border-gray-200">Trackier ID</th>
                <th className="min-w-[120px] text-left px-3 py-2 text-gray-500 font-medium border-r border-gray-200">Reporting</th>
                <th className="min-w-[130px] text-left px-3 py-2 text-gray-500 font-medium border-r border-gray-200">Frequency</th>
                <th className="min-w-[120px] text-left px-3 py-2 text-gray-500 font-medium border-r border-gray-200">Billing Cycle</th>
                <th className="min-w-[160px] text-left px-3 py-2 text-gray-500 font-medium border-r border-gray-200">Nomenclature</th>
                <th className="min-w-[100px] text-left px-3 py-2 text-gray-500 font-medium border-r border-gray-200">Added By</th>
                <th className="min-w-[130px] text-center px-2 py-2 text-gray-500 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredIndices.length === 0 ? (
                <tr><td colSpan={16} className="text-center py-10 text-gray-400">{rows.length === 0 ? 'No campaigns — click "+ Add Row"' : "No results"}</td></tr>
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
                      <td className="px-2 py-1 border-r border-gray-100">{isEditing ? <GI value={row.campaign} onChange={(v) => updateRow(idx, "campaign", v)} placeholder="Campaign name" /> : <RO value={row.campaign} />}</td>
                      <td className="px-2 py-1 border-r border-gray-100">{isEditing ? <GI value={row.companyAdvertiserName} onChange={(v) => updateRow(idx, "companyAdvertiserName", v)} placeholder="Advertiser" /> : <RO value={row.companyAdvertiserName} />}</td>
                      <td className="px-2 py-1 border-r border-gray-100">{isEditing ? <GI value={row.clientContactName} onChange={(v) => updateRow(idx, "clientContactName", v)} placeholder="Contact name" /> : <RO value={row.clientContactName} />}</td>
                      <td className="px-2 py-1 border-r border-gray-100">
                        {isEditing ? <GS value={row.agencyDirect} onChange={(v) => updateRow(idx, "agencyDirect", v)} options={["", "Agency", "Direct"]} /> : <RO value={row.agencyDirect} />}
                      </td>
                      <td className="px-2 py-1 border-r border-gray-100">{isEditing ? <GI value={row.emailId} onChange={(v) => updateRow(idx, "emailId", v)} placeholder="email@example.com" /> : <RO value={row.emailId} />}</td>
                      <td className="px-2 py-1 border-r border-gray-100">{isEditing ? <GI value={row.phoneNumber} onChange={(v) => updateRow(idx, "phoneNumber", v)} placeholder="+91 …" /> : <RO value={row.phoneNumber} />}</td>
                      <td className="px-2 py-1 border-r border-gray-100">{isEditing ? <GI value={row.trackierName} onChange={(v) => updateRow(idx, "trackierName", v)} /> : <RO value={row.trackierName} />}</td>
                      <td className="px-2 py-1 border-r border-gray-100">{isEditing ? <GI value={row.trackierId} onChange={(v) => updateRow(idx, "trackierId", v)} /> : <RO value={row.trackierId} />}</td>
                      <td className="px-2 py-1 border-r border-gray-100">{isEditing ? <GI value={row.reporting} onChange={(v) => updateRow(idx, "reporting", v)} /> : <RO value={row.reporting} />}</td>
                      <td className="px-2 py-1 border-r border-gray-100">{isEditing ? <GI value={row.reportingFrequency} onChange={(v) => updateRow(idx, "reportingFrequency", v)} /> : <RO value={row.reportingFrequency} />}</td>
                      <td className="px-2 py-1 border-r border-gray-100">{isEditing ? <GI value={row.billingCycle} onChange={(v) => updateRow(idx, "billingCycle", v)} /> : <RO value={row.billingCycle} />}</td>
                      <td className="px-2 py-1 border-r border-gray-100">{isEditing ? <GI value={row.nomenclature} onChange={(v) => updateRow(idx, "nomenclature", v)} /> : <RO value={row.nomenclature} />}</td>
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
                            {row.emailId && (
                              <button onClick={() => setEmailRow(row)} title="Email" className="text-green-600 hover:text-green-800">
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                                </svg>
                              </button>
                            )}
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

      {emailRow && (
        <EmailModal
          title={`Email – ${emailRow.campaign}`}
          to={emailRow.emailId}
          cc="Mayur.g@tyroo.com"
          bcc=""
          subject={`Campaign Brief | ${emailRow.campaign} | Tyroo x ${emailRow.companyAdvertiserName}`}
          body={buildBulkOutreachEmail({ senderName: "Tyroo Team", subject: `Campaign Brief – ${emailRow.campaign}` })}
          onSend={sendCampaignEmail}
          onClose={() => setEmailRow(null)}
        />
      )}

      {showPublisherPicker && (
        <PublisherPickerModal
          publishers={publishers}
          title="Select Publishers to Email"
          onConfirm={(sel) => { setEmailTargets(sel); setShowPublisherPicker(false); setShowBulkEmail(true); }}
          onClose={() => setShowPublisherPicker(false)}
        />
      )}

      {showBulkEmail && (
        <EmailModal
          title={`Bulk Email – ${emailTargets.length} Publisher${emailTargets.length !== 1 ? "s" : ""}`}
          to="sagar.r@tyroo.com"
          cc="Mayur.g@tyroo.com"
          bcc={emailTargets.map((p) => p.emailId).join(", ")}
          subject={`Campaign Update | Tyroo Digital`}
          body={buildBulkOutreachEmail({ senderName: "Tyroo Team", subject: "Campaign Update" })}
          onSend={sendBulkEmail}
          onClose={() => setShowBulkEmail(false)}
          mergeRecipients={emailTargets}
        />
      )}

      {showTrackierSync && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-2xl max-h-[80vh] flex flex-col">
            <div className="flex items-center justify-between px-5 py-4 border-b">
              <h2 className="text-base font-semibold text-gray-900">Sync Campaigns from Trackier</h2>
              <button onClick={() => setShowTrackierSync(false)} className="text-gray-400 hover:text-gray-600 text-lg leading-none">✕</button>
            </div>
            <div className="flex-1 overflow-y-auto p-4">
              {loadingTrackier ? (
                <div className="text-center py-12 text-sm text-gray-400">Fetching from Trackier…</div>
              ) : trackierError ? (
                <div className="text-center py-12">
                  <p className="text-sm text-red-600 font-medium">{trackierError}</p>
                  <p className="text-xs text-gray-400 mt-1">Check Settings → Trackier Integration</p>
                </div>
              ) : trackierCampaigns.length === 0 ? (
                <div className="text-center py-12 text-sm text-gray-400">No campaigns found in Trackier</div>
              ) : (
                <>
                  <div className="flex items-center justify-between mb-3">
                    <p className="text-sm text-gray-600">{trackierCampaigns.length} campaigns found</p>
                    <button onClick={() => setSelectedTrackierIds(new Set(trackierCampaigns.map((c) => c.id)))} className="text-xs text-blue-600 hover:text-blue-800">Select all</button>
                  </div>
                  <div className="space-y-1">
                    {trackierCampaigns.map((c) => (
                      <label key={c.id} className="flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-gray-50 cursor-pointer border border-gray-100">
                        <input type="checkbox" checked={selectedTrackierIds.has(c.id)} onChange={() => setSelectedTrackierIds((prev) => { const s = new Set(prev); s.has(c.id) ? s.delete(c.id) : s.add(c.id); return s; })} className="w-4 h-4 rounded" />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-gray-800 truncate">{c.title || "Untitled"}</p>
                          <p className="text-xs text-gray-400">ID: {c.id}{c.status ? ` · ${c.status}` : ""}</p>
                        </div>
                      </label>
                    ))}
                  </div>
                </>
              )}
            </div>
            {!loadingTrackier && !trackierError && trackierCampaigns.length > 0 && (
              <div className="px-5 py-3 border-t flex items-center justify-between">
                <p className="text-xs text-gray-500">{selectedTrackierIds.size} selected</p>
                <div className="flex gap-2">
                  <button onClick={() => setShowTrackierSync(false)} className="btn-secondary btn-sm">Cancel</button>
                  <button onClick={importTrackierCampaigns} disabled={selectedTrackierIds.size === 0} className="btn-primary btn-sm">
                    Import {selectedTrackierIds.size > 0 ? `${selectedTrackierIds.size} ` : ""}Selected
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
