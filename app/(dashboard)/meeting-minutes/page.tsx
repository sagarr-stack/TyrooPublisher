"use client";

import { useEffect, useState } from "react";
import * as XLSX from "xlsx";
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
  status: string;
  comments: string;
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

const STATUS_OPTIONS = ["", "Work in Progress", "Closed", "Cancelled", "Not Pursuing", "On Hold", "Pending", "Completed"];

const STATUS_BADGE: Record<string, string> = {
  "Work in Progress": "bg-blue-100 text-blue-700",
  "Closed": "bg-green-100 text-green-700",
  "Cancelled": "bg-red-100 text-red-600",
  "Not Pursuing": "bg-gray-100 text-gray-500",
  "On Hold": "bg-amber-100 text-amber-700",
  "Pending": "bg-yellow-100 text-yellow-700",
  "Completed": "bg-emerald-100 text-emerald-700",
};

const EMPTY_ROW: GridRow = {
  agenda: "", notes: "", actionItems: "", nextSteps: "",
  dueDate: "", followupDate: "", finalStatus: "", status: "", comments: "",
};

const EMPTY_FORM = {
  title: "", meetingDate: "", venue: "",
  attendeeIds: [] as string[],
  gridRows: [{ ...EMPTY_ROW }] as GridRow[],
};

const GRID_COLS: { label: string; key: keyof GridRow; type: "textarea" | "date" | "text" | "select"; width: number; options?: string[] }[] = [
  { label: "Agenda", key: "agenda", type: "textarea", width: 200 },
  { label: "Discussion / Notes", key: "notes", type: "textarea", width: 210 },
  { label: "Action Items", key: "actionItems", type: "textarea", width: 200 },
  { label: "Next Steps / Follow-ups", key: "nextSteps", type: "textarea", width: 200 },
  { label: "Due Date", key: "dueDate", type: "date", width: 130 },
  { label: "Followup Date", key: "followupDate", type: "date", width: 130 },
  { label: "Final Status", key: "finalStatus", type: "text", width: 120 },
  { label: "Status", key: "status", type: "select", width: 165, options: STATUS_OPTIONS },
  { label: "Comments", key: "comments", type: "textarea", width: 210 },
];

// ─── Utilities ────────────────────────────────────────────────────────────────

