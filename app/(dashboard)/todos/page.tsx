"use client";

import { useEffect, useState } from "react";
import Modal from "@/components/Modal";
import { useSession } from "next-auth/react";

// ─── Types ────────────────────────────────────────────────────────────────────

interface UserRef { id: string; name: string; email: string; }

interface Todo {
  id: string;
  title: string;
  description?: string;
  priority: string;
  status: string;
  dueDate?: string;
  createdAt: string;
  createdBy: UserRef;
  assignees: { user: UserRef }[];
}

const PRIORITIES = ["Low", "Medium", "High", "Urgent"];
const STATUSES = ["Open", "In Progress", "Done", "Cancelled"];

const PRIORITY_STYLE: Record<string, string> = {
  Urgent: "bg-red-100 text-red-700",
  High:   "bg-orange-100 text-orange-700",
  Medium: "bg-blue-100 text-blue-700",
  Low:    "bg-green-100 text-green-700",
};

const STATUS_STYLE: Record<string, string> = {
  "Open":        "bg-gray-100 text-gray-600",
  "In Progress": "bg-blue-100 text-blue-700",
  "Done":        "bg-green-100 text-green-700",
  "Cancelled":   "bg-red-100 text-red-500",
};

// ─── Multi-user select ────────────────────────────────────────────────────────

