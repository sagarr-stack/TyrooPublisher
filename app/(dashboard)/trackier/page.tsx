"use client";

import React, { useEffect, useState, useCallback } from "react";
import { exportToExcel, exportToExcelMultiSheet } from "@/lib/export";

// ── Types ──────────────────────────────────────────────────────────────────

type Tab = "campaigns" | "publishers" | "stats";

interface Meta {
  hasData: boolean;
  statCount: number;
  campCount: number;
  pubCount: number;
  syncedAt: string | null;
  dateStart: string | null;
  dateEnd: string | null;
}

interface StatRow {
  id: string; name: string;
  clicks: number; conversions: number; revenue: number; payout: number;
}

interface DetailState { open: boolean; loading: boolean; rows: StatRow[]; error?: string; }

interface LocalCampaign  { id: string; title: string; status: string; data: Record<string, unknown>; }
interface LocalPublisher { id: string; name: string; company: string; status: string; data: Record<string, unknown>; }

// ── Helpers ────────────────────────────────────────────────────────────────

function flattenRow(row: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(row)) {
    if (v === null || v === undefined || Array.isArray(v)) continue;
    if (typeof v === "object") {
      for (const [k2, v2] of Object.entries(v as Record<string, unknown>)) {
        if (v2 !== null && v2 !== undefined && typeof v2 !== "object" && !Array.isArray(v2))
          out[`${k}.${k2}`] = String(v2);
      }
    } else { out[k] = String(v); }
  }
  return out;
}

function getColumns(rows: Record<string, string>[], priority: string[] = []): string[] {
  const seen = new Set<string>(); const cols: string[] = [];
  for (const r of rows.slice(0, 20))
    for (const k of Object.keys(r)) if (!seen.has(k)) { seen.add(k); cols.push(k); }
  if (!priority.length) return cols;
  const rest = cols.filter(c => !priority.includes(c));
  return [...priority.filter(c => seen.has(c)), ...rest];
}

const FRIENDLY: Record<string, string> = {
  id:"ID", _id:"ID", company:"Company", company_name:"Company Name", companyName:"Company Name",
  affiliate_company:"Company", affiliateCompany:"Company", name:"Name", full_name:"Full Name",
  fullName:"Full Name", username:"Username", email:"Email", email_id:"Email", emailId:"Email",
  phone:"Phone", phone_number:"Phone", phoneNumber:"Phone", mobile:"Mobile", title:"Title",
  campaign:"Campaign", campaign_name:"Campaign Name", campaignName:"Campaign Name", status:"Status",
  country:"Country", currency:"Currency", website:"Website", url:"URL", manager:"Manager",
  account_manager:"Account Manager", accountManager:"Account Manager", category:"Category",
  vertical:"Vertical", payout:"Payout", commission:"Commission", rate:"Rate", type:"Type",
  tracking_url:"Tracking URL", trackingUrl:"Tracking URL", preview_url:"Preview URL",
  previewUrl:"Preview URL", smart_link:"Smart Link", smartLink:"Smart Link",
  landing_url:"Landing URL", landingUrl:"Landing URL",
  created_at:"Created", createdAt:"Created", updated_at:"Updated", updatedAt:"Updated",
  description:"Description",
};

function friendlyLabel(col: string): string {
  if (FRIENDLY[col]) return FRIENDLY[col];
  return col.replace(/([a-z])([A-Z])/g,"$1 $2").replace(/_/g," ").replace(/\b\w/g,c=>c.toUpperCase());
}

function isUrlCol(col: string, val: string) {
  const c = col.toLowerCase();
  return (c.includes("url") || c.includes("link")) && val.startsWith("http");
}

const PUB_PRIORITY  = ["id","_id","company","company_name","companyName","affiliate_company","affiliateCompany","name","full_name","username","email","email_id","phone","phone_number","mobile","status","country","website"];
const CAMP_PRIORITY = ["id","_id","title","name","campaign","campaign_name","email","phone","status","country","category","payout","tracking_url","trackingUrl","preview_url","smart_link"];