function fmtDate(d: string) {
  return new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

function parseGridRows(m: Meeting): GridRow[] {
  if (m.gridData) {
    try {
      const parsed = JSON.parse(m.gridData);
      if (Array.isArray(parsed) && parsed.length > 0) {
        // Backfill new fields on legacy rows
        return parsed.map((r: Partial<GridRow>) => ({ ...EMPTY_ROW, ...r }));
      }
    } catch {}
  }
  return [{
    ...EMPTY_ROW,
    agenda: m.agenda || "", notes: m.notes || "", actionItems: m.actionItems || "",
    nextSteps: m.nextSteps || "", dueDate: m.dueDate ? m.dueDate.slice(0, 10) : "",
    followupDate: m.followupDate ? m.followupDate.slice(0, 10) : "", finalStatus: m.finalStatus || "",
  }];
}

const APP_URL = "https://tyroo-publisher-tracker.vercel.app";

function generateMeetingExcel(m: Meeting): string {
  const gridRows = parseGridRows(m);
  const wb = XLSX.utils.book_new();

  // Sheet 1: Summary
  const summaryData = [
    ["Meeting Title", m.title],
    ["Date", fmtDate(m.meetingDate)],
    ["Venue / Platform", m.venue || "—"],
    ["Attendees", m.attendees.map((a) => a.user.name).join(", ") || "—"],
    ["Recorded By", m.createdBy.name],
    ["", ""],
    ["Latest Details Online", "Click here to view latest MOM →"],
  ];
  const ws1 = XLSX.utils.aoa_to_sheet(summaryData);
  ws1["!cols"] = [{ wch: 22 }, { wch: 60 }];
  // Add hyperlink to "Latest Details Online" cell
  const linkCell = XLSX.utils.encode_cell({ r: 6, c: 1 });
  if (ws1[linkCell]) ws1[linkCell].l = { Target: `${APP_URL}/meeting-minutes`, Tooltip: "Open Tyroo Publisher Tracker to see latest meeting minutes" };

  XLSX.utils.book_append_sheet(wb, ws1, "Summary");

  // Sheet 2: Meeting Details
  const header = ["#", "Agenda", "Discussion / Notes", "Action Items", "Next Steps / Follow-ups", "Due Date", "Followup Date", "Final Status", "Status", "Comments"];
  const detailData = [header, ...gridRows.map((row, i) => [
    i + 1,
    row.agenda,
    row.notes,
    row.actionItems,
    row.nextSteps,
    row.dueDate ? fmtDate(row.dueDate) : "",
    row.followupDate ? fmtDate(row.followupDate) : "",
    row.finalStatus,
    row.status || "",
    row.comments || "",
  ])];
  const ws2 = XLSX.utils.aoa_to_sheet(detailData);
  ws2["!cols"] = [{ wch: 4 }, { wch: 28 }, { wch: 32 }, { wch: 28 }, { wch: 28 }, { wch: 13 }, { wch: 13 }, { wch: 16 }, { wch: 18 }, { wch: 30 }];

  // Link in header row
  const headerLinkCell = XLSX.utils.encode_cell({ r: 0, c: 0 });
  if (!ws2[headerLinkCell]) ws2[headerLinkCell] = { v: "#", t: "s" };
  ws2[headerLinkCell].l = { Target: `${APP_URL}/meeting-minutes`, Tooltip: "View latest meeting details online" };

  XLSX.utils.book_append_sheet(wb, ws2, "Meeting Details");

  const buf = XLSX.write(wb, { bookType: "xlsx", type: "base64" });
  return buf as string;
}

// ─── User select ──────────────────────────────────────────────────────────────

function UserSelect({ users, selected, onChange }: {
  users: UserRef[]; selected: string[]; onChange: (ids: string[]) => void;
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
      <div className="input min-h-[38px] cursor-pointer flex flex-wrap gap-1 items-center" onClick={() => setOpen((v) => !v)}>
        {selectedUsers.length === 0 ? <span className="text-gray-400 text-sm">Select attendees…</span>
          : selectedUsers.map((u) => (
            <span key={u.id} className="inline-flex items-center gap-1 bg-indigo-100 text-indigo-700 text-xs px-2 py-0.5 rounded-full">
              <span className="w-4 h-4 bg-indigo-600 text-white rounded-full flex items-center justify-center text-[9px] font-bold">{u.name[0].toUpperCase()}</span>
              {u.name}
              <button type="button" onClick={(e) => { e.stopPropagation(); toggle(u.id); }} className="hover:text-indigo-900 ml-0.5">×</button>
            </span>
          ))}
      </div>
      {open && (
        <div className="absolute z-50 mt-1 w-full bg-white border border-gray-200 rounded-lg shadow-lg max-h-52 flex flex-col">
          <div className="p-2 border-b border-gray-100">
            <input autoFocus className="input text-sm" placeholder="Search users…" value={search} onChange={(e) => setSearch(e.target.value)} onClick={(e) => e.stopPropagation()} />
          </div>
          <div className="overflow-y-auto flex-1">
            {filtered.length === 0 ? <p className="text-center text-xs text-gray-400 py-3">No users found</p>
              : filtered.map((u) => (
                <label key={u.id} className="flex items-center gap-2.5 px-3 py-2 hover:bg-gray-50 cursor-pointer">
                  <input type="checkbox" className="w-4 h-4 accent-indigo-600" checked={selected.includes(u.id)} onChange={() => toggle(u.id)} />
                  <div className="w-6 h-6 bg-indigo-600 text-white rounded-full flex items-center justify-center text-xs font-bold">{u.name[0].toUpperCase()}</div>
                  <div><p className="text-sm font-medium text-gray-800">{u.name}</p><p className="text-xs text-gray-400">{u.email}</p></div>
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

// ─── View Meeting Modal ───────────────────────────────────────────────────────

function ViewMeetingModal({ meeting, onClose, onEdit }: {
  meeting: Meeting; onClose: () => void; onEdit: () => void;
}) {
  const gridRows = parseGridRows(meeting);

  function downloadExcel() {
    const base64 = generateMeetingExcel(meeting);
    const blob = new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `MOM_${meeting.title.replace(/[^a-zA-Z0-9]/g, "_")}_${meeting.meetingDate.slice(0, 10)}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <Modal title="Meeting Minutes" onClose={onClose} maxWidth="max-w-6xl">
      <div className="modal-body space-y-5">
        {/* Header info */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="col-span-2">
            <p className="text-xs font-semibold text-gray-500 uppercase mb-1">Title / Topic</p>
            <p className="text-lg font-bold text-gray-900">{meeting.title}</p>
          </div>
          <div>
            <p className="text-xs font-semibold text-gray-500 uppercase mb-1">Date</p>
            <p className="text-sm text-gray-800">{fmtDate(meeting.meetingDate)}</p>
          </div>
          <div>
            <p className="text-xs font-semibold text-gray-500 uppercase mb-1">Venue / Platform</p>
            <p className="text-sm text-gray-800">{meeting.venue || <span className="text-gray-400">—</span>}</p>
          </div>
        </div>

        {/* Attendees */}
        <div>
          <p className="text-xs font-semibold text-gray-500 uppercase mb-2">Attendees ({meeting.attendees.length})</p>
          <div className="flex flex-wrap gap-2">
            {meeting.attendees.length === 0 ? <span className="text-sm text-gray-400">—</span>
              : meeting.attendees.map((a) => (
                <span key={a.user.id} className="inline-flex items-center gap-1.5 bg-indigo-50 text-indigo-700 text-xs px-2.5 py-1 rounded-full border border-indigo-200">
                  <span className="w-4 h-4 bg-indigo-600 text-white rounded-full flex items-center justify-center text-[9px] font-bold">{a.user.name[0].toUpperCase()}</span>
                  {a.user.name}
                </span>
              ))}
          </div>
        </div>

        {/* Meeting details grid */}
        <div>
          <p className="text-xs font-semibold text-gray-500 uppercase mb-2">Meeting Details</p>
          <div className="overflow-x-auto border border-gray-200 rounded-lg">
            <table className="text-sm border-collapse" style={{ minWidth: "1100px", width: "100%" }}>
              <thead>
                <tr className="bg-gray-50">
                  <th className="border border-gray-200 px-2 py-2 text-center text-xs font-semibold text-gray-500 w-9">#</th>
                  {GRID_COLS.map((col) => (
                    <th key={col.key} className="border border-gray-200 px-3 py-2 text-left text-xs font-semibold text-gray-600 whitespace-nowrap bg-gray-50"
                      style={{ width: col.width, minWidth: col.width }}>
                      {col.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {gridRows.map((row, i) => (
                  <tr key={i} className={i % 2 === 0 ? "bg-white" : "bg-gray-50/50"}>
                    <td className="border border-gray-200 text-center text-xs font-semibold text-gray-400 px-2">{i + 1}</td>
                    {GRID_COLS.map((col) => (
                      <td key={col.key} className="border border-gray-200 px-3 py-2.5 text-sm text-gray-800 align-top"
                        style={{ width: col.width, minWidth: col.width }}>
                        {col.type === "date" && row[col.key]
                          ? fmtDate(row[col.key])
                          : col.type === "select" && row[col.key]
                            ? <span className={`inline-flex text-xs font-medium px-2 py-0.5 rounded-full ${STATUS_BADGE[row[col.key]] || "bg-gray-100 text-gray-600"}`}>{row[col.key]}</span>
                            : row[col.key]
                              ? <span className="whitespace-pre-wrap">{row[col.key]}</span>
                              : <span className="text-gray-300">—</span>
                        }
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Footer info */}
        <p className="text-xs text-gray-400">Recorded by {meeting.createdBy.name} on {fmtDate(meeting.createdAt)}</p>
      </div>
      <div className="modal-footer">
        <button onClick={downloadExcel} className="btn-secondary flex items-center gap-1.5">
          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"/>
          </svg>
          Download Excel
        </button>
        <button onClick={onClose} className="btn-secondary">Close</button>
        <button onClick={onEdit} className="btn-primary">Edit</button>
      </div>
    </Modal>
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

  const [viewMeeting, setViewMeeting] = useState<Meeting | null>(null);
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
    setViewMeeting(null);
    setShowForm(true);
  }

  function updateRow(rowIdx: number, key: keyof GridRow, value: string) {
    setForm((f) => {
      const next = [...f.gridRows];
      next[rowIdx] = { ...next[rowIdx], [key]: value };
      return { ...f, gridRows: next };
    });
  }

  function addRow() { setForm((f) => ({ ...f, gridRows: [...f.gridRows, { ...EMPTY_ROW }] })); }
  function removeRow(idx: number) { setForm((f) => ({ ...f, gridRows: f.gridRows.filter((_, i) => i !== idx) })); }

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
        title: form.title.trim(), meetingDate: form.meetingDate, venue: form.venue,
        attendeeIds: form.attendeeIds, gridData: JSON.stringify(form.gridRows),
        agenda: first.agenda || null, notes: first.notes || null,
        actionItems: first.actionItems || null, nextSteps: first.nextSteps || null,
        dueDate: first.dueDate || null, followupDate: first.followupDate || null,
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
      if (row.dueDate) lines.push(`Due Date: ${fmtDate(row.dueDate)}`);
      if (row.followupDate) lines.push(`Followup Date: ${fmtDate(row.followupDate)}`);
      if (row.finalStatus) lines.push(`Final Status: ${row.finalStatus}`);
    });
    if (m.attendees.length) lines.push(`\nAttendees: ${m.attendees.map((a) => a.user.name).join(", ")}`);
    return lines.join("\n\n");
  }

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
        <div className="card p-10 text-center text-gray-400 text-sm">No meetings recorded yet.</div>
      ) : (
        <div className="card overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-200">
                <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase w-36">Date</th>
                <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase">Title / Topic</th>
                <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase">Attendees</th>
                <th className="px-4 py-2.5"></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-b border-gray-100 hover:bg-gray-50">
                  <td className="px-4 py-3 text-gray-500 text-sm whitespace-nowrap">{fmtDate(row.meetingDate)}</td>
                  <td className="px-4 py-3">
                    <button
                      onClick={() => setViewMeeting(row)}
                      className="font-medium text-blue-700 hover:underline text-left"
                    >
                      {row.title}
                    </button>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center -space-x-1">
                      {row.attendees.slice(0, 5).map((a) => (
                        <div key={a.user.id} title={a.user.name}
                          className="w-6 h-6 rounded-full bg-indigo-600 text-white text-[10px] font-bold flex items-center justify-center border-2 border-white">
                          {a.user.name[0].toUpperCase()}
                        </div>
                      ))}
                      {row.attendees.length > 5 && (
                        <div className="w-6 h-6 rounded-full bg-gray-200 text-gray-600 text-[10px] font-bold flex items-center justify-center border-2 border-white">
                          +{row.attendees.length - 5}
                        </div>
                      )}
                      {row.attendees.length === 0 && <span className="text-xs text-gray-400">—</span>}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3 justify-end whitespace-nowrap">
                      <button onClick={() => setViewMeeting(row)} className="text-xs text-blue-600 hover:underline">View</button>
                      <button onClick={() => openEdit(row)} className="text-xs text-gray-600 hover:underline">Edit</button>
                      <button
                        onClick={() => setEmailMeeting(row)}
                        disabled={row.attendees.length === 0}
                        title={row.attendees.length === 0 ? "No attendees assigned" : "Email attendees with Excel attachment"}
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

      {/* View modal */}
      {viewMeeting && (
        <ViewMeetingModal
          meeting={viewMeeting}
          onClose={() => setViewMeeting(null)}
          onEdit={() => openEdit(viewMeeting)}
        />
      )}

      {/* New / Edit modal */}
      {showForm && (
        <Modal title={editRow ? "Edit Meeting" : "Record Meeting Minutes"} onClose={() => setShowForm(false)} maxWidth="max-w-6xl">
          <div className="modal-body space-y-5">
            <div className="grid grid-cols-4 gap-4">
              <div className="col-span-2">
                <label className="label">Meeting Title / Topic *</label>
                <input className="input" value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} placeholder="e.g. Q2 Publisher Review" />
              </div>
              <div>
                <label className="label">Meeting Date *</label>
                <input type="date" className="input" value={form.meetingDate} onChange={(e) => setForm((f) => ({ ...f, meetingDate: e.target.value }))} />
              </div>
              <div>
                <label className="label">Venue / Platform</label>
                <input className="input" value={form.venue} onChange={(e) => setForm((f) => ({ ...f, venue: e.target.value }))} placeholder="Google Meet, Room A…" />
              </div>
              <div className="col-span-4">
                <label className="label">Attendees</label>
                <UserSelect users={users} selected={form.attendeeIds} onChange={(ids) => setForm((f) => ({ ...f, attendeeIds: ids }))} />
              </div>
            </div>

            <div>
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Meeting Details</p>
              <div className="overflow-x-auto border border-gray-300 rounded-lg">
                <table className="text-sm border-collapse" style={{ minWidth: "1280px", width: "100%" }}>
                  <thead>
                    <tr>
                      <th className="border border-gray-300 px-2 py-2 text-center text-xs font-semibold text-gray-600 bg-gray-100 w-9">#</th>
                      {GRID_COLS.map((col) => (
                        <th key={col.key} className="border border-gray-300 px-3 py-2 text-left text-xs font-semibold text-gray-600 bg-gray-100 whitespace-nowrap"
                          style={{ width: col.width, minWidth: col.width }}>
                          {col.label}
                        </th>
                      ))}
                      <th className="border border-gray-300 w-8 bg-gray-100"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {form.gridRows.map((row, i) => (
                      <tr key={i} className="bg-white">
                        <td className="border border-gray-300 text-center text-xs font-semibold text-gray-400 bg-gray-50 select-none" style={{ width: 36 }}>{i + 1}</td>
                        {GRID_COLS.map((col) => (
                          <td key={col.key} className="border border-gray-300 p-0 align-top" style={{ width: col.width, minWidth: col.width }}>
                            {col.type === "textarea" ? (
                              <textarea className="w-full h-28 px-3 py-2 text-sm text-gray-800 resize-none focus:outline-none focus:bg-blue-50 bg-white"
                                value={row[col.key]} onChange={(e) => updateRow(i, col.key, e.target.value)} placeholder={col.label + "…"} />
                            ) : col.type === "select" ? (
                              <select className="w-full px-3 py-2 text-sm text-gray-800 focus:outline-none focus:bg-blue-50 bg-white border-0 h-10"
                                value={row[col.key]} onChange={(e) => updateRow(i, col.key, e.target.value)}>
                                {col.options?.map((o) => <option key={o} value={o}>{o || "— Select Status —"}</option>)}
                              </select>
                            ) : (
                              <input type={col.type} className="w-full px-3 py-2 text-sm text-gray-800 focus:outline-none focus:bg-blue-50 bg-white border-0 h-10"
                                value={row[col.key]} onChange={(e) => updateRow(i, col.key, e.target.value)}
                                placeholder={col.type === "text" ? "e.g. Closed" : undefined} />
                            )}
                          </td>
                        ))}
                        <td className="border border-gray-300 text-center align-middle bg-white w-8">
                          {form.gridRows.length > 1 && (
                            <button type="button" onClick={() => removeRow(i)} className="text-gray-300 hover:text-red-500 text-base leading-none px-1">×</button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex items-center gap-4 mt-2">
                <button type="button" onClick={addRow} className="text-xs text-blue-600 hover:underline flex items-center gap-1">
                  <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4"/></svg>
                  Add Row
                </button>
                <p className="text-xs text-gray-400">Click any cell to edit. Tab between cells.</p>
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

      {/* Email modal — attaches Excel automatically */}
      {emailMeeting && (
        <EmailModal
          title={`Email MOM: ${emailMeeting.title}`}
          to={emailMeeting.attendees.map((a) => a.user.email).join(", ")}
          subject={`[MOM] ${emailMeeting.title} – ${fmtDate(emailMeeting.meetingDate)}`}
          body={buildEmailBody(emailMeeting)}
          onClose={() => setEmailMeeting(null)}
          onSend={async (opts) => {
            // Generate Excel and attach
            const excelBase64 = generateMeetingExcel(emailMeeting);
            const safeTitle = emailMeeting.title.replace(/[^a-zA-Z0-9]/g, "_").slice(0, 40);
            const attachment = {
              filename: `MOM_${safeTitle}_${emailMeeting.meetingDate.slice(0, 10)}.xlsx`,
              content: excelBase64,
              contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            };
            const res = await fetch("/api/email/send", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ ...opts, type: "meeting_minutes", relatedId: emailMeeting.id, attachment }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || "Failed to send email");
          }}
        />
      )}
    </div>
  );
}
