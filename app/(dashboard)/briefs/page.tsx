"use client";

import { useEffect, useRef, useState } from "react";
import Modal from "@/components/Modal";
import EmailModal from "@/components/EmailModal";
import PublisherPickerModal, { PickablePublisher } from "@/components/PublisherPickerModal";
import ImportExportBar from "@/components/ImportExportBar";
import { exportToExcel, exportToCSV } from "@/lib/export";
import { buildPublisherBriefEmail } from "@/lib/emailTemplates";

interface Brief {
  id: string;
  client: string;
  salesPOC: string;
  campaign: string;
  agency: string;
  briefDate: string;
  emailSubject: string;
  model: string;
  kpi: string;
  monthlyBudget: string;
  duration: string;
  channels: string;
  targeting: string;
  clientBrief: string;
  publisherBrief: string;
  publisherBriefSent: string;
  feasibilityCheck: string;
  briefRevertDate: string;
  planSharedDate: string;
  commentsPubTeam: string;
  campaignStartedDate: string;
  commentsSalesTeam: string;
  briefStatus: string;
  trackierIdIfLive: string;
  trackerId: string;
  createdAt: string;
  createdBy: { name: string };
}

interface LookupItem { id: string; name: string; }

const DEFAULT_POCS   = ["Bharat Arora", "Vishal Saini", "Manish Pandey", "Heena Khurana", "PubTeam"];
const DEFAULT_MODELS = ["CPI", "CPL", "CPQL", "CPA", "CPS", "CPD", "CPC", "CPM", "CPFT"];
const FEASIBILITY_OPTIONS = ["Doable", "Not-Doable", "In-Process"];

const EMPTY_BRIEF = {
  client: "", salesPOC: "", campaign: "", agency: "", briefDate: "", emailSubject: "",
  model: "", kpi: "", monthlyBudget: "", duration: "", channels: "", targeting: "",
  clientBrief: "", publisherBrief: "", publisherBriefSent: "", feasibilityCheck: "",
  briefRevertDate: "", planSharedDate: "", commentsPubTeam: "", campaignStartedDate: "",
  commentsSalesTeam: "", briefStatus: "", trackierIdIfLive: "", trackerId: "",
};