function UserSelect({ users, selected, onChange }: {
  users: UserRef[];
  selected: string[];
  onChange: (ids: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const filtered = users.filter((u) => u.name.toLowerCase().includes(search.toLowerCase()) || u.email.toLowerCase().includes(search.toLowerCase()));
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
          <span className="text-gray-400 text-sm">Select assignees…</span>
        ) : (
          selectedUsers.map((u) => (
            <span key={u.id} className="inline-flex items-center gap-1 bg-blue-100 text-blue-700 text-xs px-2 py-0.5 rounded-full">
              <span className="w-4 h-4 bg-blue-600 text-white rounded-full flex items-center justify-center text-[9px] font-bold">{u.name[0].toUpperCase()}</span>
              {u.name}
              <button type="button" onClick={(e) => { e.stopPropagation(); toggle(u.id); }} className="hover:text-blue-900 ml-0.5">×</button>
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
                <input type="checkbox" className="w-4 h-4 accent-blue-600" checked={selected.includes(u.id)} onChange={() => toggle(u.id)} />
                <div className="w-6 h-6 bg-blue-600 text-white rounded-full flex items-center justify-center text-xs font-bold">{u.name[0].toUpperCase()}</div>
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

// ─── Assignee Avatars ─────────────────────────────────────────────────────────

function Avatars({ users }: { users: UserRef[] }) {
  if (!users.length) return <span className="text-gray-400 text-xs">—</span>;
  return (
    <div className="flex items-center -space-x-1">
      {users.slice(0, 4).map((u) => (
        <div key={u.id} title={`${u.name} (${u.email})`} className="w-6 h-6 rounded-full bg-blue-600 text-white text-[10px] font-bold flex items-center justify-center border-2 border-white">
          {u.name[0].toUpperCase()}
        </div>
      ))}
      {users.length > 4 && (
        <div className="w-6 h-6 rounded-full bg-gray-200 text-gray-600 text-[10px] font-bold flex items-center justify-center border-2 border-white">
          +{users.length - 4}
        </div>
      )}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function TodosPage() {
  const { data: session } = useSession();
  const [rows, setRows] = useState<Todo[]>([]);
  const [users, setUsers] = useState<UserRef[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [filterPriority, setFilterPriority] = useState("");
  const [filterAssignee, setFilterAssignee] = useState("");

  const [showForm, setShowForm] = useState(false);
  const [editRow, setEditRow] = useState<Todo | null>(null);
  const [form, setForm] = useState({
    title: "", description: "", priority: "Medium", status: "Open", dueDate: "", assigneeIds: [] as string[], sendEmail: false,
  });
  const [saving, setSaving] = useState(false);

  async function load() {
    setLoading(true);
    const [todosRes, usersRes] = await Promise.all([fetch("/api/todos"), fetch("/api/users")]);
    const [todosData, usersData] = await Promise.all([todosRes.json(), usersRes.json()]);
    setRows(Array.isArray(todosData) ? todosData : []);
    setUsers(Array.isArray(usersData) ? usersData : []);
    setLoading(false);
  }
  useEffect(() => { load(); }, []);

  function openAdd() {
    setForm({ title: "", description: "", priority: "Medium", status: "Open", dueDate: "", assigneeIds: session?.user?.id ? [session.user.id] : [], sendEmail: false });
    setEditRow(null);
    setShowForm(true);
  }

  function openEdit(row: Todo) {
    setForm({
      title: row.title,
      description: row.description || "",
      priority: row.priority,
      status: row.status,
      dueDate: row.dueDate ? row.dueDate.slice(0, 10) : "",
      assigneeIds: row.assignees.map((a) => a.user.id),
      sendEmail: false,
    });
    setEditRow(row);
    setShowForm(true);
  }

  async function handleSave() {
    setSaving(true);
    const method = editRow ? "PUT" : "POST";
    const url = editRow ? `/api/todos/${editRow.id}` : "/api/todos";
    await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
    setSaving(false);
    setShowForm(false);
    load();
  }

  async function handleDelete(id: string) {
    if (!confirm("Archive this todo?")) return;
    await fetch(`/api/todos/${id}`, { method: "DELETE" });
    load();
  }

  async function markDone(row: Todo) {
    await fetch(`/api/todos/${row.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: row.title, description: row.description, priority: row.priority,
        status: "Done", dueDate: row.dueDate ? row.dueDate.slice(0, 10) : "",
        assigneeIds: row.assignees.map((a) => a.user.id),
      }),
    });
    load();
  }

  const filtered = rows.filter((r) => {
    if (search && !r.title.toLowerCase().includes(search.toLowerCase()) && !(r.description || "").toLowerCase().includes(search.toLowerCase())) return false;
    if (filterStatus && r.status !== filterStatus) return false;
    if (filterPriority && r.priority !== filterPriority) return false;
    if (filterAssignee && !r.assignees.some((a) => a.user.id === filterAssignee)) return false;
    return true;
  });

  const overdue = (row: Todo) => row.dueDate && row.status !== "Done" && row.status !== "Cancelled" && new Date(row.dueDate) < new Date();

  const counts = { open: rows.filter((r) => r.status === "Open").length, inProgress: rows.filter((r) => r.status === "In Progress").length, done: rows.filter((r) => r.status === "Done").length };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Todos</h1>
          <p className="text-sm text-gray-500 mt-0.5">Track tasks and action items across the team.</p>
        </div>
        <button onClick={openAdd} className="btn-primary flex items-center gap-1.5">
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
          New Todo
        </button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-3 gap-3">
        {[
          { label: "Open", count: counts.open, color: "border-gray-300 text-gray-700" },
          { label: "In Progress", count: counts.inProgress, color: "border-blue-400 text-blue-700" },
          { label: "Done", count: counts.done, color: "border-green-400 text-green-700" },
        ].map((s) => (
          <div key={s.label} className={`card p-3 border-l-4 ${s.color}`}>
            <p className="text-2xl font-bold">{s.count}</p>
            <p className="text-xs text-gray-500 mt-0.5">{s.label}</p>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-2">
        <input
          className="input max-w-xs text-sm"
          placeholder="Search todos…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select className="input w-36 text-sm" value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}>
          <option value="">All statuses</option>
          {STATUSES.map((s) => <option key={s}>{s}</option>)}
        </select>
        <select className="input w-36 text-sm" value={filterPriority} onChange={(e) => setFilterPriority(e.target.value)}>
          <option value="">All priorities</option>
          {PRIORITIES.map((p) => <option key={p}>{p}</option>)}
        </select>
        <select className="input w-44 text-sm" value={filterAssignee} onChange={(e) => setFilterAssignee(e.target.value)}>
          <option value="">All assignees</option>
          {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
        {(search || filterStatus || filterPriority || filterAssignee) && (
          <button onClick={() => { setSearch(""); setFilterStatus(""); setFilterPriority(""); setFilterAssignee(""); }} className="btn-secondary btn-sm text-xs">Clear filters</button>
        )}
      </div>

      {/* Table */}
      {loading ? (
        <div className="text-center text-gray-400 py-12 text-sm">Loading…</div>
      ) : filtered.length === 0 ? (
        <div className="card p-10 text-center text-gray-400 text-sm">
          {rows.length === 0 ? "No todos yet. Click 'New Todo' to get started." : "No todos match the current filters."}
        </div>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-200">
                <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase">Title</th>
                <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase">Priority</th>
                <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase">Status</th>
                <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase">Assignees</th>
                <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase">Due Date</th>
                <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase">Created By</th>
                <th className="px-4 py-2.5"></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((row) => (
                <tr key={row.id} className={`border-b border-gray-100 hover:bg-gray-50 ${row.status === "Done" ? "opacity-60" : ""}`}>
                  <td className="px-4 py-3">
                    <p className={`font-medium text-gray-900 ${row.status === "Done" ? "line-through" : ""}`}>{row.title}</p>
                    {row.description && <p className="text-xs text-gray-400 mt-0.5 truncate max-w-xs">{row.description}</p>}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex text-xs font-medium px-2 py-0.5 rounded-full ${PRIORITY_STYLE[row.priority] || "bg-gray-100 text-gray-600"}`}>{row.priority}</span>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex text-xs font-medium px-2 py-0.5 rounded-full ${STATUS_STYLE[row.status] || "bg-gray-100 text-gray-600"}`}>{row.status}</span>
                  </td>
                  <td className="px-4 py-3">
                    <Avatars users={row.assignees.map((a) => a.user)} />
                  </td>
                  <td className="px-4 py-3">
                    {row.dueDate ? (
                      <span className={`text-xs ${overdue(row) ? "text-red-600 font-semibold" : "text-gray-600"}`}>
                        {overdue(row) && "⚠ "}
                        {new Date(row.dueDate).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
                      </span>
                    ) : <span className="text-gray-400 text-xs">—</span>}
                  </td>
                  <td className="px-4 py-3 text-xs text-gray-500">{row.createdBy.name}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2 justify-end whitespace-nowrap">
                      {row.status !== "Done" && row.status !== "Cancelled" && (
                        <button onClick={() => markDone(row)} className="text-xs text-green-600 hover:underline">✓ Done</button>
                      )}
                      <button onClick={() => openEdit(row)} className="text-xs text-blue-600 hover:underline">Edit</button>
                      <button onClick={() => handleDelete(row.id)} className="text-xs text-red-500 hover:underline">Archive</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="px-4 py-2 border-t border-gray-100 text-xs text-gray-400">
            Showing {filtered.length} of {rows.length} todos
          </div>
        </div>
      )}

      {/* Form Modal */}
      {showForm && (
        <Modal title={editRow ? "Edit Todo" : "New Todo"} onClose={() => setShowForm(false)} maxWidth="max-w-2xl">
          <div className="modal-body space-y-4">
            <div>
              <label className="label">Title *</label>
              <input className="input" value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} placeholder="What needs to be done?" />
            </div>
            <div>
              <label className="label">Description</label>
              <textarea className="input h-24 resize-y text-sm" value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} placeholder="Additional context or details…" />
            </div>
            <div className="grid grid-cols-3 gap-4">
              <div>
                <label className="label">Priority</label>
                <select className="input" value={form.priority} onChange={(e) => setForm((f) => ({ ...f, priority: e.target.value }))}>
                  {PRIORITIES.map((p) => <option key={p}>{p}</option>)}
                </select>
              </div>
              <div>
                <label className="label">Status</label>
                <select className="input" value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}>
                  {STATUSES.map((s) => <option key={s}>{s}</option>)}
                </select>
              </div>
              <div>
                <label className="label">Due Date</label>
                <input type="date" className="input" value={form.dueDate} onChange={(e) => setForm((f) => ({ ...f, dueDate: e.target.value }))} />
              </div>
            </div>
            <div>
              <label className="label">Assign To</label>
              <UserSelect users={users} selected={form.assigneeIds} onChange={(ids) => setForm((f) => ({ ...f, assigneeIds: ids }))} />
            </div>
            {!editRow && (
              <div className="flex items-center gap-2 pt-1">
                <input type="checkbox" id="sendEmailTodo" className="w-4 h-4 accent-blue-600" checked={form.sendEmail} onChange={(e) => setForm((f) => ({ ...f, sendEmail: e.target.checked }))} />
                <label htmlFor="sendEmailTodo" className="text-sm text-gray-700 cursor-pointer">
                  Send email notification to assigned users
                </label>
              </div>
            )}
          </div>
          <div className="modal-footer">
            <button onClick={() => setShowForm(false)} className="btn-secondary">Cancel</button>
            <button onClick={handleSave} disabled={saving} className="btn-primary">
              {saving ? "Saving…" : editRow ? "Update Todo" : "Create Todo"}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
