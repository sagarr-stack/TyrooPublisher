"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { createPortal } from "react-dom";
import { useSession } from "next-auth/react";
import Modal from "@/components/Modal";
import { useDialogs } from "@/components/Dialog";
import { exportToExcel, exportToCSV, parseImportFile } from "@/lib/export";

// ─── Constants ────────────────────────────────────────────────────────────────

const WORK_MINUTES = 450;
const NON_WORKING = ["Leave", "Holiday", "Weekend"];
const TIME_OPTIONS = [0, 5, 10, 15, 30, 45, 60, 75, 90, 120, 150, 180];
const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

// ─── Types ────────────────────────────────────────────────────────────────────

interface UserRef { id: string; name: string; email: string; }
interface Entry {
  id: string; dayId: string; accountName: string | null; activity: string | null;
  timeMinutes: number; publisher: string | null; publisherNames: string | null;
  notes: string | null; sortOrder: number;
}
interface DayRecord {
  id: string; userId: string; workDate: string; month: string; status: string; entries: Entry[];
}
interface DropdownMap {
  status: { id: string; value: string }[];
  accountName: { id: string; value: string }[];
  activity: { id: string; value: string }[];
  publisher: { id: string; value: string }[];
}
interface DailySummary {
  date: string; status: string; isWorking: boolean;
  targetMinutes: number | null; loggedMinutes: number | null; balanceMinutes: number | null;
}
interface MonthSummary {
  user: UserRef; workingDayCount: number; totalTargetMinutes: number;
  totalLoggedMinutes: number; balanceMinutes: number;
  dailyBreakdown: DailySummary[];
  topActivities: { activity: string; minutes: number }[];
  topAccounts: { accountName: string; minutes: number }[];
  topPublishers: { publisher: string; minutes: number }[];
}
interface EntryFormData {
  accountName: string; activity: string; timeMinutes: number;
  publisher: string; publisherNames: string; notes: string;
}
interface RecentDay { date: string; status: string; entries: Entry[]; }
interface MonthDay { date: string; status: string; entryCount: number; totalMinutes: number; }
interface MergedRow {
  key: string; accountName: string | null; activity: string | null; publisher: string | null;
  timeMinutes: number; sourceCount: number; notesList: string[]; publisherNamesList: string[];
}

interface ActivityInsight {
  name: string; minutes: number; pct: number; insight: string;
  revenue_alignment: "high" | "medium" | "low";
  flag: "none" | "over-invested" | "under-invested";
}
interface AccountInsight {
  name: string; minutes: number; pct: number; insight: string;
  tier: "strategic" | "growth" | "maintenance";
}
interface PublisherInsight {
  name: string; minutes: number; pct: number; insight: string;
  flag: "none" | "over-serviced" | "under-serviced" | "high-potential";
}
interface AIInsights {
  headline: string;
  efficiency_insight: string;
  daily_insight: string;
  activity_insights: ActivityInsight[];
  account_insights: AccountInsight[];
  publisher_insights: PublisherInsight[];
  revenue_potential: string;
  key_concerns: string[];
  recommendations: string[];
}
interface MemberInsight {
  name: string; efficiency_pct: number; insight: string;
  flag: "on-track" | "needs-attention" | "top-performer";
}
interface TeamAIInsights {
  headline: string;
  team_insight: string;
  activity_insights: ActivityInsight[];
  account_insights: AccountInsight[];
  publisher_insights: PublisherInsight[];
  member_insights: MemberInsight[];
  revenue_potential: string;
  key_concerns: string[];
  recommendations: string[];
}

// ─── Utilities ────────────────────────────────────────────────────────────────

function fmtMin(min: number): string {
  const sign = min < 0 ? "-" : "";
  const abs = Math.abs(min);
  const h = Math.floor(abs / 60), m = abs % 60;
  if (h === 0) return `${sign}${m}m`;
  if (m === 0) return `${sign}${h}h`;
  return `${sign}${h}h ${m}m`;
}