// Custom dropdown that combines selection + Add / Edit / Delete in one panel
function ManageableSelect({
  label, value, onChange, items,
  onAdd, onEdit, onDelete,
  placeholder = "Select…",
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  items: LookupItem[];
  onAdd: (name: string) => Promise<void>;
  onEdit: (id: string, name: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  placeholder?: string;
}) {
  const [open, setOpen]         = useState(false);
  const [editId, setEditId]     = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [newName, setNewName]   = useState("");
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handler(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
        setEditId(null);
      }
    }
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  async function commitEdit() {
    if (!editId || !editName.trim()) return;
    await onEdit(editId, editName.trim());
    setEditId(null);
  }

  async function commitAdd() {
    if (!newName.trim()) return;
    await onAdd(newName.trim());
    setNewName("");
  }

  return (
    <div ref={ref} className="relative">
      <label className="label">{label}</label>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="select text-left flex items-center justify-between w-full"
      >
        <span className={value ? "text-gray-900" : "text-gray-400"}>
          {value || placeholder}
        </span>
        <svg className="w-4 h-4 text-gray-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {open && (
        <div className="absolute z-50 left-0 right-0 mt-1 bg-white border border-gray-200 rounded-lg shadow-lg overflow-hidden">
          <div className="max-h-52 overflow-y-auto">
            {items.length === 0 && (
              <p className="px-3 py-2 text-xs text-gray-400">No options yet — add one below.</p>
            )}
            {items.map((item) => (
              <div
                key={item.id}
                className={`flex items-center gap-1 px-2 py-1.5 group hover:bg-gray-50 ${value === item.name ? "bg-blue-50" : ""}`}
              >
                {editId === item.id ? (
                  <>
                    <input
                      className="input text-sm py-0.5 h-6 flex-1"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      onKeyDown={(e) => { if (e.key === "Enter") commitEdit(); if (e.key === "Escape") setEditId(null); }}
                      autoFocus
                      onClick={(e) => e.stopPropagation()}
                    />
                    <button
                      onMouseDown={(e) => { e.preventDefault(); commitEdit(); }}
                      className="text-xs text-green-600 font-medium hover:underline shrink-0"
                    >Save</button>
                    <button
                      onMouseDown={(e) => { e.preventDefault(); setEditId(null); }}
                      className="text-xs text-gray-400 hover:underline shrink-0"
                    >Cancel</button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      className="flex-1 text-left text-sm text-gray-800"
                      onClick={() => { onChange(item.name); setOpen(false); }}
                    >
                      {item.name}
                      {value === item.name && <span className="ml-1 text-blue-500">✓</span>}
                    </button>
                    <div className="opacity-0 group-hover:opacity-100 flex gap-1.5 shrink-0">
                      <button
                        type="button"
                        onMouseDown={(e) => { e.preventDefault(); setEditId(item.id); setEditName(item.name); }}
                        className="text-xs text-blue-500 hover:underline"
                      >Edit</button>
                      <button
                        type="button"
                        onMouseDown={async (e) => { e.preventDefault(); await onDelete(item.id); }}
                        className="text-xs text-red-400 hover:underline"
                      >Delete</button>
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
          <div className="border-t border-gray-100 px-2 py-2 flex gap-1.5 bg-gray-50">
            <input
              className="input text-sm py-0.5 h-7 flex-1"
              placeholder="Add new…"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && commitAdd()}
              onClick={(e) => e.stopPropagation()}
            />
            <button
              type="button"
              onMouseDown={async (e) => { e.preventDefault(); await commitAdd(); }}
              disabled={!newName.trim()}
              className="btn-primary btn-sm px-2 text-xs h-7 shrink-0"
            >+ Add</button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function BriefsPage() {
  const [rows, setRows]             = useState<Brief[]>([]);
  const [loading, setLoading]       = useState(true);
  const [search, setSearch]         = useState("");
  const [showForm, setShowForm]     = useState(false);
  const [editRow, setEditRow]       = useState<Brief | null>(null);
  const [form, setForm]             = useState({ ...EMPTY_BRIEF });
  const [saving, setSaving]         = useState(false);
  const [emailRow, setEmailRow]     = useState<Brief | null>(null);
  const [importing, setImporting]   = useState(false);
  const [publishers, setPublishers] = useState<{ id: string; companyName: string; emailId: string; publisherContactName?: string }[]>([]);
  const [selected, setSelected]     = useState<Set<string>>(new Set());
  const [showPublisherPicker, setShowPublisherPicker] = useState(false);
  const [emailTargets, setEmailTargets] = useState<PickablePublisher[]>([]);

  // Dropdown option management
  const [pocItems, setPocItems]     = useState<LookupItem[]>([]);
  const [modelItems, setModelItems] = useState<LookupItem[]>([]);

  async function loadDropdowns() {
    const [pocRes, modelRes] = await Promise.all([
      fetch("/api/sales-poc"),
      fetch("/api/brief-models"),
    ]);
    const pocs: LookupItem[]   = await pocRes.json();
    const models: LookupItem[] = await modelRes.json();

    // Auto-seed defaults the first time (empty DB)
    if (pocs.length === 0) {
      await Promise.all(DEFAULT_POCS.map((name) =>
        fetch("/api/sales-poc", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }) })
      ));
      const r = await fetch("/api/sales-poc");
      setPocItems(await r.json());
    } else {
      setPocItems(pocs);
    }

    if (models.length === 0) {
      await Promise.all(DEFAULT_MODELS.map((name) =>
        fetch("/api/brief-models", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }) })
      ));
      const r = await fetch("/api/brief-models");
      setModelItems(await r.json());
    } else {
      setModelItems(models);
    }
  }

  async function load() {
    setLoading(true);
    const [briefRes, pubRes] = await Promise.all([
      fetch("/api/briefs"),
      fetch("/api/publishers"),
    ]);
    setRows(await briefRes.json());
    setPublishers(await pubRes.json());
    await loadDropdowns();
    setLoading(false);
  }

  useEffect(() => { load(); }, []);

  // ── Brief CRUD ────────────────────────────────────────────────────────────
  function openAdd() { setForm({ ...EMPTY_BRIEF }); setEditRow(null); setShowForm(true); }
  function openEdit(row: Brief) {
    setForm({
      client: row.client, salesPOC: row.salesPOC, campaign: row.campaign,
      agency: row.agency || "", briefDate: row.briefDate ? row.briefDate.slice(0, 10) : "",
      emailSubject: row.emailSubject || "", model: row.model || "", kpi: row.kpi || "",
      monthlyBudget: row.monthlyBudget || "", duration: row.duration || "",
      channels: row.channels || "", targeting: row.targeting || "",
      clientBrief: row.clientBrief || "", publisherBrief: row.publisherBrief || "",
      publisherBriefSent: row.publisherBriefSent || "",
      feasibilityCheck: row.feasibilityCheck || "",
      briefRevertDate: row.briefRevertDate ? row.briefRevertDate.slice(0, 10) : "",
      planSharedDate: row.planSharedDate ? row.planSharedDate.slice(0, 10) : "",
      commentsPubTeam: row.commentsPubTeam || "",
      campaignStartedDate: row.campaignStartedDate ? row.campaignStartedDate.slice(0, 10) : "",
      commentsSalesTeam: row.commentsSalesTeam || "",
      briefStatus: row.briefStatus || "", trackierIdIfLive: row.trackierIdIfLive || "",
      trackerId: row.trackerId || "",
    });
    setEditRow(row);
    setShowForm(true);
  }

  async function handleSave() {
    setSaving(true);
    const method = editRow ? "PUT" : "POST";
    const url = editRow ? `/api/briefs/${editRow.id}` : "/api/briefs";
    const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
    const saved = await res.json();

    setSaving(false); setShowForm(false); load();
  }

  function toggleSelect(id: string) {
    setSelected((prev) => { const s = new Set(prev); s.has(id) ? s.delete(id) : s.add(id); return s; });
  }

  async function bulkArchive() {
    if (!selected.size || !confirm(`Archive ${selected.size} selected brief${selected.size !== 1 ? "s" : ""}?`)) return;
    await fetch("/api/briefs/bulk", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids: Array.from(selected) }),
    });
    setSelected(new Set());
    load();
  }

  async function handleDelete(id: string) {
    if (!confirm("Archive this brief?")) return;
    await fetch(`/api/briefs/${id}`, { method: "DELETE" });
    load();
  }

  async function handleImport(rows: Record<string, unknown>[], mode: "update" | "create") {
    setImporting(true);
    const res = await fetch("/api/briefs/import", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rows, mode }) });
    setImporting(false); load();
    return res.ok ? res.json() : undefined;
  }

  function handleExportExcel() {
    exportToExcel(rows.map((r) => ({
      id: r.id, client: r.client, salesPOC: r.salesPOC, campaign: r.campaign,
      agency: r.agency, briefDate: r.briefDate, emailSubject: r.emailSubject,
      model: r.model, kpi: r.kpi, monthlyBudget: r.monthlyBudget, duration: r.duration,
      feasibilityCheck: r.feasibilityCheck, briefStatus: r.briefStatus,
    })), "briefs");
  }

  function handleExportCSV() {
    exportToCSV(rows.map((r) => ({
      id: r.id, client: r.client, campaign: r.campaign, feasibilityCheck: r.feasibilityCheck,
    })), "briefs");
  }

  async function sendBriefEmail(opts: { to: string; cc: string; bcc: string; subject: string; body: string }) {
    if (!emailRow) return;
    const res = await fetch("/api/email/send", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...opts, type: "brief_manual", relatedId: emailRow.id }),
    });
    if (!res.ok) throw new Error("Failed to send email");
    await fetch(`/api/briefs/${emailRow.id}`, {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ publisherBriefSent: new Date().toISOString() }),
    });
    load();
  }

  const filtered = rows.filter((r) =>
    r.client.toLowerCase().includes(search.toLowerCase()) ||
    r.campaign.toLowerCase().includes(search.toLowerCase()) ||
    (r.salesPOC || "").toLowerCase().includes(search.toLowerCase())
  );

  function F(field: keyof typeof EMPTY_BRIEF, label: string, type = "text", colSpan = 1) {
    return (
      <div className={colSpan === 2 ? "col-span-2" : ""}>
        <label className="label">{label}</label>
        <input type={type} className="input" value={form[field]} onChange={(e) => setForm({ ...form, [field]: e.target.value })} />
      </div>
    );
  }

  function TA(field: keyof typeof EMPTY_BRIEF, label: string, colSpan = 1) {
    return (
      <div className={colSpan === 2 ? "col-span-2" : ""}>
        <label className="label">{label}</label>
        <textarea className="input h-20 resize-y" value={form[field]} onChange={(e) => setForm({ ...form, [field]: e.target.value })} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Briefs Tracker</h1>
          <p className="text-sm text-gray-500 mt-0.5">{rows.length} total briefs</p>
        </div>
        <button onClick={openAdd} className="btn-primary btn-sm">+ Add Brief</button>
      </div>

      {/* Search + Import/Export */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <input className="input max-w-xs" placeholder="Search briefs..." value={search} onChange={(e) => setSearch(e.target.value)} />
        <ImportExportBar onImport={handleImport} onExportExcel={handleExportExcel} onExportCSV={handleExportCSV} templateEntity="briefs" importing={importing} />
      </div>

      {selected.size > 0 && (
        <div className="flex items-center gap-3 bg-slate-800 text-white px-4 py-2.5 rounded-lg">
          <span className="text-sm font-medium">{selected.size} selected</span>
          <button onClick={bulkArchive} className="text-sm text-red-300 hover:text-red-200 font-medium">
            Archive selected
          </button>
          <button onClick={() => setSelected(new Set())} className="text-sm text-slate-400 hover:text-white ml-auto">
            Clear selection
          </button>
        </div>
      )}

      {/* Table */}
      <div className="card">
        <div className="table-container">
          <table className="table">
            <thead>
              <tr>
                <th className="w-8 px-3">
                  <input
                    type="checkbox"
                    checked={filtered.length > 0 && filtered.every((r) => selected.has(r.id))}
                    onChange={(e) => setSelected(e.target.checked ? new Set(filtered.map((r) => r.id)) : new Set())}
                    className="w-3.5 h-3.5 rounded"
                  />
                </th>
                <th className="pk-cell">ID</th>
                <th>Client</th>
                <th>Sales POC</th>
                <th>Campaign</th>
                <th>Agency</th>
                <th>Brief Date</th>
                <th>Email Subject</th>
                <th>Model</th>
                <th>KPI</th>
                <th>Monthly Budget</th>
                <th>Duration</th>
                <th>Channels</th>
                <th>Targeting</th>
                <th>Client Brief</th>
                <th>Publisher Brief</th>
                <th>PB Sent</th>
                <th>Feasibility</th>
                <th>Revert Date</th>
                <th>Plan Shared</th>
                <th>Pub Team Comments</th>
                <th>Campaign Start</th>
                <th>Sales Comments</th>
                <th>Status</th>
                <th>Trackier Live</th>
                <th>Tracker ID</th>
                <th>Added By</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={28} className="text-center py-8 text-gray-400">Loading...</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={28} className="text-center py-8 text-gray-400">No briefs found</td></tr>
              ) : (
                filtered.map((row) => (
                  <tr key={row.id} className={selected.has(row.id) ? "bg-blue-50" : ""}>
                    <td className="px-3">
                      <input
                        type="checkbox"
                        checked={selected.has(row.id)}
                        onChange={() => toggleSelect(row.id)}
                        className="w-3.5 h-3.5 rounded"
                      />
                    </td>
                    <td className="pk-cell font-mono text-xs" title={row.id}>{row.id.slice(0, 8)}...</td>
                    <td className="font-medium">{row.client}</td>
                    <td>{row.salesPOC}</td>
                    <td>{row.campaign}</td>
                    <td>{row.agency || "-"}</td>
                    <td className="text-xs">{row.briefDate ? new Date(row.briefDate).toLocaleDateString() : "-"}</td>
                    <td>{row.emailSubject || "-"}</td>
                    <td>{row.model ? <span className="badge badge-blue">{row.model}</span> : "-"}</td>
                    <td>{row.kpi || "-"}</td>
                    <td>{row.monthlyBudget || "-"}</td>
                    <td>{row.duration || "-"}</td>
                    <td>{row.channels || "-"}</td>
                    <td>{row.targeting || "-"}</td>
                    <td>{row.clientBrief || "-"}</td>
                    <td>{row.publisherBrief || "-"}</td>
                    <td className="text-xs">{row.publisherBriefSent ? new Date(row.publisherBriefSent).toLocaleDateString() : "-"}</td>
                    <td>
                      {row.feasibilityCheck ? (
                        <span className={`badge ${row.feasibilityCheck === "Doable" ? "badge-green" : row.feasibilityCheck === "Not-Doable" ? "badge-red" : "badge-yellow"}`}>
                          {row.feasibilityCheck}
                        </span>
                      ) : "-"}
                    </td>
                    <td className="text-xs">{row.briefRevertDate ? new Date(row.briefRevertDate).toLocaleDateString() : "-"}</td>
                    <td className="text-xs">{row.planSharedDate ? new Date(row.planSharedDate).toLocaleDateString() : "-"}</td>
                    <td>{row.commentsPubTeam || "-"}</td>
                    <td className="text-xs">{row.campaignStartedDate ? new Date(row.campaignStartedDate).toLocaleDateString() : "-"}</td>
                    <td>{row.commentsSalesTeam || "-"}</td>
                    <td>{row.briefStatus || "-"}</td>
                    <td>{row.trackierIdIfLive || "-"}</td>
                    <td>{row.trackerId || "-"}</td>
                    <td className="text-gray-500 text-xs">{row.createdBy?.name || "-"}</td>
                    <td>
                      <div className="flex items-center gap-1">
                        <button onClick={() => openEdit(row)} className="btn-secondary btn-sm">Edit</button>
                        <button onClick={() => { setEmailRow(row); setShowPublisherPicker(true); }} className="btn-success btn-sm">Email</button>
                        <button onClick={() => handleDelete(row.id)} className="btn-danger btn-sm">Archive</button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add/Edit Brief modal */}
      {showForm && (
        <Modal title={editRow ? "Edit Brief" : "Add New Brief"} onClose={() => setShowForm(false)} maxWidth="max-w-5xl">
          <div className="modal-body grid grid-cols-2 gap-4 max-h-[70vh] overflow-y-auto">
            {F("client", "Client *", "text", 2)}
            <ManageableSelect
              label="Sales POC *"
              value={form.salesPOC}
              onChange={(v) => setForm({ ...form, salesPOC: v })}
              items={pocItems}
              placeholder="Select POC…"
              onAdd={async (name) => { await fetch("/api/sales-poc", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }) }); const r = await fetch("/api/sales-poc"); setPocItems(await r.json()); }}
              onEdit={async (id, name) => { await fetch(`/api/sales-poc/${id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }) }); const r = await fetch("/api/sales-poc"); setPocItems(await r.json()); }}
              onDelete={async (id) => { if (!confirm("Remove this POC?")) return; await fetch(`/api/sales-poc/${id}`, { method: "DELETE" }); setPocItems((p) => p.filter((x) => x.id !== id)); }}
            />
            {F("campaign", "Campaign *")}
            {F("agency", "Agency")}
            {F("briefDate", "Brief Date", "date")}
            {F("emailSubject", "Email Subject")}
            <ManageableSelect
              label="Model"
              value={form.model}
              onChange={(v) => setForm({ ...form, model: v })}
              items={modelItems}
              placeholder="Select Model…"
              onAdd={async (name) => { await fetch("/api/brief-models", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }) }); const r = await fetch("/api/brief-models"); setModelItems(await r.json()); }}
              onEdit={async (id, name) => { await fetch(`/api/brief-models/${id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }) }); const r = await fetch("/api/brief-models"); setModelItems(await r.json()); }}
              onDelete={async (id) => { if (!confirm("Remove this model?")) return; await fetch(`/api/brief-models/${id}`, { method: "DELETE" }); setModelItems((m) => m.filter((x) => x.id !== id)); }}
            />
            {F("kpi", "KPI")}
            {F("monthlyBudget", "Monthly Budget")}
            {F("duration", "Duration")}
            {F("channels", "Channels")}
            {F("targeting", "Targeting")}
            {TA("clientBrief", "Client Brief", 2)}
            {TA("publisherBrief", "Publisher Brief", 2)}
            <div>
              <label className="label">Feasibility Check</label>
              <select className="select" value={form.feasibilityCheck} onChange={(e) => setForm({ ...form, feasibilityCheck: e.target.value })}>
                <option value="">Select...</option>
                {FEASIBILITY_OPTIONS.map((o) => <option key={o}>{o}</option>)}
              </select>
            </div>
            {F("briefRevertDate", "Brief Revert Date", "date")}
            {F("planSharedDate", "Plan Shared Date", "date")}
            {TA("commentsPubTeam", "Pub Team Comments")}
            {F("campaignStartedDate", "Campaign Started Date", "date")}
            {TA("commentsSalesTeam", "Sales Team Comments")}
            {F("briefStatus", "Status")}
            <div>
              <label className="label">Trackier ID (If Live)</label>
              <select className="select" value={form.trackierIdIfLive} onChange={(e) => setForm({ ...form, trackierIdIfLive: e.target.value })}>
                <option value="">Select...</option>
                <option>Yes</option>
                <option>No</option>
              </select>
            </div>
            {F("trackerId", "Tracker ID")}
          </div>
          <div className="modal-footer">
            <button onClick={() => setShowForm(false)} className="btn-secondary">Cancel</button>
            <button onClick={handleSave} disabled={saving} className="btn-primary">
              {saving ? "Saving..." : editRow ? "Update Brief" : "Add Brief"}
            </button>
          </div>
        </Modal>
      )}

      {showPublisherPicker && emailRow && (
        <PublisherPickerModal
          publishers={publishers.filter((p) => p.emailId).map((p) => ({ id: p.id, companyName: p.companyName, emailId: p.emailId, publisherContactName: p.publisherContactName }))}
          title={`Select Publishers – ${emailRow.campaign}`}
          onConfirm={(selected) => {
            setEmailTargets(selected);
            setShowPublisherPicker(false);
          }}
          onClose={() => { setShowPublisherPicker(false); setEmailRow(null); }}
        />
      )}

      {emailRow && !showPublisherPicker && (
        <EmailModal
          title={`Publisher Brief Email – ${emailRow.campaign} (${emailTargets.length} publisher${emailTargets.length !== 1 ? "s" : ""})`}
          to="sagar.r@tyroo.com"
          cc="Mayur.g@tyroo.com"
          bcc={emailTargets.map((p) => p.emailId).join(", ")}
          subject={`${emailRow.emailSubject || "Publisher Brief"} | ${emailRow.campaign} | ${emailTargets.length === 1 ? `Tyroo x ${emailTargets[0].companyName}` : "Tyroo Digital"}`}
          body={buildPublisherBriefEmail({
            campaign: emailRow.campaign, client: emailRow.client,
            publisherBrief: emailRow.publisherBrief || "",
            emailSubject: emailRow.emailSubject || "", senderName: "Tyroo Team",
          })}
          mergeRecipients={emailTargets}
          onSend={sendBriefEmail}
          onClose={() => { setEmailRow(null); setEmailTargets([]); }}
        />
      )}
    </div>
  );
}
