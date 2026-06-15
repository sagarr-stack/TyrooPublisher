"use client";

import { useEffect, useState } from "react";
import Modal from "@/components/Modal";
import EmailModal from "@/components/EmailModal";
import { useSession } from "next-auth/react";

interface UserRef { id: string; name: string; email: string; }

interface GridRow {
  agenda: string;
  notes: string;
  actionItems: string;
  nextSteps: string;
  dueDate: string;
  followupDate: string;
  finalStatus: string;
}

interface Meeting {
  id: string;
  title: string;
  meetingDate: string;
  venue?: string;
  agenda?: string;
  notes?: string;
  actionItems?: string;
  nextSteps?: string;
  dueDate?: string;
  followupDate?: string;
  finalStatus?: string;
  gridData?: string;
  createdAt: string;
  createdBy: UserRef;
  attendees: { user: UserRef }[];
}

const EMPTY_ROW: GridRow = {
  agenda: "", notes: "", actionItems: "", nextSteps: "",
  dueDate: "", followupDate: "", finalStatus: "",
};

const EMPTY_FORM = {
  title: "", meetingDate: "", venue: "",
  attendeeIds: [] as string[],
  gridRows: [{ ...EMPTY_ROW }] as GridRow[],
};

const GRID_COLS: { label: string; key: keyof GridRow; type: "textarea" | "date" | "text"; width: number }[] = [
  { label: "Agenda", key: "agenda", type: "textarea", width: 200 },
  { label: "Discussion / Notes", key: "notes", type: "textarea", width: 210 },
  { label: "Action Items", key: "actionItems", type: "textarea", width: 200 },
  { label: "Next Steps / Follow-ups", key: "nextSteps", type: "textarea", width: 200 },
  { label: "Due Date", key: "dueDate", type: "date", width: 140 },
  { label: "Followup Date", key: "followupDate", type: "date", width: 140 },
  { label: "Final Status", key: "finalStatus", type: "text", width: 130 },
];

// ─── User select dropdown ─────────────────────────────────────────────────────

