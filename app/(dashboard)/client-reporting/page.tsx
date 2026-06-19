"use client";

import { useEffect, useRef, useState } from "react";
import Modal from "@/components/Modal";
import AnalysisTab from "./AnalysisTab";

interface ClientReport {
  id: string;
  clientName: string;
  reportType: string;
  fileName: string;
  period: string;
  uploadedAt: string;
}

interface MOMClient {
  campaign: string;
}

const REPORT_TYPES = ["TrackierData", "ClientNameReport", "Reconciliation", "Other"];

export default function ClientReportingPage() {
  const [activeTab, setActiveTab] = useState<"reports" | "analysis">("reports");
  const [reports, setReports] = useState<ClientReport[]>([]);
  const [clients, setClients] = useState<MOMClient[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [search, setSearch] = useState("");
  const [form, setForm] = useState({ clientName: "", reportType: "", period: "" });
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  async function load() {
    setLoading(true);
    const [repRes, momRes] = await Promise.all([
      fetch("/api/client-reports"),
      fetch("/api/mom-report"),
    ]);
    setReports(await repRes.json());
    const momData: { campaign: string }[] = await momRes.json();
    const uniqueCampaigns = Array.from(new Set(momData.map((r) => r.campaign)));
    setClients(uniqueCampaigns.map((c) => ({ campaign: c })));
    setLoading(false);
  }

  useEffect(() => { load(); }, []);

  async function handleDelete(id: string) {
    if (!confirm("Archive this report?")) return;
    await fetch(`/api/client-reports/${id}`, { method: "DELETE" });
    load();
  }

  async function handleUpload() {
    if (!form.clientName || !form.reportType || !file) {
      alert("Please fill all required fields and select a file.");
      return;
    }
    setSaving(true);
    const fd = new FormData();
    fd.append("file", file);
    fd.append("clientName", form.clientName);
    fd.append("reportType", form.reportType);
    fd.append("period", form.period);

    const res = await fetch("/api/client-reports/upload", { method: "POST", body: fd });
    setSaving(false);
    if (res.ok) {
      setShowForm(false);
      setFile(null);
      setForm({ clientName: "", reportType: "", period: "" });
      load();
    } else {
      alert("Upload failed");
    }
  }

  const filtered = reports.filter((r) =>
    r.clientName.toLowerCase().includes(search.toLowerCase()) ||
    r.reportType.toLowerCase().includes(search.toLowerCase()) ||
    (r.period || "").toLowerCase().includes(search.toLowerCase())
  );

  const groupedByType = REPORT_TYPES.reduce((acc, type) => {
    acc[type] = filtered.filter((r) => r.reportType === type);
    return acc;
  }, {} as Record<string, ClientReport[]>);

  return (
    <div className="analysis-page-fit flex flex-col gap-4">
      <div className="flex items-center justify-between flex-shrink-0">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Client Reporting</h1>
          <p className="text-sm text-gray-500 mt-0.5">{reports.length} reports uploaded</p>
        </div>
        {activeTab === "reports" && (
          <button onClick={() => setShowForm(true)} className="btn-primary btn-sm">+ Upload Report</button>
        )}
      </div>

      {/* Tabs */}
      <div className="flex gap-1 border-b border-gray-200 flex-shrink-0">
        {([
          { id: "reports", label: "Reports", icon: "📁" },
          { id: "analysis", label: "Analysis & Insights", icon: "🔍" },
        ] as const).map(tab => (
          <button key={tab.id} onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 -mb-px transition-colors
              ${activeTab === tab.id ? "border-blue-600 text-blue-700" : "border-transparent text-gray-500 hover:text-gray-700"}`}>
            {tab.icon} {tab.label}
          </button>
        ))}
      </div>

      {activeTab === "analysis" && (
        <div className="flex-1 min-h-0 flex flex-col">
          <AnalysisTab />
        </div>
      )}

      {activeTab === "reports" && <div className="flex-1 overflow-y-auto"><div className="space-y-4 pb-2">
      {/* Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {REPORT_TYPES.map((type) => (
          <div key={type} className="card p-4">
            <p className="text-2xl font-bold text-gray-900">{reports.filter((r) => r.reportType === type).length}</p>
            <p className="text-sm text-gray-500 mt-0.5">{type}</p>
          </div>
        ))}
      </div>

      <input
        className="input max-w-xs"
        placeholder="Search reports..."
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />

      {/* Grouped tables */}
      {REPORT_TYPES.map((type) => {
        const typeReports = groupedByType[type];
        if (typeReports.length === 0) return null;
        return (
          <div key={type} className="card">
            <div className="card-header py-3">
              <h3 className="text-sm font-semibold text-gray-700">{type}</h3>
              <span className="badge badge-blue">{typeReports.length}</span>
            </div>
            <div className="table-container m-0 border-0 rounded-none">
              <table className="table">
                <thead>
                  <tr>
                    <th className="pk-cell">ID</th>
                    <th>Client / Campaign</th>
                    <th>Report Type</th>
                    <th>File Name</th>
                    <th>Period</th>
                    <th>Uploaded At</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {typeReports.map((r) => (
                    <tr key={r.id}>
                      <td className="pk-cell font-mono text-xs" title={r.id}>{r.id.slice(0, 8)}...</td>
                      <td className="font-medium">{r.clientName}</td>
                      <td><span className="badge badge-blue">{r.reportType}</span></td>
                      <td className="text-blue-600 text-xs">{r.fileName}</td>
                      <td>{r.period || "-"}</td>
                      <td className="text-xs text-gray-500">{new Date(r.uploadedAt).toLocaleDateString()}</td>
                      <td>
                        <button onClick={() => handleDelete(r.id)} className="btn-danger btn-sm">Archive</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}

      {!loading && filtered.length === 0 && (
        <div className="card p-12 text-center">
          <p className="text-gray-400 text-sm">No reports uploaded yet. Click &quot;Upload Report&quot; to get started.</p>
        </div>
      )}

      {showForm && (
        <Modal title="Upload Client Report" onClose={() => setShowForm(false)} maxWidth="max-w-lg">
          <div className="modal-body space-y-4">
            <div>
              <label className="label">Client / Campaign *</label>
              <select className="select" value={form.clientName} onChange={(e) => setForm({ ...form, clientName: e.target.value })}>
                <option value="">Select client...</option>
                {clients.map((c) => <option key={c.campaign} value={c.campaign}>{c.campaign}</option>)}
                <option value="__other__">Other (type below)</option>
              </select>
              {form.clientName === "__other__" && (
                <input
                  className="input mt-2"
                  placeholder="Enter client name"
                  onChange={(e) => setForm({ ...form, clientName: e.target.value })}
                />
              )}
            </div>
            <div>
              <label className="label">Report Type *</label>
              <select className="select" value={form.reportType} onChange={(e) => setForm({ ...form, reportType: e.target.value })}>
                <option value="">Select type...</option>
                {REPORT_TYPES.map((t) => <option key={t}>{t}</option>)}
              </select>
            </div>
            <div>
              <label className="label">Period (e.g. May 2026)</label>
              <input className="input" value={form.period} onChange={(e) => setForm({ ...form, period: e.target.value })} placeholder="e.g. May 2026" />
            </div>
            <div>
              <label className="label">File *</label>
              <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv,.pdf,.zip" className="hidden" onChange={(e) => setFile(e.target.files?.[0] || null)} />
              <div className="flex items-center gap-3">
                <button onClick={() => fileRef.current?.click()} className="btn-secondary">Choose File</button>
                <span className="text-sm text-gray-500">{file ? file.name : "No file selected"}</span>
              </div>
            </div>
          </div>
          <div className="modal-footer">
            <button onClick={() => setShowForm(false)} className="btn-secondary">Cancel</button>
            <button onClick={handleUpload} disabled={saving} className="btn-primary">
              {saving ? "Uploading..." : "Upload Report"}
            </button>
          </div>
        </Modal>
      )}
      </div></div>}
    </div>
  );
}