function localDateStr(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function todayStr(): string { return localDateStr(new Date()); }

function currentMonthStr(): string {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}`;
}

function monthLabelStr(monthStr: string): string {
  const [y, m] = monthStr.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
}

function timeLabel(min: number): string {
  if (min === 0) return "0 min";
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

function getMonthDays(monthStr: string): { date: string; currentMonth: boolean }[] {
  const [year, month] = monthStr.split("-").map(Number);
  const firstDay = new Date(year, month - 1, 1);
  const lastDay = new Date(year, month, 0);
  const startOffset = (firstDay.getDay() + 6) % 7;
  const days: { date: string; currentMonth: boolean }[] = [];
  for (let i = startOffset - 1; i >= 0; i--) {
    days.push({ date: localDateStr(new Date(year, month - 1, -i)), currentMonth: false });
  }
  for (let d = 1; d <= lastDay.getDate(); d++) {
    days.push({ date: `${year}-${String(month).padStart(2, "0")}-${String(d).padStart(2, "0")}`, currentMonth: true });
  }
  while (days.length % 7 !== 0) {
    const last = new Date(days[days.length - 1].date + "T12:00:00");
    last.setDate(last.getDate() + 1);
    days.push({ date: localDateStr(last), currentMonth: false });
  }
  return days;
}

function initForms(entries: Entry[]): Record<string, EntryFormData> {
  const r: Record<string, EntryFormData> = {};
  for (const e of entries) {
    r[e.id] = { accountName: e.accountName || "", activity: e.activity || "", timeMinutes: e.timeMinutes, publisher: e.publisher || "", publisherNames: e.publisherNames || "", notes: e.notes || "" };
  }
  return r;
}

// ─── Copy-from-a-previous-day merge helpers ────────────────────────────────────

const FREE_TEXT_JOIN_SEPARATOR = " | ";

// Identity: two entries are "the same thing" if account/activity/publisher
// match. Free text (notes, publisherNames) and quantity (timeMinutes) never
// factor into identity — they're what gets summed/joined once grouped.
function entryIdentityKey(e: { accountName: string | null; activity: string | null; publisher: string | null }): string {
  return JSON.stringify([e.accountName || "", e.activity || "", e.publisher || ""]);
}

function mergeEntries(entries: { accountName: string | null; activity: string | null; timeMinutes: number; publisher: string | null; publisherNames: string | null; notes: string | null }[]): MergedRow[] {
  const rows: MergedRow[] = [];
  const byKey = new Map<string, MergedRow>();
  for (const e of entries) {
    const key = entryIdentityKey(e);
    let row = byKey.get(key);
    if (!row) {
      row = { key, accountName: e.accountName, activity: e.activity, publisher: e.publisher, timeMinutes: 0, sourceCount: 0, notesList: [], publisherNamesList: [] };
      byKey.set(key, row);
      rows.push(row);
    }
    row.timeMinutes += e.timeMinutes;
    row.sourceCount += 1;
    if (e.notes?.trim()) row.notesList.push(e.notes.trim());
    if (e.publisherNames?.trim()) row.publisherNamesList.push(e.publisherNames.trim());
  }
  return rows;
}

// Monday–Sunday window immediately preceding destDate's own week, using the
// same Mon=0 convention getMonthDays already uses for its calendar grid.
function lastFullWeekWindow(destDate: string): { start: string; end: string } {
  const dest = new Date(destDate + "T12:00:00");
  const destMonday = new Date(dest);
  destMonday.setDate(dest.getDate() - ((dest.getDay() + 6) % 7));
  const start = new Date(destMonday); start.setDate(destMonday.getDate() - 7);
  const end = new Date(destMonday); end.setDate(destMonday.getDate() - 1);
  return { start: localDateStr(start), end: localDateStr(end) };
}

// ─── Portal Dropdown ──────────────────────────────────────────────────────────

const DROPDOWN_MAX_HEIGHT = 240; // matches max-h-60 on the portal-rendered menu

function CreatableSelect({ options, value, onChange, placeholder, onAddNew, type, disabled, autoFocusTrigger }: {
  options: { id: string; value: string }[]; value: string; onChange: (v: string) => void;
  placeholder?: string; onAddNew: (type: string, value: string) => Promise<void>; type: string; disabled?: boolean;
  autoFocusTrigger?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [newVal, setNewVal] = useState("");
  const [pos, setPos] = useState({ top: 0, left: 0, width: 200 });
  const [mounted, setMounted] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => { setMounted(true); }, []);
  useEffect(() => { if (autoFocusTrigger) triggerRef.current?.focus(); }, [autoFocusTrigger]);

  function openDropdown() {
    if (disabled) return;
    if (triggerRef.current) {
      const r = triggerRef.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - r.bottom;
      // DROPDOWN_MAX_HEIGHT mirrors the menu's max-h-60 (240px) class below.
      const openUpward = spaceBelow < DROPDOWN_MAX_HEIGHT && r.top > spaceBelow;
      const top = openUpward ? Math.max(8, r.top - DROPDOWN_MAX_HEIGHT - 2) : r.bottom + 2;
      setPos({ top, left: r.left, width: Math.max(r.width, 200) });
    }
    setOpen(true);
  }

  useEffect(() => {
    if (!open) return;
    function handle(e: MouseEvent) {
      if (!triggerRef.current?.contains(e.target as Node) && !dropdownRef.current?.contains(e.target as Node)) {
        setOpen(false); setAdding(false); setNewVal("");
      }
    }
    document.addEventListener("mousedown", handle);
    return () => document.removeEventListener("mousedown", handle);
  }, [open]);

  async function handleAdd() {
    if (!newVal.trim()) return;
    await onAddNew(type, newVal.trim());
    onChange(newVal.trim());
    setNewVal(""); setAdding(false); setOpen(false);
  }

  const dropdown = open && mounted ? createPortal(
    <div ref={dropdownRef} style={{ position: "fixed", top: pos.top, left: pos.left, width: pos.width, zIndex: 9999 }}
      className="bg-white border border-gray-200 rounded-lg shadow-xl max-h-60 flex flex-col">
      <div className="overflow-y-auto flex-1">
        {options.map((o) => (
          <button key={o.id} type="button" onMouseDown={(e) => e.preventDefault()}
            onClick={() => { onChange(o.value); setOpen(false); }}
            className={`w-full text-left px-3 py-1.5 text-sm hover:bg-blue-50 hover:text-blue-700 ${value === o.value ? "bg-blue-50 text-blue-700 font-medium" : "text-gray-800"}`}>
            {o.value}
          </button>
        ))}
        {options.length === 0 && !adding && <p className="px-3 py-2 text-xs text-gray-400">No options yet</p>}
      </div>
      <div className="border-t border-gray-100 p-1.5 flex-shrink-0">
        {adding ? (
          <div className="flex gap-1">
            <input autoFocus className="input flex-1 text-xs py-1" placeholder="New option…" value={newVal}
              onChange={(e) => setNewVal(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") handleAdd(); if (e.key === "Escape") setAdding(false); }} />
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={handleAdd} className="btn-primary btn-sm text-xs px-2">Add</button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => setAdding(false)} className="btn-secondary btn-sm text-xs px-2">✕</button>
          </div>
        ) : (
          <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => setAdding(true)}
            className="w-full text-left px-2 py-1 text-xs text-blue-600 hover:text-blue-800 hover:bg-blue-50 rounded flex items-center gap-1">
            <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
            Add new option
          </button>
        )}
      </div>
    </div>,
    document.body
  ) : null;

  return (
    <div className="relative w-full">
      <button ref={triggerRef} type="button" disabled={disabled} onClick={openDropdown}
        className="input text-left flex items-center justify-between gap-1 w-full disabled:opacity-50 disabled:cursor-not-allowed">
        <span className={`truncate text-sm ${value ? "text-gray-900" : "text-gray-400"}`}>{value || placeholder || "Select…"}</span>
        <svg className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>
      {dropdown}
    </div>
  );
}

// ─── Hours Tracker ────────────────────────────────────────────────────────────

function HoursTracker({ logged }: { logged: number }) {
  const pct = Math.min(100, (logged / WORK_MINUTES) * 100);
  const over = logged > WORK_MINUTES;
  return (
    <div className="flex items-center gap-4 bg-gray-50 rounded-lg px-4 py-2.5 border border-gray-100">
      <div className="flex-1">
        <div className="flex justify-between text-xs text-gray-500 mb-1">
          <span>Hours logged</span>
          <span className={over ? "text-orange-600 font-semibold" : "text-gray-600"}>{fmtMin(logged)} / 7h 30m</span>
        </div>
        <div className="h-2 bg-gray-200 rounded-full overflow-hidden">
          <div className={`h-full rounded-full transition-all ${over ? "bg-orange-500" : pct >= 80 ? "bg-green-500" : "bg-blue-500"}`} style={{ width: `${pct}%` }} />
        </div>
      </div>
      <div className="text-right shrink-0">
        {over ? <p className="text-sm font-bold text-orange-600">+{fmtMin(logged - WORK_MINUTES)} over</p>
               : <p className="text-sm font-bold text-blue-700">{fmtMin(WORK_MINUTES - logged)} left</p>}
      </div>
    </div>
  );
}

// ─── Entry Panel (shared by Daily Entry + Monthly detail) ─────────────────────

function EntryPanel({
  date, dayData, loadingDay, dropdowns, entryForms, dirtyIds, savingAll,
  onUpdateForm, onSaveAll, onSaveRow, onDeleteRow, onAddEntry, onAddNew, onSetStatus, addingEntry, compact,
  showCalendarImport, importingCalendar, onImportCalendar,
  onResetDay, resetting, onOpenCopy, onMoveEntry, focusEntryId, onFocusHandled,
}: {
  date: string; dayData: DayRecord | null; loadingDay: boolean; dropdowns: DropdownMap;
  entryForms: Record<string, EntryFormData>; dirtyIds: Record<string, boolean>; savingAll: boolean;
  onUpdateForm: (id: string, field: keyof EntryFormData, value: string | number) => void;
  onSaveAll: () => Promise<void>; onSaveRow: (id: string) => Promise<void>;
  onDeleteRow: (id: string) => Promise<void>; onAddEntry: () => Promise<void>;
  onAddNew: (type: string, value: string) => Promise<void>;
  onSetStatus: (status: string) => Promise<void>; addingEntry: boolean; compact?: boolean;
  showCalendarImport?: boolean; importingCalendar?: boolean;
  onImportCalendar?: () => Promise<{ created: number; updated: number; totalMinutes: number } | undefined>;
  onResetDay: () => Promise<void>; resetting?: boolean; onOpenCopy?: () => void;
  onMoveEntry: (id: string, dir: "up" | "down") => Promise<void>;
  focusEntryId?: string | null; onFocusHandled?: () => void;
}) {
  const isWorking = dayData ? !NON_WORKING.includes(dayData.status) : true;
  const loggedMinutes = Object.values(entryForms).reduce((sum, f) => sum + (f?.timeMinutes || 0), 0);
  const dirtyCount = Object.keys(dirtyIds).length;
  const [calendarMsg, setCalendarMsg] = useState<string | null>(null);

  async function handleImportCalendar() {
    if (!onImportCalendar) return;
    const result = await onImportCalendar();
    if (!result) return;
    const total = result.created + result.updated;
    setCalendarMsg(total > 0
      ? `Imported ${total} meeting${total !== 1 ? "s" : ""} from Google Calendar · ${fmtMin(result.totalMinutes)}`
      : "No meetings found on Google Calendar for this day");
    setTimeout(() => setCalendarMsg(null), 6000);
  }

  useEffect(() => {
    if (focusEntryId) onFocusHandled?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusEntryId]);

  const displayDate = new Date(date + "T12:00:00").toLocaleDateString("en-IN", {
    weekday: compact ? "short" : "long", day: "numeric", month: compact ? "short" : "long", year: "numeric",
  });

  return (
    <div className="card overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3 border-b border-gray-200 bg-gray-50 flex flex-wrap items-center gap-3 justify-between">
        <div>
          <p className="text-sm font-semibold text-gray-800">{displayDate}</p>
          {!compact && <p className="text-xs text-gray-400 mt-0.5">Edit rows below · yellow rows have unsaved changes · Alt+↑/↓ to reorder a focused row</p>}
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1.5">
            <label className="text-xs text-gray-500">Status:</label>
            <select className="input text-sm py-1 w-36" value={dayData?.status || "Working"} onChange={(e) => onSetStatus(e.target.value)}>
              {dropdowns.status.map((s) => <option key={s.id} value={s.value}>{s.value}</option>)}
            </select>
          </div>
          {dirtyCount > 0 && (
            <button onClick={onSaveAll} disabled={savingAll} className="btn-primary btn-sm flex items-center gap-1.5">
              {savingAll
                ? <svg className="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/></svg>
                : <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7"/></svg>
              }
              Save All ({dirtyCount})
            </button>
          )}
          {isWorking && dayData && (
            <button onClick={onAddEntry} disabled={addingEntry} className="btn-secondary btn-sm flex items-center gap-1.5">
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4"/>
              </svg>
              Add Activity
            </button>
          )}
          {isWorking && dayData && showCalendarImport && (
            <button onClick={handleImportCalendar} disabled={importingCalendar} className="btn-secondary btn-sm flex items-center gap-1.5">
              {importingCalendar
                ? <svg className="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/></svg>
                : <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>
              }
              Import from Google Calendar
            </button>
          )}
          {isWorking && dayData && (
            <button onClick={onOpenCopy} className="btn-secondary btn-sm flex items-center gap-1.5">
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z"/>
              </svg>
              Copy from a previous day
            </button>
          )}
          {isWorking && dayData && (
            <button onClick={onResetDay} disabled={resetting} className="btn-secondary btn-sm flex items-center gap-1.5">
              {resetting
                ? <svg className="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/></svg>
                : <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"/></svg>
              }
              Reset day
            </button>
          )}
        </div>
      </div>

      {calendarMsg && (
        <div className="px-4 py-2 border-b border-gray-200 bg-blue-50 text-xs text-blue-700">{calendarMsg}</div>
      )}

      {/* Body */}
      {loadingDay ? (
        <div className="p-8 text-center text-sm text-gray-400">Loading…</div>
      ) : !dayData ? (
        <div className="p-6 text-center text-sm text-gray-500">
          <p className="mb-3">No record for this date yet.</p>
          <button onClick={onResetDay} disabled={resetting} className="btn-primary btn-sm">Start as Working Day</button>
        </div>
      ) : !isWorking ? (
        <div className="p-6 text-center text-sm text-gray-500">
          No timesheet entries needed for <strong>{dayData.status}</strong> days.
        </div>
      ) : (
        <div>
          <div className="px-4 py-3">
            <HoursTracker logged={loggedMinutes} />
          </div>
          {dayData.entries.length === 0 ? (
            <div className="px-4 pb-4 text-center text-sm text-gray-400">No activities yet. Click <strong>Add Activity</strong> above.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-gray-50 border-y border-gray-200">
                    <th className="px-3 py-2 text-left text-xs font-semibold text-gray-500 uppercase whitespace-nowrap">Account / Category</th>
                    <th className="px-3 py-2 text-left text-xs font-semibold text-gray-500 uppercase whitespace-nowrap">Activity</th>
                    <th className="px-3 py-2 text-left text-xs font-semibold text-gray-500 uppercase whitespace-nowrap w-28">Time</th>
                    <th className="px-3 py-2 text-left text-xs font-semibold text-gray-500 uppercase whitespace-nowrap">Publisher</th>
                    <th className="px-3 py-2 text-left text-xs font-semibold text-gray-500 uppercase whitespace-nowrap">Publisher Name(s)</th>
                    <th className="px-3 py-2 text-left text-xs font-semibold text-gray-500 uppercase whitespace-nowrap">Notes</th>
                    <th className="px-3 py-2 w-20"></th>
                  </tr>
                </thead>
                <tbody onKeyDown={(e) => {
                  if (!e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
                  const row = (e.target as HTMLElement).closest<HTMLElement>("tr[data-entry-id]");
                  if (!row?.dataset.entryId) return;
                  e.preventDefault();
                  onMoveEntry(row.dataset.entryId, e.key === "ArrowUp" ? "up" : "down");
                }}>
                  {dayData.entries.map((entry, idx) => {
                    const form = entryForms[entry.id] || { accountName: "", activity: "", timeMinutes: 0, publisher: "", publisherNames: "", notes: "" };
                    const isDirty = !!dirtyIds[entry.id];
                    return (
                      <tr key={entry.id} data-entry-id={entry.id} className={`border-b border-gray-100 group ${isDirty ? "bg-yellow-50" : "hover:bg-gray-50"}`}>
                        <td className="px-2 py-1.5 min-w-[160px]">
                          <CreatableSelect type="accountName" options={dropdowns.accountName} value={form.accountName}
                            onChange={(v) => onUpdateForm(entry.id, "accountName", v)} placeholder="Account…" onAddNew={onAddNew}
                            autoFocusTrigger={entry.id === focusEntryId} />
                        </td>
                        <td className="px-2 py-1.5 min-w-[160px]">
                          <CreatableSelect type="activity" options={dropdowns.activity} value={form.activity}
                            onChange={(v) => onUpdateForm(entry.id, "activity", v)} placeholder="Activity…" onAddNew={onAddNew} />
                        </td>
                        <td className="px-2 py-1.5 w-28">
                          <select className="input text-sm py-1.5" value={form.timeMinutes}
                            onChange={(e) => onUpdateForm(entry.id, "timeMinutes", Number(e.target.value))}>
                            {TIME_OPTIONS.map((t) => <option key={t} value={t}>{timeLabel(t)}</option>)}
                          </select>
                        </td>
                        <td className="px-2 py-1.5 min-w-[150px]">
                          <CreatableSelect type="publisher" options={dropdowns.publisher} value={form.publisher}
                            onChange={(v) => onUpdateForm(entry.id, "publisher", v)} placeholder="Publisher…" onAddNew={onAddNew} />
                        </td>
                        <td className="px-2 py-1.5 min-w-[160px]">
                          <input className="input text-sm" placeholder="Publisher name(s)…" value={form.publisherNames}
                            onChange={(e) => onUpdateForm(entry.id, "publisherNames", e.target.value)} />
                        </td>
                        <td className="px-2 py-1.5 min-w-[180px]">
                          <input className="input text-sm" placeholder="Notes…" value={form.notes}
                            onChange={(e) => onUpdateForm(entry.id, "notes", e.target.value)} />
                        </td>
                        <td className="px-2 py-1.5 whitespace-nowrap">
                          <div className="flex items-center gap-1">
                            <button type="button" disabled={idx === 0} onClick={() => onMoveEntry(entry.id, "up")}
                              title="Move up (Alt+↑)" className="text-gray-400 hover:text-gray-700 disabled:opacity-25 disabled:hover:text-gray-400 p-1">
                              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 15l7-7 7 7" />
                              </svg>
                            </button>
                            <button type="button" disabled={idx === dayData.entries.length - 1} onClick={() => onMoveEntry(entry.id, "down")}
                              title="Move down (Alt+↓)" className="text-gray-400 hover:text-gray-700 disabled:opacity-25 disabled:hover:text-gray-400 p-1">
                              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                              </svg>
                            </button>
                            {isDirty && (
                              <button type="button" onClick={() => onSaveRow(entry.id)} className="btn-primary btn-sm text-xs px-2">Save</button>
                            )}
                            <button type="button" onClick={() => onDeleteRow(entry.id)}
                              className="text-red-400 hover:text-red-600 opacity-0 group-hover:opacity-100 transition-opacity p-1">
                              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                              </svg>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="bg-gray-50 border-t border-gray-200">
                    <td colSpan={2} className="px-3 py-2 text-xs font-semibold text-gray-600">Total</td>
                    <td className="px-3 py-2 text-xs font-bold text-blue-700">{fmtMin(loggedMinutes)}</td>
                    <td colSpan={4} />
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Shared day-state hook ────────────────────────────────────────────────────

function useDayState(userId: string, date: string) {
  const [dayData, setDayData] = useState<DayRecord | null>(null);
  const [entryForms, setEntryForms] = useState<Record<string, EntryFormData>>({});
  const [dirtyIds, setDirtyIds] = useState<Record<string, boolean>>({});
  const [loadingDay, setLoadingDay] = useState(false);
  const [savingAll, setSavingAll] = useState(false);
  const [addingEntry, setAddingEntry] = useState(false);
  const [importingCalendar, setImportingCalendar] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [focusEntryId, setFocusEntryId] = useState<string | null>(null);
  const dialogs = useDialogs();

  const loadDay = useCallback(async () => {
    if (!userId || !date) return;
    setLoadingDay(true);
    const res = await fetch(`/api/timesheets?userId=${userId}&date=${date}`);
    const data = res.ok ? await res.json() : null;
    setDayData(data);
    setEntryForms(data ? initForms(data.entries) : {});
    setDirtyIds({});
    setLoadingDay(false);
  }, [userId, date]);

  useEffect(() => { loadDay(); }, [loadDay]);

  function updateForm(id: string, field: keyof EntryFormData, value: string | number) {
    setEntryForms((p) => ({ ...p, [id]: { ...p[id], [field]: value } }));
    setDirtyIds((p) => ({ ...p, [id]: true }));
  }

  async function saveRow(id: string) {
    const form = entryForms[id];
    if (!form) return;
    await fetch(`/api/timesheets/entries/${id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
    setDirtyIds((p) => { const n = { ...p }; delete n[id]; return n; });
  }

  async function saveAll() {
    setSavingAll(true);
    await Promise.all(Object.keys(dirtyIds).map(saveRow));
    setSavingAll(false);
  }

  async function deleteRow(id: string) {
    const ok = await dialogs.confirm({ title: "Remove entry", message: "Remove this row? This cannot be undone.", confirmLabel: "Remove", destructive: true });
    if (!ok) return;
    await fetch(`/api/timesheets/entries/${id}`, { method: "DELETE" });
    loadDay();
  }

  async function addEntry() {
    if (!dayData) return;
    setAddingEntry(true);
    await fetch("/api/timesheets/entries", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dayId: dayData.id }) });
    setAddingEntry(false);
    loadDay();
  }

  async function setStatus(status: string) {
    await fetch("/api/timesheets", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId, date, status }) });
    loadDay();
  }

  async function importCalendar() {
    setImportingCalendar(true);
    const res = await fetch("/api/timesheets/import/google-calendar", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ date }),
    });
    if (res.status === 400) {
      const body = await res.json();
      setImportingCalendar(false);
      if (body.error === "not_connected") {
        window.location.href = `/api/integrations/google-calendar/connect?returnDate=${date}`;
        return undefined;
      }
      return undefined;
    }
    const result = res.ok ? await res.json() : undefined;
    setImportingCalendar(false);
    loadDay();
    return result as { created: number; updated: number; totalMinutes: number } | undefined;
  }

  // Resets the day to a single blank row. No-confirm fast path when there's
  // nothing to lose (covers both a not-started day and a started-but-empty
  // one) — refusing in that case would be the whole point of "reset and
  // start fresh" defeating itself.
  async function resetDay() {
    const count = dayData?.entries.length ?? 0;
    if (count > 0) {
      const total = dayData!.entries.reduce((s, e) => s + e.timeMinutes, 0);
      const ok = await dialogs.confirm({
        title: "Reset day",
        message: `This removes ${count} ${count === 1 ? "entry" : "entries"} (${fmtMin(total)}) and replaces them with a single blank row.\nThis cannot be undone.`,
        confirmLabel: "Reset day",
        destructive: true,
      });
      if (!ok) return;
    }
    setResetting(true);
    const dayRes = await fetch("/api/timesheets", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId, date, status: "Working" }) });
    const freshDay = await dayRes.json();
    for (const e of freshDay.entries) {
      await fetch(`/api/timesheets/entries/${e.id}`, { method: "DELETE" });
    }
    const newEntryRes = await fetch("/api/timesheets/entries", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dayId: freshDay.id }) });
    const newEntry = await newEntryRes.json();
    setResetting(false);
    setFocusEntryId(newEntry.id);
    await loadDay();
  }

  async function moveEntry(id: string, direction: "up" | "down") {
    if (!dayData) return;
    const idx = dayData.entries.findIndex((e) => e.id === id);
    const swapIdx = direction === "up" ? idx - 1 : idx + 1;
    if (idx < 0 || swapIdx < 0 || swapIdx >= dayData.entries.length) return;
    const a = dayData.entries[idx], b = dayData.entries[swapIdx];
    const [orderA, orderB] = [b.sortOrder, a.sortOrder];
    setDayData((prev) => {
      if (!prev) return prev;
      const entries = prev.entries
        .map((e) => (e.id === a.id ? { ...e, sortOrder: orderA } : e.id === b.id ? { ...e, sortOrder: orderB } : e))
        .sort((x, y) => x.sortOrder - y.sortOrder);
      return { ...prev, entries };
    });
    try {
      await fetch(`/api/timesheets/entries/${a.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sortOrder: orderA }) });
      await fetch(`/api/timesheets/entries/${b.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sortOrder: orderB }) });
    } catch {
      loadDay();
    }
  }

  return {
    dayData, entryForms, dirtyIds, loadingDay, savingAll, addingEntry, importingCalendar, resetting, focusEntryId,
    updateForm, saveRow, saveAll, deleteRow, addEntry, setStatus, importCalendar, resetDay, moveEntry,
    clearFocusEntryId: () => setFocusEntryId(null),
    dialogNode: dialogs.dialogNode,
    reload: loadDay,
  };
}