function UserSelect({ users, selected, onChange }: {
  users: UserRef[];
  selected: string[];
  onChange: (ids: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const filtered = users.filter((u) =>
    u.name.toLowerCase().includes(search.toLowerCase()) ||
    u.email.toLowerCase().includes(search.toLowerCase())
  );
  const selectedUsers = users.filter((u) => selected.includes(u.id));

  function toggle(id: string) {
    onChange(selected.includes(id) ? selected.filter((s) => s !== id) : [...selected, id]);
  }

  return (
    <div className="relative">
      <div
        className="input min-h-[38px] cursor-pointer flex flex-wrap gap-1 items-center"
        onClick={() => setOpen((v) => !v)}
      >
        {selectedUsers.length === 0 ? (
          <span className="text-gray-400 text-sm">Select attendees…</span>
        ) : (
          selectedUsers.map((u) => (
            <span key={u.id} className="inline-flex items-center gap-1 bg-indigo-100 text-indigo-700 text-xs px-2 py-0.5 rounded-full">
              <span className="w-4 h-4 bg-indigo-600 text-white rounded-full flex items-center justify-center text-[9px] font-bold">{u.name[0].toUpperCase()}</span>
              {u.name}
              <button type="button" onClick={(e) => { e.stopPropagation(); toggle(u.id); }} className="hover:text-indigo-900 ml-0.5">×</button>
            </span>
          ))
        )}
      </div>
      {open && (
        <div className="absolute z-50 mt-1 w-full bg-white border border-gray-200 rounded-lg shadow-lg max-h-52 flex flex-col">
          <div className="p-2 border-b border-gray-100">
            <input autoFocus className="input text-sm" placeholder="Search users…" value={search} onChange={(e) => setSearch(e.target.value)} onClick={(e) => e.stopPropagation()} />
          </div>
          <div className="overflow-y-auto flex-1">
            {filtered.length === 0 ? (
              <p className="text-center text-xs text-gray-400 py-3">No users found</p>
            ) : filtered.map((u) => (
              <label key={u.id} className="flex items-center gap-2.5 px-3 py-2 hover:bg-gray-50 cursor-pointer">
                <input type="checkbox" className="w-4 h-4 accent-indigo-600" checked={selected.includes(u.id)} onChange={() => toggle(u.id)} />
                <div className="w-6 h-6 bg-indigo-600 text-white rounded-full flex items-center justify-center text-xs font-bold">{u.name[0].toUpperCase()}</div>
                <div>
                  <p className="text-sm font-medium text-gray-800">{u.name}</p>
                  <p className="text-xs text-gray-400">{u.email}</p>
                </div>
              </label>
            ))}
          </div>
          <div className="p-2 border-t border-gray-100">
            <button type="button" onClick={() => setOpen(false)} className="w-full text-xs text-center text-gray-500 hover:text-gray-700">Done</button>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────

export default function MeetingMinutesPage() {
  const { data: session } = useSession();
  const [rows, setRows] = useState<Meeting[]>([]);
  const [users, setUsers] = useState<UserRef[]>([]);
  const [loading, setLoading] = useState(true);

  const [showForm, setShowForm] = useState(false);
  const [editRow, setEditRow] = useState<Meeting | null>(null);
  const [form, setForm] = useState<typeof EMPTY_FORM>({ ...EMPTY_FORM });
  const [saving, setSaving] = useState(false);

  const [emailMeeting, setEmailMeeting] = useState<Meeting | null>(null);

  async function load() {
    setLoading(true);
    const [meetRes, usersRes] = await Promise.all([fetch("/api/meeting-minutes"), fetch("/api/users")]);
    const [meetData, usersData] = await Promise.all([meetRes.json(), usersRes.json()]);
    setRows(Array.isArray(meetData) ? meetData : []);
    setUsers(Array.isArray(usersData) ? usersData : []);
    setLoading(false);
  }
  useEffect(() => { load(); }, []);

  function legacyToRow(m: Meeting): GridRow {
    return {
      agenda: m.agenda || "",
      notes: m.notes || "",
      actionItems: m.actionItems || "",
      nextSteps: m.nextSteps || "",
      dueDate: m.dueDate ? m.dueDate.slice(0, 10) : "",
      followupDate: m.followupDate ? m.followupDate.slice(0, 10) : "",
      finalStatus: m.finalStatus || "",
    };
  }

  function parseGridRows(m: Meeting): GridRow[] {
    if (m.gridData) {
      try {
        const parsed = JSON.parse(m.gridData);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      } catch {}
    }
    return [legacyToRow(m)];
  }

  function openAdd() {
    setForm({
      ...EMPTY_FORM,
      meetingDate: new Date().toISOString().slice(0, 10),
      attendeeIds: session?.user?.id ? [session.user.id] : [],
      gridRows: [{ ...EMPTY_ROW }],
    });
    setEditRow(null);
    setShowForm(true);
  }

  function openEdit(m: Meeting) {
    setForm({
      title: m.title,
      meetingDate: m.meetingDate.slice(0, 10),
      venue: m.venue || "",
      attendeeIds: m.attendees.map((a) => a.user.id),
      gridRows: parseGridRows(m),
    });
    setEditRow(m);
    setShowForm(true);
  }

  function updateRow(rowIdx: number, key: keyof GridRow, value: string) {
    setForm((f) => {
      const next = [...f.gridRows];
      next[rowIdx] = { ...next[rowIdx], [key]: value };
      return { ...f, gridRows: next };
    });
  }

  function addRow() {
    setForm((f) => ({ ...f, gridRows: [...f.gridRows, { ...EMPTY_ROW }] }));
  }

  function removeRow(idx: number) {
    setForm((f) => ({ ...f, gridRows: f.gridRows.filter((_, i) => i !== idx) }));
  }

  async function handleSave() {
    if (!form.title.trim()) return alert("Title is required");
    if (!form.meetingDate) return alert("Meeting date is required");
    setSaving(true);
    const method = editRow ? "PUT" : "POST";
    const url = editRow ? `/api/meeting-minutes/${editRow.id}` : "/api/meeting-minutes";
    const first = form.gridRows[0] || EMPTY_ROW;
    await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: form.title.trim(),
        meetingDate: form.meetingDate,
        venue: form.venue,
        attendeeIds: form.attendeeIds,
        gridData: JSON.stringify(form.gridRows),
        // Keep individual fields in sync from first row for backward compat
        agenda: first.agenda || null,
        notes: first.notes || null,
        actionItems: first.actionItems || null,
        nextSteps: first.nextSteps || null,
        dueDate: first.dueDate || null,
        followupDate: first.followupDate || null,
        finalStatus: first.finalStatus || null,
      }),
    });
    setSaving(false);
    setShowForm(false);
    load();
  }

  async function handleArchive(id: string) {
    if (!confirm("Archive this meeting record?")) return;
    await fetch(`/api/meeting-minutes/${id}`, { method: "DELETE" });
    load();
  }

  function buildEmailBody(m: Meeting) {
    const gridRows = parseGridRows(m);
    const multi = gridRows.length > 1;
    const lines: string[] = [];
    gridRows.forEach((row, i) => {
      if (multi) lines.push(`--- Item ${i + 1} ---`);
      if (row.agenda) lines.push(`Agenda:\n${row.agenda}`);
      if (row.notes) lines.push(`Discussion / Notes:\n${row.notes}`);
      if (row.actionItems) lines.push(`Action Items:\n${row.actionItems}`);
      if (row.nextSteps) lines.push(`Next Steps / Follow-ups:\n${row.nextSteps}`);
      if (row.dueDate) lines.push(`Due Date: ${new Date(row.dueDate).toLocaleDateString("en-IN")}`);
      if (row.followupDate) lines.push(`Followup Date: ${new Date(row.followupDate).toLocaleDateString("en-IN")}`);
      if (row.finalStatus) lines.push(`Final Status: ${row.finalStatus}`);
    });
    if (m.attendees.length) lines.push(`\nAttendees: ${m.attendees.map((a) => a.user.name).join(", ")}`);
    return lines.join("\n\n");
  }

  const fmt = (d: string) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

  return (
    <div className="space-y-5 max-w-6xl">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Minutes of Meetings</h1>
          <p className="text-sm text-gray-500 mt-0.5">Record meeting notes, action items, and follow-ups.</p>
        </div>
        <button onClick={openAdd} className="btn-primary flex items-center gap-1.5">
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
          New Meeting
        </button>
      </div>

      {/* List */}
      {loading ? (
        <div className="card p-8 text-center text-gray-400 text-sm">Loading…</div>
      ) : rows.length === 0 ? (
        <div className="card p-10 text-center text-gray-400 text-sm">No meetings recorded yet. Click &quot;New Meeting&quot; to start.</div>
      ) : (
        <div className="card overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-200">
                <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase">Meeting Date</th>
                <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase">Title / Topic</th>
                <th className="px-4 py-2.5"></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-b border-gray-100 hover:bg-gray-50">
                  <td className="px-4 py-3 text-gray-600 whitespace-nowrap text-sm">{fmt(row.meetingDate)}</td>
                  <td className="px-4 py-3 font-medium text-gray-900">{row.title}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3 justify-end whitespace-nowrap">
                      <button onClick={() => openEdit(row)} className="text-xs text-blue-600 hover:underline">Edit</button>
                      <button
                        onClick={() => setEmailMeeting(row)}
                        disabled={row.attendees.length === 0}
                        title={row.attendees.length === 0 ? "No attendees assigned" : "Email attendees"}
                        className="text-xs text-gray-600 hover:underline disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        Email
                      </button>
                      <button onClick={() => handleArchive(row.id)} className="text-xs text-red-500 hover:underline">Archive</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="px-4 py-2 border-t border-gray-100 text-xs text-gray-400">
            {rows.length} meeting{rows.length !== 1 ? "s" : ""}
          </div>
        </div>
      )}

      {/* New / Edit modal */}
      {showForm && (
        <Modal title={editRow ? "Edit Meeting" : "Record Meeting Minutes"} onClose={() => setShowForm(false)} maxWidth="max-w-6xl">
          <div className="modal-body space-y-5">
            {/* Basic info */}
            <div className="grid grid-cols-4 gap-4">
              <div className="col-span-2">
                <label className="label">Meeting Title / Topic *</label>
                <input
                  className="input"
                  value={form.title}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder="e.g. Q2 Publisher Review, Weekly Sync"
                />
              </div>
              <div>
                <label className="label">Meeting Date *</label>
                <input
                  type="date"
                  className="input"
                  value={form.meetingDate}
                  onChange={(e) => setForm((f) => ({ ...f, meetingDate: e.target.value }))}
                />
              </div>
              <div>
                <label className="label">Venue / Platform</label>
                <input
                  className="input"
                  value={form.venue}
                  onChange={(e) => setForm((f) => ({ ...f, venue: e.target.value }))}
                  placeholder="e.g. Google Meet, Room A"
                />
              </div>
              <div className="col-span-4">
                <label className="label">Attendees</label>
                <UserSelect
                  users={users}
                  selected={form.attendeeIds}
                  onChange={(ids) => setForm((f) => ({ ...f, attendeeIds: ids }))}
                />
              </div>
            </div>

            {/* Excel-like grid */}
            <div>
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Meeting Details</p>
              <div className="overflow-x-auto border border-gray-300 rounded-lg">
                <table className="text-sm border-collapse" style={{ minWidth: "1280px", width: "100%" }}>
                  <thead>
                    <tr>
                      <th className="border border-gray-300 px-2 py-2 text-center text-xs font-semibold text-gray-600 bg-gray-100 w-9">#</th>
                      {GRID_COLS.map((col) => (
                        <th
                          key={col.key}
                          className="border border-gray-300 px-3 py-2 text-left text-xs font-semibold text-gray-600 bg-gray-100 whitespace-nowrap"
                          style={{ width: col.width, minWidth: col.width }}
                        >
                          {col.label}
                        </th>
                      ))}
                      <th className="border border-gray-300 w-8 bg-gray-100"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {form.gridRows.map((row, i) => (
                      <tr key={i} className="bg-white">
                        {/* Serial number */}
                        <td className="border border-gray-300 text-center text-xs font-semibold text-gray-400 bg-gray-50 select-none" style={{ width: 36 }}>
                          {i + 1}
                        </td>
                        {/* Content cells */}
                        {GRID_COLS.map((col) => (
                          <td
                            key={col.key}
                            className="border border-gray-300 p-0 align-top"
                            style={{ width: col.width, minWidth: col.width }}
                          >
                            {col.type === "textarea" ? (
                              <textarea
                                className="w-full h-28 px-3 py-2 text-sm text-gray-800 resize-none focus:outline-none focus:bg-blue-50 bg-white"
                                value={row[col.key]}
                                onChange={(e) => updateRow(i, col.key, e.target.value)}
                                placeholder={col.label + "…"}
                              />
                            ) : (
                              <input
                                type={col.type}
                                className="w-full px-3 py-2 text-sm text-gray-800 focus:outline-none focus:bg-blue-50 bg-white border-0 h-10"
                                value={row[col.key]}
                                onChange={(e) => updateRow(i, col.key, e.target.value)}
                                placeholder={col.type === "text" ? "e.g. Closed" : undefined}
                              />
                            )}
                          </td>
                        ))}
                        {/* Remove row */}
                        <td className="border border-gray-300 text-center align-middle bg-white w-8">
                          {form.gridRows.length > 1 && (
                            <button
                              type="button"
                              onClick={() => removeRow(i)}
                              className="text-gray-300 hover:text-red-500 text-base leading-none px-1"
                              title="Remove row"
                            >
                              ×
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex items-center gap-4 mt-2">
                <button
                  type="button"
                  onClick={addRow}
                  className="text-xs text-blue-600 hover:underline flex items-center gap-1"
                >
                  <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                  </svg>
                  Add Row
                </button>
                <p className="text-xs text-gray-400">Click any cell to edit. Tab between cells. Scroll right if needed.</p>
              </div>
            </div>
          </div>
          <div className="modal-footer">
            <button onClick={() => setShowForm(false)} className="btn-secondary">Cancel</button>
            <button onClick={handleSave} disabled={saving} className="btn-primary">
              {saving ? "Saving…" : editRow ? "Update Meeting" : "Save Meeting"}
            </button>
          </div>
        </Modal>
      )}

      {/* Email modal */}
      {emailMeeting && (
        <EmailModal
          title={`Email MOM: ${emailMeeting.title}`}
          to={emailMeeting.attendees.map((a) => a.user.email).join(", ")}
          subject={`[MOM] ${emailMeeting.title} – ${fmt(emailMeeting.meetingDate)}`}
          body={buildEmailBody(emailMeeting)}
          onClose={() => setEmailMeeting(null)}
          onSend={async (opts) => {
            const res = await fetch("/api/email/send", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ ...opts, type: "meeting_minutes", relatedId: emailMeeting.id }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || "Failed to send email");
          }}
        />
      )}
    </div>
  );
}
