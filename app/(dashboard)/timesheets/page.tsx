"use client";

import { useEffect, useState, useCallback } from "react";
import { useSession } from "next-auth/react";
import Modal from "@/components/Modal";

// ─── Constants ────────────────────────────────────────────────────────────────

const WORK_MINUTES = 450; // 7.5h (8.5h - 1h lunch)
const NON_WORKING = ["Leave", "Holiday", "Weekend"];
const TIME_OPTIONS = [0, 5, 10, 15, 30, 45, 60, 75, 90, 120, 150, 180];

// ─── Types ────────────────────────────────────────────────────────────────────

interface UserRef { id: string; name: string; email: string; }
interface Entry {
  id: string; dayId: string; accountName: string | null; activity: string | null;
  timeMinutes: number; publisher: string | null; publisherNames: string | null; notes: string | null;
}
interface DayRecord { id: string; userId: string; workDate: string; month: string; status: string; entries: Entry[]; }
interface DropdownMap { status: {id:string;value:string}[]; accountName: {id:string;value:string}[]; activity: {id:string;value:string}[]; publisher: {id:string;value:string}[]; }
interface DailySummary {
  date: string; status: string; isWorking: boolean;
  targetMinutes: number | null; loggedMinutes: number | null; balanceMinutes: number | null;
}
interface UserSummary {
  user: UserRef; workingDayCount: number; totalTargetMinutes: number;
  totalLoggedMinutes: number; balanceMinutes: number;
  dailyBreakdown: DailySummary[];
  topActivities: { activity: string; minutes: number }[];
}

// ─── Utilities ────────────────────────────────────────────────────────────────

function fmtMin(min: number): string {
  const sign = min < 0 ? "-" : "";
  const abs = Math.abs(min);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  if (h === 0) return `${sign}${m}m`;
  if (m === 0) return `${sign}${h}h`;
  return `${sign}${h}h ${m}m`;
}

