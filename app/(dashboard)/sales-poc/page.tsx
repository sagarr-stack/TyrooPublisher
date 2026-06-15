"use client";

import { useEffect, useState } from "react";
import Modal from "@/components/Modal";

interface SalesPOC {
  id: string;
  name: string;
  createdAt: string;
}

export default function SalesPOCPage() {
  const [rows, setRows] = useState<SalesPOC[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editRow, setEditRow] = useState<SalesPOC | null>(null);
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);

  async function load() {
    setLoading(true);
    const res = await fetch("/api/sales-poc");
    setRows(await res.json());
    setLoading(false);
  }

  useEffect(() => { load(); }, []);

  function openAdd() { setName(""); setEditRow(null); setShowForm(true); }
  function openEdit(row: SalesPOC) { setName(row.name); setEditRow(row); setShowForm(true); }

  async function handleSave() {
    if (!name.trim()) return;
    setSaving(true);
    const method = editRow ? "PUT" : "POST";
    const url = editRow ? `/api/sales-poc/${editRow.id}` : "/api/sales-poc";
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
    if (!confirm("Deactivate this Sales POC? It will no longer appear in dropdowns.")) return;
    await fetch(`/api/sales-poc/${id}`, { method: "DELETE" });
    load();
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Sales POC</h1>
          <p className="text-sm text-gray-500 mt-0.5">{rows.length} active — used as dropdown in Briefs Tracker</p>
        </div>
        <button onClick={openAdd} className="btn-primary btn-sm">+ Add POC</button>
      </div>

      <div className="card">
        <div className="table-container">
          <table className="table">
            <thead>
              <tr>
                <th className="pk-cell">ID</th>
                <th>Name</th>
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
                    <p>No Sales POCs yet.</p>
                    <p className="text-xs mt-1">Add names here — they will appear as a dropdown in the Briefs Tracker form.</p>
                  </td>
                </tr>
              ) : (
                rows.map((row) => (
                  <tr key={row.id}>
                    <td className="pk-cell font-mono text-xs" title={row.id}>{row.id.slice(0, 8)}...</td>
                    <td className="font-medium">{row.name}</td>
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
          title={editRow ? "Edit Sales POC" : "Add Sales POC"}
          onClose={() => setShowForm(false)}
        >
          <div className="modal-body">
            <label className="label">Name *</label>
            <input
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleSave()}
              placeholder="e.g. Bharat Arora"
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