// ─── AI Insights Hook ─────────────────────────────────────────────────────────

function useAIInsights(month: string, opts: { userId?: string; mode?: "single" | "team" } = {}) {
  const { userId = "", mode = "single" } = opts;
  const [insights, setInsights] = useState<AIInsights | TeamAIInsights | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!month) return;
    if (mode === "single" && !userId) return;
    let cancelled = false;
    setLoading(true);
    setInsights(null);
    setError(null);
    const params = mode === "team"
      ? `month=${month}&mode=team`
      : `userId=${userId}&month=${month}&mode=single`;
    fetch(`/api/timesheets/insights?${params}`)
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        if (data.error) setError(data.error);
        else setInsights(data);
      })
      .catch(() => { if (!cancelled) setError("Failed to generate insights"); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [userId, month, mode]);

  return { insights, loading, error };
}

// ─── Add User Modal ───────────────────────────────────────────────────────────

function AddUserModal({ onClose, onSuccess }: { onClose: () => void; onSuccess: () => void }) {
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [saving, setSaving] = useState(false);

  async function save() {
    if (!form.name.trim() || !form.email.trim() || !form.password.trim()) return;
    setSaving(true);
    const res = await fetch("/api/auth/signup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
    setSaving(false);
    if (res.ok) { onSuccess(); onClose(); }
    else { const d = await res.json(); alert(d.error || "Failed to add user"); }
  }

  return (
    <Modal title="Add Team Member" onClose={onClose} maxWidth="max-w-md">
      <div className="modal-body space-y-4">
        <p className="text-sm text-gray-500">New users must have a <strong>@tyroo.com</strong> email.</p>
        <div><label className="label">Full Name *</label><input className="input" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="Name" /></div>
        <div><label className="label">Email *</label><input className="input" type="email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} placeholder="name@tyroo.com" /></div>
        <div><label className="label">Temporary Password *</label><input className="input" type="password" value={form.password} onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))} /></div>
      </div>
      <div className="modal-footer">
        <button onClick={onClose} className="btn-secondary">Cancel</button>
        <button onClick={save} disabled={saving} className="btn-primary">{saving ? "Adding…" : "Add User"}</button>
      </div>
    </Modal>
  );
}

// ─── User Selector Row (reused in all tabs) ───────────────────────────────────