function num(v: unknown) { const n = Number(v); return isNaN(n) ? 0 : n; }
function fmt(n: number) { return n>=1_000_000?(n/1_000_000).toFixed(2)+"M":n>=1_000?(n/1_000).toFixed(1)+"K":n.toLocaleString(); }
function fmtMoney(n: number) { return n===0?"₹0":"₹"+n.toLocaleString("en-IN",{maximumFractionDigits:0}); }
function todayStr() { return new Date().toISOString().slice(0,10); }
function monthStartStr() { const d=new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-01`; }

function StatusBadge({ s }: { s?: string }) {
  if (!s) return <span className="text-gray-300 text-xs">—</span>;
  const c = s.toLowerCase()==="active"?"bg-green-100 text-green-700":["inactive","paused"].includes(s.toLowerCase())?"bg-yellow-100 text-yellow-700":"bg-gray-100 text-gray-600";
  return <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${c}`}>{s}</span>;
}

function CopyCell({ val }: { val: string }) {
  const [copied, setCopied] = React.useState(false);
  return (
    <span className="flex items-center gap-1 min-w-0">
      <span className="truncate max-w-[160px] text-blue-600 text-xs" title={val}>{val}</span>
      <button onClick={e => { e.stopPropagation(); navigator.clipboard.writeText(val).then(()=>{ setCopied(true); setTimeout(()=>setCopied(false),1500); }); }}
        className={`flex-shrink-0 px-1.5 py-0.5 rounded text-[10px] font-medium border transition-colors ${copied?"bg-green-100 text-green-600 border-green-200":"bg-gray-100 text-gray-500 border-gray-200 hover:bg-blue-100 hover:text-blue-600 hover:border-blue-200"}`}>
        {copied?"✓":"Copy"}
      </button>
    </span>
  );
}

const DLIcon = () => (
  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"/>
  </svg>
);

// ── StatsTable ─────────────────────────────────────────────────────────────

