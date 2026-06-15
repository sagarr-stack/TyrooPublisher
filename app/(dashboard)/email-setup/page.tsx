"use client";

import { useEffect, useRef, useState } from "react";
import Modal from "@/components/Modal";
import { wrapInBrandedHtml } from "@/lib/emailTemplates";

// ─── Types ────────────────────────────────────────────────────────────────────

interface EmailContact {
  id: string;
  fullName: string;
  email: string;
  phone?: string;
  designation?: string;
  department?: string;
  linkedin?: string;
  isDefault: boolean;
}

interface EmailTemplate {
  id: string;
  name: string;
  category?: string;
  subject: string;
  body: string;
  isDefault: boolean;
}

const EMPTY_CONTACT: Omit<EmailContact, "id"> = {
  fullName: "", email: "", phone: "", designation: "", department: "", linkedin: "", isDefault: false,
};

const EMPTY_TEMPLATE: Omit<EmailTemplate, "id"> = {
  name: "", category: "", subject: "", body: "", isDefault: false,
};

const CATEGORIES = ["Outreach", "Campaign Brief", "Follow Up", "Bulk", "Other"];

// ─── Contacts Tab ─────────────────────────────────────────────────────────────

function ContactsTab() {
  const [rows, setRows] = useState<EmailContact[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editRow, setEditRow] = useState<EmailContact | null>(null);
  const [form, setForm] = useState({ ...EMPTY_CONTACT });
  const [saving, setSaving] = useState(false);

  async function load() {
    setLoading(true);
    const res = await fetch("/api/email-contacts");
    const data = await res.json();
    setRows(Array.isArray(data) ? data : []);
    setLoading(false);
  }
  useEffect(() => { load(); }, []);

  function openAdd() { setForm({ ...EMPTY_CONTACT }); setEditRow(null); setShowForm(true); }
  function openEdit(row: EmailContact) {
    setForm({ fullName: row.fullName, email: row.email, phone: row.phone || "", designation: row.designation || "", department: row.department || "", linkedin: row.linkedin || "", isDefault: row.isDefault });
    setEditRow(row);
    setShowForm(true);
  }

  async function handleSave() {
    setSaving(true);
    const method = editRow ? "PUT" : "POST";
    const url = editRow ? `/api/email-contacts/${editRow.id}` : "/api/email-contacts";
    await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
    setSaving(false);
    setShowForm(false);
    load();
  }

  async function handleDelete(id: string) {
    if (!confirm("Remove this contact?")) return;
    await fetch(`/api/email-contacts/${id}`, { method: "DELETE" });
    load();
  }

  async function setDefault(row: EmailContact) {
    await fetch(`/api/email-contacts/${row.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...row, isDefault: true }),
    });
    load();
  }

  function F(key: keyof typeof form) {
    return (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [key]: e.target.value }));
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-gray-500">Team members that appear as email signatories when drafting emails.</p>
        <button onClick={openAdd} className="btn-primary btn-sm flex items-center gap-1.5">
          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
          Add Contact
        </button>
      </div>

      {loading ? (
        <div className="text-gray-400 text-sm py-8 text-center">Loading…</div>
      ) : rows.length === 0 ? (
        <div className="card p-8 text-center text-gray-400 text-sm">No contacts yet. Add your first team member.</div>
      ) : (
        <div className="card overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-200">
                <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase">Name</th>
                <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase">Email</th>
                <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase">Designation</th>
                <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase">Department</th>
                <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase">Phone</th>
                <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase">Default</th>
                <th className="px-4 py-2.5"></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-b border-gray-100 hover:bg-gray-50">
                  <td className="px-4 py-3 font-medium text-gray-900">{row.fullName}</td>
                  <td className="px-4 py-3 text-gray-600">{row.email}</td>
                  <td className="px-4 py-3 text-gray-600">{row.designation || "—"}</td>
                  <td className="px-4 py-3 text-gray-600">{row.department || "—"}</td>
                  <td className="px-4 py-3 text-gray-600">{row.phone || "—"}</td>
                  <td className="px-4 py-3">
                    {row.isDefault ? (
                      <span className="inline-flex items-center gap-1 text-xs bg-green-100 text-green-700 px-2 py-0.5 rounded-full font-medium">
                        <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" /></svg>
                        Default
                      </span>
                    ) : (
                      <button onClick={() => setDefault(row)} className="text-xs text-gray-400 hover:text-blue-600 hover:underline">Set default</button>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2 justify-end">
                      <button onClick={() => openEdit(row)} className="text-xs text-blue-600 hover:underline">Edit</button>
                      <button onClick={() => handleDelete(row.id)} className="text-xs text-red-500 hover:underline">Remove</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showForm && (
        <Modal title={editRow ? "Edit Contact" : "Add Team Contact"} onClose={() => setShowForm(false)} maxWidth="max-w-lg">
          <div className="modal-body space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="col-span-2">
                <label className="label">Full Name *</label>
                <input className="input" value={form.fullName} onChange={F("fullName")} placeholder="e.g. Sagar R" />
              </div>
              <div>
                <label className="label">Email</label>
                <input type="email" className="input" value={form.email} onChange={F("email")} placeholder="sagar@tyroo.com" />
              </div>
              <div>
                <label className="label">Phone</label>
                <input className="input" value={form.phone} onChange={F("phone")} placeholder="+91 98xxx" />
              </div>
              <div>
                <label className="label">Designation / Title</label>
                <input className="input" value={form.designation} onChange={F("designation")} placeholder="e.g. Publisher Partnerships Manager" />
              </div>
              <div>
                <label className="label">Department</label>
                <input className="input" value={form.department} onChange={F("department")} placeholder="e.g. Publisher Team" />
              </div>
              <div className="col-span-2">
                <label className="label">LinkedIn URL</label>
                <input className="input" value={form.linkedin} onChange={F("linkedin")} placeholder="e.g. https://linkedin.com/in/yourname" />
              </div>
              <div className="col-span-2">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" className="w-4 h-4 accent-blue-600" checked={form.isDefault} onChange={(e) => setForm((f) => ({ ...f, isDefault: e.target.checked }))} />
                  <span className="text-sm text-gray-700">Set as default signatory</span>
                </label>
              </div>
            </div>
          </div>
          <div className="modal-footer">
            <button onClick={() => setShowForm(false)} className="btn-secondary">Cancel</button>
            <button onClick={handleSave} disabled={saving} className="btn-primary">
              {saving ? "Saving…" : editRow ? "Update Contact" : "Add Contact"}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ─── Templates Tab ────────────────────────────────────────────────────────────

const TEMPLATE_MARKERS = [
  { label: "Salutation",          value: "{{DEAR_NAME}}" },
  { label: "Complimentary Close", value: "{{COMPLIMENTARY_CLOSE}}" },
  { label: "Full Signature",      value: "{{SIGNATURE}}" },
  { label: "Signatory Name",      value: "{{SIGNATORY_NAME}}" },
  { label: "Signatory Title",     value: "{{SIGNATORY_TITLE}}" },
];

function TemplatesTab() {
  const [rows, setRows] = useState<EmailTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editRow, setEditRow] = useState<EmailTemplate | null>(null);
  const [form, setForm] = useState({ ...EMPTY_TEMPLATE });
  const [saving, setSaving] = useState(false);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [seedMsg, setSeedMsg] = useState("");
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  function insertMarker(marker: string) {
    const el = bodyRef.current;
    if (!el) { setForm((f) => ({ ...f, body: f.body + marker })); return; }
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? el.value.length;
    const newBody = form.body.slice(0, start) + marker + form.body.slice(end);
    setForm((f) => ({ ...f, body: newBody }));
    requestAnimationFrame(() => {
      if (bodyRef.current) {
        bodyRef.current.setSelectionRange(start + marker.length, start + marker.length);
        bodyRef.current.focus();
      }
    });
  }

  async function load() {
    setLoading(true);
    const res = await fetch("/api/email-templates");
    const data = await res.json();
    setRows(Array.isArray(data) ? data : []);
    setLoading(false);
  }
  useEffect(() => { load(); }, []);

  async function handleSeed() {
    setSeeding(true);
    setSeedMsg("");
    const res = await fetch("/api/email-templates/seed", { method: "POST" });
    const data = await res.json();
    setSeeding(false);
    if (data.created === 0) {
      setSeedMsg("All default templates are already loaded.");
    } else {
      setSeedMsg(`Added ${data.created} default template${data.created !== 1 ? "s" : ""}: ${data.names?.join(", ")}`);
      load();
    }
    setTimeout(() => setSeedMsg(""), 5000);
  }

  function openAdd() { setForm({ ...EMPTY_TEMPLATE }); setEditRow(null); setShowForm(true); }
  function openEdit(row: EmailTemplate) {
    setForm({ name: row.name, category: row.category || "", subject: row.subject, body: row.body, isDefault: row.isDefault });
    setEditRow(row);
    setShowForm(true);
  }

  async function handleSave() {
    setSaving(true);
    const method = editRow ? "PUT" : "POST";
    const url = editRow ? `/api/email-templates/${editRow.id}` : "/api/email-templates";
    await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
    setSaving(false);
    setShowForm(false);
    load();
  }

  async function handleDelete(id: string) {
    if (!confirm("Delete this template?")) return;
    await fetch(`/api/email-templates/${id}`, { method: "DELETE" });
    load();
  }

  async function setDefault(row: EmailTemplate) {
    await fetch(`/api/email-templates/${row.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...row, isDefault: true }),
    });
    load();
  }

  const previewRow = rows.find((r) => r.id === previewId);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-gray-500">Reusable email templates. Use merge tags to personalise automatically.</p>
        <div className="flex items-center gap-2">
          <button
            onClick={handleSeed}
            disabled={seeding}
            title="Load built-in templates from all pages (Publisher Outreach, Campaign Brief, etc.)"
            className="btn-secondary btn-sm flex items-center gap-1.5 text-xs"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
            </svg>
            {seeding ? "Loading…" : "Load default templates"}
          </button>
          <button onClick={openAdd} className="btn-primary btn-sm flex items-center gap-1.5">
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
            New Template
          </button>
        </div>
      </div>

      {seedMsg && (
        <div className="bg-green-50 border border-green-200 text-green-700 text-xs px-3 py-2 rounded-md">
          {seedMsg}
        </div>
      )}

      {/* Merge tag help */}
      <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 text-xs text-amber-800 space-y-1">
        <p className="font-semibold">Merge tags you can use in the template body:</p>
        <div className="grid grid-cols-3 gap-x-4 gap-y-0.5 mt-1 font-mono">
          <span><code>{"{{DEAR_NAME}}"}</code> — Greeting name (e.g. company or contact name)</span>
          <span><code>{"{{SIGNATORY_NAME}}"}</code> — Sender full name</span>
          <span><code>{"{{SIGNATORY_TITLE}}"}</code> — Sender title / designation</span>
        </div>
        <p className="mt-1">When drafting an email, you&apos;ll be prompted to fill these in from the publisher record or your contacts list.</p>
      </div>

      {loading ? (
        <div className="text-gray-400 text-sm py-8 text-center">Loading…</div>
      ) : rows.length === 0 ? (
        <div className="card p-8 text-center text-gray-400 text-sm">No templates yet. Create your first template.</div>
      ) : (
        <div className="card overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-200">
                <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase">Name</th>
                <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase">Category</th>
                <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase">Subject</th>
                <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase">Default</th>
                <th className="px-4 py-2.5"></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-b border-gray-100 hover:bg-gray-50">
                  <td className="px-4 py-3 font-medium text-gray-900">{row.name}</td>
                  <td className="px-4 py-3 text-gray-600">{row.category || "—"}</td>
                  <td className="px-4 py-3 text-gray-600 max-w-xs truncate">{row.subject}</td>
                  <td className="px-4 py-3">
                    {row.isDefault ? (
                      <span className="inline-flex items-center gap-1 text-xs bg-green-100 text-green-700 px-2 py-0.5 rounded-full font-medium">
                        <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" /></svg>
                        Default
                      </span>
                    ) : (
                      <button onClick={() => setDefault(row)} className="text-xs text-gray-400 hover:text-blue-600 hover:underline">Set default</button>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2 justify-end">
                      <button onClick={() => setPreviewId(previewId === row.id ? null : row.id)} className="text-xs text-gray-500 hover:underline">Preview</button>
                      <button onClick={() => openEdit(row)} className="text-xs text-blue-600 hover:underline">Edit</button>
                      <button onClick={() => handleDelete(row.id)} className="text-xs text-red-500 hover:underline">Delete</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Inline preview — full branded HTML */}
      {previewRow && (
        <div className="card p-4 space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-gray-600">Preview: {previewRow.name}</p>
            <button onClick={() => setPreviewId(null)} className="text-xs text-gray-400 hover:text-gray-600">Close</button>
          </div>
          <p className="text-xs text-gray-500">Subject: <span className="font-medium text-gray-700">{previewRow.subject}</span></p>
          <div
            className="border border-gray-200 rounded overflow-hidden max-h-96 overflow-y-auto"
            dangerouslySetInnerHTML={{ __html: wrapInBrandedHtml(previewRow.body) }}
          />
        </div>
      )}

      {/* Template form modal */}
      {showForm && (
        <Modal title={editRow ? "Edit Template" : "New Email Template"} onClose={() => setShowForm(false)} maxWidth="max-w-2xl">
          <div className="modal-body space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="label">Template Name *</label>
                <input className="input" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="e.g. Publisher Outreach" />
              </div>
              <div>
                <label className="label">Category</label>
                <select className="input" value={form.category} onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}>
                  <option value="">— Select —</option>
                  {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div className="col-span-2">
                <label className="label">Subject Line *</label>
                <input className="input" value={form.subject} onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value }))} placeholder="e.g. Exciting Campaign Opportunity – Tyroo Digital" />
              </div>
              <div className="col-span-2 space-y-1">
                <div className="flex items-center justify-between">
                  <label className="label">Body *</label>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-gray-400">Insert field:</span>
                    <select
                      className="text-xs border border-gray-200 rounded px-2 py-1 bg-white focus:outline-none focus:ring-1 focus:ring-blue-400"
                      defaultValue=""
                      onChange={(e) => { if (e.target.value) { insertMarker(e.target.value); e.target.value = ""; } }}
                    >
                      <option value="">— Select —</option>
                      {TEMPLATE_MARKERS.map((m) => (
                        <option key={m.value} value={m.value}>{m.label} ({m.value})</option>
                      ))}
                    </select>
                  </div>
                </div>
                <textarea
                  ref={bodyRef}
                  className="input h-56 resize-y text-sm"
                  value={form.body}
                  onChange={(e) => setForm((f) => ({ ...f, body: e.target.value }))}
                  placeholder={"Write the email body in plain text. Use the 'Insert field' dropdown above to add merge tags at your cursor position.\n\nExample:\nDear {{DEAR_NAME}},\n\nWe have an exciting campaign opportunity...\n\n{{COMPLIMENTARY_CLOSE}},\n{{SIGNATURE}}\nTyroo Digital"}
                />
                <div className="flex flex-wrap gap-1.5 mt-1">
                  {TEMPLATE_MARKERS.map((m) => (
                    <button
                      key={m.value}
                      type="button"
                      onClick={() => insertMarker(m.value)}
                      className="text-xs bg-blue-50 text-blue-700 border border-blue-200 px-2 py-0.5 rounded hover:bg-blue-100 font-mono"
                    >
                      {m.value}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-gray-400">Values are filled when drafting — Salutation from publisher data, Signature from your profile or contacts.</p>
              </div>
              <div className="col-span-2">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" className="w-4 h-4 accent-blue-600" checked={form.isDefault} onChange={(e) => setForm((f) => ({ ...f, isDefault: e.target.checked }))} />
                  <span className="text-sm text-gray-700">Set as default template</span>
                </label>
              </div>
            </div>
          </div>
          <div className="modal-footer">
            <button onClick={() => setShowForm(false)} className="btn-secondary">Cancel</button>
            <button onClick={handleSave} disabled={saving} className="btn-primary">
              {saving ? "Saving…" : editRow ? "Update Template" : "Create Template"}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ─── SMTP Status Card ─────────────────────────────────────────────────────────

interface SmtpStatus {
  configured: boolean;
  host: string;
  port: number;
  user: string;
  from: string;
}

function SmtpStatusCard() {
  const [status, setStatus] = useState<SmtpStatus | null>(null);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok?: boolean; error?: string } | null>(null);

  useEffect(() => {
    fetch("/api/settings/smtp-status")
      .then((r) => r.json())
      .then((d) => setStatus(d))
      .catch(() => {});
  }, []);

  async function runTest() {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await fetch("/api/settings/test-email", { method: "POST" });
      const data = await res.json();
      setTestResult(data.ok ? { ok: true } : { error: data.error || "Test failed" });
    } catch {
      setTestResult({ error: "Network error — could not reach the server" });
    } finally {
      setTesting(false);
    }
  }

  return (
    <div className="card p-5">
      <div className="flex items-center gap-2 mb-4 border-b border-gray-100 pb-3">
        <div className={`w-7 h-7 rounded-lg flex items-center justify-center ${status?.configured ? "bg-green-100" : "bg-red-100"}`}>
          {status?.configured ? (
            <svg className="w-3.5 h-3.5 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
          ) : (
            <svg className="w-3.5 h-3.5 text-red-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          )}
        </div>
        <h2 className="text-sm font-semibold text-gray-800">SMTP Status</h2>
        {status && (
          <span className={`ml-auto text-xs font-medium px-2 py-0.5 rounded-full ${status.configured ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700"}`}>
            {status.configured ? "Configured" : "Not configured"}
          </span>
        )}
      </div>

      {status === null ? (
        <p className="text-sm text-gray-400">Checking…</p>
      ) : status.configured ? (
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-4 text-xs">
            <div>
              <p className="text-gray-400 font-semibold uppercase tracking-wide mb-0.5">Host</p>
              <p className="text-gray-700 font-mono">{status.host}:{status.port}</p>
            </div>
            <div>
              <p className="text-gray-400 font-semibold uppercase tracking-wide mb-0.5">Account</p>
              <p className="text-gray-700 font-mono">{status.user}</p>
            </div>
            <div>
              <p className="text-gray-400 font-semibold uppercase tracking-wide mb-0.5">From address</p>
              <p className="text-gray-700 font-mono">{status.from}</p>
            </div>
          </div>
          <div className="flex items-center gap-3 pt-1">
            <button onClick={runTest} disabled={testing} className="btn-secondary btn-sm text-xs">
              {testing ? "Sending…" : "Send Test Email"}
            </button>
            <a href="/settings" className="text-xs text-blue-600 hover:underline">Edit SMTP settings →</a>
          </div>
          {testResult && (
            testResult.ok
              ? <p className="text-xs text-green-700 bg-green-50 border border-green-200 px-3 py-2 rounded-md">Test email sent successfully to your account.</p>
              : <div className="bg-red-50 border border-red-200 px-3 py-2 rounded-md space-y-1">
                  <p className="text-xs text-red-700 font-medium">Test failed: {testResult.error}</p>
                  <p className="text-xs text-red-600">
                    Common causes: wrong password, 2FA blocking sign-in, or App Password not used.{" "}
                    For Gmail, go to your Google Account → Security → App passwords and generate one specifically for this app.
                  </p>
                </div>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-sm text-gray-600">SMTP credentials are not configured. Emails cannot be sent until you set them up.</p>
          <a href="/settings" className="btn-primary btn-sm text-xs inline-flex items-center gap-1.5">
            Configure SMTP in Settings →
          </a>
        </div>
      )}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function EmailSetupPage() {
  const [tab, setTab] = useState<"templates" | "contacts">("templates");

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Header */}
      <div>
        <h1 className="text-xl font-bold text-gray-900">Email Setup</h1>
        <p className="text-sm text-gray-500 mt-0.5">Manage email templates and team contacts for publisher outreach.</p>
      </div>

      {/* SMTP status */}
      <SmtpStatusCard />

      {/* How it works */}
      <div className="card p-5">
        <div className="flex items-center gap-2 mb-4 border-b border-gray-100 pb-3">
          <div className="w-7 h-7 bg-blue-100 rounded-lg flex items-center justify-center">
            <svg className="w-3.5 h-3.5 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
          <h2 className="text-sm font-semibold text-gray-800">How email drafting works</h2>
        </div>
        <div className="grid grid-cols-2 gap-4 text-sm">
          <div className="space-y-3">
            <div className="flex gap-3">
              <span className="w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center flex-shrink-0 mt-0.5">1</span>
              <div>
                <p className="font-medium text-gray-800">Configure SMTP (outgoing email server)</p>
                <p className="text-gray-500 text-xs mt-0.5">Go to <a href="/settings" className="text-blue-600 hover:underline">Settings → Email (SMTP)</a> and enter your Gmail/SMTP credentials. This is how emails are sent from the system. For Gmail, use an App Password.</p>
              </div>
            </div>
            <div className="flex gap-3">
              <span className="w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center flex-shrink-0 mt-0.5">2</span>
              <div>
                <p className="font-medium text-gray-800">Add team contacts (below)</p>
                <p className="text-gray-500 text-xs mt-0.5">Add each team member who might sign outreach emails — their name, title, and email. Mark one as <strong>default</strong> so it pre-selects when drafting.</p>
              </div>
            </div>
          </div>
          <div className="space-y-3">
            <div className="flex gap-3">
              <span className="w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center flex-shrink-0 mt-0.5">3</span>
              <div>
                <p className="font-medium text-gray-800">Create email templates (below)</p>
                <p className="text-gray-500 text-xs mt-0.5">Write reusable email bodies in plain text. Use merge tags like <code className="bg-gray-100 px-1 rounded text-xs">{"{{DEAR_NAME}}"}</code> for the greeting and <code className="bg-gray-100 px-1 rounded text-xs">{"{{SIGNATORY_NAME}}"}</code> for the sign-off — these get filled when you draft.</p>
              </div>
            </div>
            <div className="flex gap-3">
              <span className="w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center flex-shrink-0 mt-0.5">4</span>
              <div>
                <p className="font-medium text-gray-800">Draft and send from Publishers or Outreach pages</p>
                <p className="text-gray-500 text-xs mt-0.5">Click the email icon on any publisher record. In the draft window, pick a template, choose the greeting name from the publisher record (company name, contact name, etc.) and pick who&apos;s signing. Then send.</p>
              </div>
            </div>
          </div>
        </div>

        {/* Changing From / To addresses */}
        <div className="mt-4 pt-4 border-t border-gray-100 text-xs text-gray-500 space-y-1">
          <p className="font-semibold text-gray-700">Changing From / To addresses</p>
          <ul className="list-disc list-inside space-y-1 ml-1">
            <li><strong>From address:</strong> Set in <a href="/settings" className="text-blue-600 hover:underline">Settings → From Address</a>. If left blank, the SMTP username is used as the sender.</li>
            <li><strong>To address:</strong> Automatically filled from the publisher&apos;s email on record. You can always edit it before sending in the draft window.</li>
            <li><strong>CC address:</strong> Set a global default CC in <a href="/settings" className="text-blue-600 hover:underline">Settings → Default CC</a>. You can also override it per email in the draft window.</li>
            <li><strong>BCC address:</strong> Editable in the draft window. Useful for bulk sends where all recipients should be in BCC.</li>
          </ul>
        </div>
      </div>

      {/* Tabs */}
      <div>
        <div className="flex border-b border-gray-200 mb-4">
          {(["templates", "contacts"] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
                tab === t ? "border-blue-600 text-blue-600" : "border-transparent text-gray-500 hover:text-gray-700"
              }`}
            >
              {t === "templates" ? "Email Templates" : "Team Contacts"}
            </button>
          ))}
        </div>

        {tab === "templates" ? <TemplatesTab /> : <ContactsTab />}
      </div>
    </div>
  );
}
