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
  companyName: string;
  publisherContactName: string;
  emailId: string;
  phoneNumber: string;
  trackierName: string;
  trackierId: string;
  publisherNomenclature: string;
  displayId: string;
  addedBy: string;
}

function extractTrackierArray(data: unknown, keys: string[] = []): Record<string, unknown>[] {
  if (Array.isArray(data)) return data as Record<string, unknown>[];
  if (!data || typeof data !== "object") return [];
  const obj = data as Record<string, unknown>;
  for (const key of [...keys, "publishers", "affiliates", "campaigns", "data", "items", "results"]) {
    if (Array.isArray(obj[key])) return obj[key] as Record<string, unknown>[];
    if (obj[key] && typeof obj[key] === "object") {
      const nested = extractTrackierArray(obj[key], keys);
      if (nested.length > 0) return nested;
    }
  }
  return [];
}

function GI({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <input
      className="w-full text-xs border-0 bg-transparent focus:ring-1 focus:ring-blue-300 rounded px-1 py-0.5"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
    />
  );
}

function RO({ value }: { value: string }) {
  return <span className="px-1 text-gray-700 text-xs">{value || <span className="text-gray-300">—</span>}</span>;
}

export default function PublishersPage() {
  const [editableRows, setEditableRows] = useState<EditableRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedCount, setSavedCount] = useState(0);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [editingSet, setEditingSet] = useState<Set<number>>(new Set());
  const [snapshots, setSnapshots] = useState<Record<number, EditableRow>>({});

  const [emailIdx, setEmailIdx] = useState<number | null>(null);
  const [showPublisherPicker, setShowPublisherPicker] = useState(false);
  const [showBulkEmail, setShowBulkEmail] = useState(false);
  const [emailTargets, setEmailTargets] = useState<PickablePublisher[]>([]);
  const [importing, setImporting] = useState(false);
  const [showTrackierSync, setShowTrackierSync] = useState(false);
  const [trackierPublishers, setTrackierPublishers] = useState<Array<{ id: string; name: string; email?: string; status?: string }>>([]);
  const [loadingTrackier, setLoadingTrackier] = useState(false);
  const [trackierError, setTrackierError] = useState<string | null>(null);
  const [selectedTrackierIds, setSelectedTrackierIds] = useState<Set<string>>(new Set());

  async function load() {
    setLoading(true);
    const res = await fetch("/api/publishers");
    const data = await res.json();
    setEditableRows(
      data.map((r: { id: string; companyName: string; publisherContactName?: string; emailId: string; phoneNumber?: string; trackierName?: string; trackierId?: string; publisherNomenclature?: string; createdBy?: { name: string } }) => ({
        existingId: r.id, dirty: false,
        companyName: r.companyName, publisherContactName: r.publisherContactName || "",
        emailId: r.emailId || "", phoneNumber: r.phoneNumber || "",
        trackierName: r.trackierName || "", trackierId: r.trackierId || "",
        publisherNomenclature: r.publisherNomenclature || "", displayId: r.id, addedBy: r.createdBy?.name || "",
      }))
    );
    setEditingSet(new Set());
    setSnapshots({});
    setLoading(false);
  }

  useEffect(() => { load(); }, []);

  function updateRow(idx: number, field: keyof EditableRow, value: string) {
    setEditableRows((prev) => prev.map((r, i) => i === idx ? { ...r, [field]: value, dirty: true } : r));
  }

  function startEdit(idx: number) {
    setEditingSet((prev) => new Set(Array.from(prev).concat(idx)));
    setSnapshots((prev) => ({ ...prev, [idx]: { ...editableRows[idx] } }));
  }

  function cancelEdit(idx: number) {
    setEditingSet((prev) => { const s = new Set(prev); s.delete(idx); return s; });
    if (snapshots[idx]) {
      setEditableRows((prev) => prev.map((r, i) => i === idx ? { ...snapshots[idx], dirty: false } : r));
      setSnapshots((prev) => { const s = { ...prev }; delete s[idx]; return s; });
    } else {
      setEditableRows((prev) => prev.filter((_, i) => i !== idx));
    }
  }

  async function saveRow(idx: number) {
    const row = editableRows[idx];
    setSaving(true);
    const payload = {
      companyName: row.companyName, publisherContactName: row.publisherContactName || null,
      emailId: row.emailId, phoneNumber: row.phoneNumber || null,
      trackierName: row.trackierName || null, trackierId: row.trackierId || null,
      publisherNomenclature: row.publisherNomenclature || null,
    };
    if (row.existingId) {
      await fetch(`/api/publishers/${row.existingId}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      setEditableRows((prev) => prev.map((r, i) => i === idx ? { ...r, dirty: false } : r));
    } else {
      const res = await fetch("/api/publishers", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const created = await res.json();
      setEditableRows((prev) => prev.map((r, i) => i === idx ? { ...r, existingId: created.id, displayId: created.id, addedBy: created.createdBy?.name || "", dirty: false } : r));
    }
    setEditingSet((prev) => { const s = new Set(prev); s.delete(idx); return s; });
    setSnapshots((prev) => { const s = { ...prev }; delete s[idx]; return s; });
    setSaving(false);
    setSavedCount((n) => n + 1);
    setTimeout(() => setSavedCount(0), 3000);
  }

  async function handleSaveAll() {
    const dirtyIdxs = editableRows.map((r, i) => ({ r, i })).filter(({ r }) => r.dirty).map(({ i }) => i);
    if (!dirtyIdxs.length) return;
    setSaving(true);
    const updated = [...editableRows];
    for (const idx of dirtyIdxs) {
      const row = editableRows[idx];
      const payload = {
        companyName: row.companyName, publisherContactName: row.publisherContactName || null,
        emailId: row.emailId, phoneNumber: row.phoneNumber || null,
        trackierName: row.trackierName || null, trackierId: row.trackierId || null,
        publisherNomenclature: row.publisherNomenclature || null,
      };
      if (row.existingId) {
        await fetch(`/api/publishers/${row.existingId}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
        updated[idx] = { ...row, dirty: false };
      } else {
        const res = await fetch("/api/publishers", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
        const created = await res.json();
        updated[idx] = { ...row, existingId: created.id, displayId: created.id, dirty: false };
      }
    }
    setEditableRows(updated);
    setEditingSet(new Set());
    setSnapshots({});
    setSaving(false);
    setSavedCount(dirtyIdxs.length);
    setTimeout(() => setSavedCount(0), 3000);
  }

  function handleAddRow() {
    const newIdx = editableRows.length;
    setEditableRows((prev) => [...prev, {
      existingId: null, dirty: true, companyName: "", publisherContactName: "",
      emailId: "", phoneNumber: "", trackierName: "", trackierId: "",
      publisherNomenclature: "", displayId: "", addedBy: "",
    }]);
    setEditingSet((prev) => new Set(Array.from(prev).concat(newIdx)));
  }

  async function openTrackierSync() {
    setShowTrackierSync(true);
    setLoadingTrackier(true);
    setTrackierError(null);
    setSelectedTrackierIds(new Set());
    try {
      const res = await fetch("/api/trackier?type=publishers");
      const data = await res.json();
      if (!res.ok) {
        setTrackierError(data.error || "Failed to fetch Trackier publishers");
        setTrackierPublishers([]);
      } else {
        const arr = extractTrackierArray(data);
        setTrackierPublishers(arr.map((p) => ({
          id: String(p.id ?? p._id ?? ""),
          name: String(p.company ?? p.name ?? p.company_name ?? p.username ?? ""),
          email: p.email ? String(p.email) : undefined,
          status: p.status ? String(p.status) : undefined,
        })));
      }
    } catch {
      setTrackierError("Could not reach Trackier");
      setTrackierPublishers([]);
    }
    setLoadingTrackier(false);
  }

  function importTrackierPublishers() {
    const toImport = trackierPublishers.filter((p) => selectedTrackierIds.has(p.id));
    const startIdx = editableRows.length;
    const newRows: EditableRow[] = toImport.map((p) => ({
      existingId: null, dirty: true,
      companyName: p.name, publisherContactName: "",
      emailId: p.email || "", phoneNumber: "",
      trackierName: p.name, trackierId: p.id,
      publisherNomenclature: "", displayId: "", addedBy: "",
    }));
    setEditableRows((prev) => [...prev, ...newRows]);
    setEditingSet((prev) => {
      const s = new Set(Array.from(prev));
      newRows.forEach((_, i) => s.add(startIdx + i));
      return s;
    });
    setShowTrackierSync(false);
  }

  async function handleArchive(idx: number) {
    const row = editableRows[idx];
    if (row.existingId) {
      if (!confirm("Archive this publisher? Data is preserved.")) return;
      await fetch(`/api/publishers/${row.existingId}`, { method: "DELETE" });
    }
    setEditableRows((prev) => prev.filter((_, i) => i !== idx));
    setEditingSet((prev) => { const s = new Set(prev); s.delete(idx); return s; });
    setSelected((prev) => { const s = new Set(prev); s.delete(idx); return s; });
  }

  async function bulkArchive() {
    const idxs = Array.from(selected);
    if (!idxs.length || !confirm(`Archive ${idxs.length} publisher${idxs.length !== 1 ? "s" : ""}?`)) return;
    const existingIds = idxs.map((i) => editableRows[i].existingId).filter(Boolean) as string[];
    if (existingIds.length) {
      await fetch("/api/publishers/bulk", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: existingIds }) });
    }
    setEditableRows((prev) => prev.filter((_, i) => !selected.has(i)));
    setSelected(new Set());
  }

  function toggleSelect(idx: number) {
    setSelected((prev) => { const s = new Set(prev); s.has(idx) ? s.delete(idx) : s.add(idx); return s; });
  }

  async function handleImport(rows: Record<string, unknown>[], mode: "update" | "create") {
    setImporting(true);
    const res = await fetch("/api/publishers/import", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rows, mode }) });
    setImporting(false);
    load();
    return res.ok ? res.json() : undefined;
  }

  function handleExportExcel() {
    exportToExcel(editableRows.filter((r) => r.existingId).map((r) => ({
      id: r.displayId, companyName: r.companyName, publisherContactName: r.publisherContactName,
      emailId: r.emailId, phoneNumber: r.phoneNumber, trackierName: r.trackierName,
      trackierId: r.trackierId, publisherNomenclature: r.publisherNomenclature, addedBy: r.addedBy,
    })), "publishers");
  }

  function handleExportCSV() {
    exportToCSV(editableRows.filter((r) => r.existingId).map((r) => ({
      id: r.displayId, companyName: r.companyName, publisherContactName: r.publisherContactName,
      emailId: r.emailId, phoneNumber: r.phoneNumber, trackierName: r.trackierName, trackierId: r.trackierId,
    })), "publishers");
  }

  async function sendSingleEmail(opts: { to: string; cc: string; bcc: string; subject: string; body: string }) {
    const row = emailIdx !== null ? editableRows[emailIdx] : null;
    const res = await fetch("/api/email/send", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...opts, type: "publisher_outreach", relatedId: row?.existingId }) });
    if (!res.ok) throw new Error("Failed to send email");
  }

  async function sendBulkEmail(opts: { to: string; cc: string; bcc: string; subject: string; body: string }) {
    const res = await fetch("/api/email/send", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...opts, type: "bulk_publisher" }) });
    if (!res.ok) throw new Error("Failed to send email");
  }

  const displayRows = editableRows.map((r, i) => ({ ...r, _idx: i })).filter((r) =>
    !search || r.companyName.toLowerCase().includes(search.toLowerCase()) ||
    r.emailId.toLowerCase().includes(search.toLowerCase()) ||
    r.trackierName.toLowerCase().includes(search.toLowerCase())
  );

  const dirtyCount = editableRows.filter((r) => r.dirty).length;
  const emailRow = emailIdx !== null ? editableRows[emailIdx] : null;

  const pickablePublishers: PickablePublisher[] = editableRows
    .filter((r) => r.existingId && r.emailId)
    .map((r) => ({ id: r.existingId!, companyName: r.companyName, emailId: r.emailId, publisherContactName: r.publisherContactName || undefined }));

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Publishers</h1>
          <p className="text-sm text-gray-500 mt-0.5">{editableRows.filter((r) => r.existingId).length} total publishers</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => setShowPublisherPicker(true)} className="btn-warning btn-sm">Bulk Email</button>
          <button onClick={openTrackierSync} className="btn-secondary btn-sm">⟳ Sync Trackier</button>
          <button onClick={handleAddRow} className="btn-secondary btn-sm">+ Add Row</button>
          <button onClick={handleSaveAll} disabled={saving || dirtyCount === 0} className="btn-primary btn-sm">
            {saving ? "Saving…" : savedCount > 0 ? `Saved ${savedCount} ✓` : `Save All${dirtyCount > 0 ? ` (${dirtyCount})` : ""}`}
          </button>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 flex-wrap">
        <input className="input max-w-xs" placeholder="Search publishers..." value={search} onChange={(e) => setSearch(e.target.value)} />
        <ImportExportBar onImport={handleImport} onExportExcel={handleExportExcel} onExportCSV={handleExportCSV} templateEntity="publishers" importing={importing} />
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
          <div className="text-center py-10 text-gray-400 text-sm">Loading...</div>
        ) : (
          <table className="w-full text-xs border-collapse" style={{ minWidth: "1400px" }}>
            <thead>
              <tr className="bg-gray-50 border-b border-gray-200">
                <th className="w-8 px-3 py-2 text-center border-r border-gray-200">
                  <input type="checkbox" className="w-3.5 h-3.5 rounded"
                    checked={displayRows.length > 0 && displayRows.every((r) => selected.has(r._idx))}
                    onChange={(e) => setSelected(e.target.checked ? new Set(displayRows.map((r) => r._idx)) : new Set())}
                  />
                </th>
                <th className="px-3 py-2 text-left text-gray-500 font-medium w-24 border-r border-gray-200">ID</th>
                <th className="px-3 py-2 text-left text-gray-500 font-medium min-w-[160px] border-r border-gray-200">Company Name *</th>
                <th className="px-3 py-2 text-left text-gray-500 font-medium min-w-[140px] border-r border-gray-200">Contact Name</th>
                <th className="px-3 py-2 text-left text-gray-500 font-medium min-w-[170px] border-r border-gray-200">Email ID *</th>
                <th className="px-3 py-2 text-left text-gray-500 font-medium min-w-[120px] border-r border-gray-200">Phone</th>
                <th className="px-3 py-2 text-left text-gray-500 font-medium min-w-[130px] border-r border-gray-200">Trackier Name</th>
                <th className="px-3 py-2 text-left text-gray-500 font-medium min-w-[110px] border-r border-gray-200">Trackier ID</th>
                <th className="px-3 py-2 text-left text-gray-500 font-medium min-w-[150px] border-r border-gray-200">Nomenclature</th>
                <th className="px-3 py-2 text-left text-gray-500 font-medium min-w-[100px] border-r border-gray-200">Added By</th>
                <th className="px-3 py-2 text-center text-gray-500 font-medium w-32">Actions</th>
              </tr>
            </thead>
            <tbody>
              {displayRows.length === 0 ? (
                <tr><td colSpan={11} className="text-center py-10 text-gray-400">No publishers found</td></tr>
              ) : (
                displayRows.map((row) => {
                  const isEditing = editingSet.has(row._idx);
                  return (
                    <tr key={row._idx}
                      className={`border-b border-gray-100 ${
                        isEditing ? "bg-blue-50/60" : row.dirty ? "bg-amber-50" : row._idx % 2 === 0 ? "bg-white" : "bg-gray-50/40"
                      } hover:bg-blue-50/30`}
                    >
                      <td className="px-3 py-1.5 text-center border-r border-gray-100">
                        <input type="checkbox" className="w-3.5 h-3.5 rounded" checked={selected.has(row._idx)} onChange={() => toggleSelect(row._idx)} />
                      </td>
                      <td className="px-3 py-1.5 font-mono text-gray-400 border-r border-gray-100" title={row.displayId}>
                        {row.displayId ? row.displayId.slice(0, 8) + "…" : <span className="text-amber-400 italic">new</span>}
                      </td>
                      <td className="px-2 py-1 border-r border-gray-100">
                        {isEditing ? <GI value={row.companyName} onChange={(v) => updateRow(row._idx, "companyName", v)} placeholder="Company name" /> : <RO value={row.companyName} />}
                      </td>
                      <td className="px-2 py-1 border-r border-gray-100">
                        {isEditing ? <GI value={row.publisherContactName} onChange={(v) => updateRow(row._idx, "publisherContactName", v)} placeholder="Contact name" /> : <RO value={row.publisherContactName} />}
                      </td>
                      <td className="px-2 py-1 border-r border-gray-100">
                        {isEditing ? <GI value={row.emailId} onChange={(v) => updateRow(row._idx, "emailId", v)} placeholder="email@example.com" /> : <RO value={row.emailId} />}
                      </td>
                      <td className="px-2 py-1 border-r border-gray-100">
                        {isEditing ? <GI value={row.phoneNumber} onChange={(v) => updateRow(row._idx, "phoneNumber", v)} placeholder="+91 98..." /> : <RO value={row.phoneNumber} />}
                      </td>
                      <td className="px-2 py-1 border-r border-gray-100">
                        {isEditing ? <GI value={row.trackierName} onChange={(v) => updateRow(row._idx, "trackierName", v)} /> : <RO value={row.trackierName} />}
                      </td>
                      <td className="px-2 py-1 border-r border-gray-100">
                        {isEditing ? <GI value={row.trackierId} onChange={(v) => updateRow(row._idx, "trackierId", v)} /> : <RO value={row.trackierId} />}
                      </td>
                      <td className="px-2 py-1 border-r border-gray-100">
                        {isEditing ? <GI value={row.publisherNomenclature} onChange={(v) => updateRow(row._idx, "publisherNomenclature", v)} /> : <RO value={row.publisherNomenclature} />}
                      </td>
                      <td className="px-3 py-1.5 text-gray-400 border-r border-gray-100">{row.addedBy || "—"}</td>
                      <td className="px-2 py-1.5 text-center">
                        {isEditing ? (
                          <div className="flex items-center justify-center gap-1">
                            <button
                              onClick={() => saveRow(row._idx)}
                              disabled={saving}
                              className="btn-primary btn-sm !py-0.5 !px-2 text-xs"
                            >
                              Save
                            </button>
                            <button
                              onClick={() => cancelEdit(row._idx)}
                              className="btn-secondary btn-sm !py-0.5 !px-2 text-xs"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center justify-center gap-1">
                            <button onClick={() => startEdit(row._idx)} className="btn-secondary btn-sm !py-0.5 !px-2 text-xs">Edit</button>
                            {row.emailId && (
                              <button onClick={() => setEmailIdx(row._idx)} className="text-blue-500 hover:text-blue-700" title="Email">
                                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                                </svg>
                              </button>
                            )}
                            <button onClick={() => handleArchive(row._idx)} className="text-red-400 hover:text-red-600" title="Archive">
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
              <tr>
                <td colSpan={11} className="px-3 py-2 border-t border-gray-100">
                  <button onClick={handleAddRow} className="text-xs text-blue-600 hover:text-blue-800 font-medium flex items-center gap-1">
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                    </svg>
                    Add Row
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        )}
      </div>

      {emailRow && emailIdx !== null && (
        <EmailModal
          title={`Email – ${emailRow.companyName}`}
          to={emailRow.emailId}
          cc="Mayur.g@tyroo.com"
          bcc=""
          subject={`Publisher Outreach | Tyroo x ${emailRow.companyName}`}
          body={buildBulkOutreachEmail({ senderName: "Tyroo Team", subject: "Publisher Outreach" })}
          onSend={sendSingleEmail}
          onClose={() => setEmailIdx(null)}
          publisherFields={[
            ...(emailRow.companyName ? [{ label: "Company Name", value: emailRow.companyName }] : []),
            ...(emailRow.publisherContactName ? [{ label: "Contact Name", value: emailRow.publisherContactName }] : []),
          ]}
        />
      )}

      {showPublisherPicker && (
        <PublisherPickerModal
          publishers={pickablePublishers}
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
          subject={`New Campaign Opportunities | Tyroo Digital`}
          body={buildBulkOutreachEmail({ senderName: "Tyroo Team", subject: "New Campaign Opportunities" })}
          mergeRecipients={emailTargets}
          onSend={sendBulkEmail}
          onClose={() => setShowBulkEmail(false)}
        />
      )}

      {showTrackierSync && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-2xl max-h-[80vh] flex flex-col">
            <div className="flex items-center justify-between px-5 py-4 border-b">
              <h2 className="text-base font-semibold text-gray-900">Sync Publishers from Trackier</h2>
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
              ) : trackierPublishers.length === 0 ? (
                <div className="text-center py-12 text-sm text-gray-400">No publishers found in Trackier</div>
              ) : (
                <>
                  <div className="flex items-center justify-between mb-3">
                    <p className="text-sm text-gray-600">{trackierPublishers.length} publishers found</p>
                    <button onClick={() => setSelectedTrackierIds(new Set(trackierPublishers.map((p) => p.id)))} className="text-xs text-blue-600 hover:text-blue-800">Select all</button>
                  </div>
                  <div className="space-y-1">
                    {trackierPublishers.map((p) => (
                      <label key={p.id} className="flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-gray-50 cursor-pointer border border-gray-100">
                        <input type="checkbox" checked={selectedTrackierIds.has(p.id)} onChange={() => setSelectedTrackierIds((prev) => { const s = new Set(prev); s.has(p.id) ? s.delete(p.id) : s.add(p.id); return s; })} className="w-4 h-4 rounded" />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-gray-800 truncate">{p.name || "Unnamed"}</p>
                          <p className="text-xs text-gray-400">ID: {p.id}{p.email ? ` · ${p.email}` : ""}{p.status ? ` · ${p.status}` : ""}</p>
                        </div>
                      </label>
                    ))}
                  </div>
                </>
              )}
            </div>
            {!loadingTrackier && !trackierError && trackierPublishers.length > 0 && (
              <div className="px-5 py-3 border-t flex items-center justify-between">
                <p className="text-xs text-gray-500">{selectedTrackierIds.size} selected</p>
                <div className="flex gap-2">
                  <button onClick={() => setShowTrackierSync(false)} className="btn-secondary btn-sm">Cancel</button>
                  <button onClick={importTrackierPublishers} disabled={selectedTrackierIds.size === 0} className="btn-primary btn-sm">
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