function StatsTable({ rows, label, onRowClick, detail, subLabel, onSubExport }: {
  rows: StatRow[]; label: string; onRowClick: (id: string) => void;
  detail: Record<string, DetailState>; subLabel: string;
  onSubExport?: (parentName: string, subRows: StatRow[]) => void;
}) {
  const sorted = [...rows].sort((a, b) => b.clicks - a.clicks);
  const tC  = rows.reduce((s,r)=>s+r.clicks,0);
  const tCv = rows.reduce((s,r)=>s+r.conversions,0);
  const tR  = rows.reduce((s,r)=>s+r.revenue,0);
  const tP  = rows.reduce((s,r)=>s+r.payout,0);
  const gCvr= tC>0?((tCv/tC)*100).toFixed(1):"0.0";

  if (!sorted.length) return <div className="card text-center py-8 text-sm text-gray-400">No {label.toLowerCase()} data</div>;

  return (
    <div className="card overflow-x-auto">
      <table className="w-full text-xs border-collapse">
        <thead>
          <tr className="bg-gray-50 border-b border-gray-200">
            <th className="text-left px-4 py-2.5 text-gray-500 font-medium border-r border-gray-200">{label}</th>
            <th className="text-right px-4 py-2.5 text-gray-500 font-medium border-r border-gray-200 w-20">Clicks</th>
            <th className="text-right px-4 py-2.5 text-gray-500 font-medium border-r border-gray-200 w-24">Conversions</th>
            <th className="text-right px-4 py-2.5 text-gray-500 font-medium border-r border-gray-200 w-16">CVR</th>
            <th className="text-right px-4 py-2.5 text-gray-500 font-medium border-r border-gray-200 w-28">Revenue</th>
            <th className="text-right px-4 py-2.5 text-gray-500 font-medium w-28">Payout</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((r, i) => {
            const cvr = r.clicks>0?((r.conversions/r.clicks)*100).toFixed(1):"0.0";
            const det = detail[r.id];
            const isOpen = !!det?.open;
            return (
              <React.Fragment key={r.id || `row-${i}`}>
                <tr className={`border-b border-gray-100 cursor-pointer transition-colors ${isOpen?"bg-blue-50":i%2===0?"bg-white":"bg-gray-50/40"} hover:bg-blue-50/40`}
                  onClick={() => onRowClick(r.id)}>
                  <td className="px-4 py-2.5 border-r border-gray-100">
                    <span className="font-medium text-blue-700 flex items-center gap-1.5">
                      <span className={`inline-flex items-center justify-center w-4 h-4 rounded border text-xs font-bold flex-shrink-0 ${isOpen?"border-blue-400 bg-blue-100 text-blue-600":"border-gray-300 bg-white text-gray-500"}`}>
                        {isOpen?"−":"+"}
                      </span>
                      {r.name||<span className="text-gray-400 italic">Unnamed</span>}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-right text-gray-700 border-r border-gray-100">{fmt(r.clicks)}</td>
                  <td className="px-4 py-2.5 text-right text-gray-700 border-r border-gray-100">{fmt(r.conversions)}</td>
                  <td className="px-4 py-2.5 text-right text-gray-500 border-r border-gray-100">{cvr}%</td>
                  <td className="px-4 py-2.5 text-right text-green-700 font-medium border-r border-gray-100">{fmtMoney(r.revenue)}</td>
                  <td className="px-4 py-2.5 text-right text-orange-600">{fmtMoney(r.payout)}</td>
                </tr>
                {isOpen && (
                  <tr className="border-b border-blue-100 bg-blue-50/30">
                    <td colSpan={6} className="px-0 py-0">
                      {det.loading ? (
                        <div className="px-8 py-3 text-xs text-gray-400">Loading {subLabel} breakdown…</div>
                      ) : det.error ? (
                        <div className="px-8 py-3 text-xs text-red-500">{det.error}</div>
                      ) : det.rows.length === 0 ? (
                        <div className="px-8 py-3 text-xs text-gray-400">No {subLabel} data for this {label.toLowerCase()} in the synced period</div>
                      ) : (
                        <>
                          <div className="flex items-center justify-between px-6 py-2 border-b border-blue-100 bg-blue-50/60">
                            <span className="text-xs text-blue-700 font-medium">
                              {subLabel} breakdown for <strong>{r.name}</strong>
                              <span className="ml-2 text-blue-400 font-normal text-[11px]">— from local snapshot</span>
                            </span>
                            {onSubExport && (
                              <button onClick={e=>{e.stopPropagation();onSubExport(r.name,det.rows);}}
                                className="flex items-center gap-1 text-xs text-gray-500 hover:text-blue-600 px-2 py-1 rounded hover:bg-blue-100">
                                <DLIcon/> Export
                              </button>
                            )}
                          </div>
                          <table className="w-full text-xs border-collapse">
                            <thead>
                              <tr className="border-b border-blue-100">
                                <th className="text-left pl-10 pr-4 py-2 text-gray-400 font-medium border-r border-blue-100">{subLabel}</th>
                                <th className="text-right px-4 py-2 text-gray-400 font-medium border-r border-blue-100 w-20">Clicks</th>
                                <th className="text-right px-4 py-2 text-gray-400 font-medium border-r border-blue-100 w-24">Conversions</th>
                                <th className="text-right px-4 py-2 text-gray-400 font-medium border-r border-blue-100 w-16">CVR</th>
                                <th className="text-right px-4 py-2 text-gray-400 font-medium border-r border-blue-100 w-28">Revenue</th>
                                <th className="text-right px-4 py-2 text-gray-400 font-medium w-28">Payout</th>
                              </tr>
                            </thead>
                            <tbody>
                              {[...det.rows].sort((a,b)=>b.clicks-a.clicks).map((sub, si) => {
                                const scvr = sub.clicks>0?((sub.conversions/sub.clicks)*100).toFixed(1):"0.0";
                                return (
                                  <tr key={sub.id||si} className={`border-b border-blue-50 ${si%2===0?"bg-blue-50/20":"bg-white/60"}`}>
                                    <td className="pl-10 pr-4 py-2 font-medium text-gray-700 border-r border-blue-50">{sub.name||"—"}</td>
                                    <td className="px-4 py-2 text-right text-gray-600 border-r border-blue-50">{fmt(sub.clicks)}</td>
                                    <td className="px-4 py-2 text-right text-gray-600 border-r border-blue-50">{fmt(sub.conversions)}</td>
                                    <td className="px-4 py-2 text-right text-gray-400 border-r border-blue-50">{scvr}%</td>
                                    <td className="px-4 py-2 text-right text-green-700 font-medium border-r border-blue-50">{fmtMoney(sub.revenue)}</td>
                                    <td className="px-4 py-2 text-right text-orange-600">{fmtMoney(sub.payout)}</td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </>
                      )}
                    </td>
                  </tr>
                )}
              </React.Fragment>
            );
          })}
        </tbody>
        <tfoot>
          <tr className="bg-gray-50 border-t-2 border-gray-200 font-semibold">
            <td className="px-4 py-2.5 text-gray-700 border-r border-gray-200">Total</td>
            <td className="px-4 py-2.5 text-right text-gray-700 border-r border-gray-200">{fmt(tC)}</td>
            <td className="px-4 py-2.5 text-right text-gray-700 border-r border-gray-200">{fmt(tCv)}</td>
            <td className="px-4 py-2.5 text-right text-gray-500 border-r border-gray-200">{gCvr}%</td>
            <td className="px-4 py-2.5 text-right text-green-700 border-r border-gray-200">{fmtMoney(tR)}</td>
            <td className="px-4 py-2.5 text-right text-orange-600">{fmtMoney(tP)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

// ── Data table (campaigns / publishers list) ───────────────────────────────

function DataTable({ rows, priority, searchQ }: { rows: Record<string, string>[]; priority: string[]; searchQ: string }) {
  const filtered = searchQ
    ? rows.filter(r => Object.values(r).some(v => v.toLowerCase().includes(searchQ.toLowerCase())))
    : rows;
  const cols = getColumns(rows, priority);

  if (!rows.length) return <div className="card text-center py-14 text-sm text-gray-400">No local data — pull from Trackier first</div>;

  return (
    <div className="card overflow-x-auto">
      {filtered.length === 0
        ? <div className="text-center py-10 text-sm text-gray-400">No results for &quot;{searchQ}&quot;</div>
        : (
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-200">
                {cols.map(col => (
                  <th key={col} className="text-left px-3 py-2 border-r border-gray-200 whitespace-nowrap min-w-[80px]">
                    <span className="block text-gray-700 font-semibold text-xs">{friendlyLabel(col)}</span>
                    <span className="block text-gray-400 font-normal text-[10px]">{col}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map((row, i) => (
                <tr key={row.id||i} className={`border-b border-gray-100 ${i%2===0?"bg-white":"bg-gray-50/40"} hover:bg-blue-50/20`}>
                  {cols.map(col => (
                    <td key={col} className="px-3 py-2 border-r border-gray-100 whitespace-nowrap max-w-[220px]">
                      {col==="status" ? <StatusBadge s={row[col]}/>
                        : isUrlCol(col, row[col]||"") ? <CopyCell val={row[col]}/>
                        : <span className="truncate block max-w-[200px]">{row[col]||"—"}</span>}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )
      }
    </div>
  );
}

// ── Pull Panel ─────────────────────────────────────────────────────────────

function PullPanel({ onDone }: { onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [preset, setPreset] = useState("thisMonth");
  const [start, setStart] = useState(monthStartStr());
  const [end,   setEnd]   = useState(todayStr());
  const [syncing, setSyncing] = useState(false);
  const [result, setResult]   = useState<{ ok: boolean; msg: string } | null>(null);

  function applyPreset(val: string) {
    setPreset(val); if (val === "custom") return;
    const today = todayStr();
    const ago = (n: number) => new Date(Date.now()-n*86400000).toISOString().slice(0,10);
    const map: Record<string,[string,string]> = {
      today:[today,today], yesterday:[ago(1),ago(1)], last7:[ago(6),today], last30:[ago(29),today],
      thisMonth:[monthStartStr(),today],
      lastMonth:[(()=>{const d=new Date();d.setDate(1);d.setMonth(d.getMonth()-1);return d.toISOString().slice(0,10)})(),
                 (()=>{const d=new Date();d.setDate(0);return d.toISOString().slice(0,10)})()],
      last3Months:[ago(89),today], last6Months:[ago(179),today], lastYear:[ago(364),today],
    };
    const [s,e] = map[val]??[today,today]; setStart(s); setEnd(e);
  }

  async function runSync() {
    setSyncing(true); setResult(null);
    try {
      const res = await fetch("/api/trackier-stats/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ start, end }),
      });
      const d = await res.json();
      if (res.ok && d.ok) {
        setResult({ ok: true, msg: `Synced ${d.campaigns} campaigns, ${d.publishers} publishers, ${d.statRows} stat rows (${d.dateStart} → ${d.dateEnd})` });
        onDone();
      } else {
        setResult({ ok: false, msg: d.error || "Sync failed" });
      }
    } catch (e) {
      setResult({ ok: false, msg: `Error: ${e instanceof Error ? e.message : "?"}` });
    }
    setSyncing(false);
  }

  return (
    <div className="relative">
      <button
        onClick={() => { setOpen(o => !o); setResult(null); }}
        className="btn-primary btn-sm flex items-center gap-1.5"
      >
        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12"/>
        </svg>
        Pull Trackier Data
      </button>

      {open && (
        <div className="absolute right-0 top-10 z-30 bg-white border border-gray-200 rounded-xl shadow-xl w-96 p-5">
          <div className="flex items-center justify-between mb-4">
            <p className="text-sm font-semibold text-gray-800">Pull data from Trackier</p>
            <button onClick={() => setOpen(false)} className="text-gray-400 hover:text-gray-600 text-lg leading-none">×</button>
          </div>

          <p className="text-xs text-gray-500 mb-3">
            Pulls campaigns, publishers, and per-publisher-per-campaign stats for the selected period.
            Overwrites any previously stored snapshot.
          </p>

          <div className="space-y-3">
            <div>
              <label className="label">Period</label>
              <select className="select text-sm" value={preset} onChange={e => applyPreset(e.target.value)}>
                <option value="today">Today</option>
                <option value="yesterday">Yesterday</option>
                <option value="last7">Last 7 days</option>
                <option value="last30">Last 30 days</option>
                <option value="thisMonth">This month</option>
                <option value="lastMonth">Last month</option>
                <option value="last3Months">Last 3 months</option>
                <option value="last6Months">Last 6 months</option>
                <option value="lastYear">Last year</option>
                <option value="custom">Custom…</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="label">From</label>
                <input type="date" className="input text-sm" value={start}
                  onChange={e => { setStart(e.target.value); setPreset("custom"); }} />
              </div>
              <div>
                <label className="label">To</label>
                <input type="date" className="input text-sm" value={end}
                  onChange={e => { setEnd(e.target.value); setPreset("custom"); }} />
              </div>
            </div>
          </div>

          {result && (
            <div className={`mt-3 text-xs p-3 rounded-lg ${result.ok?"bg-green-50 text-green-700 border border-green-200":"bg-red-50 text-red-600 border border-red-200"}`}>
              {result.ok ? "✓ " : "✗ "}{result.msg}
            </div>
          )}

          <div className="flex gap-2 mt-4">
            <button onClick={() => setOpen(false)} className="btn-secondary flex-1">Cancel</button>
            <button onClick={runSync} disabled={syncing} className="btn-primary flex-1">
              {syncing ? (
                <span className="flex items-center justify-center gap-2">
                  <svg className="w-3.5 h-3.5 animate-spin" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"/>
                  </svg>
                  Pulling…
                </span>
              ) : "Pull & Sync"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Page ───────────────────────────────────────────────────────────────────

export default function TrackierPage() {
  const [meta, setMeta]   = useState<Meta | null>(null);
  const [metaLoading, setMetaLoading] = useState(true);

  const [tab, setTab]     = useState<Tab>("campaigns");
  const [search, setSearch] = useState("");

  // Local data
  const [campaigns,  setCampaigns]  = useState<LocalCampaign[]>([]);
  const [publishers, setPublishers] = useState<LocalPublisher[]>([]);
  const [pubStats,   setPubStats]   = useState<StatRow[]>([]);
  const [campStats,  setCampStats]  = useState<StatRow[]>([]);
  const [statsDateStart, setStatsDateStart] = useState<string | null>(null);
  const [statsDateEnd,   setStatsDateEnd]   = useState<string | null>(null);

  const [dataLoading, setDataLoading] = useState(false);

  // Tree expand
  const [campDetail, setCampDetail] = useState<Record<string, DetailState>>({});
  const [pubDetail,  setPubDetail]  = useState<Record<string, DetailState>>({});

  // ── Load meta on mount (no Trackier calls) ─────────────────────────────

  const loadMeta = useCallback(async () => {
    setMetaLoading(true);
    const res = await fetch("/api/trackier-stats");
    const d = await res.json();
    setMeta(d);
    setMetaLoading(false);
  }, []);

  useEffect(() => { loadMeta(); }, [loadMeta]);

  // ── Load all local data once meta confirms data exists ─────────────────

  const loadAllData = useCallback(async () => {
    setDataLoading(true);
    const [campRes, pubRes, statsRes] = await Promise.all([
      fetch("/api/trackier-stats?type=campaigns"),
      fetch("/api/trackier-stats?type=publishers"),
      fetch("/api/trackier-stats?type=stats"),
    ]);
    const [camps, pubs, stats] = await Promise.all([campRes.json(), pubRes.json(), statsRes.json()]);
    setCampaigns(camps);
    setPublishers(pubs);
    setPubStats(stats.byPublisher ?? []);
    setCampStats(stats.byCampaign ?? []);
    setStatsDateStart(stats.dateStart);
    setStatsDateEnd(stats.dateEnd);
    setCampDetail({});
    setPubDetail({});
    setDataLoading(false);
  }, []);

  useEffect(() => { if (meta?.hasData) loadAllData(); }, [meta?.hasData, loadAllData]);

  // ── Tree expand: queries local DB for actual filtered breakdown ──────────

  async function toggleCampDetail(campId: string) {
    const cur = campDetail[campId];
    if (cur) {
      setCampDetail(p => ({ ...p, [campId]: { ...p[campId], open: !p[campId].open } }));
      return;
    }
    setCampDetail(p => ({ ...p, [campId]: { open: true, loading: true, rows: [] } }));
    try {
      const res = await fetch(`/api/trackier-stats?by=campaign&id=${encodeURIComponent(campId)}`);
      const rows: StatRow[] = await res.json();
      setCampDetail(p => ({ ...p, [campId]: { open: true, loading: false, rows } }));
    } catch {
      setCampDetail(p => ({ ...p, [campId]: { open: true, loading: false, rows: [], error: "Failed to load" } }));
    }
  }

  async function togglePubDetail(pubId: string) {
    const cur = pubDetail[pubId];
    if (cur) {
      setPubDetail(p => ({ ...p, [pubId]: { ...p[pubId], open: !p[pubId].open } }));
      return;
    }
    setPubDetail(p => ({ ...p, [pubId]: { open: true, loading: true, rows: [] } }));
    try {
      const res = await fetch(`/api/trackier-stats?by=publisher&id=${encodeURIComponent(pubId)}`);
      const rows: StatRow[] = await res.json();
      setPubDetail(p => ({ ...p, [pubId]: { open: true, loading: false, rows } }));
    } catch {
      setPubDetail(p => ({ ...p, [pubId]: { open: true, loading: false, rows: [], error: "Failed to load" } }));
    }
  }

  // ── After a successful pull — reload meta + data ─────────────────────────

  async function onSyncDone() {
    await loadMeta();
    await loadAllData();
  }

  // ── Derived ──────────────────────────────────────────────────────────────

  const campFlatRows  = campaigns.map(c  => flattenRow(c.data));
  const pubFlatRows   = publishers.map(p => flattenRow(p.data));

  const tC  = pubStats.reduce((s,r) => s+r.clicks, 0);
  const tCv = pubStats.reduce((s,r) => s+r.conversions, 0);
  const tR  = pubStats.reduce((s,r) => s+r.revenue, 0);
  const tP  = pubStats.reduce((s,r) => s+r.payout, 0);

  function exportStats() {
    const cvr = (r: StatRow) => r.clicks>0?+((r.conversions/r.clicks)*100).toFixed(1):0;
    exportToExcelMultiSheet([
      { name:"By Campaign",  data:campStats.map(r=>({Campaign:r.name||r.id, Clicks:r.clicks, Conversions:r.conversions, "CVR %":cvr(r), Revenue:r.revenue, Payout:r.payout})) },
      { name:"By Publisher", data:pubStats.map(r=>({Publisher:r.name||r.id, Clicks:r.clicks, Conversions:r.conversions, "CVR %":cvr(r), Revenue:r.revenue, Payout:r.payout})) },
    ], `trackier-stats-${statsDateStart}-to-${statsDateEnd}`);
  }

  function exportStatRows(rows: StatRow[], nameKey: string, filename: string) {
    exportToExcel(rows.map(r => ({
      [nameKey]: r.name||r.id, Clicks:r.clicks, Conversions:r.conversions,
      "CVR %": r.clicks>0?+((r.conversions/r.clicks)*100).toFixed(1):0,
      Revenue:r.revenue, Payout:r.payout,
    })), filename, nameKey);
  }

  // ── Render ─────────────────────────────────────────────────────────────

  if (metaLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center">
          <div className="w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-sm text-gray-500">Checking local snapshot…</p>
        </div>
      </div>
    );
  }

  // ── Empty state: no local data yet ────────────────────────────────────────
  if (!meta?.hasData) {
    return (
      <div className="space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold text-gray-900">Trackier</h1>
            <p className="text-sm text-gray-500 mt-0.5">Local snapshot of your Trackier data</p>
          </div>
          <PullPanel onDone={onSyncDone} />
        </div>
        <div className="card p-16 text-center">
          <div className="text-5xl mb-4">📡</div>
          <p className="text-lg font-semibold text-gray-700 mb-1">No local data yet</p>
          <p className="text-sm text-gray-400 mb-6">
            Click <strong>Pull Trackier Data</strong> (top-right) to fetch campaigns, publishers, and stats
            from Trackier and store them locally. All future queries will use this snapshot.
          </p>
          <PullPanel onDone={onSyncDone} />
        </div>
      </div>
    );
  }

  const syncLabel = meta.syncedAt
    ? `Snapshot: ${meta.dateStart} → ${meta.dateEnd} · synced ${new Date(meta.syncedAt).toLocaleString("en-IN",{dateStyle:"medium",timeStyle:"short"})}`
    : "";

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Trackier</h1>
          <p className="text-xs text-gray-400 mt-0.5">{syncLabel}</p>
        </div>
        <div className="flex items-center gap-2">
          {tab === "campaigns" && campaigns.length > 0 && (
            <button onClick={() => exportToExcel(campFlatRows as Record<string,unknown>[], "trackier-campaigns", "id")}
              className="btn-secondary btn-sm flex items-center gap-1.5"><DLIcon/> Export</button>
          )}
          {tab === "publishers" && publishers.length > 0 && (
            <button onClick={() => exportToExcel(pubFlatRows as Record<string,unknown>[], "trackier-publishers", "id")}
              className="btn-secondary btn-sm flex items-center gap-1.5"><DLIcon/> Export</button>
          )}
          {tab === "stats" && (campStats.length > 0 || pubStats.length > 0) && (
            <button onClick={exportStats} className="btn-secondary btn-sm flex items-center gap-1.5"><DLIcon/> Export</button>
          )}
          <PullPanel onDone={onSyncDone} />
        </div>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="card p-4">
          <p className="text-xs text-gray-500 mb-1">Campaigns</p>
          <p className="text-2xl font-bold text-gray-900">{meta.campCount}</p>
          <p className="text-xs text-green-600 mt-0.5">{campaigns.filter(c=>c.status?.toLowerCase()==="active").length} active</p>
        </div>
        <div className="card p-4">
          <p className="text-xs text-gray-500 mb-1">Publishers</p>
          <p className="text-2xl font-bold text-gray-900">{meta.pubCount}</p>
          <p className="text-xs text-green-600 mt-0.5">{publishers.filter(p=>p.status?.toLowerCase()==="active").length} active</p>
        </div>
        <div className="card p-4">
          <p className="text-xs text-gray-500 mb-1">Clicks</p>
          <p className="text-2xl font-bold text-blue-600">{fmt(tC)}</p>
          <p className="text-xs text-gray-400 mt-0.5">CVR {tC>0?((tCv/tC)*100).toFixed(2):"0.00"}%</p>
        </div>
        <div className="card p-4">
          <p className="text-xs text-gray-500 mb-1">Revenue</p>
          <p className="text-2xl font-bold text-green-600">{fmtMoney(tR)}</p>
          <p className="text-xs text-gray-400 mt-0.5">Payout {fmtMoney(tP)}</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 border-b border-gray-200">
        {(["campaigns","publishers","stats"] as Tab[]).map(t => (
          <button key={t} onClick={() => { setTab(t); setSearch(""); }}
            className={`px-4 py-2 text-sm font-medium capitalize transition-colors border-b-2 -mb-px ${tab===t?"border-blue-600 text-blue-600":"border-transparent text-gray-500 hover:text-gray-700"}`}>
            {t}
            {t==="campaigns" && <span className="ml-1.5 text-xs bg-gray-100 text-gray-600 rounded-full px-1.5 py-0.5">{campaigns.length}</span>}
            {t==="publishers" && <span className="ml-1.5 text-xs bg-gray-100 text-gray-600 rounded-full px-1.5 py-0.5">{publishers.length}</span>}
          </button>
        ))}
      </div>

      {dataLoading && (
        <div className="card text-center py-10 text-sm text-gray-400">Loading local snapshot…</div>
      )}

      {!dataLoading && (
        <>
          {/* ── Campaigns tab ── */}
          {tab === "campaigns" && (
            <>
              <input className="input max-w-xs" placeholder="Search campaigns…" value={search} onChange={e => setSearch(e.target.value)} />
              <DataTable rows={campFlatRows} priority={CAMP_PRIORITY} searchQ={search} />
            </>
          )}

          {/* ── Publishers tab ── */}
          {tab === "publishers" && (
            <>
              <input className="input max-w-xs" placeholder="Search publishers…" value={search} onChange={e => setSearch(e.target.value)} />
              <DataTable rows={pubFlatRows} priority={PUB_PRIORITY} searchQ={search} />
            </>
          )}

          {/* ── Stats tab ── */}
          {tab === "stats" && (
            <div className="space-y-5">
              {statsDateStart && (
                <div className="flex items-center gap-2 text-xs text-gray-500">
                  <span className="font-medium">Period in snapshot:</span>
                  <span className="bg-blue-50 text-blue-700 border border-blue-200 rounded px-2 py-0.5 font-mono">
                    {statsDateStart} → {statsDateEnd}
                  </span>
                  <span className="text-gray-400">· {meta.statCount} stat rows · Pull again to change period</span>
                </div>
              )}

              {/* Global totals */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  { label:"Clicks",      value:fmt(tC),       color:"text-blue-600" },
                  { label:"Conversions", value:fmt(tCv),      color:"text-purple-600" },
                  { label:"Revenue",     value:fmtMoney(tR),  color:"text-green-600" },
                  { label:"Payout",      value:fmtMoney(tP),  color:"text-orange-500" },
                ].map(({ label, value, color }) => (
                  <div key={label} className="card p-3">
                    <p className="text-xs text-gray-500">{label}</p>
                    <p className={`text-lg font-bold ${color}`}>{value}</p>
                  </div>
                ))}
              </div>

              <div>
                <h2 className="text-sm font-semibold text-gray-800 mb-2">
                  By Campaign
                  <span className="ml-2 font-normal text-gray-400 text-xs">Click + to see which publishers delivered for that campaign</span>
                </h2>
                <StatsTable rows={campStats} label="Campaign" onRowClick={toggleCampDetail} detail={campDetail} subLabel="Publisher"
                  onSubExport={(name, rows) => exportStatRows(rows, "Publisher", `campaign-${name.replace(/[^a-z0-9]/gi,"-")}-publishers`)} />
              </div>

              <div>
                <h2 className="text-sm font-semibold text-gray-800 mb-2">
                  By Publisher
                  <span className="ml-2 font-normal text-gray-400 text-xs">Click + to see which campaigns that publisher delivered</span>
                </h2>
                <StatsTable rows={pubStats} label="Publisher" onRowClick={togglePubDetail} detail={pubDetail} subLabel="Campaign"
                  onSubExport={(name, rows) => exportStatRows(rows, "Campaign", `publisher-${name.replace(/[^a-z0-9]/gi,"-")}-campaigns`)} />
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
