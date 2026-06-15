"use client";

import { useEffect, useState } from "react";
import Modal from "@/components/Modal";

interface BriefModel {
  id: string;
  name: string;
  createdAt: string;
}

const DEFAULT_MODELS = ["CPI", "CPL", "CPQL", "CPA", "CPS", "CPD", "CPC", "CPM", "CPFT"];

export default function BriefModelsPage() {
  const [rows, setRows] = useState<BriefModel[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editRow, setEditRow] = useState<BriefModel | null>(null);
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [seeding, setSeeding] = useState(false);

  async function load() {
    setLoading(true);
    const res = await fetch("/api/brief-models");
    setRows(await res.json());
    setLoading(false);
  }

  useEffect(() => { load(); }, []);

  function openAdd() { setName(""); setEditRow(null); setShowForm(true); }
  function openEdit(row: BriefModel) { setName(row.name); setEditRow(row); setShowForm(true); }

  async function handleSave() {
    if (!name.trim()) return;
    setSaving(true);
    const method = editRow ? "PUT" : "POST";
    const url = editRow ? `/api/brief-models/${editRow.id}` : "/api/brief-models";
    await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    setSaving(false);
    setShowForm(false);
    load();
  }

  async function handleDelete(id: string) {
    if (!confirm("Deactivate this model? It will no longer appear in dropdowns.")) return;
    await fetch(`/api/brief-models/${id}`, { method: "DELETE" });
    load();
  }

  async function seedDefaults() {
    if (!confirm(`This will add the standard models: ${DEFAULT_MODELS.join(", ")}. Continue?`)) return;
    setSeeding(true);
    await Promise.all(
      DEFAULT_MODELS.map((m) =>
        fetch("/api/brief-models", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: m }),
        })
      )
    );
    setSeeding(false);
    load();
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Brief Models</h1>
          <p className="text-sm text-gray-500 mt-0.5">{rows.length} active — used as dropdown in Briefs Tracker</p>
        </div>
        <div className="flex items-center gap-2">
          {rows.length === 0 && (
            <button onClick={seedDefaults} disabled={seeding} className="btn-secondary btn-sm">
              {seeding ? "Adding..." : "Seed Defaults"}
            </button>
          )}
          <button onClick={openAdd} className="btn-primary btn-sm">+ Add Model</button>
        </div>
      </div>

      <div className="card">
        <div className="table-container">
          <table className="table">
            <thead>
              <tr>
                <th className="pk-cell">ID</th>
                <th>Model Name</th>
                <th>Added On</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={4} className="text-center py-8 text-gray-400">Loading...</td></tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={4} className="text-center py-10 text-gray-400">
                    <p>No models yet.</p>
                    <p className="text-xs mt-1">Click &ldquo;Seed Defaults&rdquo; to add standard models (CPI, CPL, CPA…) or add custom ones.</p>
                  </td>
                </tr>
              ) : (
                rows.map((row) => (
                  <tr key={row.id}>
                    <td className="pk-cell font-mono text-xs" title={row.id}>{row.id.slice(0, 8)}...</td>
                    <td className="font-medium">
                      <span className="badge badge-blue">{row.name}</span>
                    </td>
                    <td className="text-xs text-gray-500">{new Date(row.createdAt).toLocaleDateString()}</td>
                    <td>
                      <div className="flex items-center gap-1">
                        <button onClick={() => openEdit(row)} className="btn-secondary btn-sm">Edit</button>
                        <button onClick={() => handleDelete(row.id)} className="btn-danger btn-sm">Delete</button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showForm && (
        <Modal
          title={editRow ? "Edit Model" : "Add Model"}
          onClose={() => setShowForm(false)}
        >
          <div className="modal-body">
            <label className="label">Model Name *</label>
            <input
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleSave()}
              placeholder="e.g. CPL, CPI, RevShare"
              autoFocus
            />
          </div>
          <div className="modal-footer">
            <button onClick={() => setShowForm(false)} className="btn-secondary">Cancel</button>
            <button onClick={handleSave} disabled={saving || !name.trim()} className="btn-primary">
              {saving ? "Saving..." : editRow ? "Update" : "Add"}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