function UserSelector({ users, value, onChange, onReload }: {
  users: UserRef[]; value: string; onChange: (id: string) => void; onReload: () => void;
}) {
  const [showAdd, setShowAdd] = useState(false);
  return (
    <div className="flex items-end gap-2">
      <div className="min-w-[200px]">
        <label className="label">Team Member</label>
        <select className="input" value={value} onChange={(e) => onChange(e.target.value)}>
          {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
      </div>
      <button onClick={() => setShowAdd(true)} className="btn-secondary btn-sm flex items-center gap-1 mb-0.5" title="Add user from domain">
        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" />
        </svg>
        Add User
      </button>
      {showAdd && <AddUserModal onClose={() => setShowAdd(false)} onSuccess={onReload} />}
    </div>
  );
}

// ─── Copy from a previous day ──────────────────────────────────────────────────

function ThreeStateCheckbox({ checked, indeterminate, onChange }: { checked: boolean; indeterminate: boolean; onChange: (v: boolean) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { if (ref.current) ref.current.indeterminate = indeterminate; }, [indeterminate]);
  return <input ref={ref} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="w-3.5 h-3.5 rounded" />;
}

function CopyDayModal({ userId, initialDestDate, onClose, onCommitted }: {
  userId: string; initialDestDate: string; onClose: () => void; onCommitted: (newDate: string) => void;
}) {
  const [destDate, setDestDate] = useState(initialDestDate);
  const [destMonth, setDestMonth] = useState(initialDestDate.slice(0, 7));
  const [sourceDays, setSourceDays] = useState<RecentDay[]>([]);
  const [destDays, setDestDays] = useState<MonthDay[]>([]);
  const [selectedSourceDates, setSelectedSourceDates] = useState<Set<string>>(new Set());
  const [excludedKeys, setExcludedKeys] = useState<Set<string>>(new Set());
  const [includeFreeText, setIncludeFreeText] = useState(false);
  const [mode, setMode] = useState<"append" | "replace">("append");
  const [committing, setCommitting] = useState(false);
  const [loadingSources, setLoadingSources] = useState(false);

  useEffect(() => {
    setLoadingSources(true);
    fetch(`/api/timesheets/entries/recent?userId=${userId}&before=${destDate}&limit=60`)
      .then((r) => (r.ok ? r.json() : []))
      .then((data: RecentDay[]) => { setSourceDays(data); setLoadingSources(false); });
  }, [userId, destDate]);

  useEffect(() => {
    fetch(`/api/timesheets/days?userId=${userId}&month=${destMonth}`)
      .then((r) => (r.ok ? r.json() : []))
      .then((data: MonthDay[]) => setDestDays(data));
  }, [userId, destMonth]);

  const destInfo = destDays.find((d) => d.date === destDate);
  const destNonWorking = destInfo ? NON_WORKING.includes(destInfo.status) && destInfo.status !== "Not started" : false;

  useEffect(() => {
    if (destInfo && destInfo.entryCount === 0 && mode === "replace") setMode("append");
  }, [destInfo, mode]);

  const mergedRows = mergeEntries(
    sourceDays.filter((d) => selectedSourceDates.has(d.date)).flatMap((d) => d.entries)
  );
  const visibleRows = mergedRows.filter((r) => !excludedKeys.has(r.key));
  const previewTotal = visibleRows.reduce((s, r) => s + r.timeMinutes, 0);

  function toggleSource(date: string) {
    setSelectedSourceDates((prev) => {
      const next = new Set(prev);
      next.has(date) ? next.delete(date) : next.add(date);
      return next;
    });
  }
  function toggleAllSources(checked: boolean) {
    setSelectedSourceDates(checked ? new Set(sourceDays.map((d) => d.date)) : new Set());
  }
  function toggleRow(key: string) {
    setExcludedKeys((prev) => {
      const next = new Set(prev);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });
  }
  function toggleAllRows(checked: boolean) {
    setExcludedKeys(checked ? new Set() : new Set(mergedRows.map((r) => r.key)));
  }

  function applyPreset(preset: "last5" | "sameWeekday" | "lastFullWeek") {
    let matches: RecentDay[] = [];
    if (preset === "last5") matches = sourceDays.slice(0, 5);
    else if (preset === "sameWeekday") {
      const destDow = new Date(destDate + "T12:00:00").getDay();
      matches = sourceDays.filter((d) => new Date(d.date + "T12:00:00").getDay() === destDow);
    } else {
      const { start, end } = lastFullWeekWindow(destDate);
      matches = sourceDays.filter((d) => d.date >= start && d.date <= end);
    }
    setSelectedSourceDates(new Set(matches.map((d) => d.date)));
  }

  async function handleCommit() {
    setCommitting(true);
    const dayRes = await fetch("/api/timesheets", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, date: destDate, status: "Working" }),
    });
    const dayRecord = await dayRes.json();
    if (mode === "replace") {
      for (const e of dayRecord.entries as Entry[]) {
        await fetch(`/api/timesheets/entries/${e.id}`, { method: "DELETE" });
      }
    }
    for (const r of visibleRows) {
      await fetch("/api/timesheets/entries", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dayId: dayRecord.id,
          accountName: r.accountName, activity: r.activity, timeMinutes: r.timeMinutes, publisher: r.publisher,
          publisherNames: includeFreeText ? r.publisherNamesList.join(FREE_TEXT_JOIN_SEPARATOR) : "",
          notes: includeFreeText ? r.notesList.join(FREE_TEXT_JOIN_SEPARATOR) : "",
        }),
      });
    }
    setCommitting(false);
    onCommitted(destDate);
  }

  const allSourcesChecked = sourceDays.length > 0 && sourceDays.every((d) => selectedSourceDates.has(d.date));
  const someSourcesChecked = sourceDays.some((d) => selectedSourceDates.has(d.date));
  const allRowsChecked = mergedRows.length > 0 && visibleRows.length === mergedRows.length;
  const someRowsChecked = visibleRows.length > 0;

  return (
    <Modal title="Copy from a previous day" onClose={onClose} maxWidth="max-w-4xl">
      <div className="modal-body">
        <div className="grid grid-cols-2 gap-4">
          {/* Source pane */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-sm font-semibold text-gray-700">Copy from</h3>
              <div className="flex gap-1.5">
                <button onClick={() => applyPreset("last5")} className="btn-secondary btn-sm text-xs px-2 py-1">Last 5</button>
                <button onClick={() => applyPreset("sameWeekday")} className="btn-secondary btn-sm text-xs px-2 py-1">Same weekday</button>
                <button onClick={() => applyPreset("lastFullWeek")} className="btn-secondary btn-sm text-xs px-2 py-1">Last full week</button>
              </div>
            </div>
            <div className="border border-gray-200 rounded-md max-h-80 overflow-y-auto">
              <div className="flex items-center gap-2 px-3 py-2 bg-gray-50 border-b border-gray-200 text-xs font-medium text-gray-600 sticky top-0">
                <ThreeStateCheckbox checked={allSourcesChecked} indeterminate={someSourcesChecked && !allSourcesChecked} onChange={toggleAllSources} />
                Select all
              </div>
              {loadingSources ? (
                <div className="p-4 text-center text-xs text-gray-400">Loading…</div>
              ) : sourceDays.length === 0 ? (
                <div className="p-4 text-center text-xs text-gray-400">No earlier days with entries found.</div>
              ) : sourceDays.map((d) => {
                const destDow = new Date(destDate + "T12:00:00").getDay();
                const sameWeekday = new Date(d.date + "T12:00:00").getDay() === destDow;
                const total = d.entries.reduce((s, e) => s + e.timeMinutes, 0);
                const label = new Date(d.date + "T12:00:00").toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
                return (
                  <label key={d.date} className="flex items-center gap-2 px-3 py-2 border-b border-gray-100 last:border-b-0 hover:bg-gray-50 cursor-pointer text-sm">
                    <input type="checkbox" checked={selectedSourceDates.has(d.date)} onChange={() => toggleSource(d.date)} className="w-3.5 h-3.5 rounded" />
                    <span className="flex-1">{label}</span>
                    {d.status !== "Working" && <span className="badge-gray text-[10px]">{d.status}</span>}
                    {sameWeekday && <span className="badge-blue text-[10px]">same weekday</span>}
                    <span className="text-xs text-gray-400">{d.entries.length} · {fmtMin(total)}</span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Preview pane */}
          <div>
            <h3 className="text-sm font-semibold text-gray-700 mb-2">Preview</h3>
            <label className="flex items-start gap-2 text-xs text-gray-600 mb-2">
              <input type="checkbox" checked={includeFreeText} onChange={(e) => setIncludeFreeText(e.target.checked)} className="w-3.5 h-3.5 rounded mt-0.5" />
              <span>
                Bring notes &amp; publisher names across too.
                <span className="block text-gray-400">Off by default — free text describes one occurrence. When several source days merge into one row, values are joined with &quot;{FREE_TEXT_JOIN_SEPARATOR}&quot; rather than blended into prose.</span>
              </span>
            </label>
            <div className="border border-gray-200 rounded-md max-h-64 overflow-y-auto">
              <div className="flex items-center gap-2 px-3 py-2 bg-gray-50 border-b border-gray-200 text-xs font-medium text-gray-600 sticky top-0">
                <ThreeStateCheckbox checked={allRowsChecked} indeterminate={someRowsChecked && !allRowsChecked} onChange={toggleAllRows} />
                Select all
              </div>
              {mergedRows.length === 0 ? (
                <div className="p-4 text-center text-xs text-gray-400">Select one or more days to preview merged entries.</div>
              ) : mergedRows.map((r) => (
                <label key={r.key} className="flex items-center gap-2 px-3 py-2 border-b border-gray-100 last:border-b-0 hover:bg-gray-50 cursor-pointer text-sm">
                  <input type="checkbox" checked={!excludedKeys.has(r.key)} onChange={() => toggleRow(r.key)} className="w-3.5 h-3.5 rounded" />
                  <span className="flex-1 truncate">
                    {r.accountName || "—"} <span className="text-gray-400">/</span> {r.activity || "—"}
                    {r.sourceCount > 1 && <span className="ml-1.5 badge-blue text-[10px]">×{r.sourceCount}</span>}
                  </span>
                  <span className="text-xs font-medium text-gray-700">{fmtMin(r.timeMinutes)}</span>
                </label>
              ))}
            </div>
            <p className="text-xs text-gray-500 mt-2">{visibleRows.length} of {mergedRows.length} entries selected · <strong>{fmtMin(previewTotal)}</strong></p>
          </div>
        </div>
      </div>

      <div className="px-6 py-4 border-t border-gray-200 flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="label">Month</label>
            <input type="month" className="input w-32 py-1 text-sm" value={destMonth} onChange={(e) => setDestMonth(e.target.value)} />
          </div>
          <div>
            <label className="label">Destination day</label>
            <select className="input w-56 py-1 text-sm" value={destDate} onChange={(e) => setDestDate(e.target.value)}>
              {destDays.map((d) => {
                const disabled = NON_WORKING.includes(d.status) && d.status !== "Not started";
                const label = new Date(d.date + "T12:00:00").toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
                return (
                  <option key={d.date} value={d.date} disabled={disabled}>
                    {label} — {d.status === "Not started" ? "empty" : `${d.entryCount} entries, ${fmtMin(d.totalMinutes)}`}{disabled ? " (non-working)" : ""}
                  </option>
                );
              })}
            </select>
          </div>
          <div>
            <label className="label">Mode</label>
            <div className="flex gap-1.5">
              <button onClick={() => setMode("append")} className={`btn-sm ${mode === "append" ? "btn-primary" : "btn-secondary"}`}>Append</button>
              <button onClick={() => setMode("replace")} disabled={!destInfo || destInfo.entryCount === 0}
                className={`btn-sm ${mode === "replace" ? "btn-danger" : "btn-secondary"}`}>
                Replace
              </button>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={onClose} className="btn-secondary btn-sm">Cancel</button>
          <button onClick={handleCommit} disabled={committing || visibleRows.length === 0 || destNonWorking} className="btn-primary btn-sm">
            {committing ? "Working…" : mode === "replace" ? `Replace ${destDate}` : `Copy into ${destDate}`}
          </button>
        </div>
      </div>
    </Modal>
  );
}

// ─── Tab 1: Daily Entry ───────────────────────────────────────────────────────

function DailyEntryView({ users, dropdowns, onAddNew, onUsersReload }: {
  users: UserRef[]; dropdowns: DropdownMap; onAddNew: (t: string, v: string) => Promise<void>; onUsersReload: () => void;
}) {
  const { data: session } = useSession();
  const [selectedUser, setSelectedUser] = useState(session?.user?.id || "");
  const [selectedDate, setSelectedDate] = useState(todayStr());
  const [calendarStatusMsg, setCalendarStatusMsg] = useState<string | null>(null);
  const [showCopyModal, setShowCopyModal] = useState(false);

  // useSession() resolves asynchronously — session.user.id isn't available
  // yet on first mount, so the useState initializer above locks in "". Sync
  // it once the session loads, but only if nothing's been picked yet (don't
  // clobber a deliberate UserSelector choice).
  useEffect(() => {
    if (session?.user?.id && !selectedUser) setSelectedUser(session.user.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user?.id]);

  const day = useDayState(selectedUser, selectedDate);

  // Land back here after the Google Calendar OAuth consent redirect.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const dateParam = params.get("date");
    const calendarParam = params.get("calendar");
    if (!dateParam && !calendarParam) return;
    if (dateParam) setSelectedDate(dateParam);
    if (calendarParam) {
      setCalendarStatusMsg(calendarParam === "connected" ? "Google Calendar connected" : "Failed to connect Google Calendar — please try again");
      setTimeout(() => setCalendarStatusMsg(null), 6000);
    }
    const url = new URL(window.location.href);
    url.searchParams.delete("date");
    url.searchParams.delete("calendar");
    window.history.replaceState({}, "", url.toString());
  }, []);

  const displayDate = new Date(selectedDate + "T12:00:00").toLocaleDateString("en-IN", {
    weekday: "long", day: "numeric", month: "long", year: "numeric",
  });

  return (
    <div className="space-y-4">
      {calendarStatusMsg && (
        <div className="card px-4 py-2.5 bg-blue-50 border-blue-200 text-sm text-blue-700">{calendarStatusMsg}</div>
      )}
      {/* Controls */}
      <div className="card p-4">
        <div className="flex flex-wrap items-end gap-4">
          <UserSelector users={users} value={selectedUser} onChange={setSelectedUser} onReload={onUsersReload} />
          <div>
            <label className="label">Month</label>
            <input type="month" className="input w-36" value={selectedDate.slice(0, 7)}
              onChange={(e) => {
                const [y, m] = e.target.value.split("-").map(Number);
                const current = new Date(selectedDate + "T12:00:00");
                const capped = Math.min(current.getDate(), new Date(y, m, 0).getDate());
                setSelectedDate(`${y}-${String(m).padStart(2, "0")}-${String(capped).padStart(2, "0")}`);
              }} />
          </div>
          <div>
            <label className="label">Date</label>
            <input type="date" className="input" value={selectedDate} onChange={(e) => setSelectedDate(e.target.value)} />
          </div>
        </div>
        <p className="text-xs text-gray-400 mt-2">{displayDate}</p>
      </div>

      {/* Entry panel */}
      <EntryPanel
        date={selectedDate}
        dayData={day.dayData}
        loadingDay={day.loadingDay}
        dropdowns={dropdowns}
        entryForms={day.entryForms}
        dirtyIds={day.dirtyIds}
        savingAll={day.savingAll}
        onUpdateForm={day.updateForm}
        onSaveAll={day.saveAll}
        onSaveRow={day.saveRow}
        onDeleteRow={day.deleteRow}
        onAddEntry={day.addEntry}
        onAddNew={onAddNew}
        onSetStatus={day.setStatus}
        addingEntry={day.addingEntry}
        showCalendarImport={!!session?.user?.id && selectedUser === session.user.id}
        importingCalendar={day.importingCalendar}
        onImportCalendar={day.importCalendar}
        onResetDay={day.resetDay}
        resetting={day.resetting}
        onOpenCopy={() => setShowCopyModal(true)}
        onMoveEntry={day.moveEntry}
        focusEntryId={day.focusEntryId}
        onFocusHandled={day.clearFocusEntryId}
      />
      {day.dialogNode}
      {showCopyModal && (
        <CopyDayModal
          userId={selectedUser}
          initialDestDate={selectedDate}
          onClose={() => setShowCopyModal(false)}
          onCommitted={(newDate) => { setShowCopyModal(false); setSelectedDate(newDate); day.reload(); }}
        />
      )}
    </div>
  );
}

// ─── Calendar Day Cell ────────────────────────────────────────────────────────

const STATUS_CELL: Record<string, string> = {
  Working: "bg-green-50",
  Leave: "bg-amber-50",
  Holiday: "bg-purple-50",
  Weekend: "bg-gray-50",
};
const STATUS_DOT: Record<string, string> = {
  Working: "bg-green-500",
  Leave: "bg-amber-400",
  Holiday: "bg-purple-400",
  Weekend: "bg-gray-300",
};

function DayCell({ date, currentMonth, summary, isSelected, isToday, onClick }: {
  date: string; currentMonth: boolean; summary?: DailySummary;
  isSelected: boolean; isToday: boolean; onClick: () => void;
}) {
  const dayNum = parseInt(date.slice(8));
  const dow = new Date(date + "T12:00:00").getDay();
  const isWeekend = dow === 0 || dow === 6;
  const status = summary?.status;
  const cellBg = status ? STATUS_CELL[status] || "" : isWeekend ? "bg-gray-50" : "bg-white";

  return (
    <button type="button" onClick={onClick}
      className={`min-h-[80px] p-2 border-b border-r border-gray-100 text-left w-full transition-all
        ${!currentMonth ? "opacity-30 " + cellBg : cellBg}
        ${isSelected ? "ring-2 ring-inset ring-blue-500 bg-blue-50" : "hover:bg-blue-50"}`}>
      <div className="flex items-start justify-between">
        <span className={`text-sm font-semibold leading-none ${
          isToday ? "w-6 h-6 bg-blue-600 text-white rounded-full flex items-center justify-center text-xs" : "text-gray-700"
        }`}>{dayNum}</span>
        {status && <span className={`w-2 h-2 rounded-full flex-shrink-0 mt-0.5 ${STATUS_DOT[status] || "bg-gray-300"}`} />}
      </div>
      {summary?.isWorking && (
        <div className="mt-1.5 space-y-0.5">
          <p className="text-xs text-gray-600">{fmtMin(summary.loggedMinutes || 0)}</p>
          {(summary.loggedMinutes || 0) < WORK_MINUTES && (
            <p className="text-xs text-red-400">{fmtMin(WORK_MINUTES - (summary.loggedMinutes || 0))} left</p>
          )}
        </div>
      )}
      {status && !summary?.isWorking && <p className="mt-1 text-xs text-gray-500">{status}</p>}
    </button>
  );
}

// ─── Tab 2: Monthly Calendar ──────────────────────────────────────────────────

function MonthlyView({ users, dropdowns, onAddNew, onUsersReload }: {
  users: UserRef[]; dropdowns: DropdownMap; onAddNew: (t: string, v: string) => Promise<void>; onUsersReload: () => void;
}) {
  const { data: session } = useSession();
  const [selectedUser, setSelectedUser] = useState(session?.user?.id || "");
  const [selectedMonth, setSelectedMonth] = useState(currentMonthStr());
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [monthSummary, setMonthSummary] = useState<MonthSummary | null>(null);
  const [importing, setImporting] = useState(false);
  const [importMsg, setImportMsg] = useState("");
  const [showCopyModal, setShowCopyModal] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (session?.user?.id && !selectedUser) setSelectedUser(session.user.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user?.id]);

  const day = useDayState(selectedUser, selectedDate || "");

  const loadMonthSummary = useCallback(async () => {
    if (!selectedUser || !selectedMonth) return;
    const res = await fetch(`/api/timesheets/summary?userId=${selectedUser}&month=${selectedMonth}&mode=single`);
    if (res.ok) setMonthSummary(await res.json());
  }, [selectedUser, selectedMonth]);

  useEffect(() => { loadMonthSummary(); }, [loadMonthSummary]);

  // Reload month summary when a day entry changes
  const reloadBoth = useCallback(async () => {
    await loadMonthSummary();
  }, [loadMonthSummary]);

  // Wrap day actions to also refresh month summary
  async function saveRowAndRefresh(id: string) {
    await day.saveRow(id);
    reloadBoth();
  }
  async function saveAllAndRefresh() {
    await day.saveAll();
    reloadBoth();
  }
  async function deleteRowAndRefresh(id: string) {
    await day.deleteRow(id);
    reloadBoth();
  }
  async function setStatusAndRefresh(status: string) {
    await day.setStatus(status);
    reloadBoth();
  }
  async function resetDayAndRefresh() {
    await day.resetDay();
    reloadBoth();
  }

  const monthDays = getMonthDays(selectedMonth);
  const dayMap: Record<string, DailySummary> = {};
  if (monthSummary) {
    for (const d of monthSummary.dailyBreakdown) {
      dayMap[d.date.slice(0, 10)] = d;
    }
  }

  function prevMonth() {
    const [y, m] = selectedMonth.split("-").map(Number);
    const d = new Date(y, m - 2, 1);
    setSelectedMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
    setSelectedDate(null);
  }
  function nextMonth() {
    const [y, m] = selectedMonth.split("-").map(Number);
    const d = new Date(y, m, 1);
    setSelectedMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
    setSelectedDate(null);
  }

  async function handleExport() {
    const [year, mon] = selectedMonth.split("-").map(Number);
    const rows: Record<string, unknown>[] = [];
    for (let d = 1; d <= new Date(year, mon, 0).getDate(); d++) {
      const dateStr = `${year}-${String(mon).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      const res = await fetch(`/api/timesheets?userId=${selectedUser}&date=${dateStr}`);
      const dayD: DayRecord | null = res.ok ? await res.json() : null;
      if (!dayD) continue;
      const dateLabel = new Date(dateStr + "T12:00:00").toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
      const month = new Date(dateStr + "T12:00:00").toLocaleDateString("en-GB", { month: "short", year: "2-digit" }).replace(" ", "-");
      if (dayD.entries.length === 0) {
        rows.push({ Month: month, "Work Date": dateLabel, Status: dayD.status, "Account Name / Category": "", Activity: "", "Time (min)": "", Publisher: "", "Name of Publisher(s)": "", Notes: "" });
      } else {
        for (const e of dayD.entries) {
          rows.push({ Month: month, "Work Date": dateLabel, Status: dayD.status, "Account Name / Category": e.accountName || "", Activity: e.activity || "", "Time (min)": e.timeMinutes, Publisher: e.publisher || "", "Name of Publisher(s)": e.publisherNames || "", Notes: e.notes || "" });
        }
      }
    }
    exportToExcel(rows, `timesheet-${monthSummary?.user.name.replace(/\s+/g, "_") || "export"}-${selectedMonth}`, "Work Date");
  }

  async function handleExportCSV() {
    if (!monthSummary) return;
    const rows = monthSummary.dailyBreakdown.map((d) => ({
      "Work Date": new Date(d.date.slice(0, 10) + "T12:00:00").toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }),
      Status: d.status,
      "Target": d.targetMinutes !== null ? fmtMin(d.targetMinutes) : "",
      "Logged": d.loggedMinutes !== null ? fmtMin(d.loggedMinutes) : "",
      "Balance": d.balanceMinutes !== null ? fmtMin(d.balanceMinutes) : "",
    }));
    exportToCSV(rows, `timesheet-summary-${selectedMonth}`);
  }

  async function handleImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    setImporting(true);
    try {
      const rawRows = await parseImportFile(file);
      const rows = rawRows.map((r) => ({
        workDate: r["Work Date"] || r["work_date"] || r["workDate"] || r["Date"] || "",
        status: r["Status"] || r["status"] || "Working",
        accountName: r["Account Name / Category"] || r["Account Name"] || r["accountName"] || "",
        activity: r["Activity"] || r["activity"] || "",
        timeMinutes: Number(r["Time (min)"] || r["Time"] || r["timeMinutes"] || 0),
        publisher: r["Publisher"] || r["publisher"] || "",
        publisherNames: r["Name of Publisher(s)"] || r["publisherNames"] || "",
        notes: r["Notes"] || r["Notes/Comments"] || r["notes"] || "",
      })).filter((r) => r.workDate);

      const res = await fetch("/api/timesheets/import", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId: selectedUser, rows }) });
      const result = await res.json();
      setImportMsg(`Imported ${result.created} entries`);
      loadMonthSummary();
      if (selectedDate) day.reload();
    } catch { setImportMsg("Import failed"); }
    setImporting(false);
    setTimeout(() => setImportMsg(""), 6000);
  }

  return (
    <div className="space-y-4">
      {/* Controls */}
      <div className="card p-4">
        <div className="flex flex-wrap items-end gap-3 justify-between">
          <div className="flex flex-wrap items-end gap-3">
            <UserSelector users={users} value={selectedUser} onChange={(id) => { setSelectedUser(id); setSelectedDate(null); }} onReload={onUsersReload} />
            <div>
              <label className="label">Month</label>
              <div className="flex items-center gap-1">
                <button onClick={prevMonth} className="btn-secondary btn-sm px-2">‹</button>
                <input type="month" className="input w-36" value={selectedMonth} onChange={(e) => { setSelectedMonth(e.target.value); setSelectedDate(null); }} />
                <button onClick={nextMonth} className="btn-secondary btn-sm px-2">›</button>
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {importMsg && <span className="text-xs text-green-700 bg-green-50 border border-green-200 rounded px-2 py-1">{importMsg}</span>}
            <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={handleImport} />
            <button onClick={() => fileRef.current?.click()} disabled={importing} className="btn-secondary btn-sm flex items-center gap-1.5">
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12"/></svg>
              {importing ? "Importing…" : "Import"}
            </button>
            <button onClick={handleExport} className="btn-secondary btn-sm flex items-center gap-1.5">
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"/></svg>
              Export Excel
            </button>
            <button onClick={handleExportCSV} className="btn-secondary btn-sm flex items-center gap-1.5">
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>
              Export CSV
            </button>
          </div>
        </div>

        {/* Month summary strip */}
        {monthSummary && (
          <div className="mt-3 pt-3 border-t border-gray-100 flex flex-wrap gap-4 text-xs text-gray-600">
            <span><strong className="text-gray-800">{monthSummary.workingDayCount}</strong> working days</span>
            <span><strong className="text-gray-800">{fmtMin(monthSummary.totalTargetMinutes)}</strong> target</span>
            <span><strong className="text-blue-700">{fmtMin(monthSummary.totalLoggedMinutes)}</strong> logged</span>
            <span className={monthSummary.balanceMinutes >= 0 ? "text-green-600" : "text-red-500"}>
              <strong>{monthSummary.balanceMinutes >= 0 ? "+" : ""}{fmtMin(monthSummary.balanceMinutes)}</strong> balance
            </span>
          </div>
        )}
      </div>

      {/* Calendar */}
      <div className="card overflow-hidden">
        <div className="px-4 py-2.5 border-b border-gray-200 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-gray-700">{monthLabelStr(selectedMonth)}</h3>
          <div className="flex gap-3 text-xs text-gray-500 flex-wrap">
            {[["bg-green-400","Working"],["bg-amber-400","Leave"],["bg-purple-400","Holiday"],["bg-gray-300","Weekend"]].map(([c,l]) => (
              <span key={l} className="flex items-center gap-1"><span className={`w-2 h-2 rounded-full ${c}`} />{l}</span>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-7 border-b border-gray-100">
          {DAY_NAMES.map((d) => <div key={d} className="px-2 py-1.5 text-center text-xs font-semibold text-gray-500 bg-gray-50">{d}</div>)}
        </div>
        <div className="grid grid-cols-7">
          {monthDays.map(({ date, currentMonth }) => (
            <DayCell key={date} date={date} currentMonth={currentMonth} summary={dayMap[date]}
              isSelected={date === selectedDate} isToday={date === todayStr()}
              onClick={() => setSelectedDate(date === selectedDate ? null : date)} />
          ))}
        </div>
      </div>

      {/* Day detail panel — shown below calendar when a date is selected */}
      {selectedDate && (
        <EntryPanel
          date={selectedDate}
          dayData={day.dayData}
          loadingDay={day.loadingDay}
          dropdowns={dropdowns}
          entryForms={day.entryForms}
          dirtyIds={day.dirtyIds}
          savingAll={day.savingAll}
          onUpdateForm={day.updateForm}
          onSaveAll={saveAllAndRefresh}
          onSaveRow={saveRowAndRefresh}
          onDeleteRow={deleteRowAndRefresh}
          onAddEntry={async () => { await day.addEntry(); reloadBoth(); }}
          onAddNew={onAddNew}
          onSetStatus={setStatusAndRefresh}
          addingEntry={day.addingEntry}
          showCalendarImport={!!session?.user?.id && selectedUser === session.user.id}
          importingCalendar={day.importingCalendar}
          onImportCalendar={day.importCalendar}
          onResetDay={resetDayAndRefresh}
          resetting={day.resetting}
          onOpenCopy={() => setShowCopyModal(true)}
          onMoveEntry={day.moveEntry}
          focusEntryId={day.focusEntryId}
          onFocusHandled={day.clearFocusEntryId}
          compact
        />
      )}
      {day.dialogNode}
      {showCopyModal && selectedDate && (
        <CopyDayModal
          userId={selectedUser}
          initialDestDate={selectedDate}
          onClose={() => setShowCopyModal(false)}
          onCommitted={(newDate) => { setShowCopyModal(false); setSelectedDate(newDate); reloadBoth(); }}
        />
      )}
    </div>
  );
}

// ─── SVG Charts & Insights ───────────────────────────────────────────────────

function EfficiencyRing({ pct, size = 120 }: { pct: number; size?: number }) {
  const r = 40, cx = 50, cy = 50;
  const circ = 2 * Math.PI * r;
  const dash = Math.min(pct / 100, 1) * circ;
  const color = pct >= 100 ? "#16a34a" : pct >= 80 ? "#2563eb" : pct >= 60 ? "#d97706" : "#dc2626";
  return (
    <div className="flex flex-col items-center gap-1">
      <svg width={size} height={size} viewBox="0 0 100 100">
        <circle cx={cx} cy={cy} r={r} fill="none" stroke="#e5e7eb" strokeWidth="12" />
        <circle cx={cx} cy={cy} r={r} fill="none" stroke={color} strokeWidth="12"
          strokeDasharray={`${dash} ${circ}`} strokeLinecap="round"
          transform={`rotate(-90 ${cx} ${cy})`} />
        <text x="50" y="46" textAnchor="middle" fontSize="16" fontWeight="bold" fill={color}>{Math.round(pct)}%</text>
        <text x="50" y="60" textAnchor="middle" fontSize="9" fill="#6b7280">efficiency</text>
      </svg>
    </div>
  );
}

function DailyBarChart({ days }: { days: DailySummary[] }) {
  const working = days.filter((d) => d.isWorking);
  if (working.length === 0) return null;
  const barW = Math.max(8, Math.min(24, Math.floor(560 / working.length) - 2));
  const totalW = working.length * (barW + 2);
  const chartH = 80;
  return (
    <div className="overflow-x-auto">
      <svg width={Math.max(totalW, 300)} height={chartH + 28} className="block">
        {/* target line */}
        <line x1="0" y1={chartH} x2={Math.max(totalW, 300)} y2={chartH} stroke="#e5e7eb" strokeWidth="1" />
        {working.map((d, i) => {
          const logged = d.loggedMinutes || 0;
          const barH = Math.min(chartH, (logged / WORK_MINUTES) * chartH);
          const x = i * (barW + 2);
          const over = logged > WORK_MINUTES;
          const fill = over ? "#f97316" : logged === 0 ? "#e5e7eb" : logged >= WORK_MINUTES * 0.8 ? "#22c55e" : "#60a5fa";
          const dt = new Date(d.date.slice(0, 10) + "T12:00:00");
          const label = dt.toLocaleDateString("en-IN", { day: "numeric" });
          return (
            <g key={i}>
              <rect x={x} y={chartH - barH} width={barW} height={barH} fill={fill} rx="2" />
              <text x={x + barW / 2} y={chartH + 14} textAnchor="middle" fontSize="8" fill="#9ca3af">{label}</text>
            </g>
          );
        })}
      </svg>
      <div className="flex gap-3 mt-1 text-xs text-gray-400">
        {[["#22c55e", "≥80%"], ["#60a5fa", "<80%"], ["#f97316", "Over"], ["#e5e7eb", "None"]].map(([c, l]) => (
          <span key={l} className="flex items-center gap-1"><span className="w-2 h-2 rounded-sm inline-block" style={{ background: c }} />{l}</span>
        ))}
      </div>
    </div>
  );
}

// Day-of-week bar chart
function DowChart({ days }: { days: DailySummary[] }) {
  const DOW = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const map: Record<number, { total: number; count: number }> = {};
  for (const d of days.filter((x) => x.isWorking)) {
    const dow = (new Date(d.date.slice(0, 10) + "T12:00:00").getDay() + 6) % 7; // Mon=0
    if (!map[dow]) map[dow] = { total: 0, count: 0 };
    map[dow].total += d.loggedMinutes || 0;
    map[dow].count++;
  }
  const workDays = [0, 1, 2, 3, 4].filter((d) => map[d]);
  if (workDays.length === 0) return <p className="text-xs text-gray-400">No data</p>;
  const maxAvg = Math.max(...workDays.map((d) => map[d].total / map[d].count));
  return (
    <div className="space-y-2">
      {workDays.map((dow) => {
        const avg = map[dow].total / map[dow].count;
        const pct = maxAvg > 0 ? (avg / maxAvg) * 100 : 0;
        const effPct = (avg / WORK_MINUTES) * 100;
        const color = effPct >= 100 ? "#22c55e" : effPct >= 80 ? "#60a5fa" : effPct >= 60 ? "#fbbf24" : "#f87171";
        return (
          <div key={dow}>
            <div className="flex justify-between text-xs text-gray-600 mb-0.5">
              <span className="w-8">{DOW[dow]}</span>
              <span className="flex-1 mx-3">
                <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                  <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: color }} />
                </div>
              </span>
              <span className="text-right w-24 shrink-0">{fmtMin(Math.round(avg))} avg · {effPct.toFixed(0)}%</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// Insights card
function InsightsCard({ summary }: { summary: MonthSummary }) {
  const effPct = summary.totalTargetMinutes > 0 ? (summary.totalLoggedMinutes / summary.totalTargetMinutes) * 100 : 0;
  const daysAtTarget = summary.dailyBreakdown.filter((d) => d.isWorking && (d.loggedMinutes || 0) >= WORK_MINUTES).length;
  const workingDays = summary.dailyBreakdown.filter((d) => d.isWorking);

  // Best day of week
  const dowMap: Record<number, { total: number; count: number }> = {};
  const DOW_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  for (const d of workingDays) {
    const dow = (new Date(d.date.slice(0, 10) + "T12:00:00").getDay() + 6) % 7;
    if (!dowMap[dow]) dowMap[dow] = { total: 0, count: 0 };
    dowMap[dow].total += d.loggedMinutes || 0;
    dowMap[dow].count++;
  }
  const bestDow = Object.entries(dowMap).sort((a, b) => (b[1].total / b[1].count) - (a[1].total / a[1].count))[0];
  const bestDowName = bestDow ? DOW_NAMES[Number(bestDow[0])] : null;

  const insights = [
    summary.topActivities[0] && {
      icon: "⚡",
      label: "Most worked activity",
      value: summary.topActivities[0].activity,
      sub: `${fmtMin(summary.topActivities[0].minutes)} · ${((summary.topActivities[0].minutes / Math.max(summary.totalLoggedMinutes, 1)) * 100).toFixed(0)}% of time`,
      color: "border-blue-200 bg-blue-50",
    },
    (summary.topAccounts || [])[0] && {
      icon: "🏢",
      label: "Top client / account",
      value: summary.topAccounts[0].accountName,
      sub: `${fmtMin(summary.topAccounts[0].minutes)} · ${((summary.topAccounts[0].minutes / Math.max(summary.totalLoggedMinutes, 1)) * 100).toFixed(0)}% of time`,
      color: "border-green-200 bg-green-50",
    },
    (summary.topPublishers || [])[0] && {
      icon: "📡",
      label: "Most worked publisher",
      value: summary.topPublishers[0].publisher,
      sub: `${fmtMin(summary.topPublishers[0].minutes)} · ${((summary.topPublishers[0].minutes / Math.max(summary.totalLoggedMinutes, 1)) * 100).toFixed(0)}% of time`,
      color: "border-purple-200 bg-purple-50",
    },
    {
      icon: "🎯",
      label: "Efficiency",
      value: `${effPct.toFixed(0)}% overall`,
      sub: `${daysAtTarget} of ${workingDays.length} working days at target`,
      color: effPct >= 90 ? "border-emerald-200 bg-emerald-50" : effPct >= 70 ? "border-amber-200 bg-amber-50" : "border-red-200 bg-red-50",
    },
    bestDowName && {
      icon: "📅",
      label: "Most productive day",
      value: `${bestDowName}s`,
      sub: `Avg ${fmtMin(Math.round(bestDow[1].total / bestDow[1].count))} / day`,
      color: "border-indigo-200 bg-indigo-50",
    },
  ].filter(Boolean) as { icon: string; label: string; value: string; sub: string; color: string }[];

  return (
    <div className="card p-4">
      <p className="text-xs font-semibold text-gray-500 uppercase mb-3">Key Insights</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3">
        {insights.map((ins) => (
          <div key={ins.label} className={`rounded-lg border p-3 ${ins.color}`}>
            <p className="text-lg leading-none mb-1">{ins.icon}</p>
            <p className="text-xs text-gray-500 mb-0.5">{ins.label}</p>
            <p className="text-sm font-semibold text-gray-800 leading-tight">{ins.value}</p>
            <p className="text-xs text-gray-500 mt-0.5">{ins.sub}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

function HBar({ label, minutes, total, color }: { label: string; minutes: number; total: number; color: string }) {
  const pct = total > 0 ? (minutes / total) * 100 : 0;
  return (
    <div>
      <div className="flex justify-between text-xs text-gray-600 mb-0.5">
        <span className="truncate max-w-[60%]">{label}</span>
        <span className="shrink-0">{fmtMin(minutes)} · {pct.toFixed(0)}%</span>
      </div>
      <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
        <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: color }} />
      </div>
    </div>
  );
}

// ─── AI Badge Components ──────────────────────────────────────────────────────

function RevAlignBadge({ value }: { value: "high" | "medium" | "low" }) {
  const map = { high: "bg-green-100 text-green-700", medium: "bg-blue-100 text-blue-700", low: "bg-red-100 text-red-700" };
  return <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full shrink-0 ${map[value]}`}>{value} rev</span>;
}

function ActFlagBadge({ value }: { value: "none" | "over-invested" | "under-invested" }) {
  if (value === "none") return null;
  const map = { "over-invested": "bg-amber-100 text-amber-700", "under-invested": "bg-sky-100 text-sky-700", none: "" };
  return <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full shrink-0 ${map[value]}`}>{value.replace("-", " ")}</span>;
}

function TierBadge({ value }: { value: "strategic" | "growth" | "maintenance" }) {
  const map = { strategic: "bg-indigo-100 text-indigo-700", growth: "bg-emerald-100 text-emerald-700", maintenance: "bg-gray-100 text-gray-600" };
  return <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full shrink-0 ${map[value]}`}>{value}</span>;
}

function PubFlagBadge({ value }: { value: "none" | "over-serviced" | "under-serviced" | "high-potential" }) {
  if (value === "none") return null;
  const map = { "over-serviced": "bg-amber-100 text-amber-700", "under-serviced": "bg-sky-100 text-sky-700", "high-potential": "bg-purple-100 text-purple-700", none: "" };
  return <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full shrink-0 ${map[value]}`}>{value.replace(/-/g, " ")}</span>;
}

function MemberFlagBadge({ value }: { value: "on-track" | "needs-attention" | "top-performer" }) {
  const map = {
    "top-performer": "bg-green-100 text-green-700",
    "on-track": "bg-blue-100 text-blue-700",
    "needs-attention": "bg-amber-100 text-amber-700",
  };
  return <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full shrink-0 ${map[value]}`}>{value.replace(/-/g, " ")}</span>;
}