function toDateStr(d: string | Date): string {
  return new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

function todayStr(): string {
  return new Date().toISOString().slice(0, 10);
}

function currentMonthStr(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

// ─── Creatable Select ─────────────────────────────────────────────────────────

function CreatableSelect({
  options, value, onChange, placeholder, onAddNew, type,
}: {
  options: {id:string;value:string}[];
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  onAddNew: (type: string, value: string) => Promise<void>;
  type: string;
}) {
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [newVal, setNewVal] = useState("");

  async function handleAdd() {
    if (!newVal.trim()) return;
    await onAddNew(type, newVal.trim());
    onChange(newVal.trim());
    setNewVal("");
    setAdding(false);
    setOpen(false);
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="input text-left flex items-center justify-between gap-1 min-w-0"
      >
        <span className={value ? "text-gray-900 truncate" : "text-gray-400"}>{value || placeholder || "Select…"}</span>
        <svg className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>
      {open && (
        <div className="absolute z-50 mt-1 w-full min-w-[180px] bg-white border border-gray-200 rounded-lg shadow-lg max-h-56 flex flex-col">
          <div className="overflow-y-auto flex-1">
            {options.map((o) => (
              <button
                key={o.id}
                type="button"
                onClick={() => { onChange(o.value); setOpen(false); }}
                className={`w-full text-left px-3 py-1.5 text-sm hover:bg-blue-50 hover:text-blue-700 ${value === o.value ? "bg-blue-50 text-blue-700 font-medium" : "text-gray-800"}`}
              >
                {o.value}
              </button>
            ))}
            {options.length === 0 && !adding && (
              <p className="px-3 py-2 text-xs text-gray-400">No options yet</p>
            )}
          </div>
          <div className="border-t border-gray-100 p-1.5">
            {adding ? (
              <div className="flex gap-1">
                <input
                  autoFocus
                  className="input flex-1 text-xs py-1"
                  placeholder="New option…"
                  value={newVal}
                  onChange={(e) => setNewVal(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") handleAdd(); if (e.key === "Escape") setAdding(false); }}
                />
                <button type="button" onClick={handleAdd} className="btn-primary btn-sm text-xs px-2">Add</button>
                <button type="button" onClick={() => setAdding(false)} className="btn-secondary btn-sm text-xs px-2">✕</button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setAdding(true)}
                className="w-full text-left px-2 py-1 text-xs text-blue-600 hover:text-blue-800 hover:bg-blue-50 rounded flex items-center gap-1"
              >
                <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                </svg>
                Add new option
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Hours Progress Bar ───────────────────────────────────────────────────────

function HoursTracker({ logged }: { logged: number }) {
  const pct = Math.min(100, (logged / WORK_MINUTES) * 100);
  const remaining = WORK_MINUTES - logged;
  const over = logged > WORK_MINUTES;

  return (
    <div className="card p-4 flex items-center gap-6">
      <div className="flex-1">
        <div className="flex justify-between text-xs text-gray-500 mb-1.5">
          <span>Hours logged today</span>
          <span className={over ? "text-orange-600 font-semibold" : "text-gray-600"}>
            {fmtMin(logged)} / 7h 30m
          </span>
        </div>
        <div className="h-2.5 bg-gray-100 rounded-full overflow-hidden">
          <div
            className={`h-full rounded-full transition-all ${over ? "bg-orange-500" : "bg-blue-500"}`}
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>
      <div className="text-right shrink-0">
        {over ? (
          <div>
            <p className="text-xs text-gray-500">Overtime</p>
            <p className="text-lg font-bold text-orange-600">+{fmtMin(logged - WORK_MINUTES)}</p>
          </div>
        ) : (
          <div>
            <p className="text-xs text-gray-500">Remaining</p>
            <p className="text-lg font-bold text-blue-700">{fmtMin(remaining)}</p>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Entry Row (inline edit) ──────────────────────────────────────────────────

function EntryRow({
  entry, dropdowns, onSave, onDelete, onAddNew,
}: {
  entry: Entry;
  dropdowns: DropdownMap;
  onSave: (id: string, data: Partial<Entry>) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onAddNew: (type: string, value: string) => Promise<void>;
}) {
  const [form, setForm] = useState({ ...entry });
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  function set(key: keyof Entry, val: string | number) {
    setForm((f) => ({ ...f, [key]: val }));
    setDirty(true);
  }

  async function save() {
    setSaving(true);
    await onSave(entry.id, {
      accountName: form.accountName,
      activity: form.activity,
      timeMinutes: form.timeMinutes,
      publisher: form.publisher,
      publisherNames: form.publisherNames,
      notes: form.notes,
    });
    setDirty(false);
    setSaving(false);
  }

  return (
    <tr className="border-b border-gray-100 hover:bg-gray-50 group">
      <td className="px-2 py-1.5 min-w-[160px]">
        <CreatableSelect
          type="accountName"
          options={dropdowns.accountName}
          value={form.accountName || ""}
          onChange={(v) => set("accountName", v)}
          placeholder="Account…"
          onAddNew={onAddNew}
        />
      </td>
      <td className="px-2 py-1.5 min-w-[160px]">
        <CreatableSelect
          type="activity"
          options={dropdowns.activity}
          value={form.activity || ""}
          onChange={(v) => set("activity", v)}
          placeholder="Activity…"
          onAddNew={onAddNew}
        />
      </td>
      <td className="px-2 py-1.5 min-w-[100px]">
        <select
          className="input text-sm"
          value={form.timeMinutes}
          onChange={(e) => set("timeMinutes", Number(e.target.value))}
        >
          {TIME_OPTIONS.map((t) => (
            <option key={t} value={t}>
              {t === 0 ? "0 min" : t < 60 ? `${t} min` : `${t / 60 >= 1 && t % 60 === 0 ? `${t / 60}h` : `${Math.floor(t / 60)}h ${t % 60}m`}`}
            </option>
          ))}
        </select>
      </td>
      <td className="px-2 py-1.5 min-w-[150px]">
        <CreatableSelect
          type="publisher"
          options={dropdowns.publisher}
          value={form.publisher || ""}
          onChange={(v) => set("publisher", v)}
          placeholder="Publisher…"
          onAddNew={onAddNew}
        />
      </td>
      <td className="px-2 py-1.5 min-w-[160px]">
        <input
          className="input text-sm"
          placeholder="Publisher name(s)…"
          value={form.publisherNames || ""}
          onChange={(e) => set("publisherNames", e.target.value)}
        />
      </td>
      <td className="px-2 py-1.5 min-w-[180px]">
        <input
          className="input text-sm"
          placeholder="Notes…"
          value={form.notes || ""}
          onChange={(e) => set("notes", e.target.value)}
        />
      </td>
      <td className="px-2 py-1.5 whitespace-nowrap">
        <div className="flex items-center gap-1.5">
          {dirty && (
            <button
              type="button"
              onClick={save}
              disabled={saving}
              className="btn-primary btn-sm text-xs"
            >
              {saving ? "…" : "Save"}
            </button>
          )}
          <button
            type="button"
            onClick={() => onDelete(entry.id)}
            className="text-red-400 hover:text-red-600 opacity-0 group-hover:opacity-100 transition-opacity p-1"
            title="Delete row"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
            </svg>
          </button>
        </div>
      </td>
    </tr>
  );
}

// ─── Daily View ───────────────────────────────────────────────────────────────

function DailyView({ users, dropdowns, onAddNew, refreshDropdowns }: {
  users: UserRef[];
  dropdowns: DropdownMap;
  onAddNew: (type: string, value: string) => Promise<void>;
  refreshDropdowns: () => void;
}) {
  const { data: session } = useSession();
  const [selectedUser, setSelectedUser] = useState(session?.user?.id || "");
  const [selectedDate, setSelectedDate] = useState(todayStr());
  const [dayData, setDayData] = useState<DayRecord | null>(null);
  const [loading, setLoading] = useState(false);
  const [addingEntry, setAddingEntry] = useState(false);
  const [showAddUser, setShowAddUser] = useState(false);
  const [newUserForm, setNewUserForm] = useState({ name: "", email: "", password: "" });
  const [addingUser, setAddingUser] = useState(false);

  const loadDay = useCallback(async () => {
    if (!selectedUser || !selectedDate) return;
    setLoading(true);
    const res = await fetch(`/api/timesheets?userId=${selectedUser}&date=${selectedDate}`);
    const data = await res.json();
    setDayData(data);
    setLoading(false);
  }, [selectedUser, selectedDate]);

  useEffect(() => { loadDay(); }, [loadDay]);

  async function setDayStatus(status: string) {
    await fetch("/api/timesheets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: selectedUser, date: selectedDate, status }),
    });
    loadDay();
  }

  async function addEntry() {
    if (!dayData) return;
    setAddingEntry(true);
    await fetch("/api/timesheets/entries", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dayId: dayData.id }),
    });
    setAddingEntry(false);
    loadDay();
  }

  async function saveEntry(id: string, data: Partial<Entry>) {
    await fetch(`/api/timesheets/entries/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    loadDay();
  }

  async function deleteEntry(id: string) {
    if (!confirm("Remove this activity row?")) return;
    await fetch(`/api/timesheets/entries/${id}`, { method: "DELETE" });
    loadDay();
  }

  async function addUser() {
    if (!newUserForm.name.trim() || !newUserForm.email.trim() || !newUserForm.password.trim()) return;
    setAddingUser(true);
    const res = await fetch("/api/auth/signup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newUserForm),
    });
    setAddingUser(false);
    if (res.ok) {
      setShowAddUser(false);
      setNewUserForm({ name: "", email: "", password: "" });
      window.location.reload();
    } else {
      const d = await res.json();
      alert(d.error || "Failed to add user");
    }
  }

  const isWorking = dayData ? !NON_WORKING.includes(dayData.status) : true;
  const loggedMinutes = dayData?.entries.reduce((s, e) => s + e.timeMinutes, 0) || 0;

  const displayDate = new Date(selectedDate + "T12:00:00").toLocaleDateString("en-IN", {
    weekday: "long", day: "numeric", month: "long", year: "numeric",
  });

  return (
    <div className="space-y-4">
      {/* Controls */}
      <div className="card p-4">
        <div className="flex flex-wrap items-end gap-4">
          <div className="flex-1 min-w-[200px]">
            <label className="label">Team Member</label>
            <div className="flex gap-2">
              <select
                className="input"
                value={selectedUser}
                onChange={(e) => setSelectedUser(e.target.value)}
              >
                {users.map((u) => (
                  <option key={u.id} value={u.id}>{u.name} ({u.email})</option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setShowAddUser(true)}
                className="btn-secondary btn-sm whitespace-nowrap flex items-center gap-1"
                title="Add user from domain"
              >
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" />
                </svg>
                Add User
              </button>
            </div>
          </div>
          <div className="min-w-[180px]">
            <label className="label">Work Date</label>
            <input
              type="date"
              className="input"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
            />
          </div>
          <div className="min-w-[160px]">
            <label className="label">Status</label>
            <select
              className="input"
              value={dayData?.status || "Working"}
              onChange={(e) => setDayStatus(e.target.value)}
            >
              {dropdowns.status.map((s) => (
                <option key={s.id} value={s.value}>{s.value}</option>
              ))}
            </select>
          </div>
        </div>
        <p className="text-xs text-gray-400 mt-2">{displayDate}</p>
      </div>

      {loading ? (
        <div className="text-center text-gray-400 py-10 text-sm">Loading…</div>
      ) : !dayData ? (
        <div className="card p-6 text-center text-gray-500 text-sm">
          <p className="mb-3">No record for this date yet.</p>
          <button onClick={() => setDayStatus("Working")} className="btn-primary">
            Start Day as Working
          </button>
        </div>
      ) : !isWorking ? (
        <div className="card p-8 text-center">
          <div className="w-12 h-12 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-3">
            <svg className="w-6 h-6 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
          </div>
          <p className="font-medium text-gray-700">{dayData.status}</p>
          <p className="text-sm text-gray-400 mt-1">No timesheet entries for {dayData.status.toLowerCase()} days.</p>
        </div>
      ) : (
        <>
          <HoursTracker logged={loggedMinutes} />

          {/* Entry table */}
          <div className="card overflow-hidden">
            <div className="px-4 py-3 border-b border-gray-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-gray-700">
                Activity Entries
                {dayData.entries.length > 0 && (
                  <span className="ml-2 text-xs font-normal text-gray-400">
                    {dayData.entries.length} row{dayData.entries.length !== 1 ? "s" : ""}
                  </span>
                )}
              </h3>
              <button onClick={addEntry} disabled={addingEntry} className="btn-primary btn-sm flex items-center gap-1">
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                </svg>
                Add Activity
              </button>
            </div>

            {dayData.entries.length === 0 ? (
              <div className="p-8 text-center text-sm text-gray-400">
                No activities logged yet. Click "Add Activity" to get started.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-gray-50 border-b border-gray-200">
                      <th className="px-2 py-2 text-left text-xs font-semibold text-gray-500 uppercase whitespace-nowrap">Account / Category</th>
                      <th className="px-2 py-2 text-left text-xs font-semibold text-gray-500 uppercase whitespace-nowrap">Activity</th>
                      <th className="px-2 py-2 text-left text-xs font-semibold text-gray-500 uppercase whitespace-nowrap">Time</th>
                      <th className="px-2 py-2 text-left text-xs font-semibold text-gray-500 uppercase whitespace-nowrap">Publisher</th>
                      <th className="px-2 py-2 text-left text-xs font-semibold text-gray-500 uppercase whitespace-nowrap">Publisher Name(s)</th>
                      <th className="px-2 py-2 text-left text-xs font-semibold text-gray-500 uppercase whitespace-nowrap">Notes</th>
                      <th className="px-2 py-2 w-16"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {dayData.entries.map((entry) => (
                      <EntryRow
                        key={entry.id}
                        entry={entry}
                        dropdowns={dropdowns}
                        onSave={saveEntry}
                        onDelete={deleteEntry}
                        onAddNew={onAddNew}
                      />
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-gray-50 border-t border-gray-200">
                      <td colSpan={2} className="px-2 py-2 text-xs font-semibold text-gray-600">Total</td>
                      <td className="px-2 py-2 text-xs font-bold text-blue-700">{fmtMin(loggedMinutes)}</td>
                      <td colSpan={4}></td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {/* Add User Modal */}
      {showAddUser && (
        <Modal title="Add Team Member" onClose={() => setShowAddUser(false)} maxWidth="max-w-md">
          <div className="modal-body space-y-4">
            <p className="text-sm text-gray-500">New users must have a <strong>@tyroo.com</strong> email address.</p>
            <div>
              <label className="label">Full Name *</label>
              <input className="input" value={newUserForm.name} onChange={(e) => setNewUserForm((f) => ({ ...f, name: e.target.value }))} placeholder="Sagar Rathore" />
            </div>
            <div>
              <label className="label">Email *</label>
              <input className="input" type="email" value={newUserForm.email} onChange={(e) => setNewUserForm((f) => ({ ...f, email: e.target.value }))} placeholder="name@tyroo.com" />
            </div>
            <div>
              <label className="label">Temporary Password *</label>
              <input className="input" type="password" value={newUserForm.password} onChange={(e) => setNewUserForm((f) => ({ ...f, password: e.target.value }))} placeholder="Set a temporary password" />
            </div>
          </div>
          <div className="modal-footer">
            <button onClick={() => setShowAddUser(false)} className="btn-secondary">Cancel</button>
            <button onClick={addUser} disabled={addingUser} className="btn-primary">
              {addingUser ? "Adding…" : "Add User"}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ─── Monthly View ─────────────────────────────────────────────────────────────

function MonthlyView({ users }: { users: UserRef[] }) {
  const { data: session } = useSession();
  const [selectedUser, setSelectedUser] = useState(session?.user?.id || "");
  const [selectedMonth, setSelectedMonth] = useState(currentMonthStr());
  const [summary, setSummary] = useState<UserSummary | null>(null);
  const [loading, setLoading] = useState(false);

  const loadSummary = useCallback(async () => {
    if (!selectedUser || !selectedMonth) return;
    setLoading(true);
    const res = await fetch(`/api/timesheets/summary?userId=${selectedUser}&month=${selectedMonth}&mode=single`);
    setSummary(await res.json());
    setLoading(false);
  }, [selectedUser, selectedMonth]);

  useEffect(() => { loadSummary(); }, [loadSummary]);

  const statusColor: Record<string, string> = {
    Working: "bg-green-100 text-green-700",
    Leave: "bg-amber-100 text-amber-700",
    Holiday: "bg-purple-100 text-purple-700",
    Weekend: "bg-gray-100 text-gray-500",
  };

  return (
    <div className="space-y-4">
      {/* Controls */}
      <div className="card p-4">
        <div className="flex flex-wrap gap-4 items-end">
          <div className="min-w-[200px]">
            <label className="label">Team Member</label>
            <select className="input" value={selectedUser} onChange={(e) => setSelectedUser(e.target.value)}>
              {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Month</label>
            <input type="month" className="input" value={selectedMonth} onChange={(e) => setSelectedMonth(e.target.value)} />
          </div>
        </div>
      </div>

      {loading ? (
        <div className="text-center text-gray-400 py-10 text-sm">Loading…</div>
      ) : !summary ? null : (
        <>
          {/* Stats */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {[
              { label: "Working Days", value: summary.workingDayCount, color: "border-blue-400 text-blue-700" },
              { label: "Target Hours", value: fmtMin(summary.totalTargetMinutes), color: "border-gray-300 text-gray-700" },
              { label: "Hours Logged", value: fmtMin(summary.totalLoggedMinutes), color: "border-green-400 text-green-700" },
              {
                label: summary.balanceMinutes >= 0 ? "Hours Over" : "Hours Short",
                value: fmtMin(Math.abs(summary.balanceMinutes)),
                color: summary.balanceMinutes >= 0 ? "border-emerald-400 text-emerald-700" : "border-red-400 text-red-600",
              },
            ].map((s) => (
              <div key={s.label} className={`card p-4 border-l-4 ${s.color}`}>
                <p className="text-xl font-bold">{s.value}</p>
                <p className="text-xs text-gray-500 mt-0.5">{s.label}</p>
              </div>
            ))}
          </div>

          {/* Daily breakdown */}
          <div className="card overflow-hidden">
            <div className="px-4 py-3 border-b border-gray-200">
              <h3 className="text-sm font-semibold text-gray-700">Daily Breakdown</h3>
            </div>
            {summary.dailyBreakdown.length === 0 ? (
              <p className="p-6 text-center text-sm text-gray-400">No entries for this month yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-gray-50 border-b border-gray-200">
                      <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase">Date</th>
                      <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase">Day</th>
                      <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase">Status</th>
                      <th className="px-4 py-2.5 text-right text-xs font-semibold text-gray-500 uppercase">Target</th>
                      <th className="px-4 py-2.5 text-right text-xs font-semibold text-gray-500 uppercase">Logged</th>
                      <th className="px-4 py-2.5 text-right text-xs font-semibold text-gray-500 uppercase">Balance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.dailyBreakdown.map((d, i) => {
                      const dt = new Date(d.date);
                      const dayName = dt.toLocaleDateString("en-IN", { weekday: "short" });
                      const dateStr = dt.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
                      const bal = d.balanceMinutes;
                      return (
                        <tr key={i} className="border-b border-gray-100 hover:bg-gray-50">
                          <td className="px-4 py-2 text-gray-800">{dateStr}</td>
                          <td className="px-4 py-2 text-gray-500">{dayName}</td>
                          <td className="px-4 py-2">
                            <span className={`badge ${statusColor[d.status] || "badge-gray"}`}>{d.status}</span>
                          </td>
                          <td className="px-4 py-2 text-right text-gray-600">
                            {d.targetMinutes !== null ? fmtMin(d.targetMinutes) : "—"}
                          </td>
                          <td className="px-4 py-2 text-right text-gray-800 font-medium">
                            {d.loggedMinutes !== null ? fmtMin(d.loggedMinutes) : "—"}
                          </td>
                          <td className="px-4 py-2 text-right">
                            {bal !== null ? (
                              <span className={`text-xs font-medium ${bal >= 0 ? "text-green-600" : "text-red-500"}`}>
                                {bal >= 0 ? "+" : ""}{fmtMin(bal)}
                              </span>
                            ) : "—"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Top activities */}
          {summary.topActivities.length > 0 && (
            <div className="card p-4">
              <h3 className="text-sm font-semibold text-gray-700 mb-3">Time by Activity</h3>
              <div className="space-y-2">
                {summary.topActivities.slice(0, 8).map((a) => {
                  const pct = summary.totalLoggedMinutes > 0 ? (a.minutes / summary.totalLoggedMinutes) * 100 : 0;
                  return (
                    <div key={a.activity}>
                      <div className="flex justify-between text-xs text-gray-600 mb-0.5">
                        <span>{a.activity}</span>
                        <span>{fmtMin(a.minutes)} ({pct.toFixed(0)}%)</span>
                      </div>
                      <div className="h-1.5 bg-gray-100 rounded-full">
                        <div className="h-full bg-blue-400 rounded-full" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ─── Dashboard View ───────────────────────────────────────────────────────────

function DashboardView({ users }: { users: UserRef[] }) {
  const { data: session } = useSession();
  const [viewMode, setViewMode] = useState<"single" | "team">("team");
  const [selectedUser, setSelectedUser] = useState(session?.user?.id || "");
  const [selectedMonth, setSelectedMonth] = useState(currentMonthStr());
  const [data, setData] = useState<UserSummary | UserSummary[] | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    if (viewMode === "team") {
      const res = await fetch(`/api/timesheets/summary?month=${selectedMonth}&mode=team`);
      setData(await res.json());
    } else {
      const res = await fetch(`/api/timesheets/summary?userId=${selectedUser}&month=${selectedMonth}&mode=single`);
      setData(await res.json());
    }
    setLoading(false);
  }, [viewMode, selectedUser, selectedMonth]);

  useEffect(() => { load(); }, [load]);

  const monthLabel = new Date(selectedMonth + "-01").toLocaleDateString("en-IN", { month: "long", year: "numeric" });

  return (
    <div className="space-y-4">
      {/* Controls */}
      <div className="card p-4">
        <div className="flex flex-wrap gap-4 items-end">
          <div>
            <label className="label">View</label>
            <div className="flex border border-gray-300 rounded-md overflow-hidden">
              {(["single", "team"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setViewMode(m)}
                  className={`px-4 py-2 text-sm font-medium transition-colors ${
                    viewMode === m ? "bg-blue-600 text-white" : "bg-white text-gray-600 hover:bg-gray-50"
                  }`}
                >
                  {m === "single" ? "Individual" : "Full Team"}
                </button>
              ))}
            </div>
          </div>
          {viewMode === "single" && (
            <div className="min-w-[200px]">
              <label className="label">Team Member</label>
              <select className="input" value={selectedUser} onChange={(e) => setSelectedUser(e.target.value)}>
                {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select>
            </div>
          )}
          <div>
            <label className="label">Month</label>
            <input type="month" className="input" value={selectedMonth} onChange={(e) => setSelectedMonth(e.target.value)} />
          </div>
        </div>
      </div>

      {loading ? (
        <div className="text-center text-gray-400 py-10 text-sm">Loading…</div>
      ) : !data ? null : viewMode === "team" ? (
        <TeamDashboard summaries={data as UserSummary[]} monthLabel={monthLabel} />
      ) : (
        <SingleDashboard summary={data as UserSummary} monthLabel={monthLabel} />
      )}
    </div>
  );
}

function TeamDashboard({ summaries, monthLabel }: { summaries: UserSummary[]; monthLabel: string }) {
  const totalTarget = summaries.reduce((s, u) => s + u.totalTargetMinutes, 0);
  const totalLogged = summaries.reduce((s, u) => s + u.totalLoggedMinutes, 0);

  return (
    <div className="space-y-4">
      {/* Team totals */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: "Team Members", value: summaries.length, color: "border-blue-400 text-blue-700" },
          { label: "Total Target", value: fmtMin(totalTarget), color: "border-gray-300 text-gray-700" },
          { label: "Total Logged", value: fmtMin(totalLogged), color: "border-green-400 text-green-700" },
          {
            label: totalLogged >= totalTarget ? "Hours Over" : "Hours Short",
            value: fmtMin(Math.abs(totalLogged - totalTarget)),
            color: totalLogged >= totalTarget ? "border-emerald-400 text-emerald-700" : "border-red-400 text-red-600",
          },
        ].map((s) => (
          <div key={s.label} className={`card p-4 border-l-4 ${s.color}`}>
            <p className="text-xl font-bold">{s.value}</p>
            <p className="text-xs text-gray-500 mt-0.5">{s.label} · {monthLabel}</p>
          </div>
        ))}
      </div>

      {/* Per-user table */}
      <div className="card overflow-hidden">
        <div className="px-4 py-3 border-b border-gray-200">
          <h3 className="text-sm font-semibold text-gray-700">Team Summary — {monthLabel}</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-200">
                <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase">Member</th>
                <th className="px-4 py-2.5 text-right text-xs font-semibold text-gray-500 uppercase">Working Days</th>
                <th className="px-4 py-2.5 text-right text-xs font-semibold text-gray-500 uppercase">Target</th>
                <th className="px-4 py-2.5 text-right text-xs font-semibold text-gray-500 uppercase">Logged</th>
                <th className="px-4 py-2.5 text-right text-xs font-semibold text-gray-500 uppercase">Balance</th>
                <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase w-40">Progress</th>
              </tr>
            </thead>
            <tbody>
              {summaries.map((u) => {
                const pct = u.totalTargetMinutes > 0 ? Math.min(100, (u.totalLoggedMinutes / u.totalTargetMinutes) * 100) : 0;
                const bal = u.balanceMinutes;
                return (
                  <tr key={u.user.id} className="border-b border-gray-100 hover:bg-gray-50">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <div className="w-7 h-7 bg-blue-600 text-white rounded-full flex items-center justify-center text-xs font-bold">
                          {u.user.name[0]?.toUpperCase()}
                        </div>
                        <div>
                          <p className="font-medium text-gray-800">{u.user.name}</p>
                          <p className="text-xs text-gray-400">{u.user.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right text-gray-700">{u.workingDayCount}</td>
                    <td className="px-4 py-3 text-right text-gray-700">{fmtMin(u.totalTargetMinutes)}</td>
                    <td className="px-4 py-3 text-right font-medium text-gray-800">{fmtMin(u.totalLoggedMinutes)}</td>
                    <td className="px-4 py-3 text-right">
                      <span className={`text-xs font-semibold ${bal >= 0 ? "text-green-600" : "text-red-500"}`}>
                        {bal >= 0 ? "+" : ""}{fmtMin(bal)}
                      </span>
                    </td>
                    <td className="px-4 py-3 w-40">
                      <div className="flex items-center gap-2">
                        <div className="flex-1 h-2 bg-gray-100 rounded-full">
                          <div
                            className={`h-full rounded-full ${pct >= 100 ? "bg-green-500" : "bg-blue-400"}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="text-xs text-gray-500 w-8 text-right">{pct.toFixed(0)}%</span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function SingleDashboard({ summary, monthLabel }: { summary: UserSummary; monthLabel: string }) {
  return (
    <div className="space-y-4">
      {/* User header */}
      <div className="card p-4 flex items-center gap-3">
        <div className="w-10 h-10 bg-blue-600 text-white rounded-full flex items-center justify-center text-sm font-bold">
          {summary.user.name[0]?.toUpperCase()}
        </div>
        <div>
          <p className="font-semibold text-gray-800">{summary.user.name}</p>
          <p className="text-xs text-gray-400">{summary.user.email} · {monthLabel}</p>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: "Working Days", value: summary.workingDayCount, color: "border-blue-400 text-blue-700" },
          { label: "Target Hours", value: fmtMin(summary.totalTargetMinutes), color: "border-gray-300 text-gray-700" },
          { label: "Hours Logged", value: fmtMin(summary.totalLoggedMinutes), color: "border-green-400 text-green-700" },
          {
            label: summary.balanceMinutes >= 0 ? "Hours Over" : "Hours Short",
            value: fmtMin(Math.abs(summary.balanceMinutes)),
            color: summary.balanceMinutes >= 0 ? "border-emerald-400 text-emerald-700" : "border-red-400 text-red-600",
          },
        ].map((s) => (
          <div key={s.label} className={`card p-4 border-l-4 ${s.color}`}>
            <p className="text-xl font-bold">{s.value}</p>
            <p className="text-xs text-gray-500 mt-0.5">{s.label}</p>
          </div>
        ))}
      </div>

      {/* Activities */}
      {summary.topActivities.length > 0 && (
        <div className="card p-4">
          <h3 className="text-sm font-semibold text-gray-700 mb-3">Time by Activity</h3>
          <div className="space-y-2">
            {summary.topActivities.map((a) => {
              const pct = summary.totalLoggedMinutes > 0 ? (a.minutes / summary.totalLoggedMinutes) * 100 : 0;
              return (
                <div key={a.activity}>
                  <div className="flex justify-between text-xs text-gray-600 mb-0.5">
                    <span>{a.activity}</span>
                    <span>{fmtMin(a.minutes)} ({pct.toFixed(0)}%)</span>
                  </div>
                  <div className="h-1.5 bg-gray-100 rounded-full">
                    <div className="h-full bg-blue-400 rounded-full" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function TimesheetsPage() {
  const [activeTab, setActiveTab] = useState<"daily" | "monthly" | "dashboard">("daily");
  const [users, setUsers] = useState<UserRef[]>([]);
  const [dropdowns, setDropdowns] = useState<DropdownMap>({
    status: [], accountName: [], activity: [], publisher: [],
  });

  async function loadDropdowns() {
    const res = await fetch("/api/timesheets/dropdowns");
    if (res.ok) setDropdowns(await res.json());
  }

  async function addNewOption(type: string, value: string) {
    await fetch("/api/timesheets/dropdowns", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type, value }),
    });
    await loadDropdowns();
  }

  useEffect(() => {
    fetch("/api/users").then((r) => r.json()).then((d) => setUsers(Array.isArray(d) ? d : []));
    loadDropdowns();
  }, []);

  const tabs: { id: "daily" | "monthly" | "dashboard"; label: string; icon: React.ReactNode }[] = [
    {
      id: "daily",
      label: "Daily Entry",
      icon: (
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
        </svg>
      ),
    },
    {
      id: "monthly",
      label: "Monthly Overview",
      icon: (
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
        </svg>
      ),
    },
    {
      id: "dashboard",
      label: "Dashboard",
      icon: (
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
        </svg>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div>
        <h1 className="text-xl font-bold text-gray-900">Timesheets</h1>
        <p className="text-sm text-gray-500 mt-0.5">
          Track daily work hours · 7h 30m per day target (8.5h total incl. 1h lunch)
        </p>
      </div>

      {/* Tab nav */}
      <div className="flex gap-1 border-b border-gray-200">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 -mb-px transition-colors ${
              activeTab === tab.id
                ? "border-blue-600 text-blue-700"
                : "border-transparent text-gray-500 hover:text-gray-700"
            }`}
          >
            {tab.icon}
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab content */}
      {activeTab === "daily" && (
        <DailyView users={users} dropdowns={dropdowns} onAddNew={addNewOption} refreshDropdowns={loadDropdowns} />
      )}
      {activeTab === "monthly" && <MonthlyView users={users} />}
      {activeTab === "dashboard" && <DashboardView users={users} />}
    </div>
  );
}