function InsightSkeleton() {
  return (
    <div className="space-y-3 animate-pulse">
      {[90, 100, 75].map((w, i) => <div key={i} className="h-2.5 bg-gray-100 rounded" style={{ width: `${w}%` }} />)}
    </div>
  );
}

// ─── Performance Panels (Individual) ─────────────────────────────────────────

function PerformancePanels({ summary, userId, month }: { summary: MonthSummary; userId: string; month: string }) {
  const { insights: rawInsights, loading: aiLoading, error: aiError } = useAIInsights(month, { userId, mode: "single" });
  const insights = rawInsights as AIInsights | null;
  const effPct = summary.totalTargetMinutes > 0 ? (summary.totalLoggedMinutes / summary.totalTargetMinutes) * 100 : 0;

  return (
    <div className="space-y-4">
      {/* AI headline banner */}
      {aiLoading && (
        <div className="card p-4 flex items-center gap-3 border-l-4 border-indigo-200">
          <svg className="w-4 h-4 animate-spin text-indigo-400 flex-shrink-0" fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
          </svg>
          <span className="text-sm text-gray-500">Generating AI performance insights…</span>
        </div>
      )}
      {aiError && (
        <div className="card p-4 text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg">
          {aiError.includes("ANTHROPIC_API_KEY")
            ? "Add ANTHROPIC_API_KEY to .env.local to enable AI insights."
            : `AI insights unavailable: ${aiError}`}
        </div>
      )}
      {insights && (
        <div className="card p-4 border-l-4 border-indigo-500 bg-indigo-50 flex items-start gap-3">
          <span className="text-lg flex-shrink-0">🤖</span>
          <div>
            <p className="text-[10px] font-bold text-indigo-600 uppercase tracking-wide mb-1">AI Analysis · {new Date(month + "-01T12:00:00").toLocaleDateString("en-IN", { month: "long", year: "numeric" })}</p>
            <p className="text-sm font-medium text-gray-800 leading-snug">{insights.headline}</p>
          </div>
        </div>
      )}

      {/* Section 1: Efficiency & Daily Pattern */}
      <div className="card overflow-hidden">
        <div className="px-4 py-3 border-b border-gray-200 bg-gray-50">
          <h3 className="text-xs font-semibold text-gray-600 uppercase tracking-wide">Efficiency & Daily Pattern</h3>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-gray-100">
          {/* Charts */}
          <div className="p-4 space-y-5">
            <div className="flex flex-col items-center gap-1">
              <p className="text-xs font-semibold text-gray-500 uppercase self-start mb-1">Overall Efficiency</p>
              <EfficiencyRing pct={effPct} size={140} />
              <p className="text-xs text-gray-400 text-center mt-1">
                {fmtMin(summary.totalLoggedMinutes)} logged · {fmtMin(summary.totalTargetMinutes)} target · {summary.workingDayCount} working days
              </p>
            </div>
            <div>
              <p className="text-xs font-semibold text-gray-500 uppercase mb-2">Daily Hours vs 7h 30m Target</p>
              <DailyBarChart days={summary.dailyBreakdown} />
            </div>
          </div>
          {/* AI insights */}
          <div className="p-4 space-y-4">
            <div>
              <p className="text-xs font-semibold text-gray-500 uppercase mb-2">Efficiency Analysis</p>
              {aiLoading ? <InsightSkeleton /> : insights
                ? <p className="text-sm text-gray-700 leading-relaxed">{insights.efficiency_insight}</p>
                : null}
            </div>
            <div>
              <p className="text-xs font-semibold text-gray-500 uppercase mb-2">Day-of-Week Pattern</p>
              <DowChart days={summary.dailyBreakdown} />
            </div>
            {insights && (
              <div className="pt-3 border-t border-gray-100">
                <p className="text-sm text-gray-700 leading-relaxed">{insights.daily_insight}</p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Section 2: Activity Breakdown */}
      <div className="card overflow-hidden">
        <div className="px-4 py-3 border-b border-gray-200 bg-gray-50 flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full bg-blue-400 flex-shrink-0" />
          <h3 className="text-xs font-semibold text-gray-600 uppercase tracking-wide">Activity Breakdown & Insights</h3>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-gray-100">
          <div className="p-4 space-y-2.5">
            {summary.topActivities.length === 0
              ? <p className="text-xs text-gray-400">No activity data</p>
              : summary.topActivities.map((a) => (
                  <HBar key={a.activity} label={a.activity} minutes={a.minutes} total={summary.totalLoggedMinutes} color="#60a5fa" />
                ))}
          </div>
          <div className="p-4 space-y-3 max-h-80 overflow-y-auto">
            {aiLoading ? <InsightSkeleton /> : insights && insights.activity_insights.length > 0 ? (
              insights.activity_insights.map((ai) => (
                <div key={ai.name} className="pb-3 border-b border-gray-50 last:border-0">
                  <div className="flex items-center gap-1.5 flex-wrap mb-1">
                    <span className="text-xs font-semibold text-gray-800">{ai.name}</span>
                    <RevAlignBadge value={ai.revenue_alignment} />
                    <ActFlagBadge value={ai.flag} />
                  </div>
                  <p className="text-xs text-gray-600 leading-relaxed">{ai.insight}</p>
                </div>
              ))
            ) : !aiLoading ? <p className="text-xs text-gray-400">No insights available</p> : null}
          </div>
        </div>
      </div>

      {/* Section 3: Account / Client Breakdown */}
      {((summary.topAccounts?.length ?? 0) > 0 || (insights?.account_insights?.length ?? 0) > 0) && (
        <div className="card overflow-hidden">
          <div className="px-4 py-3 border-b border-gray-200 bg-gray-50 flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-green-400 flex-shrink-0" />
            <h3 className="text-xs font-semibold text-gray-600 uppercase tracking-wide">Account / Client Breakdown & Insights</h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-gray-100">
            <div className="p-4 space-y-2.5">
              {(summary.topAccounts || []).length === 0
                ? <p className="text-xs text-gray-400">No account data</p>
                : summary.topAccounts.map((a) => (
                    <HBar key={a.accountName} label={a.accountName} minutes={a.minutes} total={summary.totalLoggedMinutes} color="#34d399" />
                  ))}
            </div>
            <div className="p-4 space-y-3 max-h-72 overflow-y-auto">
              {aiLoading ? <InsightSkeleton /> : insights && insights.account_insights.length > 0 ? (
                insights.account_insights.map((ai) => (
                  <div key={ai.name} className="pb-3 border-b border-gray-50 last:border-0">
                    <div className="flex items-center gap-1.5 flex-wrap mb-1">
                      <span className="text-xs font-semibold text-gray-800">{ai.name}</span>
                      <TierBadge value={ai.tier} />
                    </div>
                    <p className="text-xs text-gray-600 leading-relaxed">{ai.insight}</p>
                  </div>
                ))
              ) : !aiLoading ? <p className="text-xs text-gray-400">No insights available</p> : null}
            </div>
          </div>
        </div>
      )}

      {/* Section 4: Publisher Breakdown */}
      {((summary.topPublishers?.length ?? 0) > 0 || (insights?.publisher_insights?.length ?? 0) > 0) && (
        <div className="card overflow-hidden">
          <div className="px-4 py-3 border-b border-gray-200 bg-gray-50 flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-purple-400 flex-shrink-0" />
            <h3 className="text-xs font-semibold text-gray-600 uppercase tracking-wide">Publisher Breakdown & Insights</h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-gray-100">
            <div className="p-4 space-y-2.5">
              {(summary.topPublishers || []).length === 0
                ? <p className="text-xs text-gray-400">No publisher data</p>
                : summary.topPublishers.map((p) => (
                    <HBar key={p.publisher} label={p.publisher} minutes={p.minutes} total={summary.totalLoggedMinutes} color="#a78bfa" />
                  ))}
            </div>
            <div className="p-4 space-y-3 max-h-80 overflow-y-auto">
              {aiLoading ? <InsightSkeleton /> : insights && insights.publisher_insights.length > 0 ? (
                insights.publisher_insights.map((pi) => (
                  <div key={pi.name} className="pb-3 border-b border-gray-50 last:border-0">
                    <div className="flex items-center gap-1.5 flex-wrap mb-1">
                      <span className="text-xs font-semibold text-gray-800">{pi.name}</span>
                      <PubFlagBadge value={pi.flag} />
                    </div>
                    <p className="text-xs text-gray-600 leading-relaxed">{pi.insight}</p>
                  </div>
                ))
              ) : !aiLoading ? <p className="text-xs text-gray-400">No insights available</p> : null}
            </div>
          </div>
        </div>
      )}

      {/* Section 5: Revenue Potential + Recommendations */}
      {insights && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="card p-4">
            <div className="flex items-center gap-2 mb-3">
              <span className="text-base">💰</span>
              <p className="text-xs font-bold text-gray-700 uppercase tracking-wide">Revenue Potential</p>
            </div>
            <p className="text-sm text-gray-700 leading-relaxed">{insights.revenue_potential}</p>
            {insights.key_concerns.length > 0 && (
              <div className="mt-3 pt-3 border-t border-gray-100">
                <p className="text-[10px] font-bold text-amber-700 uppercase tracking-wide mb-2">Key Concerns</p>
                <ul className="space-y-1.5">
                  {insights.key_concerns.map((c, i) => (
                    <li key={i} className="text-xs text-amber-800 flex items-start gap-1.5">
                      <span className="flex-shrink-0 mt-0.5">⚠</span>{c}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
          <div className="card p-4">
            <div className="flex items-center gap-2 mb-3">
              <span className="text-base">🎯</span>
              <p className="text-xs font-bold text-gray-700 uppercase tracking-wide">Recommendations</p>
            </div>
            <ol className="space-y-2.5">
              {insights.recommendations.map((r, i) => (
                <li key={i} className="text-xs text-gray-700 flex items-start gap-2.5 leading-relaxed">
                  <span className="w-5 h-5 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center text-[10px] font-bold flex-shrink-0 mt-0.5">{i + 1}</span>
                  {r}
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}

      {/* Daily Performance Table */}
      {summary.dailyBreakdown.filter((d) => d.isWorking).length > 0 && (
        <div className="card overflow-hidden">
          <div className="px-4 py-3 border-b border-gray-200 bg-gray-50">
            <h3 className="text-xs font-semibold text-gray-600 uppercase tracking-wide">Daily Performance</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-200">
                  <th className="px-4 py-2 text-left text-xs font-semibold text-gray-500 uppercase">Date</th>
                  <th className="px-4 py-2 text-left text-xs font-semibold text-gray-500 uppercase">Day</th>
                  <th className="px-4 py-2 text-right text-xs font-semibold text-gray-500 uppercase">Target</th>
                  <th className="px-4 py-2 text-right text-xs font-semibold text-gray-500 uppercase">Logged</th>
                  <th className="px-4 py-2 text-right text-xs font-semibold text-gray-500 uppercase">Balance</th>
                  <th className="px-4 py-2 text-right text-xs font-semibold text-gray-500 uppercase">Efficiency</th>
                  <th className="px-4 py-2 text-left text-xs font-semibold text-gray-500 uppercase w-32">Progress</th>
                </tr>
              </thead>
              <tbody>
                {summary.dailyBreakdown.filter((d) => d.isWorking).map((d, i) => {
                  const dt = new Date(d.date.slice(0, 10) + "T12:00:00");
                  const bal = d.balanceMinutes;
                  const eff = d.targetMinutes && d.targetMinutes > 0 ? ((d.loggedMinutes || 0) / d.targetMinutes) * 100 : 0;
                  const barColor = eff >= 100 ? "bg-green-500" : eff >= 80 ? "bg-blue-400" : eff >= 50 ? "bg-amber-400" : "bg-red-300";
                  return (
                    <tr key={i} className="border-b border-gray-100 hover:bg-gray-50">
                      <td className="px-4 py-2 text-gray-800">{dt.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</td>
                      <td className="px-4 py-2 text-gray-500">{dt.toLocaleDateString("en-IN", { weekday: "short" })}</td>
                      <td className="px-4 py-2 text-right text-gray-600">{d.targetMinutes !== null ? fmtMin(d.targetMinutes) : "—"}</td>
                      <td className="px-4 py-2 text-right font-medium text-gray-800">{d.loggedMinutes !== null ? fmtMin(d.loggedMinutes) : "—"}</td>
                      <td className="px-4 py-2 text-right">{bal !== null ? <span className={`text-xs font-medium ${bal >= 0 ? "text-green-600" : "text-red-500"}`}>{bal >= 0 ? "+" : ""}{fmtMin(bal)}</span> : "—"}</td>
                      <td className="px-4 py-2 text-right"><span className={`text-xs font-semibold ${eff >= 100 ? "text-green-600" : eff >= 80 ? "text-blue-600" : eff >= 50 ? "text-amber-600" : "text-red-500"}`}>{eff.toFixed(0)}%</span></td>
                      <td className="px-4 py-2">
                        <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                          <div className={`h-full rounded-full ${barColor}`} style={{ width: `${Math.min(eff, 100)}%` }} />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Team Performance Panels ─────────────────────────────────────────────────

function TeamPerformancePanels({ summaries, month }: { summaries: MonthSummary[]; month: string }) {
  const { insights: raw, loading: aiLoading, error: aiError } = useAIInsights(month, { mode: "team" });
  const insights = raw as TeamAIInsights | null;

  const totalTarget = summaries.reduce((s, u) => s + u.totalTargetMinutes, 0);
  const totalLogged = summaries.reduce((s, u) => s + u.totalLoggedMinutes, 0);
  const teamPct = totalTarget > 0 ? (totalLogged / totalTarget) * 100 : 0;

  // Aggregate activity/account/publisher across all members
  const aggActivity: Record<string, number> = {};
  const aggAccount: Record<string, number> = {};
  const aggPublisher: Record<string, number> = {};
  for (const u of summaries) {
    for (const a of u.topActivities) aggActivity[a.activity] = (aggActivity[a.activity] || 0) + a.minutes;
    for (const a of u.topAccounts || []) aggAccount[a.accountName] = (aggAccount[a.accountName] || 0) + a.minutes;
    for (const p of u.topPublishers || []) aggPublisher[p.publisher] = (aggPublisher[p.publisher] || 0) + p.minutes;
  }
  const sortDesc = <T extends Record<string, number>>(m: T) =>
    Object.entries(m).sort((a, b) => b[1] - a[1]) as [string, number][];

  const teamActivities = sortDesc(aggActivity).slice(0, 8).map(([activity, minutes]) => ({ activity, minutes }));
  const teamAccounts = sortDesc(aggAccount).slice(0, 6).map(([accountName, minutes]) => ({ accountName, minutes }));
  const teamPublishers = sortDesc(aggPublisher).slice(0, 8).map(([publisher, minutes]) => ({ publisher, minutes }));

  const AIBanner = () => (
    <>
      {aiLoading && (
        <div className="card p-4 flex items-center gap-3 border-l-4 border-indigo-200">
          <svg className="w-4 h-4 animate-spin text-indigo-400 flex-shrink-0" fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
          </svg>
          <span className="text-sm text-gray-500">Generating AI team insights…</span>
        </div>
      )}
      {aiError && (
        <div className="card p-4 text-sm text-amber-700 bg-amber-50 border border-amber-200">
          {aiError.includes("GEMINI_API_KEY") ? "Add GEMINI_API_KEY to environment to enable AI insights." : `AI insights unavailable: ${aiError}`}
        </div>
      )}
      {insights && (
        <div className="card p-4 border-l-4 border-indigo-500 bg-indigo-50 flex items-start gap-3">
          <span className="text-lg flex-shrink-0">🤖</span>
          <div>
            <p className="text-[10px] font-bold text-indigo-600 uppercase tracking-wide mb-1">AI Team Analysis · {new Date(month + "-01T12:00:00").toLocaleDateString("en-IN", { month: "long", year: "numeric" })}</p>
            <p className="text-sm font-medium text-gray-800 leading-snug">{insights.headline}</p>
          </div>
        </div>
      )}
    </>
  );

  return (
    <div className="space-y-4">
      <AIBanner />

      {/* Section 1: Team Efficiency + Member Rings */}
      <div className="card overflow-hidden">
        <div className="px-4 py-3 border-b border-gray-200 bg-gray-50">
          <h3 className="text-xs font-semibold text-gray-600 uppercase tracking-wide">Team Efficiency & Member Overview</h3>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-gray-100">
          {/* Left: rings */}
          <div className="p-4">
            <div className="flex flex-wrap gap-4 justify-center">
              <div className="text-center">
                <EfficiencyRing pct={teamPct} size={110} />
                <p className="text-xs text-gray-500 mt-1 font-semibold">Overall Team</p>
              </div>
              {summaries.map((u) => {
                const pct = u.totalTargetMinutes > 0 ? (u.totalLoggedMinutes / u.totalTargetMinutes) * 100 : 0;
                return (
                  <div key={u.user.id} className="text-center">
                    <EfficiencyRing pct={pct} size={88} />
                    <p className="text-xs text-gray-500 mt-1">{u.user.name.split(" ")[0]}</p>
                  </div>
                );
              })}
            </div>
          </div>
          {/* Right: AI team insight + member flags */}
          <div className="p-4 space-y-4">
            <div>
              <p className="text-xs font-semibold text-gray-500 uppercase mb-2">Team Analysis</p>
              {aiLoading ? <InsightSkeleton /> : insights
                ? <p className="text-sm text-gray-700 leading-relaxed">{insights.team_insight}</p>
                : null}
            </div>
            {insights && insights.member_insights && insights.member_insights.length > 0 && (
              <div>
                <p className="text-xs font-semibold text-gray-500 uppercase mb-2">Member Insights</p>
                <div className="space-y-2.5">
                  {insights.member_insights.map((m) => (
                    <div key={m.name} className="pb-2.5 border-b border-gray-50 last:border-0">
                      <div className="flex items-center gap-1.5 flex-wrap mb-1">
                        <span className="text-xs font-semibold text-gray-800">{m.name}</span>
                        <span className="text-[10px] text-gray-500">{m.efficiency_pct.toFixed(0)}%</span>
                        <MemberFlagBadge value={m.flag} />
                      </div>
                      <p className="text-xs text-gray-600 leading-relaxed">{m.insight}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Section 2: Activity Breakdown */}
      {teamActivities.length > 0 && (
        <div className="card overflow-hidden">
          <div className="px-4 py-3 border-b border-gray-200 bg-gray-50 flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-blue-400 flex-shrink-0" />
            <h3 className="text-xs font-semibold text-gray-600 uppercase tracking-wide">Team Activity Breakdown & Insights</h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-gray-100">
            <div className="p-4 space-y-2.5">
              {teamActivities.map((a) => <HBar key={a.activity} label={a.activity} minutes={a.minutes} total={totalLogged} color="#60a5fa" />)}
            </div>
            <div className="p-4 space-y-3 max-h-80 overflow-y-auto">
              {aiLoading ? <InsightSkeleton /> : insights && insights.activity_insights?.length > 0 ? (
                insights.activity_insights.map((ai) => (
                  <div key={ai.name} className="pb-3 border-b border-gray-50 last:border-0">
                    <div className="flex items-center gap-1.5 flex-wrap mb-1">
                      <span className="text-xs font-semibold text-gray-800">{ai.name}</span>
                      <RevAlignBadge value={ai.revenue_alignment} />
                      <ActFlagBadge value={ai.flag} />
                    </div>
                    <p className="text-xs text-gray-600 leading-relaxed">{ai.insight}</p>
                  </div>
                ))
              ) : !aiLoading ? <p className="text-xs text-gray-400">No insights available</p> : null}
            </div>
          </div>
        </div>
      )}

      {/* Section 3: Account / Client Breakdown */}
      {teamAccounts.length > 0 && (
        <div className="card overflow-hidden">
          <div className="px-4 py-3 border-b border-gray-200 bg-gray-50 flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-green-400 flex-shrink-0" />
            <h3 className="text-xs font-semibold text-gray-600 uppercase tracking-wide">Team Account / Client Coverage & Insights</h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-gray-100">
            <div className="p-4 space-y-2.5">
              {teamAccounts.map((a) => <HBar key={a.accountName} label={a.accountName} minutes={a.minutes} total={totalLogged} color="#34d399" />)}
            </div>
            <div className="p-4 space-y-3 max-h-72 overflow-y-auto">
              {aiLoading ? <InsightSkeleton /> : insights && insights.account_insights?.length > 0 ? (
                insights.account_insights.map((ai) => (
                  <div key={ai.name} className="pb-3 border-b border-gray-50 last:border-0">
                    <div className="flex items-center gap-1.5 flex-wrap mb-1">
                      <span className="text-xs font-semibold text-gray-800">{ai.name}</span>
                      <TierBadge value={ai.tier} />
                    </div>
                    <p className="text-xs text-gray-600 leading-relaxed">{ai.insight}</p>
                  </div>
                ))
              ) : !aiLoading ? <p className="text-xs text-gray-400">No insights available</p> : null}
            </div>
          </div>
        </div>
      )}

      {/* Section 4: Publisher Breakdown */}
      {teamPublishers.length > 0 && (
        <div className="card overflow-hidden">
          <div className="px-4 py-3 border-b border-gray-200 bg-gray-50 flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-purple-400 flex-shrink-0" />
            <h3 className="text-xs font-semibold text-gray-600 uppercase tracking-wide">Team Publisher Coverage & Insights</h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-gray-100">
            <div className="p-4 space-y-2.5">
              {teamPublishers.map((p) => <HBar key={p.publisher} label={p.publisher} minutes={p.minutes} total={totalLogged} color="#a78bfa" />)}
            </div>
            <div className="p-4 space-y-3 max-h-80 overflow-y-auto">
              {aiLoading ? <InsightSkeleton /> : insights && insights.publisher_insights?.length > 0 ? (
                insights.publisher_insights.map((pi) => (
                  <div key={pi.name} className="pb-3 border-b border-gray-50 last:border-0">
                    <div className="flex items-center gap-1.5 flex-wrap mb-1">
                      <span className="text-xs font-semibold text-gray-800">{pi.name}</span>
                      <PubFlagBadge value={pi.flag} />
                    </div>
                    <p className="text-xs text-gray-600 leading-relaxed">{pi.insight}</p>
                  </div>
                ))
              ) : !aiLoading ? <p className="text-xs text-gray-400">No insights available</p> : null}
            </div>
          </div>
        </div>
      )}

      {/* Section 5: Revenue Potential + Recommendations */}
      {insights && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="card p-4">
            <div className="flex items-center gap-2 mb-3">
              <span className="text-base">💰</span>
              <p className="text-xs font-bold text-gray-700 uppercase tracking-wide">Revenue Potential</p>
            </div>
            <p className="text-sm text-gray-700 leading-relaxed">{insights.revenue_potential}</p>
            {insights.key_concerns.length > 0 && (
              <div className="mt-3 pt-3 border-t border-gray-100">
                <p className="text-[10px] font-bold text-amber-700 uppercase tracking-wide mb-2">Key Concerns</p>
                <ul className="space-y-1.5">
                  {insights.key_concerns.map((c, i) => (
                    <li key={i} className="text-xs text-amber-800 flex items-start gap-1.5">
                      <span className="flex-shrink-0 mt-0.5">⚠</span>{c}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
          <div className="card p-4">
            <div className="flex items-center gap-2 mb-3">
              <span className="text-base">🎯</span>
              <p className="text-xs font-bold text-gray-700 uppercase tracking-wide">Recommendations</p>
            </div>
            <ol className="space-y-2.5">
              {insights.recommendations.map((r, i) => (
                <li key={i} className="text-xs text-gray-700 flex items-start gap-2.5 leading-relaxed">
                  <span className="w-5 h-5 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center text-[10px] font-bold flex-shrink-0 mt-0.5">{i + 1}</span>
                  {r}
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}

      {/* Performance by Member Table */}
      <div className="card overflow-hidden">
        <div className="px-4 py-3 border-b border-gray-200 bg-gray-50">
          <h3 className="text-xs font-semibold text-gray-600 uppercase tracking-wide">Performance by Member</h3>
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
                <th className="px-4 py-2.5 text-right text-xs font-semibold text-gray-500 uppercase">Efficiency</th>
                <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase w-40">Progress</th>
              </tr>
            </thead>
            <tbody>
              {summaries.sort((a, b) => b.totalLoggedMinutes - a.totalLoggedMinutes).map((u) => {
                const pct = u.totalTargetMinutes > 0 ? Math.min(200, (u.totalLoggedMinutes / u.totalTargetMinutes) * 100) : 0;
                const bal = u.balanceMinutes;
                const barColor = pct >= 100 ? "bg-green-500" : pct >= 80 ? "bg-blue-500" : pct >= 60 ? "bg-amber-400" : "bg-red-400";
                return (
                  <tr key={u.user.id} className="border-b border-gray-100 hover:bg-gray-50">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <div className="w-7 h-7 bg-blue-600 text-white rounded-full flex items-center justify-center text-xs font-bold">{u.user.name[0]?.toUpperCase()}</div>
                        <p className="font-medium text-gray-800">{u.user.name}</p>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right text-gray-700">{u.workingDayCount}</td>
                    <td className="px-4 py-3 text-right text-gray-700">{fmtMin(u.totalTargetMinutes)}</td>
                    <td className="px-4 py-3 text-right font-medium text-gray-800">{fmtMin(u.totalLoggedMinutes)}</td>
                    <td className="px-4 py-3 text-right"><span className={`text-xs font-semibold ${bal >= 0 ? "text-green-600" : "text-red-500"}`}>{bal >= 0 ? "+" : ""}{fmtMin(bal)}</span></td>
                    <td className="px-4 py-3 text-right font-semibold" style={{ color: pct >= 100 ? "#16a34a" : pct >= 80 ? "#2563eb" : pct >= 60 ? "#d97706" : "#dc2626" }}>{pct.toFixed(0)}%</td>
                    <td className="px-4 py-3">
                      <div className="flex-1 h-2 bg-gray-100 rounded-full overflow-hidden">
                        <div className={`h-full rounded-full ${barColor}`} style={{ width: `${Math.min(pct, 100)}%` }} />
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

// ─── Tab 3: Dashboard ─────────────────────────────────────────────────────────

function DashboardView({ users, perfView, setPerfView }: { users: UserRef[]; perfView: "summary" | "performance"; setPerfView: (v: "summary" | "performance") => void }) {
  const { data: session } = useSession();
  const [viewMode, setViewMode] = useState<"single" | "team">("team");
  const [selectedUser, setSelectedUser] = useState(session?.user?.id || "");
  const [selectedMonth, setSelectedMonth] = useState(currentMonthStr());
  const [data, setData] = useState<MonthSummary | MonthSummary[] | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (session?.user?.id && !selectedUser) setSelectedUser(session.user.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user?.id]);

  const load = useCallback(async () => {
    setLoading(true);
    setData(null);
    try {
      if (viewMode === "team") {
        const res = await fetch(`/api/timesheets/summary?month=${selectedMonth}&mode=team`);
        if (res.ok) setData(await res.json());
      } else {
        const res = await fetch(`/api/timesheets/summary?userId=${selectedUser}&month=${selectedMonth}&mode=single`);
        if (res.ok) setData(await res.json());
      }
    } finally {
      setLoading(false);
    }
  }, [viewMode, selectedUser, selectedMonth]);

  useEffect(() => { load(); }, [load]);

  const label = monthLabelStr(selectedMonth);
  const statusColor: Record<string, string> = {
    Working: "bg-green-100 text-green-700", Leave: "bg-amber-100 text-amber-700",
    Holiday: "bg-purple-100 text-purple-700", Weekend: "bg-gray-100 text-gray-500",
  };

  return (
    <div className="space-y-4">
      {/* Controls */}
      <div className="card p-4">
        <div className="flex flex-wrap gap-4 items-end justify-between">
          <div className="flex flex-wrap gap-4 items-end">
            <div>
              <label className="label">View</label>
              <div className="flex border border-gray-300 rounded-md overflow-hidden">
                {(["single", "team"] as const).map((m) => (
                  <button key={m} type="button" onClick={() => { setViewMode(m); setData(null); }}
                    className={`px-4 py-2 text-sm font-medium transition-colors ${viewMode === m ? "bg-blue-600 text-white" : "bg-white text-gray-600 hover:bg-gray-50"}`}>
                    {m === "single" ? "Individual" : "Full Team"}
                  </button>
                ))}
              </div>
            </div>
            {viewMode === "single" && (
              <div className="min-w-[200px]">
                <label className="label">Member</label>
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
          {/* Summary / Performance toggle */}
          <div className="flex border border-gray-300 rounded-md overflow-hidden">
            {(["summary", "performance"] as const).map((v) => (
              <button key={v} type="button" onClick={() => setPerfView(v)}
                className={`px-3 py-2 text-sm font-medium transition-colors flex items-center gap-1.5 ${perfView === v ? "bg-indigo-600 text-white" : "bg-white text-gray-600 hover:bg-gray-50"}`}>
                {v === "summary" ? (
                  <><svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 10h16M4 14h16M4 18h16"/></svg>Summary</>
                ) : (
                  <><svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 8v8m-4-5v5m-4-2v2M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>Performance</>
                )}
              </button>
            ))}
          </div>
        </div>
      </div>

      {loading ? <div className="text-center text-gray-400 py-10 text-sm">Loading…</div>
      : !data ? null
      : viewMode === "team" ? (
        // ── Team ──
        (() => {
          const summaries = data as MonthSummary[];
          const totalTarget = summaries.reduce((s, u) => s + u.totalTargetMinutes, 0);
          const totalLogged = summaries.reduce((s, u) => s + u.totalLoggedMinutes, 0);
          const teamPct = totalTarget > 0 ? (totalLogged / totalTarget) * 100 : 0;
          return (
            <div className="space-y-4">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {[
                  { label: "Members", value: String(summaries.length), color: "border-blue-400 text-blue-700" },
                  { label: "Total Target", value: fmtMin(totalTarget), color: "border-gray-300 text-gray-700" },
                  { label: "Total Logged", value: fmtMin(totalLogged), color: "border-green-400 text-green-700" },
                  { label: totalLogged >= totalTarget ? "Hours Over" : "Hours Short", value: fmtMin(Math.abs(totalLogged - totalTarget)), color: totalLogged >= totalTarget ? "border-emerald-400 text-emerald-700" : "border-red-400 text-red-600" },
                ].map((s) => (
                  <div key={s.label} className={`card p-4 border-l-4 ${s.color}`}>
                    <p className="text-xl font-bold">{s.value}</p>
                    <p className="text-xs text-gray-500 mt-0.5">{s.label} · {label}</p>
                  </div>
                ))}
              </div>

              {perfView === "performance" ? (
                <TeamPerformancePanels summaries={summaries} month={selectedMonth} />
              ) : (
                /* Team summary table */
                <div className="card overflow-hidden">
                  <div className="px-4 py-3 border-b border-gray-200"><h3 className="text-sm font-semibold text-gray-700">Team — {label}</h3></div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="bg-gray-50 border-b border-gray-200">
                          <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase">Member</th>
                          <th className="px-4 py-2.5 text-right text-xs font-semibold text-gray-500 uppercase">Days</th>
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
                                  <div className="w-7 h-7 bg-blue-600 text-white rounded-full flex items-center justify-center text-xs font-bold">{u.user.name[0]?.toUpperCase()}</div>
                                  <div><p className="font-medium text-gray-800">{u.user.name}</p><p className="text-xs text-gray-400">{u.user.email}</p></div>
                                </div>
                              </td>
                              <td className="px-4 py-3 text-right text-gray-700">{u.workingDayCount}</td>
                              <td className="px-4 py-3 text-right text-gray-700">{fmtMin(u.totalTargetMinutes)}</td>
                              <td className="px-4 py-3 text-right font-medium text-gray-800">{fmtMin(u.totalLoggedMinutes)}</td>
                              <td className="px-4 py-3 text-right"><span className={`text-xs font-semibold ${bal >= 0 ? "text-green-600" : "text-red-500"}`}>{bal >= 0 ? "+" : ""}{fmtMin(bal)}</span></td>
                              <td className="px-4 py-3">
                                <div className="flex items-center gap-2">
                                  <div className="flex-1 h-2 bg-gray-100 rounded-full"><div className={`h-full rounded-full ${pct >= 100 ? "bg-green-500" : "bg-blue-400"}`} style={{ width: `${pct}%` }} /></div>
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
              )}
            </div>
          );
        })()
      ) : (
        // ── Single user ──
        (() => {
          const summary = data as MonthSummary;
          return (
            <div className="space-y-4">
              {/* User + stats strip */}
              <div className="card p-4 flex items-center gap-3">
                <div className="w-10 h-10 bg-blue-600 text-white rounded-full flex items-center justify-center text-sm font-bold">{summary.user.name[0]?.toUpperCase()}</div>
                <div><p className="font-semibold text-gray-800">{summary.user.name}</p><p className="text-xs text-gray-400">{summary.user.email} · {label}</p></div>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {[
                  { label: "Working Days", value: String(summary.workingDayCount), color: "border-blue-400 text-blue-700" },
                  { label: "Target Hours", value: fmtMin(summary.totalTargetMinutes), color: "border-gray-300 text-gray-700" },
                  { label: "Hours Logged", value: fmtMin(summary.totalLoggedMinutes), color: "border-green-400 text-green-700" },
                  { label: summary.balanceMinutes >= 0 ? "Hours Over" : "Hours Short", value: fmtMin(Math.abs(summary.balanceMinutes)), color: summary.balanceMinutes >= 0 ? "border-emerald-400 text-emerald-700" : "border-red-400 text-red-600" },
                ].map((s) => (
                  <div key={s.label} className={`card p-4 border-l-4 ${s.color}`}>
                    <p className="text-xl font-bold">{s.value}</p>
                    <p className="text-xs text-gray-500 mt-0.5">{s.label}</p>
                  </div>
                ))}
              </div>

              {perfView === "performance" ? (
                <PerformancePanels summary={summary} userId={selectedUser} month={selectedMonth} />
              ) : (
                /* ── Summary view ── */
                <div className="space-y-4">
                  {summary.dailyBreakdown.length > 0 && (
                    <div className="card overflow-hidden">
                      <div className="px-4 py-3 border-b border-gray-200"><h3 className="text-sm font-semibold text-gray-700">Daily Breakdown — {label}</h3></div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="bg-gray-50 border-b border-gray-200">
                              <th className="px-4 py-2 text-left text-xs font-semibold text-gray-500 uppercase">Date</th>
                              <th className="px-4 py-2 text-left text-xs font-semibold text-gray-500 uppercase">Day</th>
                              <th className="px-4 py-2 text-left text-xs font-semibold text-gray-500 uppercase">Status</th>
                              <th className="px-4 py-2 text-right text-xs font-semibold text-gray-500 uppercase">Target</th>
                              <th className="px-4 py-2 text-right text-xs font-semibold text-gray-500 uppercase">Logged</th>
                              <th className="px-4 py-2 text-right text-xs font-semibold text-gray-500 uppercase">Balance</th>
                            </tr>
                          </thead>
                          <tbody>
                            {summary.dailyBreakdown.map((d, i) => {
                              const dt = new Date(d.date.slice(0, 10) + "T12:00:00");
                              const bal = d.balanceMinutes;
                              return (
                                <tr key={i} className="border-b border-gray-100 hover:bg-gray-50">
                                  <td className="px-4 py-2 text-gray-800">{dt.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</td>
                                  <td className="px-4 py-2 text-gray-500">{dt.toLocaleDateString("en-IN", { weekday: "short" })}</td>
                                  <td className="px-4 py-2"><span className={`badge ${statusColor[d.status] || "badge-gray"}`}>{d.status}</span></td>
                                  <td className="px-4 py-2 text-right text-gray-600">{d.targetMinutes !== null ? fmtMin(d.targetMinutes) : "—"}</td>
                                  <td className="px-4 py-2 text-right font-medium text-gray-800">{d.loggedMinutes !== null ? fmtMin(d.loggedMinutes) : "—"}</td>
                                  <td className="px-4 py-2 text-right">{bal !== null ? <span className={`text-xs font-medium ${bal >= 0 ? "text-green-600" : "text-red-500"}`}>{bal >= 0 ? "+" : ""}{fmtMin(bal)}</span> : "—"}</td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                  {summary.topActivities.length > 0 && (
                    <div className="card p-4">
                      <h3 className="text-sm font-semibold text-gray-700 mb-3">Time by Activity</h3>
                      <div className="space-y-2">
                        {summary.topActivities.slice(0, 8).map((a) => (
                          <HBar key={a.activity} label={a.activity} minutes={a.minutes} total={summary.totalLoggedMinutes} color="#60a5fa" />
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })()
      )}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function TimesheetsPage() {
  const [activeTab, setActiveTab] = useState<"daily" | "monthly" | "dashboard">("daily");
  const [users, setUsers] = useState<UserRef[]>([]);
  const [dropdowns, setDropdowns] = useState<DropdownMap>({ status: [], accountName: [], activity: [], publisher: [] });
  const [dashPerfView, setDashPerfView] = useState<"summary" | "performance">("summary");

  async function loadDropdowns() {
    const res = await fetch("/api/timesheets/dropdowns");
    if (res.ok) setDropdowns(await res.json());
  }

  async function addNewOption(type: string, value: string) {
    await fetch("/api/timesheets/dropdowns", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type, value }) });
    await loadDropdowns();
  }

  async function loadUsers() {
    const res = await fetch("/api/users");
    if (res.ok) setUsers(await res.json());
  }

  useEffect(() => { loadUsers(); loadDropdowns(); }, []);

  const tabs = [
    { id: "daily" as const, label: "Daily Entry", icon: <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg> },
    { id: "monthly" as const, label: "Monthly", icon: <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg> },
    { id: "dashboard" as const, label: "Dashboard", icon: <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"/></svg> },
  ];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-gray-900">Timesheets</h1>
        <p className="text-sm text-gray-500 mt-0.5">Track daily work · 7 hours 30 minutes target per working day</p>
      </div>

      <div className="flex gap-1 border-b border-gray-200">
        {tabs.map((tab) => (
          <button key={tab.id} onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 -mb-px transition-colors ${activeTab === tab.id ? "border-blue-600 text-blue-700" : "border-transparent text-gray-500 hover:text-gray-700"}`}>
            {tab.icon}{tab.label}
          </button>
        ))}
      </div>

      {activeTab === "daily" && <DailyEntryView users={users} dropdowns={dropdowns} onAddNew={addNewOption} onUsersReload={loadUsers} />}
      {activeTab === "monthly" && <MonthlyView users={users} dropdowns={dropdowns} onAddNew={addNewOption} onUsersReload={loadUsers} />}
      {activeTab === "dashboard" && <DashboardView users={users} perfView={dashPerfView} setPerfView={setDashPerfView} />}
    </div>
  );
}
